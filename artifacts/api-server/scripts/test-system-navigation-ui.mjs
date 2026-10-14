import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

// Browser smoke tests of the real components and generated API client. Only the
// account frame and HTTP responses are fixtures: no Clerk or database access.
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const frontend = path.join(workspace, "artifacts/lenog");
const chromium = process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium";
const harness = `
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch } from "wouter";
import { SystemSwitcher } from "@/components/system-switcher";
import SwitchSystem from "@/pages/switch-system";
const scenario = document.body.dataset.scenario;
const client = new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
let statusSettled = false;
const realFetch = window.fetch;
window.fetch = (...args) => realFetch(...args).then(response => {
  if(String(args[0]).includes("/api/navigation/status"))response.clone().text().then(()=>{statusSettled=true;});
  return response;
});
const fail = error => {document.body.dataset.result = "FAIL: " + error.message;};
window.addEventListener("error", event => fail(event.error || new Error(event.message)));
window.addEventListener("unhandledrejection", event => fail(event.reason));
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={client}><Switch>
    <Route path="/switch-system/:id">{p => <SwitchSystem systemId={p.id}/>}</Route>
    <Route path="/switch-system"><SwitchSystem/></Route>
    <Route><SystemSwitcher/></Route>
  </Switch></QueryClientProvider>
);
const wait = async predicate => {
  for(let n=0;n<150;n++){if(predicate())return;await new Promise(r=>setTimeout(r,25));}
  throw new Error("Timed out: " + document.body.textContent);
};
const open = async () => {
  await wait(()=>document.querySelector('button[aria-label="Switch System"]'));
  document.querySelector('button[aria-label="Switch System"]').dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));
};
const item = () => document.querySelector('[role="menuitem"][href="/switch-system/2"]');
(async()=>{
  if(scenario === "disabled-menu") {
    await wait(()=>statusSettled);
    await new Promise(resolve=>setTimeout(resolve,100));
    if(document.querySelector('button[aria-label="Switch System"]') || item())throw new Error("Disabled menu was shown");
    document.body.dataset.result = "PASS";
    return;
  }
  if(scenario === "disabled-page" || scenario === "disabled-selector") {
    await wait(()=>document.body.textContent.includes("System switching is not available yet."));
    if(document.querySelector('a[href="/switch-system/2"]'))throw new Error("Disabled target was selectable");
    document.body.dataset.result = "PASS";
    return;
  }
  if(scenario === "status-error") {
    await wait(()=>document.body.textContent.includes("Unable to check system switching."));
    document.body.dataset.result = "PASS";
    return;
  }
  if(scenario === "invalid-id") {
    await wait(()=>document.body.textContent.includes("Choose a valid system."));
    document.body.dataset.result = "PASS";
    return;
  }
  if(scenario === "selector") {
    await wait(()=>document.querySelector('a[href="/switch-system/2"]'));
    if(document.querySelector('a[href="/app"]'))throw new Error("Unexpected homepage navigation");
    document.body.dataset.result = "PASS";
    return;
  }
  await open();
  if(scenario === "empty") {
    await wait(()=>document.body.textContent.includes("No systems are available to you."));
    if(item())throw new Error("Unavailable system selectable");
    document.body.dataset.result = "PASS";
    return;
  }
  if(scenario === "catalog-error") {
    await wait(()=>document.querySelector('[role="alert"]'));
    if(item())throw new Error("Stale catalog exposed on error");
    if(!document.body.textContent.includes("Try again"))throw new Error("Missing retry action");
    document.body.dataset.result = "PASS";
    return;
  }
  await wait(item);
  if(scenario === "reload-error") {
    document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));
    await wait(()=>!item());
    await open();
    await wait(()=>document.querySelector('[role="alert"]'));
    if(item())throw new Error("Old authorized catalog reused after refresh failure");
    document.body.dataset.result = "PASS";
    return;
  }
  item().click();
  if(scenario === "launch-expired") {
    await wait(()=>document.querySelector('[role="alert"]'));
    const signIn = document.querySelector('a[href="/?redirect_url=%2Fswitch-system%2F2"]');
    if(!signIn || !document.body.textContent.includes("LOS session has expired"))throw new Error("Missing sign-in return route");
    document.body.dataset.result = "PASS";
    return;
  }
  if(scenario === "launch-denied") {
    await wait(()=>document.querySelector('[role="alert"]'));
    if(!document.body.textContent.includes("no longer have access"))throw new Error("Denied grant not shown");
    if(document.querySelector('a[href="/app"]'))throw new Error("Denied launch returned to homepage");
    document.body.dataset.result = "PASS";
  }
})().catch(fail);
`;
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "navigation-fixtures",
    setup(build) {
      build.onResolve({ filter: /^@\/components\/account-layout$/ }, () => ({ path: "account-frame", namespace: "fixture" }));
      build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
        contents: 'export function AccountLayout({children}) { return children({id:"test-account"}); }', loader: "js",
      }));
      build.onResolve({ filter: /^@\// }, args => build.resolve(path.join(frontend, "src", args.path.slice(2)), { kind: args.kind, resolveDir: frontend }));
    },
  }],
});
let scenario = "";
let catalogRequests = 0;
let launchRequests = 0;
let targetRequests = 0;
let statusRequests = 0;
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/harness.js") { res.setHeader("Content-Type", "application/javascript"); res.end(bundle.outputFiles[0].text); return; }
  if (url.pathname.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    if(url.pathname === "/api/navigation/status") {
      statusRequests++;
      if(scenario === "status-error") {res.statusCode=503;res.end(JSON.stringify({error:"Unavailable"}));return;}
      res.end(JSON.stringify({enabled:!scenario.startsWith("disabled-")}));return;
    }
    if (url.pathname === "/api/navigation/systems") {
      catalogRequests++;
      if (scenario === "empty") { res.end("[]"); return; }
      if (scenario === "catalog-error" || (scenario === "reload-error" && catalogRequests > 1)) {
        res.statusCode = 403; res.end(JSON.stringify({ error: "Not available." })); return;
      }
      res.end(JSON.stringify([{ id: 2, name: "HRMS", launchUrl: "https://hrms.example.invalid/sso/start" }])); return;
    }
    if (url.pathname === "/api/navigation/systems/2/launch") {
      launchRequests++;
      if (scenario === "launch-expired") {
        res.statusCode = 401; res.end(JSON.stringify({ error: "Please sign in." })); return;
      }
      if (scenario === "launch-denied") {
        res.statusCode = 403; res.end(JSON.stringify({ error: "This system is unavailable or you no longer have access." })); return;
      }
      // Local landing page stands in for the destination's login-start URL.
      res.end(JSON.stringify({ redirectTo: `http://${req.headers.host}/target-landing` })); return;
    }
    res.statusCode = 404; res.end(JSON.stringify({ error: "Unknown fixture endpoint" })); return;
  }
  if (url.pathname === "/target-landing") {
    targetRequests++;
    res.end('<!doctype html><html><body data-result="PASS">Registered target reached</body></html>'); return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(`<!doctype html><html><body data-scenario="${scenario}"><div id="root"></div><script src="/harness.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
try {
  for (const name of ["selection", "selector", "launch-denied", "launch-expired", "catalog-error", "reload-error", "empty", "invalid-id", "disabled-menu", "disabled-page", "disabled-selector", "status-error"]) {
    scenario = name; catalogRequests = 0; launchRequests = 0; targetRequests = 0; statusRequests = 0;
    const profile = await mkdtemp(path.join(tmpdir(), "los-navigation-browser-"));
    try {
      const { stdout, stderr } = await promisify(execFile)(chromium, [
        "--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
        "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
        `--user-data-dir=${profile}`, "--dump-dom", "--virtual-time-budget=6000",
        `${origin}${name === "selector" || name === "disabled-selector" ? "/switch-system" : name === "invalid-id" ? "/switch-system/nope" : name === "disabled-page" || name === "status-error" ? "/switch-system/2" : "/"}`,
      ], { timeout: 30000, maxBuffer: 2_000_000 });
      assert.match(stdout, /data-result="PASS"/, `Browser scenario ${name}: ${stdout || stderr}`);
      if (name === "selection") { assert.equal(launchRequests, 1); assert.equal(targetRequests, 1); }
      if (name === "launch-denied") { assert.equal(launchRequests, 1); assert.equal(targetRequests, 0); }
      if (name === "launch-expired") { assert.equal(launchRequests, 1); assert.equal(targetRequests, 0); }
      if (name === "reload-error") assert.equal(catalogRequests, 2);
      if (name === "invalid-id") { assert.equal(catalogRequests, 0); assert.equal(launchRequests, 0); }
      if (name.startsWith("disabled-") || name === "status-error") { assert.ok(statusRequests > 0); assert.equal(catalogRequests, 0); assert.equal(launchRequests, 0); assert.equal(targetRequests, 0); }
      console.log(`Passed browser scenario: ${name}`);
    } finally { await rm(profile, { recursive: true, force: true }); }
  }
} finally { await new Promise(resolve => server.close(resolve)); }

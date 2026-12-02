import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

// "My TMS tasks" card on the real home page with fixture HTTP responses (no database, Clerk or TMS).
// Optional: SCREENSHOT_DIR=<dir> also saves a PNG per scenario; TMS_TASKS_LIVE_URL=<url> serves the
// card's data from a running LOS API instead of the fixture (for a live proof of concept).
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const frontend = path.join(workspace, "artifacts/lenog");
const assets = path.join(frontend, "dist/public/assets");
const cssFile = (await readdir(assets)).find(name => name.endsWith(".css"));
assert.ok(cssFile, "Build the frontend before running browser tests.");
const css = await readFile(path.join(assets, cssFile));
const chromium = process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium";

const harness = `
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "@/pages/app";
const scenario = document.body.dataset.scenario;
const root = createRoot(document.getElementById("root"));
root.render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><App/></QueryClientProvider>);
const wait = async (predicate) => {
  for (let n=0;n<250;n++) { if(predicate()) return; await new Promise(r=>setTimeout(r,20)); }
  throw new Error("Timed out: " + (card()?.textContent ?? document.body.textContent.slice(0, 300)));
};
const check = (condition, message) => { if(!condition) throw new Error(message); };
const card = () => document.querySelector('section[aria-labelledby="tms-tasks-heading"]');
const fail = error => {document.body.dataset.result = "FAIL: " + error.message;};
window.addEventListener("error", event=>fail(event.error || new Error(event.message)));
window.addEventListener("unhandledrejection", event=>fail(event.reason));
(async()=>{
  await wait(()=>document.body.textContent.includes("Systems") || document.querySelector("main"));
  if (scenario === "hidden") {
    await wait(()=>window.tmsRequests > 0);
    await new Promise(r=>setTimeout(r,200));
    check(!card(), "Card must be hidden for people without TMS access");
    document.body.dataset.result="PASS"; return;
  }
  await wait(()=>card() && !card().querySelector('[role="status"]'));
  const text = card().textContent;
  if (scenario === "ok" || scenario === "mobile" || scenario === "live") {
    const links = [...card().querySelectorAll('a[aria-label^="Open in TMS:"]')];
    check(links.length >= 1 && links.length <= 8, "Expected 1 to 8 task links, got " + links.length);
    for (const link of links) {
      check(link.target === "_blank" && link.rel.includes("noopener"), "Task links must open TMS in a new tab");
      check(/returnTo=%2Ftasks%2F/.test(link.href), "Task link must return to the task: " + link.href);
    }
    check(text.includes("View all in TMS"), "Missing View all link");
    if (scenario !== "live") {
      check(links.length === 8, "Only 8 rows should show");
      check(text.includes("and 4 more in TMS"), "Missing remaining count: " + text);
      check(text.includes("12 open"), "Missing open count");
      check(text.includes("2 days overdue"), "Missing overdue label");
      check(text.includes("Due today") && text.includes("Due in 1 day"), "Missing near due labels");
      check(text.includes("No due date") , "Undated task missing");
      check(text.includes("Subtask of Monthly HSE report"), "Missing parent title");
      check(links[0].textContent.includes("Overdue HSE checklist"), "Overdue task must be first");
      check(document.documentElement.scrollWidth <= innerWidth, "Horizontal overflow");
    }
  } else if (scenario === "empty") {
    check(text.includes("You're all caught up."), "Missing empty state");
  } else if (scenario === "unlinked") {
    check(text.includes("Open TMS once") && card().querySelector('a[href="https://tms.example.invalid/api/auth/lenog/login"]'), "Missing link prompt");
  } else if (scenario === "stale") {
    check(text.includes("TMS is not answering. Showing tasks as of"), "Missing stale note");
  } else if (scenario === "unavailable") {
    check(text.includes("TMS tasks are unavailable right now."), "Missing unavailable message");
    [...card().querySelectorAll("button")].find(b=>b.textContent.includes("Retry")).click();
    await wait(()=>card().textContent.includes("You're all caught up."));
    check(window.lastTmsQuery === "?refresh=1", "Retry must ask for a refresh");
  }
  document.body.dataset.result="PASS";
})().catch(fail);
`;
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "tms-tasks-fixtures", setup(build) {
    const fixtures = {
      "@clerk/react": 'export const useAuth=()=>({isLoaded:true,isSignedIn:true,userId:"alice"}); export const useClerk=()=>({signOut:async()=>{}});',
      "@/components/account-menu": 'export const AccountMenu=()=>null;',
      "@/hooks/use-presence-heartbeat": 'export const usePresenceHeartbeat=()=>{};',
      "@/components/announcement-carousel": 'export const AnnouncementCarousel=()=>null;',
      "@/components/request-access-dialog": 'export const RequestAccessDialog=()=>null;',
      "@/lib/navigate": 'export const navigateTo=url=>{window.navigatedTo=url;};',
    };
    build.onResolve({ filter: /^(@clerk\/react|@\/)/ }, async args => {
      if (fixtures[args.path]) return { path: args.path, namespace: "fixture" };
      if (args.path.startsWith("@/")) return build.resolve(path.join(frontend, "src", args.path.slice(2)), { kind: args.kind, resolveDir: frontend });
    });
    build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: fixtures[args.path], loader: "js" }));
  } }],
});

const LOGIN = "https://tms.example.invalid/api/auth/lenog/login";
const day = 86_400_000;
const at = offsetDays => new Date(Date.now() + offsetDays * day).toISOString();
const task = (id, title, offsetDays, extra = {}) => ({
  id, title, status: "todo", currentStatus: null, priority: "medium", dueDate: offsetDays === null ? null : at(offsetDays),
  department: "Operations", parentTitle: null, url: `${LOGIN}?returnTo=%2Ftasks%2F${id}`, ...extra,
});
const items = [
  task("t1", "Overdue HSE checklist", -2, { priority: "high" }),
  task("t2", "Renew server SSL certificates", 0, { status: "in_progress", currentStatus: "in_progress", department: "IT" }),
  task("t3", "Collect vendor quotations", 1, { parentTitle: "Monthly HSE report", department: null }),
  task("t4", "Prepare toolbox talk slides", 3, { priority: "low" }),
  task("t5", "Plan Q1 site audits", 12),
  task("t6", "Review contractor permits", 20),
  task("t7", "Archive 2025 inspection photos", 40, { priority: "low" }),
  task("t8", "Update SOP library index with the new chemical handling procedure and approvals", null),
];
const fixtures = {
  ok: { state: "ok", openUrl: LOGIN, total: 12, items, fetchedAt: new Date().toISOString(), stale: false },
  mobile: { state: "ok", openUrl: LOGIN, total: 12, items, fetchedAt: new Date().toISOString(), stale: false },
  stale: { state: "ok", openUrl: LOGIN, total: 2, items: items.slice(0, 2), fetchedAt: new Date(Date.now() - 6 * 60_000).toISOString(), stale: true },
  empty: { state: "ok", openUrl: LOGIN, total: 0, items: [], fetchedAt: new Date().toISOString(), stale: false },
  unlinked: { state: "unlinked", openUrl: LOGIN },
  unavailable: { state: "unavailable", openUrl: LOGIN },
  hidden: { state: "hidden" },
};

let scenario = "";
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/harness.js") { res.setHeader("Content-Type", "application/javascript"); res.end(bundle.outputFiles[0].text); return; }
  if (url.pathname === "/style.css") { res.setHeader("Content-Type", "text/css"); res.end(css); return; }
  if (url.pathname.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    let result;
    if (url.pathname === "/api/me") result = { id: "alice", fullName: "Jason Ng", role: "user", email: "jason@example.invalid" };
    else if (url.pathname === "/api/account/tms-tasks") {
      if (scenario === "live") {
        const live = await fetch(`${process.env.TMS_TASKS_LIVE_URL}${url.search}`, { headers: { "x-test-user": "alice" } });
        result = await live.json();
      } else if (scenario === "unavailable" && url.search === "?refresh=1") result = fixtures.empty;
      else result = fixtures[scenario];
      // The harness reads these back to check the retry request.
      res.setHeader("X-Test-Query", url.search);
    } else if (url.pathname === "/api/account/systems") result = [
      { id: 1, name: "Task Management System", description: "Tasks, workload and meetings", details: "", modules: [], hasAccess: true, launchUrl: LOGIN },
      { id: 2, name: "HSE Management System", description: "Incidents and inspections", details: "", modules: [], hasAccess: true, launchUrl: "https://hse.example.invalid/login" },
      { id: 3, name: "HR Management System", description: "Leave and claims", details: "", modules: [], hasAccess: false },
    ];
    else if (["/api/announcements", "/api/presence", "/api/calendar-reminders", "/api/notices", "/api/account/homepage-shortcuts"].includes(url.pathname)) result = [];
    else if (url.pathname === "/api/account/homepage-preferences") result = { tab: "all", systemsView: "detailed", pinnedSystemIds: [] };
    else { res.statusCode = 404; result = { error: "Unknown fixture endpoint " + url.pathname }; }
    res.end(JSON.stringify(result)); return;
  }
  res.setHeader("Content-Type", "text/html");
  // Counts card requests and remembers the last query so the harness can check Retry.
  const probe = `<script>window.tmsRequests=0;const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(u).includes("/api/account/tms-tasks")){window.tmsRequests++;window.lastTmsQuery=r.headers.get("X-Test-Query");}return r;};</script>`;
  res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body data-scenario="${scenario}"><div id="root"></div>${probe}<script src="/harness.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const scenarios = [["ok", 1440], ["mobile", 390], ["stale", 1440], ["empty", 1440], ["unlinked", 1440], ["unavailable", 1440], ["hidden", 1440]];
if (process.env.TMS_TASKS_LIVE_URL) scenarios.push(["live", 1440]);
try {
  for (const [name, width] of scenarios) {
    scenario = name;
    const profile = await mkdtemp(path.join(tmpdir(), "los-tms-tasks-browser-"));
    const args = ["--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--disable-background-networking", "--no-first-run",
      "--no-default-browser-check", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${width},${name === "mobile" ? 2400 : 1100}`,
      `--user-data-dir=${profile}`, "--virtual-time-budget=30000"];
    const page = `http://127.0.0.1:${server.address().port}`;
    try {
      const { stdout, stderr } = await promisify(execFile)(chromium, [...args, "--dump-dom", page], { timeout: 45000, maxBuffer: 5_000_000 });
      assert.equal(stdout.includes('data-result="PASS"'), true, `Browser ${name}: ${stdout.match(/data-result="[^"]*/)?.[0] || stderr || stdout.slice(-2000)}`);
      if (process.env.SCREENSHOT_DIR) {
        await promisify(execFile)(chromium, [...args, `--screenshot=${path.join(process.env.SCREENSHOT_DIR, `tms-tasks-${name}.png`)}`, page], { timeout: 45000 });
      }
      console.log(`Passed TMS tasks browser scenario: ${name}`);
    } finally { await rm(profile, { recursive: true, force: true }); }
  }
} finally { await new Promise(resolve => server.close(resolve)); }

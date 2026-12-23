import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

// Real homepage and system cards in Chromium; fixture identity provider, API responses and navigation hook.
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const frontend = path.join(workspace, "artifacts/lenog");
const assets = path.join(frontend, "dist/public/assets");
const cssFile = (await readdir(assets)).find(name => name.endsWith(".css"));
assert.ok(cssFile, "Build the frontend before running browser tests.");
const css = await readFile(path.join(assets, cssFile));
const SOP_URL = "https://sop.example.invalid/api/auth/lenog/login";
const SHORTCUT_URL = SOP_URL + "?returnTo=%2Freports%3Fview%3Dweekly";
const EXTERNAL_URL = "http://staff.example.invalid/handbook?section=leave#policy";
const harness = `
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "@/pages/app";
import { HomepageShortcutsAdmin } from "@/components/homepage-shortcuts-admin";
import { Toaster } from "@/components/ui/toaster";
const scenario = document.body.dataset.scenario;
window.testUser = scenario === "unauthorized" ? "bob" : "alice";
const realFetch = window.fetch;
window.fetch = (url, options = {}) => realFetch(url, {...options, headers: {...options.headers, "x-test-user": window.testUser, "x-scenario": scenario}});
const root = createRoot(document.getElementById("root"));
const client = new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
const render = Page => root.render(<QueryClientProvider client={client}><Page/><Toaster/></QueryClientProvider>);
const externalShortcut = scenario === "external-shortcut";
render(scenario === "shortcut" || externalShortcut ? HomepageShortcutsAdmin : App);
const wait = async (predicate) => {
  for (let n=0;n<250;n++) { if(predicate()) return; await new Promise(r=>setTimeout(r,20)); }
  throw new Error("Timed out: " + document.body.textContent);
};
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const check = (condition, message) => { if(!condition) throw new Error(message); };
const card = name => [...document.querySelectorAll('div.font-semibold')].find(el=>el.textContent===name)?.closest('button');
const fail = error => {document.body.dataset.result = "FAIL: " + error.message;};
window.addEventListener("error", event=>fail(event.error || new Error(event.message)));
window.addEventListener("unhandledrejection", event=>fail(event.reason));
(async()=>{
  if(scenario === "shortcut" || externalShortcut) {
    await wait(()=>document.querySelector("#shortcut-label-1"));
    check(document.querySelectorAll("fieldset").length === 4,"Expected four editable slots");
    const label = document.querySelector("#shortcut-label-1");
    const system = document.querySelector("#shortcut-system-1");
    const changeInput = (input, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const buttonLabel = externalShortcut ? "Staff handbook" : "Weekly reports";
    changeInput(label, buttonLabel);
    system.value = externalShortcut ? "external" : "1";
    system.dispatchEvent(new Event("change", { bubbles: true }));
    const field = externalShortcut ? "#shortcut-url-1" : "#shortcut-page-1";
    await wait(()=>document.querySelector(field));
    changeInput(document.querySelector(field), externalShortcut ? "${EXTERNAL_URL}" : "/reports?view=weekly");
    label.closest("form").querySelector("button").click();
    await wait(()=>document.body.textContent.includes("Shortcut 1 saved"));
    render(App);
    const row = () => document.querySelector('[aria-label="Homepage shortcuts"]');
    await wait(()=>row()?.querySelectorAll("button").length === 4);
    check(row().previousElementSibling.textContent.includes(", alice"),"Shortcuts did not appear directly under the greeting");
    const [ready, ...unconfigured] = row().querySelectorAll("button");
    check(ready.textContent === buttonLabel && !ready.disabled,"Saved label or access missing");
    check(unconfigured.every(button=>button.disabled),"Unconfigured shortcuts were enabled");
    ready.click(); ready.click();
    await wait(()=>window.navigatedTo);
    const target = externalShortcut ? "${EXTERNAL_URL}" : "${SHORTCUT_URL}";
    check(window.navigatedTo.length === 1 && window.navigatedTo[0] === target,"Shortcut did not use the checked launch URL");
    document.body.dataset.result="PASS"; return;
  }
  await wait(()=>card("SOP Creation & Development") && card("Other System"));
  const other = card("Other System");
  check(other.getAttribute("aria-expanded")==="false","Other system lost its details toggle");
  check(document.querySelector('a[aria-label="Open System: Other System"]')?.getAttribute("href")==="/target/other","Other system's launch changed");
  const sop = card("SOP Creation & Development");
  if(scenario === "unauthorized") {
    check(sop.hasAttribute("aria-expanded"),"Unauthorized SOP card should keep the normal card");
    check(document.body.textContent.includes("No access"),"No access badge missing");
    sop.click();
    await wait(()=>card("SOP Creation & Development").getAttribute("aria-expanded")==="true");
    check([...document.querySelectorAll('button')].some(b=>b.getAttribute("aria-label")==="Request Access: SOP Creation & Development"),"Request Access missing");
    await sleep(200);
    check(!window.navigatedTo,"Unauthorized user navigated away");
    document.body.dataset.result="PASS"; return;
  }
  check(!sop.hasAttribute("aria-expanded"),"SOP card still expands to details");
  check(sop.getAttribute("aria-label")==="Open System: SOP Creation & Development","SOP card is not a launch control");
  sop.click(); sop.click();
  if(scenario === "revoked") {
    await wait(()=>document.body.textContent.includes("Couldn't open SOP Creation & Development"));
    check(!window.navigatedTo,"Revoked user navigated away");
    check(!document.getElementById("system-1-details"),"Details opened instead of staying on the card");
    document.body.dataset.result="PASS"; return;
  }
  await wait(()=>window.navigatedTo);
  check(window.navigatedTo.length===1,"Navigated more than once: "+window.navigatedTo.length);
  check(window.navigatedTo[0]==="${SOP_URL}","Wrong destination: "+window.navigatedTo[0]);
  check(!document.body.textContent.includes("No further details have been added"),"Details page shown before launch");
  document.body.dataset.result="PASS";
})().catch(fail);
`;
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "direct-launch-fixtures", setup(build) {
    const fixtures = {
      "@clerk/react": 'export const useAuth=()=>({isLoaded:true,isSignedIn:true,userId:window.testUser}); export const useClerk=()=>({signOut:async()=>{}});',
      "@/components/account-menu": 'export const AccountMenu=()=>null;',
      "@/hooks/use-presence-heartbeat": 'export const usePresenceHeartbeat=()=>{};',
      "@/components/online-panel": 'export const OnlinePanel=()=>null;',
      "@/components/announcement-carousel": 'export const AnnouncementCarousel=()=>null;',
      "@/components/request-access-dialog": 'export const RequestAccessDialog=()=>null;',
      "@/lib/navigate": 'export const navigateTo=url=>{(window.navigatedTo ??= []).push(url);};',
    };
    build.onResolve({ filter: /^(@clerk\/react|@\/)/ }, async args => {
      if(fixtures[args.path]) return {path:args.path,namespace:"fixture"};
      if(args.path.startsWith("@/")) return build.resolve(path.join(frontend,"src",args.path.slice(2)),{kind:args.kind,resolveDir:frontend});
    });
    build.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:fixtures[args.path],loader:"js"}));
  }}],
});
let launchRequests = 0;
let navigations = 0;
const defaultShortcuts = () => [1, 2, 3, 4].map(slot => ({ slot, label: "Shortcut " + slot, systemId: null, pagePath: "", externalUrl: "" }));
let shortcuts = defaultShortcuts();
const server = createServer(async (req,res) => {
  const url = new URL(req.url,"http://localhost");
  if(url.pathname==='/harness.js') {res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
  if(url.pathname==='/style.css') {res.setHeader('Content-Type','text/css');res.end(css);return;}
  if(url.pathname.startsWith('/target/')) {navigations++;res.end('Unexpected navigation');return;}
  if(url.pathname.startsWith('/api/')) {
    res.setHeader('Content-Type','application/json');
    const user = req.headers['x-test-user'];
    const scenario = req.headers['x-scenario'];
    const sopAccess = user === 'alice';
    let result;
    if(url.pathname==='/api/me') result={id:user,fullName:user+' Employee',role:'user',email:user+'@example.invalid'};
    else if(url.pathname==='/api/account/systems') result=[
      {id:2,name:'Other System',description:'',details:'Other details',modules:[],hasAccess:true,directLaunch:false,launchUrl:'/target/other'},
      {id:1,name:'SOP Creation & Development',description:'',details:'',modules:[],hasAccess:sopAccess,directLaunch:true,...(sopAccess?{launchUrl:SOP_URL}:{})},
    ];
    else if(url.pathname==='/api/account/systems/1/launch') {
      launchRequests++;
      if(scenario==='revoked' || !sopAccess) {res.statusCode=403;result={error:"You don't have access to this system.",code:'no_access'};}
      else result={redirectTo:SOP_URL};
    }
    else if(url.pathname==='/api/navigation/status') result={enabled:false};
    else if(url.pathname==='/api/announcements') result=[];
    else if(url.pathname==='/api/account/homepage-preferences') result={tab:'all',systemsView:'detailed',pinnedSystemIds:[]};
    else if(url.pathname==='/api/account/homepage-shortcuts') result=shortcuts.map(({ slot, label, systemId, externalUrl })=>({
      slot, label, status: externalUrl ? "ready" : systemId === null ? "unconfigured" : sopAccess ? "ready" : "unavailable",
    }));
    else if(url.pathname==='/api/admin/homepage-shortcuts') result=shortcuts;
    else if(url.pathname==='/api/admin/systems') result=[{ id: 1, name: "SOP Creation & Development" }];
    else if(url.pathname==='/api/admin/homepage-shortcuts/1' && req.method==='PUT') {
      let data = "";
      for await (const chunk of req) data += chunk;
      const settings = JSON.parse(data);
      const expected = scenario === "external-shortcut" ? { label: "Staff handbook", systemId: null, pagePath: "", externalUrl: EXTERNAL_URL } :
        { label: "Weekly reports", systemId: 1, pagePath: "/reports?view=weekly", externalUrl: "" };
      if (Object.keys(expected).every(key => settings[key] === expected[key])) {
        result = shortcuts[0] = { slot: 1, ...settings };
      } else {
        res.statusCode = 400;
        result = { error: "Unexpected shortcut settings" };
      }
    }
    else if(url.pathname==='/api/account/homepage-shortcuts/1/launch') {
      launchRequests++;
      result={redirectTo:shortcuts[0].externalUrl || SHORTCUT_URL};
    }
    else {res.statusCode=404;result={error:'Unknown fixture endpoint '+url.pathname};}
    res.end(JSON.stringify(result));return;
  }
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
let scenario = "";
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try {
  for(const [name,expectedLaunches] of [['authorized',1],['unauthorized',0],['revoked',1],['shortcut',1],['external-shortcut',1]]) {
    scenario=name; launchRequests=0; navigations=0; shortcuts=defaultShortcuts();
    const profile=await mkdtemp(path.join(tmpdir(),'los-direct-launch-'));
    try {
      const {stdout,stderr}=await promisify(execFile)(process.env.CHROMIUM_PATH||'/repl/tools/bin/chromium',[
        '--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run',
        '--no-default-browser-check','--hide-scrollbars','--window-size=1440,1000',
        '--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=30000','http://127.0.0.1:'+server.address().port,
      ],{timeout:45000,maxBuffer:3_000_000});
      assert.equal(stdout.includes('data-result="PASS"'),true,'Browser '+name+': '+(stdout.match(/data-result="[^"]*/)?.[0] || stderr || stdout.slice(-2000)));
      assert.equal(launchRequests,expectedLaunches,name+': server access checks '+launchRequests);
      assert.equal(navigations,0,name+': unexpected navigation');
      console.log('Passed direct-launch browser scenario: '+name);
    } finally {await rm(profile,{recursive:true,force:true});}
  }
} finally {await new Promise(resolve=>server.close(resolve));}

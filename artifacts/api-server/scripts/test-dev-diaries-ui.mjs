import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

// Max Dev Diaries page and home page card in headless Chromium with fixture HTTP responses
// (no database or Clerk). Optional: SCREENSHOT_DIR=<dir> also saves a PNG per scenario.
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
import { Router } from "wouter";
import Diary from "@/pages/dev-diaries";
import Home from "@/pages/app";
const scenario = document.body.dataset.scenario;
const Page = scenario.startsWith("home") ? Home : Diary;
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><Router><Page/></Router></QueryClientProvider>);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wait = async (predicate, what) => {
  for (let n = 0; n < 250; n++) { if (predicate()) return; await sleep(20); }
  throw new Error("Timed out waiting for " + what + ": " + document.body.textContent.slice(0, 400));
};
const check = (condition, message) => { if (!condition) throw new Error(message); };
const cards = () => [...document.querySelectorAll("article")];
const titles = () => cards().map(card => card.getAttribute("aria-label"));
const months = () => [...document.querySelectorAll("main section h2")].map(h => h.textContent);
const button = text => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === text);
const type = (input, value) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const fail = error => { document.body.dataset.result = "FAIL: " + error.message; };
window.addEventListener("error", event => fail(event.error || new Error(event.message)));
window.addEventListener("unhandledrejection", event => fail(event.reason));
(async () => {
  if (scenario === "home" || scenario === "home-empty") {
    await wait(() => document.body.textContent.includes("What's new"), "home page");
    await wait(() => window.diaryRequests > 0, "diary request");
    await sleep(200);
    const card = document.querySelector('section[aria-labelledby="dev-diaries-heading"]');
    if (scenario === "home-empty") { check(!card, "The card must stay hidden while the diary is empty"); document.body.dataset.result = "PASS"; return; }
    check(card, "Missing Max Dev Diaries card");
    const items = card.querySelectorAll("li");
    check(items.length === 3, "Expected the 3 newest entries, got " + items.length);
    check(items[0].textContent.includes("ECS payroll review and approval"), "Newest entry must come first: " + items[0].textContent);
    check(items[0].textContent.includes("HRMS · New feature · 16 Dec 2026"), "Entry line: " + items[0].textContent);
    check(card.querySelector('a[href="/dev-diaries"]')?.textContent.includes("View all"), "Missing View all link");
    document.body.dataset.result = "PASS"; return;
  }
  await wait(() => cards().length > 0 || document.body.textContent.includes("No updates yet"), "diary");
  if (scenario === "empty") {
    check(document.body.textContent.includes("No updates yet"), "Missing empty state");
    document.body.dataset.result = "PASS"; return;
  }
  const text = document.body.textContent;
  check(months()[0].startsWith("December 2026") && months().some(m => m.startsWith("October 2026")), "Months: " + months().join(" | "));
  check(titles()[0] === "ECS payroll review and approval", "Newest first: " + titles()[0]);
  check(text.includes("How it helps") && text.includes("Requested by HR") && text.includes("Tickets #13, #14"), "Card details missing");
  check(document.documentElement.scrollWidth <= innerWidth, "Horizontal overflow at " + innerWidth);
  if (scenario === "staff" || scenario === "mobile") {
    check(!document.querySelector('button[aria-label^="Edit diary entry"]') && !button("Add entry"), "Staff must not see edit controls");
    check(!titles().includes("Hidden draft"), "Hidden entries are never sent to staff, so none may show");
    check(/Updates delivered\\s*6/.test(text), "Stat: " + text.match(/Updates delivered\\s*\\d+/));
    // Type filter
    button("Fix").click();
    await wait(() => titles().length === 1, "fix filter");
    check(titles()[0] === "Dates fixed before 8 AM", "Fix filter: " + titles());
    button("All types").click();
    // Search, across title, summary, tickets and department
    type(document.querySelector('input[aria-label="Search the diary"]'), "#59");
    await wait(() => titles().length === 1, "ticket search");
    check(titles()[0] === "Organisation chart in HRMS", "Ticket search: " + titles());
    type(document.querySelector('input[aria-label="Search the diary"]'), "no such words");
    await wait(() => document.body.textContent.includes("No updates match these filters"), "no match state");
    type(document.querySelector('input[aria-label="Search the diary"]'), "");
    await wait(() => titles().length === 6, "clear search");
    document.body.dataset.result = "PASS"; return;
  }
  if (scenario === "manager") {
    check(button("Add entry"), "Managers can add entries");
    check(!titles().includes("Hidden draft"), "Hidden entries stay out until asked for");
    const toggle = [...document.querySelectorAll("label")].find(l => l.textContent.includes("Show 1 hidden")).querySelector("input");
    toggle.click();
    await wait(() => titles().includes("Hidden draft"), "hidden entry");
    const hiddenCard = cards().find(c => c.getAttribute("aria-label") === "Hidden draft");
    check(hiddenCard.textContent.includes("Hidden"), "Hidden badge missing");
    // Edit a ticket entry: no delete, only hide.
    document.querySelector('button[aria-label="Edit diary entry: Organisation chart in HRMS"]').click();
    await wait(() => document.querySelector('[role="dialog"]'), "editor");
    const dialog = document.querySelector('[role="dialog"]');
    check(!button("Delete entry") && dialog.textContent.includes("untick Show to staff"), "Ticket entries can only be hidden");
    type(dialog.querySelector("#diary-title"), "Organisation chart for everyone");
    dialog.querySelector('input[name="visible"]').click();
    button("Save changes").click();
    await wait(() => window.lastWrite, "save request");
    check(window.lastWrite.method === "PUT" && window.lastWrite.path === "/api/manage/dev-diaries/5", "Save went to " + window.lastWrite.path);
    const body = window.lastWrite.body;
    check(body.title === "Organisation chart for everyone" && body.visible === false && body.deliveredOn === "2026-11-23", "Body: " + JSON.stringify(body));
    check(JSON.stringify(body.ticketRefs) === '["#59"]' && body.requestedBy === "HR" && body.system === "hrms", "Body: " + JSON.stringify(body));
    await wait(() => !document.querySelector('[role="dialog"]'), "editor to close");
    // Add a manual entry; bare ticket numbers get a #.
    window.lastWrite = null;
    button("Add entry").click();
    await wait(() => document.querySelector('[role="dialog"]'), "add dialog");
    const add = document.querySelector('[role="dialog"]');
    type(add.querySelector("#diary-title"), "Notice board on phones");
    type(add.querySelector("#diary-summary"), "The notice board fits small screens.");
    type(add.querySelector("#diary-tickets"), "80, #81");
    [...add.querySelectorAll("button")].find(b => b.textContent.trim() === "Add entry").click();
    await wait(() => window.lastWrite, "create request");
    check(window.lastWrite.method === "POST" && JSON.stringify(window.lastWrite.body.ticketRefs) === '["#80","#81"]' && window.lastWrite.body.visible === true, "Create: " + JSON.stringify(window.lastWrite));
    document.body.dataset.result = "PASS"; return;
  }
  throw new Error("Unknown scenario " + scenario);
})().catch(fail);
`;
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "dev-diaries-fixtures", setup(build) {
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

const entry = (id, title, system, kind, deliveredOn, extra = {}) => ({
  id, title, system, kind, deliveredOn, summary: `What changed for ${title.toLowerCase()}.`, benefit: "Saves time for the team.",
  ticketRefs: [], requestedBy: null, source: "project", ...extra,
});
const ENTRIES = [
  entry(7, "ECS payroll review and approval", "hrms", "new", "2026-12-16", { ticketRefs: ["#63"] }),
  entry(6, "Hands on tutorials in every system", "all", "new", "2026-12-11"),
  entry(4, "Dates fixed before 8 AM", "hsems", "fix", "2026-12-08"),
  entry(5, "Organisation chart in HRMS", "hrms", "new", "2026-11-23", { ticketRefs: ["#59"], requestedBy: "HR", source: "ticket" }),
  entry(3, "Correct headcount figures", "hrms", "improvement", "2026-10-21", { ticketRefs: ["#13", "#14"], requestedBy: "HR", source: "ticket" }),
  entry(2, "Active tab for contracts", "odos", "improvement", "2026-10-19", { requestedBy: "Operation", source: "ticket" }),
];
const HIDDEN = entry(8, "Hidden draft", "los", "improvement", "2026-12-17");
const managed = list => list.map(e => ({ ...e, visible: e.id !== HIDDEN.id, sourceKey: e.source === "ticket" ? `ticket:${e.id}` : `story:${e.id}`, editedByName: null, editedAt: null }));
const PROFILE = { id: "alice", fullName: "Jason Ng", email: "jason@example.invalid", role: "user", announcer: false, roles: ["user"] };

let scenario = "";
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/harness.js") { res.setHeader("Content-Type", "application/javascript"); res.end(bundle.outputFiles[0].text); return; }
  if (url.pathname === "/style.css") { res.setHeader("Content-Type", "text/css"); res.end(css); return; }
  if (url.pathname.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    let result;
    const empty = scenario === "empty" || scenario === "home-empty";
    if (url.pathname === "/api/me") result = scenario === "manager" ? { ...PROFILE, announcer: true, roles: ["user", "announcer"] } : PROFILE;
    else if (url.pathname === "/api/dev-diaries") {
      assert.notEqual(scenario, "manager", "Managers read the managed list");
      result = { entries: empty ? [] : ENTRIES };
    } else if (url.pathname === "/api/manage/dev-diaries" && req.method === "GET") {
      assert.equal(scenario, "manager", "Only managers may read the managed list");
      result = { entries: managed([HIDDEN, ...ENTRIES]) };
    } else if (url.pathname.startsWith("/api/manage/dev-diaries")) {
      let raw = ""; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw || "{}");
      res.statusCode = req.method === "POST" ? 201 : 200;
      result = { ...body, id: 99, source: "manual", sourceKey: "manual:x", editedByName: "Jason Ng" };
    } else if (url.pathname === "/api/account/systems") result = [];
    else if (["/api/announcements", "/api/presence", "/api/calendar-reminders", "/api/notices", "/api/account/homepage-shortcuts"].includes(url.pathname)) result = [];
    else if (url.pathname === "/api/account/tms-tasks") result = { state: "hidden" };
    else if (url.pathname === "/api/account/homepage-preferences") result = { tab: "all", systemsView: "detailed", pinnedSystemIds: [] };
    else { res.statusCode = 404; result = { error: "Unknown fixture endpoint " + url.pathname }; }
    res.end(JSON.stringify(result)); return;
  }
  res.setHeader("Content-Type", "text/html");
  // Counts diary requests and records the last write so the harness can check what was sent.
  const probe = `<script>window.diaryRequests=0;const f=window.fetch;window.fetch=async(u,o)=>{const s=String(u);if(s.includes("dev-diaries")){window.diaryRequests++;if(o&&o.method&&o.method!=="GET")window.lastWrite={method:o.method,path:new URL(s,location.href).pathname,body:JSON.parse(o.body||"{}")};}return f(u,o);};</script>`;
  res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body data-scenario="${scenario}"><div id="root"></div>${probe}<script src="/harness.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const scenarios = [["staff", 1440], ["mobile", 390], ["manager", 1440], ["empty", 1440], ["home", 1440], ["home-empty", 1440]];
try {
  for (const [name, width] of scenarios) {
    scenario = name;
    const profile = await mkdtemp(path.join(tmpdir(), "los-dev-diaries-browser-"));
    const args = ["--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--disable-background-networking", "--no-first-run",
      "--no-default-browser-check", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${width},${name === "mobile" ? 2400 : 1100}`,
      `--user-data-dir=${profile}`, "--virtual-time-budget=30000"];
    const page = `http://127.0.0.1:${server.address().port}`;
    try {
      const { stdout, stderr } = await promisify(execFile)(chromium, [...args, "--dump-dom", page], { timeout: 45000, maxBuffer: 5_000_000 });
      assert.equal(stdout.includes('data-result="PASS"'), true, `Browser ${name}: ${stdout.match(/data-result="[^"]*/)?.[0] || stderr || stdout.slice(-2000)}`);
      if (process.env.SCREENSHOT_DIR) {
        await promisify(execFile)(chromium, [...args, `--screenshot=${path.join(process.env.SCREENSHOT_DIR, `dev-diaries-${name}.png`)}`, page], { timeout: 45000 });
      }
      console.log(`Passed Max Dev Diaries browser scenario: ${name}`);
    } finally { await rm(profile, { recursive: true, force: true }); }
  }
} finally { await new Promise(resolve => server.close(resolve)); }

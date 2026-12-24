import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

// Real portal pages, cards, tabs and header; fixture identity provider and HTTP responses.
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const frontend = path.join(workspace, "artifacts/lenog");
const assets = path.join(frontend, "dist/public/assets");
const cssFile = (await readdir(assets)).find(name => name.endsWith(".css"));
assert.ok(cssFile, "Build the frontend before running browser tests.");
const css = await readFile(path.join(assets, cssFile));
const harness = `
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch } from "wouter";
import App from "@/pages/app";
import AllSystems from "@/pages/all-systems";
import { SystemsAdmin } from "@/components/systems-admin";
import { Toaster } from "@/components/ui/toaster";
const scenario = document.body.dataset.scenario;
window.testUser = "alice";
const realFetch = window.fetch;
window.fetch = (url, options = {}) => realFetch(url, {...options, headers: {...options.headers, "x-test-user": window.testUser}});
const root = createRoot(document.getElementById("root"));
let mountId = 0;
async function mount(user = "alice") {
  window.testUser = user;
  root.render(<QueryClientProvider key={++mountId} client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}>
    {scenario === "simple-admin" ? <SystemsAdmin users={[]}/> : <Switch><Route path="/all-systems" component={AllSystems}/><Route component={App}/></Switch>}<Toaster/>
  </QueryClientProvider>);
  await new Promise(resolve=>setTimeout(resolve,30));
}
const wait = async (predicate) => {
  for (let n=0;n<250;n++) { if(predicate()) return; await new Promise(r=>setTimeout(r,20)); }
  throw new Error("Timed out: " + document.body.textContent);
};
const check = (condition, message) => { if(!condition) throw new Error(message); };
const pin = id => document.querySelector('button[aria-label$=": System '+id+'"]');
const tab = value => document.querySelector('[role="tab"][id$="trigger-'+value+'"]');
const selectTab = value => tab(value).dispatchEvent(new MouseEvent("mousedown",{button:0,bubbles:true,cancelable:true}));
const openButtons = () => [...document.querySelectorAll('a[aria-label^="Open System:"]')];
const panel = () => document.querySelector('[role="tabpanel"]:not([hidden])');
const ready = async () => wait(()=>tab("all") && !tab("all").disabled && panel()?.querySelector('button[aria-pressed], h3'));
const saved = async () => { await new Promise(resolve=>setTimeout(resolve,30)); await wait(()=>tab("all") && !tab("all").disabled && document.body.textContent.includes("Preferences saved.")); };
const fail = error => {document.body.dataset.result = "FAIL: " + error.message;};
window.addEventListener("error", event=>fail(event.error || new Error(event.message)));
window.addEventListener("unhandledrejection", event=>fail(event.reason));
mount();
(async()=>{
  if (scenario === "simple-admin") {
    const edit = () => [...document.querySelectorAll("button")].find(button => button.textContent === "Edit");
    await wait(edit); edit().click();
    const dialog = () => document.querySelector('[role="dialog"]');
    await wait(dialog);
    const fileInput = dialog().querySelector('[aria-label="Simple view icon file"]');
    const canvas = document.createElement("canvas");
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const files = new DataTransfer();
    files.items.add(new File([blob], "system.png", { type: "image/png" }));
    fileInput.files = files.files;
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    // The browser decodes the picture in real time while the test clock runs ahead, so wait on real server replies.
    const icon = () => dialog()?.querySelector('img[alt="System 1 icon"]');
    for (let n = 0; n < 100 && !icon(); n++) await realFetch("/real-time-tick");
    check(icon(), "Uploaded icon did not show");
    const nameField = dialog().querySelector('[name="simpleViewName"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(nameField, "Operations");
    nameField.dispatchEvent(new Event("input", { bubbles: true }));
    dialog().querySelector('button[type="submit"]').click();
    await wait(() => dialog()?.getAttribute("data-state") !== "open");
    edit().click();
    await wait(() => dialog()?.getAttribute("data-state") === "open");
    check(dialog().querySelector('[name="simpleViewName"]').value === "Operations", "Simple view name did not save");
    check(dialog().querySelector('img[alt="System 1 icon"]'), "Simple view icon did not save");
    document.body.dataset.result="PASS"; return;
  }
  if(scenario === "load-error") {
    await wait(()=>document.body.textContent.includes("Unable to load your preferences."));
    check(openButtons().length===6,"Preference failure disrupted system links");
    check(pin(1).disabled,"Pin enabled before preferences load");
    [...document.querySelectorAll('button')].find(b=>b.textContent==='Try again').click();
    await ready();
  } else {
    await ready();
  }
  if(scenario.startsWith("directory-")) {
    check(tab("pinned").getAttribute("aria-selected")==="true" && openButtons().length===1, "Homepage pin filter was not loaded");
    const rail = () => document.querySelector('aside nav[aria-label="Portal pages"]');
    const drawer = () => document.querySelector('[role="dialog"] nav[aria-label="Portal pages"]');
    const navigationButton = () => document.querySelector('button[aria-label="More portal pages"]');
    const visibilityButton = () => document.querySelector('button[aria-controls="portal-sidebar"]');
    const mobile = scenario==="directory-mobile";
    const openNavigation = async () => {
      if(!mobile) return rail();
      navigationButton().click();
      await wait(drawer);
      check(getComputedStyle(drawer().closest('[role="dialog"]')).backgroundImage.includes("linear-gradient"),"Mobile drawer did not use the dark sidebar surface");
      return drawer();
    };
    check(!document.querySelector('header nav[aria-label="Portal pages"]'),"Page links remained in the header");
    if(mobile) {
      check(navigationButton().getClientRects().length>0 && rail().getClientRects().length===0,"Mobile portal navigation was not collapsed");
      check(visibilityButton().getClientRects().length===0,"Mobile displayed the desktop sidebar toggle");
    } else {
      const sidebar = rail().closest("aside").getBoundingClientRect();
      const toolbar = document.querySelector("header").getBoundingClientRect();
      const main = () => document.querySelector("main").getBoundingClientRect();
      const expandedWidth = main().width;
      check(sidebar.width>0 && sidebar.right<=main().left,"Page navigation was not to the left of the content");
      check(sidebar.top===toolbar.top && sidebar.right===toolbar.left && toolbar.height===56,"The compact toolbar was not aligned beside the sidebar");
      check(getComputedStyle(document.querySelector(".portal-canvas")).backgroundImage.includes("radial-gradient"),"The portal canvas did not render the dot grid");
      check(navigationButton().getClientRects().length===0,"Desktop displayed the drawer trigger");
      check(getComputedStyle(rail().closest("aside")).backgroundImage.includes("linear-gradient"),"Desktop sidebar did not use the dark surface");
      check(visibilityButton().getAttribute("aria-label")==="Hide sidebar","Desktop sidebar had no hide action");
      visibilityButton().click();
      await wait(() => visibilityButton().getAttribute("aria-expanded")==="false");
      check(rail().getClientRects().length===0 && main().width>expandedWidth,"Hiding the sidebar did not reclaim its space");
      await mount();
      await ready();
      check(visibilityButton().getAttribute("aria-label")==="Show sidebar" && rail().getClientRects().length===0,"Sidebar preference did not survive a fresh mount");
      visibilityButton().click();
      await wait(() => rail().getClientRects().length>0);
      check(main().width===expandedWidth,"Reopening the sidebar did not restore the layout");
    }
    const nav = await openNavigation();
    const directoryTab = nav.querySelector('a[href="/all-systems"]');
    directoryTab.click();
    const section = () => document.querySelector('section[aria-labelledby="systems-heading"]');
    await wait(() => section()?.querySelector("h1")?.textContent==="All Systems" && pin(7));
    await wait(() => !drawer());
    check(rail().querySelector('a[href="/all-systems"]').getAttribute("aria-current")==="page","All Systems link was not active");
    check(openButtons().length===6, "The directory inherited the homepage pinned filter");
    check(pin(4).getAttribute("aria-pressed")==="true","Pin state was not shared");
    section().querySelector('button[aria-controls="system-7-details"]').click();
    await wait(() => section().querySelector('button[aria-controls="system-7-details"][aria-expanded="true"]'));
    check(section().querySelector('[aria-label="Request Access: System 7"]'),"A system without access could not be requested");
    const slider=document.getElementById("simple-systems-view");
    await wait(() => !slider.disabled);
    slider.click();
    await wait(() => section().querySelector("h3") && document.body.textContent.includes("Preferences saved."));
    check(section().querySelectorAll("h3").length===7, "Simple view did not show the full directory");
    const nextNav = await openNavigation();
    check(nextNav.querySelector('a[href="/all-systems"]').getAttribute("aria-current")==="page","Current page was not marked in the navigation");
    nextNav.querySelector('a[href="/app"]').click();
    await ready();
    check(tab("pinned").getAttribute("aria-selected")==="true" && panel().querySelectorAll("h3").length===1,"Returning home lost the saved pin filter or display mode");
    document.body.dataset.result="PASS"; return;
  }
  if (scenario === "simple" || scenario === "simple-refresh") {
    const slider = document.querySelector('[role="switch"]');
    if (scenario === "simple") {
      check(slider.getAttribute("aria-checked") === "false", "Detailed view did not default");
      selectTab("pinned"); await saved();
      selectTab("all"); await saved();
      slider.click(); await saved();
    }
    check(slider.getAttribute("aria-checked") === "true", "Simple view was lost");
    check(panel().querySelector('h3').textContent === "Compact System 1", "Simple view display name missing");
    check(panel().querySelector('img').getAttribute("src") === "/system-icon.png", "Simple view icon missing");
    check(!panel().querySelector('button[aria-expanded]'), "Simple view showed detail controls");
    check(panel().querySelector('[aria-label="Request Access: System 7"]'), "Access request missing in simple view");
    // Simple view tiles are square, two across on a phone, and their buttons fit inside them.
    const tiles = [...panel().querySelectorAll("h3")].map(h3 => h3.closest(".portal-surface"));
    for (const tile of tiles) {
      const box = tile.getBoundingClientRect();
      check(Math.abs(box.width - box.height) <= 1, "Simple view tile is not square: " + box.width + "x" + box.height);
      const button = tile.querySelector("a, button");
      check(button.scrollWidth <= button.clientWidth && button.getBoundingClientRect().right <= box.right, "Simple view button overflows its tile");
    }
    const tileColumns = getComputedStyle(tiles[0].parentElement).gridTemplateColumns.split(" ").length;
    check(innerWidth >= 640 ? tileColumns > 2 : tileColumns === 2, "Unexpected simple view column count: " + tileColumns + " width " + innerWidth);
    check(document.documentElement.scrollWidth <= innerWidth, "Horizontal overflow in simple view");
    if (scenario === "simple") {
      panel().querySelector('button[aria-label="Open System: Compact System 1"]').click();
      await wait(() => window.navigatedTo === "https://system.example.invalid/login");
    } else {
      slider.click(); await saved();
      check(slider.getAttribute("aria-checked") === "false" && openButtons().length === 6, "Detailed view did not return");
      check(panel().querySelector('button[aria-expanded]') && !panel().querySelector('h3'), "Detailed cards did not return");
    }
    document.body.dataset.result="PASS"; return;
  }
  if(scenario === "refresh") {
    check(tab("pinned").getAttribute('aria-selected')==='true',"Tab did not survive a fresh browser load");
    check(openButtons().length===1 && openButtons()[0].getAttribute('href')==='/target/4',"Pins did not survive a fresh browser load");
    document.body.dataset.result="PASS"; return;
  }
  check(document.querySelector('a[href="/admin"]'),"Superadmin Portal link missing");
  check(!document.querySelector('button[aria-label="Switch System"]'),"Switch System was shown in the portal header");
  check(pin(7).disabled,"Unauthorized system pinnable");
  check(!document.querySelector('a[aria-label="Open System: System 7"]'),"Unauthorized system launch exposed");
  for(const link of openButtons()) check(link.getAttribute("href") === "/target/"+link.getAttribute("aria-label").split(" ").at(-1), "System URL changed");
  if(scenario === "save-error") {
    pin(1).click();
    await wait(()=>document.body.textContent.includes("Unable to save your change."));
    await wait(()=>!pin(1).disabled);
    check(pin(1).getAttribute('aria-pressed')==='false',"Failed pin did not roll back");
    pin(1).click(); await saved();
    check(pin(1).getAttribute('aria-pressed')==='true',"Retry did not save");
    document.body.dataset.result="PASS"; return;
  }
  const toggle = () => pin(1).parentElement.querySelector('button[aria-expanded]');
  check(toggle().getAttribute('aria-expanded')==='false',"Card started expanded");
  pin(1).focus(); check(document.activeElement===pin(1),"Pin cannot receive keyboard focus");
  for(let id=1;id<=6;id++) {
    pin(id).click(); await saved();
    check(pin(id).getAttribute('aria-pressed')==='true',"Pin failed for " + id);
  }
  check(toggle().getAttribute('aria-expanded')==='false',"Pin click expanded card");
  toggle().click(); await wait(()=>toggle().getAttribute('aria-expanded')==='true');
  check(document.body.textContent.includes('Details for System 1'),"Details unavailable");
  toggle().click(); await wait(()=>toggle().getAttribute('aria-expanded')==='false');
  selectTab("pinned"); await saved();
  check(openButtons().length===6,"Pinned tab omitted authorized pins");
  await mount("bob"); await ready();
  check(tab("all").getAttribute('aria-selected')==='true',"User tab leaked");
  check(pin(1).getAttribute('aria-pressed')==='false',"User pins leaked");
  selectTab("pinned"); await saved();
  check(document.body.textContent.includes('No pinned systems yet. Visit All Systems to pin your frequently used systems.'),"Empty state missing");
  check(openButtons().length===0,"Empty pinned view has systems");
  [...panel().querySelectorAll('button')].find(b=>b.textContent==='All Systems').click(); await saved();
  await mount("alice"); await ready();
  check(tab("pinned").getAttribute('aria-selected')==='true',"Saved tab did not restore after remount/login");
  check(openButtons().length===6,"Saved pins did not restore");
  // Radix keyboard navigation activates the adjacent tab through focus.
  tab("pinned").focus();
  tab("pinned").dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
  await wait(()=>tab("all").getAttribute('aria-selected')==='true'); await saved();
  for(let id=1;id<=6;id++) { pin(id).click(); await saved(); check(pin(id).getAttribute('aria-pressed')==='false',"Unpin failed"); }
  pin(4).click(); await saved(); pin(2).click(); await saved();
  check(openButtons()[0].getAttribute('href')==='/target/2' && openButtons()[1].getAttribute('href')==='/target/4',"Pinned ordering is unstable");
  selectTab("pinned"); await saved();
  pin(2).click(); await saved(); check(openButtons().length===1,"Unpinned card remained in pinned view");
  pin(4).click(); await saved(); check(openButtons().length===0,"Last unpinned card remained");
  [...panel().querySelectorAll('button')].find(b=>b.textContent==='All Systems').click(); await saved();
  // Check the existing responsive grid with the real built stylesheet.
  const grid = openButtons()[0].closest('div.grid');
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  check(columns === (innerWidth>=1536 ? 3 : innerWidth>=640 ? 2 : 1), 'Unexpected grid column count: '+columns+' width '+innerWidth);
  check(document.documentElement.scrollWidth<=innerWidth,"Horizontal overflow");
  pin(4).click(); await saved(); selectTab("pinned"); await saved();
  document.body.dataset.result="PASS";
})().catch(fail);
`;
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "homepage-fixtures", setup(build) {
    const fixtures = {
      "@clerk/react": 'export const useAuth=()=>({isLoaded:true,isSignedIn:true,userId:window.testUser}); export const useClerk=()=>({signOut:async()=>{}});',
      "@/components/account-menu": 'export const AccountMenu=()=>null;',
      "@/hooks/use-presence-heartbeat": 'export const usePresenceHeartbeat=()=>{};',
      "@/components/online-panel": 'export const OnlinePanel=()=>null;',
      "@/components/announcement-carousel": 'export const AnnouncementCarousel=()=>null;',
      "@/components/request-access-dialog": 'export const RequestAccessDialog=()=>null;',
      "@/lib/navigate": 'export const navigateTo=url=>{window.navigatedTo=url;};',
    };
    build.onResolve({ filter: /^(@clerk\/react|@\/)/ }, async args => {
      if(fixtures[args.path]) return {path:args.path,namespace:"fixture"};
      if(args.path.startsWith("@/")) return build.resolve(path.join(frontend,"src",args.path.slice(2)),{kind:args.kind,resolveDir:frontend});
    });
    build.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:fixtures[args.path],loader:"js"}));
  }}],
});
let scenario = "";
let preferences = {};
let loadCount = 0;
let writeCount = 0;
let navigations = 0;
const managedSystem = {
  id: 1, name: "System 1", description: "", details: "", modules: [], accountIds: [], clientId: "system-1",
  createdAt: "2026-01-01T00:00:00Z", integrationEnabled: false,
  launchUrl: "https://system.example.invalid/login", redirectUris: ["https://system.example.invalid/callback"],
};
const server = createServer(async (req,res) => {
  const url = new URL(req.url,"http://localhost");
  if(url.pathname==='/harness.js') {res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
  if(url.pathname==='/style.css') {res.setHeader('Content-Type','text/css');res.end(css);return;}
  if(url.pathname==='/real-time-tick') {setTimeout(()=>res.end(),50);return;}
  if(url.pathname==='/system-icon.png') {
    res.setHeader('Content-Type','image/png');
    res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9sAAAAASUVORK5CYII=', 'base64'));
    return;
  }
  if(url.pathname.startsWith('/target/')) {navigations++;res.end('Unexpected navigation');return;}
  if(url.pathname.startsWith('/api/')) {
    res.setHeader('Content-Type','application/json');
    const user = req.headers['x-test-user'] || 'alice';
    preferences[user] ??= {tab:'all',systemsView:'detailed',pinnedSystemIds:[]};
    let result;
    if(url.pathname==='/api/me') result={id:user,fullName:user+' Employee',role:'superadmin',email:user+'@example.invalid'};
    else if(url.pathname==='/api/account/systems') result=Array.from({length:7},(_,i)=>({
      id:i+1,name:'System '+(i+1),description:'Description',details:'Details for System '+(i+1),modules:[],hasAccess:i<6,
      ...(i<6?{launchUrl:'/target/'+(i+1)}:{}), ...(i===0?{simpleViewName:"Compact System 1",iconUrl:"/system-icon.png"}:{}),
    }));
    else if(url.pathname==='/api/account/systems/1/launch') result={redirectTo:"https://system.example.invalid/login"};
    else if(url.pathname==='/api/announcements') result=[];
    else if(url.pathname==='/api/admin/systems' && req.method==='GET') result=[managedSystem];
    else if(url.pathname==='/api/account/homepage-preferences' && req.method==='GET') {
      loadCount++;
      if(scenario==='load-error' && loadCount===1) {res.statusCode=503;result={error:'Unavailable'};} else result=preferences[user];
    } else if(req.method==='PUT') {
      let raw='';for await(const chunk of req) raw+=chunk;
      const body=JSON.parse(raw); writeCount++;
      if(scenario==='save-error' && writeCount===1) {res.statusCode=503;result={error:'Unavailable'};}
      else if(url.pathname==='/api/admin/systems/1/icon') {
        if (/^data:image\/(png|webp);base64,/.test(body.image)) {
          managedSystem.iconUrl = "/system-icon.png";
          result = { iconUrl: managedSystem.iconUrl };
        } else {
          res.statusCode = 400;
          result = { error: "Expected icon data" };
        }
      }
      else if(url.pathname==='/api/admin/systems/1') {
        if (body.simpleViewName === "Operations") {
          Object.assign(managedSystem, body);
          result = managedSystem;
        } else {
          res.statusCode = 400;
          result = { error: "Expected the updated simple view name" };
        }
      }
      else {
        if(url.pathname==='/api/account/homepage-preferences') preferences[user].tab=body.tab;
        else if(url.pathname==='/api/account/homepage-preferences/systems-view') preferences[user].systemsView=body.systemsView;
        else {
          const id=Number(url.pathname.split('/').at(-1));
          preferences[user].pinnedSystemIds=preferences[user].pinnedSystemIds.filter(value=>value!==id);
          if(body.pinned) preferences[user].pinnedSystemIds.push(id);
        }
        result={message:'Saved'};
      }
    } else {res.statusCode=404;result={error:'Unknown fixture endpoint '+url.pathname};}
    res.end(JSON.stringify(result));return;
  }
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try {
  for(const [name,width] of [['desktop',1920],['refresh',1920],['mobile',390],['load-error',1920],['save-error',1920],['simple',390],['simple-refresh',1920],['simple-admin',1920],['directory-mobile',390],['directory-desktop',1440]]) {
    scenario=name; if(!name.endsWith("refresh")) preferences={}; loadCount=0; writeCount=0;navigations=0;
    if(name.startsWith("directory-")) preferences.alice={tab:"pinned",systemsView:"detailed",pinnedSystemIds:[4]};
    const profile=await mkdtemp(path.join(tmpdir(),'los-pins-browser-'));
    try {
      const {stdout,stderr}=await promisify(execFile)(process.env.CHROMIUM_PATH||'/repl/tools/bin/chromium',[
        '--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run',
        '--no-default-browser-check','--hide-scrollbars', '--force-device-scale-factor=1', '--window-size='+width+',1000',
        '--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=30000', 'http://127.0.0.1:'+server.address().port,
      ],{timeout:45000,maxBuffer:3_000_000});
      assert.equal(stdout.includes('data-result="PASS"'),true,'Browser '+name+': '+(stdout.match(/data-result="[^"]*/)?.[0] || stderr || stdout.slice(-2000)));
      assert.equal(navigations,0,'Pin or tab triggered navigation');
      console.log('Passed homepage browser scenario: '+name);
    } finally {await rm(profile,{recursive:true,force:true});}
  }
} finally {await new Promise(resolve=>server.close(resolve));}

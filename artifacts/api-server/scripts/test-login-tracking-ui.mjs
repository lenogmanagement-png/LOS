import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../lenog');
const chromium = process.env.CHROMIUM_PATH || process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/repl/tools/bin/chromium';
const harness = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LoginTracker} from '@/components/login-tracker';
import {buildLoginTrend,buildDailyLoginTrend} from '@/lib/login-dashboard';
const scenario=document.body.dataset.scenario;
const wait=async predicate=>{for(let i=0;i<800;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Timed out: '+document.body.textContent);};
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const fail=error=>{document.body.dataset.result='FAIL: '+error.message};
window.addEventListener('error',event=>fail(event.error||new Error(event.message)));
window.addEventListener('unhandledrejection',event=>fail(event.reason));
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><LoginTracker/></QueryClientProvider>);
const tab=name=>[...document.querySelectorAll('[role="tab"]')].find(node=>node.textContent===name).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));
(async()=>{
 if(scenario==='error'){
  await wait(()=>document.body.textContent.includes('Could not load login activity.'));
  tab('Dashboard');
  await wait(()=>document.body.textContent.includes('Could not load the dashboard.'));
  check(document.querySelector('[role="alert"] button').textContent==='Try again','Dashboard retry missing');
 }else if(scenario==='empty'){
  await wait(()=>document.body.textContent.includes('No users match these filters.'));
  tab('Dashboard');
  await wait(()=>document.body.textContent.includes('No accounts to display yet.'));
 }else{
  await wait(()=>document.body.textContent.includes('Alice Active'));
  const response=await fetch('/api/admin/login-tracker').then(r=>r.json());
  const trend=buildLoginTrend(response.users,new Date('2026-10-22T00:00:00Z'));
  check(JSON.stringify(trend)===JSON.stringify([
   {date:'2026-09-30',registered:0,loggedIn:0,never:0},
   {date:'2026-10-01',registered:2,loggedIn:1,never:1},
   {date:'2026-10-02',registered:3,loggedIn:1,never:2},
   {date:'2026-10-03',registered:4,loggedIn:1,never:2},
   {date:'2026-10-05',registered:4,loggedIn:2,never:1},
   {date:'2026-10-22',registered:4,loggedIn:2,never:1},
  ]),'Cumulative daily totals or pre-registration history incorrect');
  check(buildLoginTrend([]).length===0,'Empty trend incorrect');
  const daily=buildDailyLoginTrend(response.dailyLogins,new Date('2026-10-22T00:00:00Z'));
  check(daily[0].systems.length===2 && daily[0].portalOnly===1,'System and portal-only totals lost');
  check(JSON.stringify(daily[1])===JSON.stringify({date:'2026-10-20',count:0,portalOnly:0,systems:[]}),'Daily gaps must be zero in all categories');
  check(daily.at(-1).count===0,'Today without activity must show zero');
  check(buildDailyLoginTrend([],new Date('2026-10-22T00:00:00Z')).every(point=>point.count===0),'Empty daily trend incorrect');
  check(buildLoginTrend([{...response.users[0],createdAt:'2026-10-02T00:30:00+08:00',firstKnownLoginAt:'2026-10-02T02:00:00+08:00'}],new Date('2026-10-22T00:00:00Z'))[1].date==='2026-10-02','Dates must use Malaysia time (UTC+8)');
  const filter=async(label)=>{
   document.querySelector('[aria-label="Login status"]').click();
   await wait(()=>document.querySelector('[role="option"]'));
   [...document.querySelectorAll('[role="option"]')].find(node=>node.textContent===label).click();
   await wait(()=>!document.querySelector('[role="option"]'));
  };
  await filter('Have logged in');
  await wait(()=>document.body.textContent.includes('2 of 4 users'));
  check(document.querySelector('tbody').textContent.includes('Alice Active'),'Active user missing');
  check(!document.querySelector('tbody').textContent.includes('Bob Never'),'Never logged-in user included');
  await filter('Never logged in');
  await wait(()=>document.body.textContent.includes('1 of 4 users'));
  check(document.querySelector('tbody').textContent.includes('Bob Never'),'Never filter missing user');
  check(!document.querySelector('tbody').textContent.includes('Carol Unknown'),'Unknown history misclassified');
  await filter('History unavailable');
  await wait(()=>document.querySelector('tbody').textContent.includes('Carol Unknown'));
  await filter('All login statuses');
  const input=document.querySelector('[aria-label="Search users"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'alice@');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  await wait(()=>document.body.textContent.includes('1 of 4 users'));
  check(document.querySelector('tbody').textContent.includes('5 Oct 2026, 12:00'),'Last login date missing');
  [...document.querySelectorAll('button')].find(node=>node.textContent==='View systems').click();
  await wait(()=>document.body.textContent.includes('Activity for Alice Active.'));
  check(document.querySelector('[role="tab"][data-state="active"]').textContent==='System history','User history did not select history tab');
  await wait(()=>document.body.textContent.includes('System A'));
  tab('Dashboard');
  await wait(()=>document.querySelectorAll('.recharts-line-curve').length===3 && document.querySelectorAll('.recharts-bar').length===3);
  check(document.querySelector('[aria-label="Registered users: 4"]'),'Account total incorrect');
  check([...document.querySelectorAll("[aria-label]")].some(node=>node.getAttribute("aria-label") === "Haven't logged in: 1"),"Never logged-in total incorrect");
  check(document.querySelector('[aria-label="Have logged in: 2"]'),'Login total should count people, not sessions');
  check(document.querySelectorAll('[data-chart]').length===2,'Dashboard must contain both charts');
  const bars=[...document.querySelectorAll('.recharts-bar')];
  check(bars.length===3,'Expected separate bars for two systems and portal only');
  const rects=bars.map(bar=>bar.querySelector('.recharts-bar-rectangle path'));
  check(rects.every(Boolean),'Missing grouped bars');
  const xs=rects.map(rect=>Number(rect.getAttribute('x')));
  check(xs[0]<xs[1] && xs[1]<xs[2],'Bars must be side by side, not stacked');
  check(document.body.textContent.includes('Portal only') && document.body.textContent.includes('System B'),'Grouped legend missing');
  check(document.body.textContent.includes('Total logged in per day'),'Daily chart missing');
  check(document.body.textContent.includes('1 account has unavailable login history'),'Unknown history must remain separate');
  check(!document.querySelector('tbody'),'Dashboard must not show tracker tables');
  tab('User logins');
  await wait(()=>document.querySelector('[aria-label="Search users"]'));
  check(document.querySelector('[aria-label="Search users"]').value==='alice@','Search lost on tab switch');
 }
 document.body.dataset.result='PASS';
})().catch(fail);
`;
const bundle=await build({stdin:{contents:harness,loader:'tsx',resolveDir:frontend},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'aliases',setup(build){
 build.onResolve({filter:/^@\//},args=>build.resolve(path.join(frontend,'src',args.path.slice(2)),{kind:args.kind,resolveDir:frontend}));
}}]});
const person=(id,fullName,status,extra={})=>({id,fullName,email:id+'@example.invalid',role:'user',createdAt:'2026-10-01T00:00:00Z',status,lastSeenAt:null,lastLoginAt:null,firstKnownLoginAt:null,firstRecordedLoginAt:null,onboardedAt:null,loginCount:0,systems:[],...extra});
const users=[
 person('alice','Alice Active','logged_in',{createdAt:'2026-10-02T00:00:00Z',lastLoginAt:'2026-10-05T12:00:00Z',firstKnownLoginAt:'2026-10-05T12:00:00Z',onboardedAt:'2026-10-03T00:00:00Z',loginCount:15}),
 person('bob','Bob Never','never',{onboardedAt:'2026-10-04T00:00:00Z'}),
 person('carol','Carol Unknown','unknown',{createdAt:'2026-10-03T00:00:00Z'}),
 person('dave','Dave Historical','logged_in',{lastLoginAt:'2025-01-01T00:00:00Z',firstKnownLoginAt:'2025-01-01T00:00:00Z'}),
];
let scenario='';let visits=[];
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Content-Type','application/json');
  if(url.pathname==='/api/admin/login-tracker'){
   if(scenario==='error'){res.statusCode=500;res.end('{"error":"Unavailable"}');return;}
   res.end(JSON.stringify({users:scenario==='empty'?[]:users,dailyLogins:scenario==='empty'?[]:[{date:'2026-10-19',count:2,portalOnly:1,systems:[{systemId:'1',systemName:'System A',count:1},{systemId:'2',systemName:'System B',count:1}]},{date:'2026-10-21',count:1,portalOnly:0,systems:[{systemId:'2',systemName:'System B',count:1}]}]}));return;
  }
  if(url.pathname==='/api/admin/system-visits'){
   visits.push(url.searchParams.get('accountId'));
   res.end(JSON.stringify({entries:[{id:1,accountId:'alice',fullName:'Alice Active',email:'alice@example.invalid',systemName:'System A',systemId:'1',signedInAt:'2026-10-05T12:00:00Z'}]}));return;
  }
  res.statusCode=404;res.end('{}');return;
 }
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><style>body{width:1000px} [data-chart]{height:360px;width:100%} [data-state="inactive"][role="tabpanel"]{display:none}</style></head><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 for(const name of ['main','empty','error']){
  scenario=name;visits=[];
  const profile=await mkdtemp(path.join(tmpdir(),'los-tracker-browser-'));
  try{
   const {stdout,stderr}=await promisify(execFile)(chromium,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=24000',`http://127.0.0.1:${server.address().port}`],{timeout:35000,maxBuffer:2_000_000});
   assert.match(stdout,/data-result="PASS"/,`Scenario ${name}: ${stdout||stderr}`);
   if(name==='main')assert.deepEqual(visits,['alice']);
   console.log('Passed login tracker browser scenario: '+name);
  }finally{await rm(profile,{recursive:true,force:true});}
 }
}finally{await new Promise(resolve=>server.close(resolve));}

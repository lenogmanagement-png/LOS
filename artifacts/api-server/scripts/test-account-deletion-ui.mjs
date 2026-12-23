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
import {Switch,Route} from 'wouter';
import Admin from '@/pages/admin';
import {Toaster} from '@/components/ui/toaster';
const scenario=document.body.dataset.scenario;
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><Switch><Route path='/admin'><Admin/></Route><Route><div>Returned home</div></Route></Switch><Toaster/></QueryClientProvider>);
const wait=async predicate=>{for(let i=0;i<200;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Timed out: '+document.body.textContent);};
const fail=error=>{document.body.dataset.result='FAIL: '+error.message};
window.addEventListener('error',event=>fail(event.error||new Error(event.message)));
window.addEventListener('unhandledrejection',event=>fail(event.reason));
const deleteButton=()=>document.querySelector('button[aria-label="Delete victim Full Name"]');
(async()=>{
 if(scenario==='user'||scenario==='sysadmin'){
  await wait(()=>document.body.textContent.includes('Returned home'));
  if(document.querySelector('button[aria-label^="Delete "]'))throw new Error('Unauthorized delete button');
  document.body.dataset.result='PASS';return;
 }
 await wait(deleteButton);
 if(scenario==='activity-log'){
  [...document.querySelectorAll('button')].find(b=>b.textContent==='Activity log').click();
  await wait(()=>document.body.textContent.includes('deleted the account for victim Full Name'));
  if(!document.body.textContent.includes('root Full Name')||!document.body.textContent.includes('victim@example.invalid')||!document.querySelector('time[datetime]'))throw new Error('Incomplete deletion audit display');
  document.body.dataset.result='PASS';return;
 }
 const self=document.querySelector('button[aria-label="Delete root Full Name"]');
 if(!self?.disabled)throw new Error('Self deletion enabled');
 if(!deleteButton().querySelector('svg'))throw new Error('Missing trash icon');
 if(scenario==='self-and-last'){
  if(!document.body.textContent.includes('Change role'))throw new Error('Role control removed');
  document.body.dataset.result='PASS';return;
 }
 deleteButton().click();
 await wait(()=>document.querySelector('[role="dialog"]'));
 const dialog=document.querySelector('[role="dialog"]');
 if(!dialog.textContent.includes('victim Full Name')||!dialog.textContent.includes('victim@example.invalid'))throw new Error('Confirmation identity missing');
 const button=text=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent===text);
 if(scenario==='cancel'){
  button('Cancel').click();await wait(()=>!document.querySelector('[role="dialog"]'));
  if(!deleteButton())throw new Error('Cancel removed user');
  document.body.dataset.result='PASS';return;
 }
 button('Delete user').click();
 if(scenario==='success'){
  await wait(()=>!deleteButton()&&document.body.textContent.includes('victim Full Name deleted'));
  if(document.querySelector('[role="dialog"]'))throw new Error('Dialog still open');
  if(!document.querySelector('button[aria-label="Delete other Full Name"]'))throw new Error('Unrelated account removed');
  if(!document.body.textContent.includes('Change role'))throw new Error('Role controls removed');
 }else{
  await wait(()=>document.body.textContent.includes('Could not delete user'));
  if(!deleteButton()||!document.querySelector('[role="dialog"]'))throw new Error('Failed delete removed account');
 }
 document.body.dataset.result='PASS';
})().catch(fail);
`;
const bundle=await build({stdin:{contents:harness,loader:'tsx',resolveDir:frontend},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'admin-test-fixtures',setup(build){
 build.onResolve({filter:/^@\/components\/top-bar$/},()=>({path:'top-bar',namespace:'fixture'}));
 build.onResolve({filter:/^@\/components\/account-menu$/},()=>({path:'account-menu',namespace:'fixture'}));
 build.onLoad({filter:/account-menu/,namespace:'fixture'},()=>({contents:'export const AccountMenu=()=>null;',loader:'js'}));
 build.onLoad({filter:/top-bar/,namespace:'fixture'},()=>({contents:'export function TopBar({children}){return <header>{children}</header>} export function TopBarIconLink(){return null}',loader:'tsx',resolveDir:frontend}));
 // Keep interactions deterministic under Chromium's virtual clock; production components and API hooks remain real.
 build.onResolve({filter:/^framer-motion$/},()=>({path:'motion',namespace:'fixture'}));
 build.onLoad({filter:/^motion$/,namespace:'fixture'},()=>({contents:`
  import {createElement,forwardRef} from 'react';
  const components={};
  const ignored=new Set(['initial','animate','exit','transition','layout','layoutId','whileHover','whileTap','whileInView','viewport','onAnimationComplete']);
  export const motion=new Proxy({}, {get:(_,tag)=>components[tag]??=forwardRef(({children,...props},ref)=>createElement(tag,Object.fromEntries([...Object.entries(props).filter(([key])=>!ignored.has(key)),['ref',ref]]),children))});
  export function AnimatePresence({children}){return children;}
 `,loader:'js',resolveDir:frontend}));
 build.onResolve({filter:/^@\//},args=>build.resolve(path.join(frontend,'src',args.path.slice(2)),{kind:args.kind,resolveDir:frontend}));
}}]});
let scenario='';let deletions=0;let removed=false;let usersRequests=0;
const person=(id,role)=>({id,fullName:`${id} Full Name`,email:`${id}@example.invalid`,role,createdAt:new Date().toISOString()});
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/api/me'){res.end(JSON.stringify(person('root',['user','sysadmin'].includes(scenario)?scenario:'superadmin')));return;}
  if(url.pathname==='/api/users/victim'&&req.method==='DELETE'){
   deletions++;
   if(scenario==='denied'||scenario==='server-error'){res.statusCode=scenario==='denied'?403:500;res.end(JSON.stringify({error:'Deletion could not be completed.'}));return;}
   removed=true;res.end(JSON.stringify({message:'Portal access disabled; historical records preserved.'}));return;
  }
  if(url.pathname==='/api/admin/audit-log'){res.end(JSON.stringify({entries:[{id:1,createdAt:new Date().toISOString(),actorId:'root',actorName:'root Full Name',actorEmail:'root@example.invalid',action:'user.deleted',targetType:'user',targetId:'victim',targetLabel:'victim Full Name',details:{email:'victim@example.invalid'}}]}));return;}
  if(url.pathname==='/api/users'){
   usersRequests++;
   res.end(JSON.stringify([person('root','superadmin'),...(scenario==='self-and-last'?[]:[person('other','superadmin')]),...(!removed?[person('victim','user')]:[])]));return;
  }
  res.end('[]');return;
 }
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 for(const name of ['user','sysadmin','self-and-last','cancel','success','denied','server-error','activity-log']){
  scenario=name;deletions=0;removed=false;usersRequests=0;
  const profile=await mkdtemp(path.join(tmpdir(),'los-delete-browser-'));
  try{
   const {stdout,stderr}=await promisify(execFile)(chromium,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=7000',`http://127.0.0.1:${server.address().port}/admin`],{timeout:30000,maxBuffer:2_000_000});
   assert.match(stdout,/data-result="PASS"/,`Scenario ${name}: ${stdout||stderr}`);
   assert.equal(deletions,['success','denied','server-error'].includes(name)?1:0);
   if(['user','sysadmin'].includes(name))assert.equal(usersRequests,0);
   console.log('Passed deletion browser scenario: '+name);
  }finally{await rm(profile,{recursive:true,force:true});}
 }
}finally{await new Promise(resolve=>server.close(resolve));}

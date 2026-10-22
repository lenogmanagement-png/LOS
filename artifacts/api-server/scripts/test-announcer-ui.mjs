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
import Home from '@/pages/app';
import Manage from '@/pages/manage-announcements';
import {Toaster} from '@/components/ui/toaster';
const scenario=document.body.dataset.scenario;
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><Switch><Route path='/admin'><Admin/></Route><Route path='/app'><Home/></Route><Route path='/manage/announcements'><Manage/></Route><Route><div>Returned home</div></Route></Switch><Toaster/></QueryClientProvider>);
const wait=async predicate=>{for(let i=0;i<1100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Timed out: '+document.body.textContent);};
const fail=error=>{document.body.dataset.result='FAIL: '+error.message};
window.addEventListener('error',event=>fail(event.error||new Error(event.message)));
window.addEventListener('unhandledrejection',event=>fail(event.reason));
(async()=>{
 if(scenario==='admin-denied'){
  await wait(()=>location.pathname==='/app' && document.body.textContent.includes("What's new"));
  if(document.querySelector('button[aria-label^="Delete "]'))throw new Error('Administrative controls exposed');
 }else if(['grant','revoke','grant-cancel','grant-denied','multiple-roles','empty-roles','last-admin'].includes(scenario)){
  await wait(()=>document.querySelector('button[aria-label="Delete victim Full Name"]'));
  const row=()=>document.querySelector('button[aria-label="Delete victim Full Name"]').closest('tr');
  const badges=()=>row().querySelector('[aria-label="Roles for victim Full Name"]');
  if(document.body.textContent.includes('Additional permissions'))throw new Error('Additional permissions column still visible');
  const target=scenario==='last-admin'?'root':'victim';
  const open=()=>document.querySelector('button[aria-label="Change roles for '+target+' Full Name"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  const item=name=>[...document.querySelectorAll('[role="menuitemcheckbox"]')].find(node=>node.textContent.startsWith(name));
  open();await wait(()=>item('Announcer'));
  if(scenario==='last-admin'){
   if(!item('Superadmin').hasAttribute('data-disabled'))throw new Error('Last Superadmin can be unchecked');
   document.body.dataset.result='PASS';return;
  }
  if(scenario==='empty-roles'){
   item('User').click();
   await wait(()=>document.body.textContent.includes('Select at least one role.'));
   if(![...document.querySelectorAll('button')].find(node=>node.textContent==='Apply roles').disabled)throw new Error('Empty role selection can be saved');
   document.body.dataset.result='PASS';return;
  }
  if(scenario==='multiple-roles')item('System Admin').click();
  item('Announcer').click();
  if(!document.querySelector('[role="menu"]'))throw new Error('Dropdown closed before multiple selections');
  [...document.querySelectorAll('button')].find(node=>node.textContent==='Apply roles').click();
  await wait(()=>document.querySelector('[role="dialog"]'));
  if(!document.querySelector('[role="dialog"]').textContent.includes('Connected-system access stays the same'))throw new Error('Missing permission-preservation explanation');
  if(scenario==='grant-cancel'){
   [...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent==='Cancel').click();
   await wait(()=>!document.querySelector('[role="dialog"]'));
   if(badges().textContent.includes('Announcer'))throw new Error('Cancelled permission was applied');
   open();await wait(()=>item('Announcer'));
   if(item('Announcer').getAttribute('aria-checked')!=='false')throw new Error('Cancelled selection retained');
   document.body.dataset.result='PASS';return;
  }
  [...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent==='Confirm').click();
  if(scenario==='grant-denied'){
   await wait(()=>document.body.textContent.includes('Could not change roles'));
   if(badges().textContent.includes('Announcer'))throw new Error('Failed permission was applied');
   if(badges().textContent.trim()!=='User')throw new Error('Failed permission changed roles');
   document.body.dataset.result='PASS';return;
  }
  await wait(()=>document.body.textContent.includes('Permissions updated for victim Full Name'));
  await wait(()=>badges().textContent.includes('Announcer')===['grant','multiple-roles'].includes(scenario));
  if(!badges().textContent.includes('User'))throw new Error('Selected User role missing');
  if(scenario==='multiple-roles'&&!badges().textContent.includes('System Admin'))throw new Error('Multiple selected roles were not saved');
 }else if(scenario.startsWith('manage-')){
  await wait(()=>document.body.textContent.includes(scenario==='manage-user'?"You can't manage announcements":"New announcement"));
  if(scenario==='manage-revoked')await wait(()=>document.body.textContent.includes("You can't manage announcements"));
 }else{
  await wait(()=>document.body.textContent.includes('Initial announcement'));
  const manageLink=()=>document.querySelector('a[href="/manage/announcements"]');
  if(!!manageLink()!==(['home-announcer','home-superadmin','home-revoked'].includes(scenario)))throw new Error('Incorrect Manage announcements visibility');
  if(scenario==='home-announcer'&&document.querySelector('a[href="/admin"]'))throw new Error('Announcer received admin link');
  if(scenario==='home-details'){
   document.querySelector('button[aria-label="Read announcement: Initial announcement"]').click();
   await wait(()=>document.querySelector('[role="dialog"]'));
   if(!document.querySelector('[role="dialog"]').textContent.includes('Full original content'))throw new Error('Full announcement content missing');
   document.querySelector('[role="dialog"] button').click();
   await wait(()=>!document.querySelector('[role="dialog"]'));
   await wait(()=>document.body.textContent.includes('Updated announcement'));
  }else{
   await wait(()=>document.body.textContent.includes('Updated announcement'));
   if(scenario==='home-granted')await wait(manageLink);
   if(scenario==='home-revoked')await wait(()=>!manageLink());
  }
 }
 document.body.dataset.result='PASS';
})().catch(fail);
`;
const bundle=await build({stdin:{contents:harness,loader:'tsx',resolveDir:frontend},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'admin-test-fixtures',setup(build){
 build.onResolve({filter:/^@\/components\/top-bar$/},()=>({path:'top-bar',namespace:'fixture'}));
 build.onLoad({filter:/top-bar/,namespace:'fixture'},()=>({contents:'export function TopBar({children}){return <header>{children}</header>} export function TopBarIconLink(){return null} export function TopBarLink({href,children}){return <a href={href}>{children}</a>}',loader:'tsx',resolveDir:frontend}));
 build.onResolve({filter:/^@clerk\/react$/},()=>({path:'clerk',namespace:'fixture'}));
 build.onLoad({filter:/^clerk$/,namespace:'fixture'},()=>({contents:'export const useAuth=()=>({isLoaded:true,isSignedIn:true}); export const useClerk=()=>({signOut:async()=>{}});',loader:'js'}));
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
let profileRequests=0;let scenario='';let changes=[];let announcer=false;let selectedRoles=null;let announcementRequests=0;let usersRequests=0;let managedRequests=0;
const person=(id,role,extra={})=>({id,fullName:`${id} Full Name`,email:`${id}@example.invalid`,role,announcer:false,createdAt:new Date().toISOString(),...extra});
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/api/me'){
   profileRequests++;
   const role=['grant','revoke','grant-cancel','grant-denied','multiple-roles','empty-roles','last-admin','home-superadmin'].includes(scenario)?'superadmin':'user';
   res.end(JSON.stringify(person('root',role,{announcer:['admin-denied','home-announcer','manage-announcer'].includes(scenario)||(scenario==='home-granted'&&profileRequests>1)||(['home-revoked','manage-revoked'].includes(scenario)&&profileRequests===1)})));return;
  }
  if(url.pathname==='/api/users/victim/role'&&req.method==='PUT'){
   let body='';for await(const chunk of req)body+=chunk;const data=JSON.parse(body);changes.push(data);
   if(scenario==='grant-denied'){res.statusCode=403;res.end(JSON.stringify({error:'Superadmin access required.'}));return;}
   selectedRoles=data.roles;announcer=selectedRoles.includes('announcer');
   res.end(JSON.stringify(person('victim',selectedRoles.includes('superadmin')?'superadmin':selectedRoles.includes('sysadmin')?'sysadmin':'user',{announcer,roles:selectedRoles})));return;
  }
  if(url.pathname==='/api/users'){usersRequests++;res.end(JSON.stringify([person('root','superadmin'),person('victim',selectedRoles?.includes('sysadmin')?'sysadmin':'user',{announcer,roles:selectedRoles})]));return;}
  if(url.pathname==='/api/announcements'){
   announcementRequests++;
   res.end(JSON.stringify([{id:1,title:announcementRequests===1?'Initial announcement':'Updated announcement',summary:'Description',body:announcementRequests===1?'Full original content':'Full updated content',authorName:'Announcer',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}]));return;
  }
  if(url.pathname==='/api/manage/announcements'){managedRequests++;res.end('[]');return;}
  res.end('[]');return;
 }
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 for(const name of ['grant','revoke','grant-cancel','grant-denied','multiple-roles','empty-roles','last-admin','admin-denied','manage-user','manage-announcer','manage-revoked','home-user','home-announcer','home-superadmin','home-granted','home-revoked','home-details']){
  scenario=name;profileRequests=0;changes=[];selectedRoles=null;announcer=name==='revoke';announcementRequests=0;usersRequests=0;managedRequests=0;
  const profile=await mkdtemp(path.join(tmpdir(),'los-announcer-browser-'));
  try{
   const route=name.startsWith('home-')?'/app':name.startsWith('manage-')?'/manage/announcements':'/admin';
   const {stdout,stderr}=await promisify(execFile)(chromium,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=38000',`http://127.0.0.1:${server.address().port}${route}`],{timeout:45000,maxBuffer:2_000_000});
   assert.match(stdout,/data-result="PASS"/,`Scenario ${name}: ${stdout||stderr}`);
   assert.deepEqual(changes,['grant','grant-denied'].includes(name)?[{roles:['user','announcer']}]:name==='revoke'?[{roles:['user']}]:name==='multiple-roles'?[{roles:['user','sysadmin','announcer']}]:[]);
   if(name==='admin-denied')assert.equal(usersRequests,0);
   if(name==='manage-user')assert.equal(managedRequests,0);
   if(name==='manage-announcer')assert.ok(managedRequests>0);
   if(name.startsWith('home-'))assert.ok(announcementRequests>=2);
   console.log('Passed Announcer browser scenario: '+name);
  }finally{await rm(profile,{recursive:true,force:true});}
 }
}finally{await new Promise(resolve=>server.close(resolve));}

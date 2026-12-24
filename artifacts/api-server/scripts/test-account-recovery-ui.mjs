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
import Login from '@/pages/login';
import {Toaster} from '@/components/ui/toaster';
const scenario=document.body.dataset.scenario;
const client=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Switch><Route path='/admin'><Admin/></Route><Route path='/app'><div>Portal destination</div></Route><Route><Login/></Route></Switch><Toaster/></QueryClientProvider>);
const wait=async predicate=>{for(let i=0;i<250;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Timed out: '+document.body.textContent);};
const fail=error=>{document.body.dataset.result='FAIL: '+error.message};
window.addEventListener('error',event=>fail(event.error||new Error(event.message)));
window.addEventListener('unhandledrejection',event=>fail(event.reason));
const input=(name,value)=>{const node=document.querySelector('input[name="'+name+'"]');if(!node)throw new Error('Missing field '+name);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}));};
const submit=()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
const dialogButton=text=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent===text);
(async()=>{
 if(scenario.startsWith('employee')){
  await wait(()=>document.querySelector('input[name="email"]'));
  input('email','victim@example.invalid');input('password','temporary-example-password');submit();
  if(scenario==='employee-normal'){
   await wait(()=>document.body.textContent.includes('Portal destination'));
   if(window.ticketCalls!==1)throw new Error('Normal sign-in regressed');
  }else{
   await wait(()=>document.body.textContent.includes('Choose your new password'));
   if(window.ticketCalls)throw new Error('Temporary password granted a normal session');
   input('newPassword','new-strong-password');input('confirmPassword','mismatched-password');submit();
   await wait(()=>document.body.textContent.includes("Passwords don't match"));
   input('confirmPassword','new-strong-password');submit();
   if(scenario==='employee-expired'){
    await wait(()=>document.body.textContent.includes('Password reset failed'));
    if(!document.body.textContent.includes('Choose your new password'))throw new Error('Expired challenge gained access');
   }else{
    await wait(()=>document.body.textContent.includes('Password changed')&&document.querySelector('input[name="email"]'));
    if(window.ticketCalls)throw new Error('Reset completion bypassed normal sign-in');
   }
  }
  document.body.dataset.result='PASS';return;
 }
 if(scenario==='user'||scenario==='sysadmin'){
  await wait(()=>document.body.textContent.includes('Portal destination'));
  if(document.querySelector('button[aria-label^="Reset password for"]')||document.querySelector('button[aria-label^="Reactivate "]'))throw new Error('Unauthorized recovery controls');
  document.body.dataset.result='PASS';return;
 }
 await wait(()=>document.querySelector('button[aria-label="Reset password for victim Full Name"]'));
 if(scenario==='create-deleted'){
  input('email','deleted@example.invalid');input('fullName','Replacement Name');input('password','new-long-password');submit();
  await wait(()=>document.querySelector('[role="dialog"]'));
  if(!document.body.textContent.includes('Reactivate original account?')||!document.body.textContent.includes('deleted@example.invalid'))throw new Error('Missing explicit reactivation offer');
  dialogButton('Cancel').click();document.body.dataset.result='PASS';return;
 }
 const reactivate=scenario==='reactivate';
 if(reactivate){await wait(()=>document.querySelector('button[aria-label="Reactivate deleted Full Name"]'));document.querySelector('button[aria-label="Reactivate deleted Full Name"]').click();}
 else document.querySelector('button[aria-label="Reset password for victim Full Name"]').click();
 await wait(()=>document.querySelector('[role="dialog"]'));
 if(!document.querySelector('[role="dialog"]').textContent.includes(reactivate?'deleted@example.invalid':'victim@example.invalid'))throw new Error('Missing target identity');
 const action=()=>dialogButton(reactivate?'Reactivate account':'Generate temporary password');
 if(!action()?.disabled)throw new Error('Identity verification not required');
 if(scenario==='cancel'){dialogButton('Cancel').click();await wait(()=>!document.querySelector('[role="dialog"]'));document.body.dataset.result='PASS';return;}
 document.getElementById('verify-recovery-identity').click();await wait(()=>!action().disabled);action().click();
 if(scenario==='reset-denied'){
  await wait(()=>document.body.textContent.includes('Account recovery failed'));if(document.getElementById('temporary-password'))throw new Error('Secret shown after denial');
 }else{
  await wait(()=>document.getElementById('temporary-password'));
  if(!document.querySelector('[role="dialog"]').textContent.includes('shown once'))throw new Error('Missing single-use warning');
  if(client.getMutationCache().getAll().some(m=>JSON.stringify(m.state.data||'').includes('temporaryPassword')))throw new Error('Recovery secret cached');
  dialogButton('Done').click();await wait(()=>!document.getElementById('temporary-password'));
  if(reactivate){await wait(()=>!document.querySelector('button[aria-label="Reactivate deleted Full Name"]'));if(!document.querySelector('button[aria-label="Reset password for deleted Full Name"]'))throw new Error('Restored user missing');}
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
 build.onResolve({filter:/^@clerk\/react$/},()=>({path:'clerk',namespace:'fixture'}));
 build.onLoad({filter:/^clerk$/,namespace:'fixture'},()=>({contents:`
  const signIn={status:'complete',ticket:async()=>{window.ticketCalls=(window.ticketCalls||0)+1;return {};},finalize:async({navigate})=>{navigate();return {};}};
  export function useSignIn(){return {signIn,fetchStatus:'idle'}};
  export function useUser(){return {isSignedIn:false}};
 `,loader:'js',resolveDir:frontend}));
 build.onResolve({filter:/^@\//},args=>build.resolve(path.join(frontend,'src',args.path.slice(2)),{kind:args.kind,resolveDir:frontend}));
}}]});

let scenario='';let recoveryCalls=0;let completed=0;let restored=false;let usersRequests=0;let created=0;
const person=(id,role='user')=>({id,fullName:`${id} Full Name`,email:`${id}@example.invalid`,role,createdAt:new Date().toISOString()});
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/api/me'){res.end(JSON.stringify(person('root',['user','sysadmin'].includes(scenario)?scenario:'superadmin')));return;}
  if(url.pathname==='/api/admin/deleted-users'){res.end(JSON.stringify(restored?[]:[{...person('deleted','sysadmin'),deletedAt:new Date().toISOString()}]));return;}
  if(url.pathname==='/api/users'&&req.method==='POST'){created++;res.statusCode=409;res.end(JSON.stringify({error:'Reactivate original account',code:'account_deleted',account:person('deleted','sysadmin')}));return;}
  if(url.pathname==='/api/users'){usersRequests++;res.end(JSON.stringify([person('root','superadmin'),person('victim'),...(restored?[person('deleted','sysadmin')]:[])]));return;}
  if(url.pathname.endsWith('/reset-password')||url.pathname.endsWith('/reactivate')){
   recoveryCalls++;
   if(scenario==='reset-denied'){res.statusCode=403;res.end(JSON.stringify({error:'Superadmin access required.'}));return;}
   if(url.pathname.endsWith('/reactivate'))restored=true;
   res.end(JSON.stringify({message:'Existing sessions invalidated. A new password is required.',temporaryPassword:'example-temporary-password-only',expiresAt:new Date(Date.now()+30*60_000).toISOString()}));return;
  }
  if(url.pathname==='/api/auth/password-sign-in'){
   res.end(JSON.stringify(scenario==='employee-normal'?{ticket:'fixture-ticket'}:{passwordResetRequired:true,resetToken:'x'.repeat(43),expiresAt:new Date(Date.now()+5*60_000).toISOString()}));return;
  }
  if(url.pathname==='/api/auth/complete-password-reset'){
   completed++;
   if(scenario==='employee-expired')res.statusCode=400;
   res.end(JSON.stringify(scenario==='employee-expired'?{error:'Challenge expired. Ask your superadmin for a new reset.'}:{message:'Sign in with your new password.'}));return;
  }
  res.end('[]');return;
 }
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 for(const name of ['user','sysadmin','cancel','reset','reactivate','reset-denied','create-deleted','employee-reset','employee-expired','employee-normal']){
  scenario=name;recoveryCalls=0;completed=0;restored=false;usersRequests=0;created=0;
  const profile=await mkdtemp(path.join(tmpdir(),'los-recovery-browser-'));
  try{
   const {stdout,stderr}=await promisify(execFile)(chromium,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=8000',`http://127.0.0.1:${server.address().port}${name.startsWith('employee')?'/':'/admin'}`],{timeout:30000,maxBuffer:2_000_000});
   assert.match(stdout,/data-result="PASS"/,`Scenario ${name}: ${stdout||stderr}`);
   assert.equal(recoveryCalls,['reset','reactivate','reset-denied'].includes(name)?1:0);
   assert.equal(completed,['employee-reset','employee-expired'].includes(name)?1:0);
   assert.equal(created,name==='create-deleted'?1:0);
   if(['user','sysadmin'].includes(name))assert.equal(usersRequests,0);
   console.log('Passed recovery browser scenario: '+name);
  }finally{await rm(profile,{recursive:true,force:true});}
 }
}finally{await new Promise(resolve=>server.close(resolve));}

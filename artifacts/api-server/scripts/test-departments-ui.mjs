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
const wait=async predicate=>{for(let i=0;i<400;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Timed out: '+document.body.textContent);};
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const fail=error=>{document.body.dataset.result='FAIL: '+error.message};
window.addEventListener('error',event=>fail(event.error||new Error(event.message)));
window.addEventListener('unhandledrejection',event=>fail(event.reason));
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><Switch><Route path='/admin'><Admin/></Route><Route><div>Returned home</div></Route></Switch><Toaster/></QueryClientProvider>);
const click=text=>{const button=[...document.querySelectorAll('button')].find(node=>node.textContent===text);check(button,'Missing button: '+text);button.click();};
const input=(selector,value)=>{const node=document.querySelector(selector);check(node,'Missing input: '+selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}));};
const select=async(label,text)=>{
 document.querySelector('[aria-label="'+label+'"]').click();
 await wait(()=>document.querySelector('[role="option"]'));
 [...document.querySelectorAll('[role="option"]')].find(node=>node.textContent===text).click();
 await wait(()=>!document.querySelector('[role="option"]'));
};
(async()=>{
 if(scenario==='user'){
  await wait(()=>document.body.textContent.includes('Returned home'));
  check(!document.querySelector('[aria-label="Department"]'),'Unauthorized department editor');
 }else{
  await wait(()=>document.querySelector('[aria-label="Department for staff Full Name"]'));
  if(scenario==='list-error'){
   await wait(()=>document.body.textContent.includes('Could not load departments.'));
   check(document.querySelector('[aria-label="Department for staff Full Name"]').disabled,'Unavailable department choices must be disabled');
   click('Try again');
   await wait(()=>!document.querySelector('[aria-label="Department for staff Full Name"]').disabled);
  }else{
   await wait(()=>!document.querySelector('[aria-label="Department for staff Full Name"]').disabled);
   check([...document.querySelectorAll('th')].some(node=>node.textContent==='Department'),'Department column missing');
   await select('Department for staff Full Name','Finance');
   if(scenario==='assignment-error'){
    await wait(()=>document.body.textContent.includes('Could not update department'));
    check(document.querySelector('[aria-label="Department for staff Full Name"]').textContent.includes('Not assigned'),'Failed assignment changed saved value');
   }else{
    await wait(()=>document.querySelector('[aria-label="Department for staff Full Name"]').textContent.includes('Finance'));
    click('Departments');
    await wait(()=>document.querySelector('#department-name'));
    input('#department-name','Operations');click('Add department');
    await wait(()=>document.querySelector('[aria-label="Edit Operations"]'));
    document.querySelector('[aria-label="Edit Operations"]').click();
    input('#department-name','Operations and Admin');click('Save department');
    await wait(()=>document.querySelector('[aria-label="Edit Operations and Admin"]'));
    click('Users');
    await wait(()=>document.querySelector('[aria-label="Department for staff Full Name"]'));
    await select('Department for staff Full Name','Operations and Admin');
    await wait(()=>document.querySelector('[aria-label="Department for staff Full Name"]').textContent.includes('Operations and Admin'));
    input('input[name="email"]','new@example.invalid');input('input[name="fullName"]','New Staff');input('input[name="password"]','valid-long-password');
    await select('Department','Finance');click('Create');
    await wait(()=>document.querySelector('[aria-label="Department for New Staff"]'));
    check(document.querySelector('[aria-label="Department for New Staff"]').textContent.includes('Finance'),'Created user department missing');
    await select('Department for staff Full Name','Not assigned');
    await wait(()=>document.querySelector('[aria-label="Department for staff Full Name"]').textContent.includes('Not assigned'));
    click('Departments');await wait(()=>document.querySelector('[aria-label="Remove Operations and Admin"]'));
    document.querySelector('[aria-label="Remove Operations and Admin"]').click();
    await wait(()=>document.querySelector('[role="dialog"]'));click('Remove department');
    await wait(()=>!document.querySelector('[aria-label="Remove Operations and Admin"]'));
    check(document.querySelector('[aria-label="Edit Finance"]'),'Removing department removed unrelated choice');
   }
  }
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
let scenario='';let departments=[];let users=[];let writes=[];let departmentRequests=0;
const person=(id,role)=>({id,fullName:id+' Full Name',email:id+'@example.invalid',role,departmentId:null});
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Content-Type','application/json');
  const respond=(value,status=200)=>{res.statusCode=status;res.end(JSON.stringify(value));};
  let data={};if(['POST','PUT'].includes(req.method)){let body='';for await(const part of req)body+=part;data=JSON.parse(body||'{}');}
  if(url.pathname==='/api/me')return respond(person('root',scenario==='user'?'user':'superadmin'));
  if(url.pathname==='/api/users' && req.method==='GET')return respond(users);
  if(url.pathname==='/api/users' && req.method==='POST'){writes.push({path:url.pathname,data});const user={...person('new','user'),...data,id:'new'};users.push(user);return respond(user);}
  if(url.pathname==='/api/admin/departments'){
   if(req.method==='GET'){departmentRequests++;if(scenario==='list-error'&&departmentRequests===1)return respond({error:'Unavailable'},500);return respond(departments);}
   writes.push({path:url.pathname,data});const department={id:2,name:data.name};departments.push(department);return respond(department);
  }
  if(url.pathname.startsWith('/api/admin/departments/')){
   const id=Number(url.pathname.split('/').at(-1));writes.push({path:url.pathname,data});
   if(req.method==='DELETE'){departments=departments.filter(item=>item.id!==id);return respond({message:'Department removed.'});}
   const department=departments.find(item=>item.id===id);department.name=data.name;return respond(department);
  }
  if(url.pathname==='/api/users/staff/department'){
   writes.push({path:url.pathname,data});if(scenario==='assignment-error')return respond({error:'Not allowed'},403);
   const user=users.find(user=>user.id==='staff');user.departmentId=data.departmentId;return respond(user);
  }
  return respond([]);
 }
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 for(const name of ['main','assignment-error','list-error','user']){
  scenario=name;departments=[{id:1,name:'Finance'}];users=[person('root','superadmin'),person('staff','user')];writes=[];departmentRequests=0;
  const profile=await mkdtemp(path.join(tmpdir(),'los-departments-browser-'));
  try{
   const {stdout,stderr}=await promisify(execFile)(chromium,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=20000',`http://127.0.0.1:${server.address().port}/admin`],{timeout:35000,maxBuffer:2_000_000});
   assert.match(stdout,/data-result="PASS"/,`Scenario ${name}: ${stdout||stderr}`);
   if(name==='main')assert.equal(writes.find(entry=>entry.path==='/api/users').data.departmentId,1);
   if(name==='user'){assert.equal(writes.length,0);assert.equal(departmentRequests,0);}
   console.log('Passed departments browser scenario: '+name);
  }finally{await rm(profile,{recursive:true,force:true});}
 }
}finally{await new Promise(resolve=>server.close(resolve));}

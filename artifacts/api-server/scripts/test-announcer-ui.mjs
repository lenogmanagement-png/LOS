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
import GeneralInfo from '@/pages/general-info';
import CalendarPage from '@/pages/calendar';
import MessagePage from '@/pages/message';
import {Toaster} from '@/components/ui/toaster';
const scenario=document.body.dataset.scenario;
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><Switch><Route path='/admin'><Admin/></Route><Route path='/app'><Home/></Route><Route path='/calendar'><CalendarPage/></Route><Route path='/message'><MessagePage/></Route><Route path='/general-info'><GeneralInfo/></Route><Route path='/manage/announcements'><Manage/></Route><Route><div>Returned home</div></Route></Switch><Toaster/></QueryClientProvider>);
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
  if(!item('General Info Admin'))throw new Error('General Info Admin role is missing from assignment');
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
 }else if(scenario.startsWith('home-message-')){
  const mainGroup=()=>document.querySelector('nav[aria-label="Portal pages"] [aria-label="Main"]');
  const log=()=>document.querySelector('[role="log"]');
  await wait(mainGroup);
  const labels=[...mainGroup().querySelectorAll('a')].map(link=>link.textContent.trim());
  if(labels.join(',')!=='Main Page,All Systems,Calendar,Message')throw new Error('Main sidebar links are out of order');
  mainGroup().querySelector('a[href="/calendar"]').click();
  await wait(()=>document.querySelector('main h1')?.textContent==='Calendar'&&document.querySelector('main').textContent.includes('Annual leave'));
  if(document.querySelector('[role="dialog"]'))throw new Error('Calendar page opened in a modal');
  mainGroup().querySelector('a[href="/message"]').click();
  await wait(()=>log()?.textContent.includes('Welcome to the shared chat'));
  const dateMarkers=()=>[...log().querySelectorAll('time[datetime]:not([datetime*="T"])')];
  if(dateMarkers().length!==1)throw new Error('Messages from the same day had multiple date markers');
  const kimIcon=log().querySelector('button[aria-label="Sender: Kim Staff"]');
  if(!kimIcon||kimIcon.textContent.trim()!=='KS'||log().textContent.includes('Kim Staff'))throw new Error('Expected an initials icon in place of a visible sender name');
  if(kimIcon.closest('li').classList.contains('flex-row-reverse'))throw new Error('Received message was aligned right');
  kimIcon.click();
  const senderPopover=()=>[...document.querySelectorAll('[role="dialog"]')].find(node=>node.textContent==='Kim Staff');
  await wait(senderPopover);
  kimIcon.click();
  await wait(()=>!senderPopover());
  const field=document.querySelector('main textarea');
  if(document.querySelectorAll('main textarea').length!==1)throw new Error('Expected one chat composer');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'Hello from the portal');
  field.dispatchEvent(new Event('input',{bubbles:true}));
  await wait(()=>!field.form.querySelector('button[type=submit]').disabled);
  field.form.requestSubmit();
  await wait(()=>log().textContent.includes('Hello from the portal')&&!field.value);
  const myIcon=log().querySelector('button[aria-label="Sender: root Full Name"]');
  const sentMessage=myIcon?.closest('li');
  if(!sentMessage?.classList.contains('flex-row-reverse'))throw new Error('Sent message was not aligned right');
  const time=sentMessage.querySelector('p').nextElementSibling;
  if(time?.tagName!=='TIME'||!time.classList.contains('text-[10px]')||
    time.textContent.trim()!==new Intl.DateTimeFormat(undefined,{timeStyle:'short'}).format(new Date(time.dateTime)))throw new Error('Expected a small time below the message body');
  if(dateMarkers().length!==2||dateMarkers()[0].dateTime===dateMarkers()[1].dateTime)throw new Error('A message on a new day did not add one date marker');
  const remove=()=>log().querySelector('button[aria-label="Remove message from Kim Staff"]');
  if(scenario==='home-message-reader'){
   if(remove())throw new Error('Regular users received moderation controls');
  }else{
   remove().click();
   const dialog=()=>document.querySelector('[role="alertdialog"]');
   await wait(dialog);
   [...dialog().querySelectorAll('button')].find(node=>node.textContent==='Remove message').click();
   await wait(()=>!dialog()&&!log().textContent.includes('Welcome to the shared chat'));
  }
 }else if(scenario.startsWith('home-general-info-')){
  const portalPages=()=>document.querySelector('nav[aria-label="Portal pages"]');
  const infoTab=()=>portalPages()?.querySelector('a[href="/general-info"]');
  const dialog=()=>document.querySelector('[role="dialog"]');
  const button=text=>[...dialog().querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  await wait(infoTab);
  infoTab().click();
  await wait(()=>infoTab()?.getAttribute('aria-current')==='page');
  const box=()=>document.querySelector('main button[aria-haspopup="dialog"]');
  await wait(()=>box()?.textContent.includes('Documents'));
  box().click();
  await wait(()=>dialog()?.textContent.includes('guide.txt'));
  const download=()=>dialog().querySelector('a[download]');
  if(!download().href.endsWith('/content?download=1'))throw new Error('Download link is missing');
  button('View').click();
  await wait(()=>dialog().querySelector('pre')?.textContent==='Staff file contents');
  button('Back to files').click();
  await wait(()=>button('View'));
  if(scenario==='home-general-info-reader'){
   if(button('Rename box')||button('Upload file')||button('Replace')||button('Remove'))throw new Error('Reader received file management controls');
  }else{
   button('Rename box').click();
   await wait(()=>document.getElementById('general-info-title'));
   const field=document.getElementById('general-info-title');
   field.value='Staff resources';
   field.form.requestSubmit();
   await wait(()=>box().textContent.includes('Staff resources')&&button('Upload file'));
   const upload=(name,content)=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([content],name,{type:'text/plain'}));
    const input=dialog().querySelector('input[type="file"]');
    input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
   };
   button('Upload file').click();
   upload('new.txt','New file');
   await wait(()=>dialog().textContent.includes('new.txt'));
   dialog().querySelector('button[aria-label="Replace guide.txt"]').click();
   upload('guide-v2.txt','Updated guide');
   await wait(()=>dialog().textContent.includes('guide-v2.txt'));
   if(dialog().textContent.includes('guide.txt'))throw new Error('Replaced file is still listed');
  }
 }else if(scenario.startsWith('home-calendar-')){
  const calendar=()=>document.querySelector('section[aria-labelledby="shared-calendar-heading"]');
  const noticeBoard=()=>document.querySelector('section[aria-labelledby="notice-board-heading"]');
  const dialog=()=>document.querySelector('[role="dialog"]');
  const button=text=>[...dialog().querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  const saveTitle=async title=>{
   await wait(()=>document.getElementById('calendar-title'));
   const field=document.getElementById('calendar-title');
   field.value=title;
   field.form.requestSubmit();
  };
  await wait(()=>calendar()?.textContent.includes('1 reminder this month'));
  const online=()=>document.querySelector('main aside section[aria-labelledby="online-heading"]');
  if(!online()||online().closest('aside').contains(calendar()))throw new Error('Calendar should sit in the main column, with the people online beside it');
  if(online().textContent.includes('Online means active'))throw new Error('Old online explanation is visible');
  await wait(()=>noticeBoard()?.textContent.includes('Office hours'));
  if(calendar().nextElementSibling!==noticeBoard())throw new Error('Notice Board is not next to Calendar');
  if(!noticeBoard().querySelector('h3.font-bold')||!noticeBoard().querySelector('li p.font-normal'))throw new Error('Notice title and content have incorrect font weights');
  calendar().querySelector('button[aria-label*="has reminders"]').click();
  await wait(()=>dialog()?.textContent.includes('Annual leave'));
  if(!button('Show all month reminders'))throw new Error('Opening a date did not show its reminders');
  button('Close').click();
  await wait(()=>!dialog());
  calendar().querySelector('button[aria-label="Expand shared calendar"]').click();
  await wait(()=>dialog()?.textContent.includes('Annual leave'));
  if(scenario==='home-calendar-user'){
   if(button('Add reminder')||button('Edit')||button('Remove'))throw new Error('Reader received editing controls');
   if(noticeBoard().querySelector('button'))throw new Error('Reader received notice editing controls');
  }else{
   dialog().querySelector('button[aria-label="Go to the Next Month"]').click();
   await wait(()=>dialog().textContent.includes('No reminders for this month.'));
   dialog().querySelector('button[aria-label="Go to the Previous Month"]').click();
   await wait(()=>dialog().textContent.includes('Annual leave'));
   button('Add reminder').click();
   await saveTitle('Calendar test reminder');
   await wait(()=>dialog().textContent.includes('Calendar test reminder')&&dialog().textContent.includes('Reminder added.'));
   dialog().querySelector('button[aria-label="Edit Calendar test reminder"]').click();
   await saveTitle('Updated calendar reminder');
   await wait(()=>dialog().textContent.includes('Updated calendar reminder')&&dialog().textContent.includes('Reminder updated.'));
   dialog().querySelector('button[aria-label="Remove Updated calendar reminder"]').click();
   await wait(()=>button('Confirm removal'));
   button('Confirm removal').click();
   await wait(()=>!dialog().textContent.includes('Updated calendar reminder')&&dialog().textContent.includes('Reminder removed.'));
   button('Close').click();
   await wait(()=>!dialog());
   const saveNotice=async(title,content)=>{
    await wait(()=>document.getElementById('notice-title'));
    const field=document.getElementById('notice-title');
    field.value=title;
    document.getElementById('notice-content').value=content;
    field.form.requestSubmit();
    await wait(()=>!dialog()&&noticeBoard().textContent.includes(title)&&noticeBoard().textContent.includes(content));
   };
   [...noticeBoard().querySelectorAll('button')].find(node=>node.textContent.trim()==='Add notice').click();
   await saveNotice('Team lunch','Friday at noon');
   noticeBoard().querySelector('button[aria-label="Edit notice: Team lunch"]').click();
   await saveNotice('Team breakfast','Monday at nine');
   noticeBoard().querySelector('button[aria-label="Edit notice: Team breakfast"]').click();
   await wait(()=>dialog()&&button('Remove notice'));
   button('Remove notice').click();
   await wait(()=>button('Confirm removal'));
   button('Confirm removal').click();
   await wait(()=>!dialog()&&!noticeBoard().textContent.includes('Team breakfast'));
  }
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
 build.onResolve({filter:/^@\/(components\/(account-menu|system-switcher)|hooks\/use-presence-heartbeat)$/},args=>({path:args.path,namespace:'fixture'}));
 build.onLoad({filter:/account-menu|system-switcher|use-presence-heartbeat/,namespace:'fixture'},()=>({contents:'export const AccountMenu=()=>null; export const SystemSwitcher=()=>null; export const usePresenceHeartbeat=()=>{};',loader:'js'}));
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
const today=new Date();
const calendarMonth=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`;
const originalReminder={id:1,title:'Annual leave',details:'Contact the duty team',startDate:calendarMonth+'-12',endDate:calendarMonth+'-14'};
let calendarReminders=[];
let notices=[];
let generalInfoTitle;
let generalInfoFiles;
let portalMessages=[];
const person=(id,role,extra={})=>({id,fullName:`${id} Full Name`,email:`${id}@example.invalid`,role,announcer:false,createdAt:new Date().toISOString(),...extra});
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/api/me'){
   profileRequests++;
   const role=scenario==='home-message-admin'?'sysadmin':['grant','revoke','grant-cancel','grant-denied','multiple-roles','empty-roles','last-admin','home-superadmin'].includes(scenario)?'superadmin':'user';
   res.end(JSON.stringify(person('root',role,{announcer:['admin-denied','home-announcer','manage-announcer','home-calendar-announcer'].includes(scenario)||(scenario==='home-granted'&&profileRequests>1)||(['home-revoked','manage-revoked'].includes(scenario)&&profileRequests===1),...(scenario==='home-general-info-admin'?{roles:['user','general_info_admin']}:{})})));return;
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
  if(url.pathname==='/api/messages'){
   if(req.method==='GET'){res.end(JSON.stringify({messages:portalMessages}));return;}
   let body='';for await(const chunk of req)body+=chunk;
   const sent={id:3,senderId:'root',senderName:'root Full Name',body:JSON.parse(body).body,createdAt:new Date().toISOString()};
   portalMessages.unshift(sent);
   res.statusCode=201;res.end(JSON.stringify(sent));return;
  }
  if(url.pathname.startsWith('/api/manage/messages/')){
   const id=Number(url.pathname.split('/').at(-1));
   portalMessages=portalMessages.filter(message=>message.id!==id);
   res.statusCode=204;res.end();return;
  }
  if(url.pathname==='/api/general-info'){
   const files=generalInfoFiles.map(({content,...file})=>file);
   res.end(JSON.stringify({title:generalInfoTitle,files}));return;
  }
  if(url.pathname.endsWith('/content')&&url.pathname.startsWith('/api/general-info/files/')){
   const id=Number(url.pathname.split('/').at(-2));
   res.setHeader('Content-Type','text/plain');
   res.end(generalInfoFiles.find(file=>file.id===id)?.content);return;
  }
  if(url.pathname==='/api/manage/general-info'){
   let body='';for await(const chunk of req)body+=chunk;
   generalInfoTitle=JSON.parse(body).title;
   res.end(JSON.stringify({title:generalInfoTitle}));return;
  }
  if(url.pathname.startsWith('/api/manage/general-info/files')){
   const id=req.method==='POST'?2:Number(url.pathname.split('/').at(-1));
   let content='';for await(const chunk of req)content+=chunk;
   const file={id,name:url.searchParams.get('name'),contentType:'text/plain',size:content.length,updatedAt:new Date().toISOString()};
   generalInfoFiles=[{...file,content},...generalInfoFiles.filter(previous=>previous.id!==id)];
   res.statusCode=req.method==='POST'?201:200;
   res.end(JSON.stringify(file));return;
  }
  if(url.pathname==='/api/notices'){res.end(JSON.stringify(notices));return;}
  if(url.pathname==='/api/manage/notices'||url.pathname.startsWith('/api/manage/notices/')){
   const id=req.method==='POST'?2:Number(url.pathname.split('/').at(-1));
   notices=notices.filter(notice=>notice.id!==id);
   if(req.method==='DELETE'){res.statusCode=204;res.end();return;}
   let body='';for await(const chunk of req)body+=chunk;
   const notice={...JSON.parse(body),id};
   notices.unshift(notice);
   res.statusCode=req.method==='POST'?201:200;
   res.end(JSON.stringify(notice));return;
  }
  if(url.pathname==='/api/calendar/reminders'){
   const month=url.searchParams.get('month');
   res.end(JSON.stringify(calendarReminders.filter(reminder=>reminder.startDate.slice(0,7)<=month&&month<=reminder.endDate.slice(0,7))));return;
  }
  if(url.pathname.startsWith('/api/manage/calendar/reminders')){
   const id=req.method==='POST'?2:Number(url.pathname.split('/').at(-1));
   calendarReminders=calendarReminders.filter(reminder=>reminder.id!==id);
   if(req.method==='DELETE'){res.statusCode=204;res.end();return;}
   let body='';for await(const chunk of req)body+=chunk;
   const reminder={...JSON.parse(body),id};
   calendarReminders.push(reminder);
   res.statusCode=req.method==='POST'?201:200;
   res.end(JSON.stringify(reminder));return;
  }
  res.end('[]');return;
 }
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 for(const name of ['grant','revoke','grant-cancel','grant-denied','multiple-roles','empty-roles','last-admin','admin-denied','manage-user','manage-announcer','manage-revoked','home-user','home-announcer','home-superadmin','home-granted','home-revoked','home-details','home-calendar-user','home-calendar-announcer','home-general-info-reader','home-general-info-admin','home-message-reader','home-message-admin']){
  scenario=name;profileRequests=0;changes=[];selectedRoles=null;announcer=name==='revoke';announcementRequests=0;usersRequests=0;managedRequests=0;
  calendarReminders=[originalReminder];
  notices=[{id:1,title:'Office hours',content:'Monday to Friday'}];
  generalInfoTitle='Documents';
  generalInfoFiles=[{id:1,name:'guide.txt',contentType:'text/plain',size:19,updatedAt:new Date().toISOString(),content:'Staff file contents'}];
  const yesterday=new Date();
  yesterday.setDate(yesterday.getDate()-1);
  portalMessages=[
   {id:2,senderId:'lee',senderName:'Lee Staff',body:'Hello Kim',createdAt:yesterday.toISOString()},
   {id:1,senderId:'kim',senderName:'Kim Staff',body:'Welcome to the shared chat',createdAt:yesterday.toISOString()},
  ];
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
   if(name.startsWith('home-')&&!/^home-(calendar|general-info|message)-/.test(name))assert.ok(announcementRequests>=2);
   console.log('Passed Announcer browser scenario: '+name);
  }finally{await rm(profile,{recursive:true,force:true});}
 }
}finally{await new Promise(resolve=>server.close(resolve));}

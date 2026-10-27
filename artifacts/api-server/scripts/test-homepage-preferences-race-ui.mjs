import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Fixture identities/HTTP only: exercise the real hook while identity changes during a pending save.
// This tests cache isolation, not interactive Clerk sign-in.
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../lenog");
const harness = `
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useHomepagePreferences } from "@/hooks/use-homepage-preferences";
const scenario = document.body.dataset.scenario;
const realFetch = window.fetch;
window.fetch = (url, options={}) => {
  if(options.method === 'PUT') window.saveStarted = true;
  return realFetch(url, {...options,headers:{...options.headers,'x-test-user':window.identity}});
};
let current, switchUser, leaked = false;
function Test() {
  const [user,setUser] = useState('alice'); window.identity = user;
  const preferences = useHomepagePreferences(user,true);
  current = preferences; switchUser = setUser;
  useEffect(() => {
    if(user==='bob' && (preferences.pinnedIds.has(1) || preferences.tab==='pinned')) leaked=true;
  });
  return <div>{user}:{preferences.tab}:{[...preferences.pinnedIds].join(',')}</div>;
}
const wait=async fn=>{for(let n=0;n<200;n++){if(fn())return;await new Promise(r=>setTimeout(r,20));}throw new Error('Timed out');};
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})}><Test/></QueryClientProvider>);
(async()=>{
  await wait(()=>current?.isSuccess);
  current.change(scenario==='failed-tab'?{tab:'all'}:{systemId:3,pinned:true});
  await wait(()=>window.saveStarted);
  switchUser('bob');
  await wait(()=>window.identity==='bob' && current.isSuccess && current.pinnedIds.has(2));
  await new Promise(r=>setTimeout(r,30));
  await realFetch('/release');
  await wait(()=>!current.busy);
  if(leaked)throw new Error('Previous account preferences leaked during failed save rollback');
  if(!current.pinnedIds.has(2)||current.pinnedIds.has(1)||current.tab!=='all')throw new Error('Current account preferences were overwritten');
  document.body.dataset.result='PASS';
})().catch(error=>{document.body.dataset.result='FAIL: '+error.message;});
`;
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend }, bundle: true, write: false,
  platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "source-alias", setup(build) {
    build.onResolve({ filter: /^@\// }, args => build.resolve(path.join(frontend,"src",args.path.slice(2)),{kind:args.kind,resolveDir:frontend}));
  }}],
});
let scenario, pendingSave, released = false;
const server = createServer((req,res) => {
  if(req.url==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text);return;}
  if(req.url==='/release'){released=true;pendingSave.statusCode=503;pendingSave.end(JSON.stringify({error:'Save failed'}));res.end('ok');return;}
  if(req.url.startsWith('/api/')){
    res.setHeader('Content-Type','application/json');
    if(req.method==='PUT'){pendingSave=res;req.resume();return;}
    if(req.url==='/api/account/homepage-preferences'){
      const prefs=req.headers['x-test-user']==='alice'?{tab:'pinned',pinnedSystemIds:[1]}:{tab:'all',pinnedSystemIds:[2]};
      // Expose any rollback leak while a background refresh is still pending.
      if(released)setTimeout(()=>res.end(JSON.stringify(prefs)),200);else res.end(JSON.stringify(prefs));return;
    }
    res.end('[]');return;
  }
  res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body data-scenario="'+scenario+'"><div id="root"></div><script src="/harness.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
  for(const name of ['failed-pin','failed-tab']){
    scenario=name;released=false;pendingSave=undefined;
    const profile=await mkdtemp(path.join(tmpdir(),'los-pin-race-'));
    try{
      const browser=spawn(process.env.CHROMIUM_PATH||'/repl/tools/bin/chromium',[
        '--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check',
        '--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port,
      ],{stdio:'ignore'});
      let socket;
      try{
        let port;
        for(let n=0;n<100;n++){try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await new Promise(r=>setTimeout(r,50));}}
        assert.ok(port,'Chromium debugger unavailable');
        const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
        socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
        await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
        let id=0;const pending=new Map();
        socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(pending.has(message.id)){pending.get(message.id)(message);pending.delete(message.id);}});
        const evaluate=()=>new Promise(resolve=>{const call=++id;pending.set(call,resolve);socket.send(JSON.stringify({id:call,method:'Runtime.evaluate',params:{expression:'document.body?.dataset.result || ""',returnByValue:true}}));});
        let result;
        for(let n=0;n<200;n++){const response=await evaluate();result=response.result?.result?.value;if(result)break;await new Promise(r=>setTimeout(r,50));}
        assert.equal(result,'PASS',name+': '+(result||'Browser did not finish'));
      }finally{socket?.close();browser.kill('SIGTERM');await new Promise(resolve=>browser.once('exit',resolve));}
      console.log('Passed account-change race scenario: '+name);
    }finally{await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  }
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}

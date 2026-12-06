// Real browser activation test, with SDK selection UI mocked (no physical TV).
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'flipcast-chooser-'));
 const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
 const handler=app.split('\n').find(s=>s.startsWith('castChooserBtn.onclick='));
 const html=`<!doctype html><html><body><button id="choose" style="width:200px;height:80px">Choose</button><script>
 let calls=0,activation=false;const castChooserBtn=document.querySelector('button'),renderCastHelp=()=>{};
 window.SEVEN_UP_CAST_APP_ID='test';window.chrome={cast:{isAvailable:true,AutoJoinPolicy:{ORIGIN_SCOPED:'origin'}}};
 const context={setOptions:()=>{},addEventListener:()=>{},getCastState:()=> 'none',getCurrentSession:()=>null,requestSession:()=>{calls++;activation=navigator.userActivation.isActive;return Promise.resolve()}};
 window.cast={framework:{CastContext:{getInstance:()=>context},CastContextEventType:{CAST_STATE_CHANGED:'cast',SESSION_STATE_CHANGED:'session'},CastState:{NO_DEVICES_AVAILABLE:'none'}}};
 </script><script src="${pathToFileURL(path.resolve(__dirname,'../cast-sender.js')).href}"></script><script>__onGCastApiAvailable(true);${handler};window.testResult=()=>({calls,activation,pending:sevenUpCast.getDiagnostics().chooserPending});</script></body></html>`;
 fs.writeFileSync(path.join(dir,'test.html'),html);
 const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome-stable',['--headless','--no-sandbox','--disable-gpu','--allow-file-access-from-files','--remote-debugging-port=0',`--user-data-dir=${dir}/profile`],{stdio:'ignore'});
 let ws;
 try{
  let port;
  for(let i=0;i<120;i++){try{port=fs.readFileSync(path.join(dir,'profile/DevToolsActivePort'),'utf8').split('\n')[0];break}catch{}await delay(100)}
  assert.ok(port,'Chrome started');
  const tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});let id=0;const pending=new Map();
  ws.onmessage=event=>{const data=JSON.parse(event.data);if(data.id){const p=pending.get(data.id);pending.delete(data.id);data.error?p.reject(Error(data.error.message)):p.resolve(data.result)}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  await send('Page.navigate',{url:pathToFileURL(path.join(dir,'test.html')).href});
  let ready=false;for(let i=0;i<60;i++){if(await evaluate("typeof window.testResult==='function'")){ready=true;break}await delay(100)}assert.ok(ready,'harness loaded');
  assert.equal((await evaluate('testResult()')).calls,0,'no startup chooser');
  await evaluate("document.querySelector('button').click()");assert.equal((await evaluate('testResult()')).calls,0,'synthetic click blocked');
  const rect=await evaluate("(()=>{const r=document.querySelector('button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await send('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1});
  const result=await evaluate('testResult()');assert.equal(result.calls,1);assert.equal(result.activation,true);assert.equal(result.pending,false);
  console.log('Browser chooser passed: real trusted click retains activation, synthetic/startup calls blocked, pending clears. SDK chooser itself is mocked.');
 }finally{ws?.close();chrome.kill();await new Promise(resolve=>chrome.exitCode!==null?resolve():chrome.once('exit',resolve));fs.rmSync(dir,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1});

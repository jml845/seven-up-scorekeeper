// Deterministic SDK-boundary tests. This does not simulate actual network discovery.
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const source=readFileSync(require('node:path').join(__dirname,'../cast-sender.js'),'utf8');
function setup(sdkReady=true){
  let now=0,next=1,castState='NO_DEVICES_AVAILABLE',current=null,options=0,listenersAdded=0;
  const timers=new Map(), events={}, sdkEvents={}, connectionEvents={}, storage=new Map(), classes=new Set();
  const target=()=>({addEventListener:(k,f)=>(events[k]??=[]).push(f),dispatchEvent:e=>{(events[e.type]||[]).forEach(f=>f(e));return true}});
  const document={...target(),visibilityState:'visible',documentElement:{classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k),add:k=>classes.add(k),remove:k=>classes.delete(k)}}};
  const context={setOptions:()=>options++,addEventListener:(k,f)=>{(sdkEvents[k]??=[]).push(f);listenersAdded++},getCastState:()=>castState,getCurrentSession:()=>current};
  const sandbox={...target(),document,navigator:{onLine:true,platform:'test',userAgent:'test',connection:{addEventListener:(k,f)=>connectionEvents[k]=f}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail}},Event:class{constructor(type){this.type=type}},setTimeout:(f,ms)=>{let id=next++;timers.set(id,{f,at:now+ms});return id},clearTimeout:id=>timers.delete(id),setInterval:(f,ms)=>{let id=next++;timers.set(id,{f,at:now+ms,ms});return id},clearInterval:id=>timers.delete(id),SEVEN_UP_CAST_APP_ID:'test',chrome:{cast:{isAvailable:sdkReady,AutoJoinPolicy:{ORIGIN_SCOPED:'origin'}}},cast:{framework:{CastContext:{getInstance:()=>context},CastContextEventType:{CAST_STATE_CHANGED:'cast',SESSION_STATE_CHANGED:'session'},CastState:{NO_DEVICES_AVAILABLE:'NO_DEVICES_AVAILABLE'},SessionState:{SESSION_STARTED:'started',SESSION_RESUMED:'resumed',SESSION_START_FAILED:'failed',SESSION_ENDED:'ended'}}}};
  sandbox.window=sandbox;
  sandbox.Date=class extends Date {constructor(...args){super(...(args.length?args:[Date.UTC(2026,11,6)+now]))}static now(){return Date.UTC(2026,11,6)+now}};
  sandbox.matchMedia=query=>({matches:query==='(display-mode: standalone)'});
  sandbox.navigator.userActivation={isActive:true};
  vm.runInNewContext(source,sandbox);
  function tick(ms){const end=now+ms;let count=0;for(;;){let found=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!found)break;if(++count>1000)throw Error('timer runaway');const [id,v]=found;now=v.at;if(v.ms)v.at+=v.ms;else timers.delete(id);v.f()}now=end}
  return {s:sandbox,context,tick,stats:()=>({options,listenersAdded}),state:v=>castState=v,sdkEvent:(k,e)=>(sdkEvents[k]||[]).forEach(f=>f(e)),connection:()=>connectionEvents.change(),current:v=>current=v};
}

(async()=>{
const a=setup();let requests=0,settle;
a.context.requestSession=()=>{requests++;return new Promise(resolve=>settle=resolve)};
a.s.__onGCastApiAvailable(true);a.tick(25000);
a.s.dispatchEvent(new a.s.Event('online'));a.connection();a.s.dispatchEvent(new a.s.Event('pageshow'));a.s.document.dispatchEvent(new a.s.Event('resume'));a.tick(100);a.s.sevenUpCast.retry();
assert.equal(requests,0,'startup/lifecycle/retry never opens chooser');
assert.equal(a.s.sevenUpCast.openChooser(),false);
assert.equal(a.s.sevenUpCast.openChooser({type:'click',isTrusted:false}),false);
a.s.navigator.userActivation.isActive=false;assert.equal(a.s.sevenUpCast.openChooser({type:'click',isTrusted:true}),false);a.s.navigator.userActivation.isActive=true;
const app=readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const ui={window:a.s,castChooserBtn:{},renderCastHelp:()=>{}};
vm.runInNewContext(app.split('\n').find(line=>line.startsWith('castChooserBtn.onclick=')),ui);
ui.castChooserBtn.onclick({type:'click',isTrusted:true});
assert.equal(requests,1,'SDK requested synchronously from app click handler even without devices');
assert.equal(a.s.sevenUpCast.getDiagnostics().chooserPending,true);
a.s.sevenUpCast.openChooser({type:'click',isTrusted:true});assert.equal(requests,1,'pending duplicate coalesced');
settle();await new Promise(setImmediate);assert.equal(a.s.sevenUpCast.getDiagnostics().chooserPending,false);
for(const code of ['cancel','receiver_unavailable']){
 a.context.requestSession=()=>{requests++;return Promise.reject(code)};
 a.s.sevenUpCast.openChooser({type:'click',isTrusted:true});await new Promise(setImmediate);
 assert.equal(a.s.sevenUpCast.getDiagnostics().chooserPending,false);
 const e=JSON.parse(a.s.sevenUpCast.exportDiagnostics()).events.filter(e=>e.type==='cast_chooser_result').at(-1);
 assert.equal(e.code,code);assert.equal(e.outcome,code==='cancel'?'canceled':'failed');
}
a.context.requestSession=()=>{throw Error('sync_failure')};a.s.sevenUpCast.openChooser({type:'click',isTrusted:true});assert.equal(a.s.sevenUpCast.getDiagnostics().chooserPending,false);
const unavailable=setup(false);let unreadyCalls=0;unavailable.context.requestSession=()=>unreadyCalls++;unavailable.s.sevenUpCast.openChooser({type:'click',isTrusted:true});assert.equal(unreadyCalls,0);
let added=0,removed=0,hellos=0,receiverMessage;const sentCommands=[];
const session={getSessionState:()=> 'started',getSessionId:()=> 'session',addMessageListener:(namespace,listener)=>{added++;receiverMessage=listener},removeMessageListener:()=>removed++,sendMessage:async(n,m)=>{sentCommands.push(m);if(m.type==='HELLO')hellos++}};
a.current(session);a.s.document.dispatchEvent(new a.s.Event('visibilitychange'));const before={added,removed,hellos};a.context.requestSession=()=>Promise.resolve();a.s.sevenUpCast.openChooser({type:'click',isTrusted:true});await Promise.resolve();assert.deepEqual({added,removed,hellos},before);
receiverMessage('test',JSON.stringify({type:'RECEIVER_EVENT',event:'media_failure',phase:'effect',reason:'startup_timeout',source:'bust.mp4',readyState:4,currentTime:1.2,videoWidth:640,paused:false}));
const mediaRow=JSON.parse(a.s.sevenUpCast.exportDiagnostics()).events.filter(e=>e.type==='receiver_event').at(-1);assert.equal(mediaRow.phase,'effect');assert.equal(mediaRow.readyState,4);assert.equal(mediaRow.currentTime,1.2);assert.equal(mediaRow.source,'bust.mp4');assert.equal(mediaRow.paused,false);
receiverMessage('test',JSON.stringify({type:'READY',receiverBuild:100}));
assert.equal(a.s.sevenUpCast.runVideoTest('start',{type:'click',isTrusted:true}),false,'old receiver cannot start unsupported test');
receiverMessage('test',JSON.stringify({type:'READY',receiverBuild:101}));
assert.equal(a.s.sevenUpCast.runVideoTest('start',{type:'click',isTrusted:false}),false);
const testUi={window:a.s,castVideoTestBtn:{},castVideoStopBtn:{},renderCastHelp:()=>{}};
vm.runInNewContext(app.split('\n').find(line=>line.startsWith('castVideoTestBtn.onclick=')),testUi);
testUi.castVideoTestBtn.onclick({type:'click',isTrusted:true});
assert.equal(sentCommands.filter(m=>m.type==='VIDEO_TEST'&&m.action==='start').length,1);
a.s.sevenUpCast.runVideoTest('start',{type:'click',isTrusted:true});assert.equal(sentCommands.filter(m=>m.type==='VIDEO_TEST'&&m.action==='start').length,1);
receiverMessage('test',JSON.stringify({type:'VIDEO_TEST_STATUS',state:'stage_started',phase:'plain',running:true}));assert.equal(a.s.sevenUpCast.getDiagnostics().videoTest.phase,'plain');
a.s.sevenUpCast.runVideoTest('stop',{type:'click',isTrusted:true});assert.equal(sentCommands.at(-1).action,'stop');
receiverMessage('test',JSON.stringify({type:'VIDEO_TEST_STATUS',state:'canceled',running:false}));assert.equal(a.s.sevenUpCast.getDiagnostics().videoTest.running,false);
const t=setup();t.tick(1200);assert.equal(t.s.sevenUpCast.getDiagnostics().visibleForMs,1200);
t.s.document.visibilityState='hidden';t.s.document.dispatchEvent(new t.s.Event('visibilitychange'));t.tick(5000);
assert.equal(t.s.sevenUpCast.getDiagnostics().totalVisibleMs,1200);assert.equal(t.s.sevenUpCast.getDiagnostics().visibleForMs,0);
t.s.document.visibilityState='visible';t.s.document.dispatchEvent(new t.s.Event('visibilitychange'));t.tick(300);
let d=t.s.sevenUpCast.getDiagnostics();assert.equal(d.visibleForMs,300);assert.equal(d.totalVisibleMs,1500);assert.equal(d.elapsedSinceLoadMs,6500);assert.equal(d.displayMode,'standalone');assert.equal(d.androidAppReferrer,false);
t.s.document.referrer='android-app://com.example';assert.equal(t.s.sevenUpCast.getDiagnostics().androidAppReferrer,true);
t.state('NOT_CONNECTED');t.s.__onGCastApiAvailable(true);const first=t.s.sevenUpCast.getDiagnostics().firstDevicesAt;assert.ok(first);t.tick(200);t.s.document.dispatchEvent(new t.s.Event('visibilitychange'));assert.equal(t.s.sevenUpCast.getDiagnostics().firstDevicesAt,first);
console.log('Chooser user-action/no-device/sync SDK/double-click/cancel/error/unavailable/session-preservation and launch/dwell timing tests passed.');
})().catch(error=>{console.error(error);process.exitCode=1});

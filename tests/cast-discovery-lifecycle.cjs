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
  vm.runInNewContext(source,sandbox);
  function tick(ms){const end=now+ms;let count=0;for(;;){let found=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!found)break;if(++count>1000)throw Error('timer runaway');const [id,v]=found;now=v.at;if(v.ms)v.at+=v.ms;else timers.delete(id);v.f()}now=end}
  return {s:sandbox,tick,stats:()=>({options,listenersAdded}),state:v=>castState=v,sdkEvent:(k,e)=>(sdkEvents[k]||[]).forEach(f=>f(e)),connection:()=>connectionEvents.change(),current:v=>current=v};
}
// Cold startup has no devices; a later SDK event must remain subscribed after init polling stops.
const a=setup();a.s.__onGCastApiAvailable(true);a.tick(30000);
assert.equal(a.s.sevenUpCast.isReady(),true);assert.equal(a.s.sevenUpCast.hasDevices(),false);
a.state('NOT_CONNECTED');a.sdkEvent('cast',{castState:'NOT_CONNECTED'});
assert.equal(a.s.sevenUpCast.hasDevices(),true);assert.equal(a.stats().options,1);
// A delayed callback after the twenty-second initial retry budget must still initialize.
const b=setup(false);b.tick(25000);assert.equal(b.s.sevenUpCast.isReady(),false);
b.s.chrome.cast.isAvailable=true;b.s.__onGCastApiAvailable(true);assert.equal(b.s.sevenUpCast.isReady(),true);
// A stale no-device state reconciles after network events; bursts are bounded and don't reset options.
b.state('NOT_CONNECTED');b.s.dispatchEvent(new b.s.Event('online'));b.connection();b.s.dispatchEvent(new b.s.Event('pageshow'));b.tick(100);
assert.equal(b.s.sevenUpCast.hasDevices(),true);assert.deepEqual(b.stats(),{options:1,listenersAdded:2});
b.state('NO_DEVICES_AVAILABLE');b.s.document.dispatchEvent(new b.s.Event('visibilitychange'));
assert.equal(b.s.sevenUpCast.hasDevices(),false);
b.state('NOT_CONNECTED');b.s.sevenUpCast.retry();assert.equal(b.s.sevenUpCast.hasDevices(),true);
// Reconciliation of an active session preserves its listener/handshake rather than reconnecting it.
let added=0,removed=0,hellos=0;
const session={getSessionState:()=> 'started',getSessionId:()=> 'session',addMessageListener:()=>added++,removeMessageListener:()=>removed++,sendMessage:async(n,m)=>{if(m.type==='HELLO')hellos++}};
b.current(session);b.s.document.dispatchEvent(new b.s.Event('visibilitychange'));
const before={added,removed,hellos};b.s.dispatchEvent(new b.s.Event('online'));b.connection();b.tick(100);
assert.deepEqual({added,removed,hellos},before);assert.equal(added,1);
const d=b.s.sevenUpCast.getDiagnostics(),exported=JSON.parse(b.s.sevenUpCast.exportDiagnostics());
assert.ok(d.documentId&&d.loadedAt&&d.apiCallbackAt&&d.contextReadyAt);
assert.ok(exported.events.every(e=>e.documentId===d.documentId));
assert.ok(exported.events.some(e=>e.type==='cast_state_snapshot'&&e.reason==='online'));
assert.notEqual(a.s.sevenUpCast.getDiagnostics().documentId,d.documentId);
const c=setup();c.s.__onGCastApiAvailable(true);c.s.__onGCastApiAvailable(false);
assert.equal(c.s.sevenUpCast.getDiagnostics().apiAvailable,false);assert.equal(c.s.sevenUpCast.isReady(),false);
assert.equal(c.s.sevenUpCast.hasDevices(),false);
console.log('Cast discovery lifecycle passed: cold/delayed devices, late SDK, bounded network/page reconciliation, resume, manual recheck, preserved session, timing/document diagnostics.');
// Exercise the actual help rendering functions without booting unrelated scoring UI.
const app=readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const help=app.slice(app.indexOf('function castDiagnosticRows()'),app.indexOf('function openCastHelp()'));
let diagnostic={apiAvailable:true,apiReady:false,devicesAvailable:false};
const helpSandbox={window:{sevenUpCast:{getDiagnostics:()=>diagnostic}},castVideoTestBtn:null,castChooserBtn:{},castHelpStatus:{textContent:''},castDiagnostics:{replaceChildren:()=>{}},document:{createElement:()=>({append:()=>{}})}};
vm.runInNewContext(help,helpSandbox);helpSandbox.renderCastHelp();
assert.equal(helpSandbox.castDiagnosticRows()[1][1],'Initializing');assert.equal(helpSandbox.castHelpStatus.textContent,'Google Cast is not ready yet.');
diagnostic={apiAvailable:true,apiReady:true,devicesAvailable:false};helpSandbox.renderCastHelp();assert.match(helpSandbox.castHelpStatus.textContent,/No TVs found/);
diagnostic.devicesAvailable=true;helpSandbox.renderCastHelp();assert.match(helpSandbox.castHelpStatus.textContent,/TVs found/);
diagnostic.receiverReady=true;helpSandbox.renderCastHelp();assert.equal(helpSandbox.castHelpStatus.textContent,'Connected to the TV.');
console.log('Cast help readiness/status rendering passed.');

// Terminal session states must not look like an in-progress connection.
diagnostic.receiverReady=false;
for(const sessionState of ['SESSION_ENDED','SESSION_START_FAILED']){diagnostic.sessionState=sessionState;helpSandbox.renderCastHelp();assert.match(helpSandbox.castHelpStatus.textContent,/TVs found/)}
diagnostic.sessionState='SESSION_STARTING';helpSandbox.renderCastHelp();assert.equal(helpSandbox.castHelpStatus.textContent,'Connecting to the TV…');
// Wire the actual app click handler to the actual sender and notice event: dispatchEvent
// returns true in browsers, but that must not make a disconnected recheck look like reconnecting.
const e=setup();e.s.__onGCastApiAvailable(true);
const toasts=[];helpSandbox.window=e.s;helpSandbox.castRetryBtn={};helpSandbox.toast=message=>toasts.push(message);
e.s.addEventListener('sevenup-cast-notice',event=>helpSandbox.toast(event.detail));
vm.runInNewContext(app.split('\n').find(line=>line.startsWith('castRetryBtn.onclick=')),helpSandbox);
helpSandbox.castRetryBtn.onclick();
assert.equal(toasts.length,1);assert.match(toasts[0],/No TVs found yet/);assert.ok(!toasts.includes('Retrying the TV connection…'));
assert.equal(e.s.sevenUpCast.retry(),false);
e.current(session);helpSandbox.castRetryBtn.onclick();assert.equal(toasts.at(-1),'Retrying the TV connection…');
console.log('Disconnected Retry notice integration and terminal session status passed.');

// Page lifecycle resume targets document; reconcile even when visibility is unchanged.
const resumed=setup();resumed.s.__onGCastApiAvailable(true);resumed.state('NOT_CONNECTED');
resumed.s.document.dispatchEvent(new resumed.s.Event('resume'));resumed.tick(100);
assert.equal(resumed.s.sevenUpCast.hasDevices(),true);
assert.ok(JSON.parse(resumed.s.sevenUpCast.exportDiagnostics()).events.some(row=>row.type==='cast_state_snapshot'&&row.reason==='resume'));
// Repeated init polls and lifecycle retries must not flood the bounded flight recorder
// while the pending condition is unchanged. Log a new tuple when app-ID presence changes.
const pending=setup();pending.s.cast.framework=undefined;pending.tick(25000);
for(let i=0;i<20;i++){pending.s.dispatchEvent(new pending.s.Event('online'));pending.tick(100)}
let pendingRows=JSON.parse(pending.s.sevenUpCast.exportDiagnostics()).events.filter(row=>row.type==='cast_initialization_pending');
assert.equal(pendingRows.length,1);assert.equal(pendingRows[0].hasAppId,true);
pending.s.SEVEN_UP_CAST_APP_ID='';pending.s.document.dispatchEvent(new pending.s.Event('resume'));pending.tick(100);
pendingRows=JSON.parse(pending.s.sevenUpCast.exportDiagnostics()).events.filter(row=>row.type==='cast_initialization_pending');
assert.equal(pendingRows.length,2);assert.equal(pendingRows.at(-1).hasAppId,false);
console.log('Document resume reconciliation and pending-initialization deduplication passed.');

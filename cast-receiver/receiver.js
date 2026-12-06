(function(){
  const winnerStyles=document.createElement('link');winnerStyles.rel='stylesheet';winnerStyles.href='winner.css?v=16';document.head.appendChild(winnerStyles);
  const NAMESPACE='urn:x-cast:com.sevenup.scoreboard';
  const RECEIVER_BUILD=105;
  const context=cast.framework.CastReceiverContext.getInstance();
  const receiverStartedAt=new Date().toISOString();
  const idle=document.querySelector('#idle'),board=document.querySelector('#scoreboard');
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const VFX={fire:{file:'fire-v49.mp4',type:'video/mp4',poster:'fire-v53-poster.png'},freeze:{file:'freeze-v49.mp4',type:'video/mp4',poster:'freeze-v53-poster.png'},electric:{file:'electric-v85.mp4',type:'video/mp4',poster:'electric-v85-poster.png'},x2:{file:'x2-v83.mp4',type:'video/mp4',poster:'x2-v53-poster.png'},divide:{file:'divide-v91.mp4',type:'video/mp4',poster:'divide-v91-poster.png',holdAt:5.75},lucky13:{file:'lucky13-v86.mp4',type:'video/mp4',poster:'lucky13-v86-poster.png'},bust:{file:'bust-v92.mp4',type:'video/mp4',poster:'bust-v92-poster.png',holdAt:7.6},flip7:{file:'flip7-v83.mp4',type:'video/mp4',poster:'flip7-v60-poster.png'}};
  const vfxVideo=(name,key)=>{const asset=VFX[name];return `<video class="fx-video fx-${name}-video" data-effect-key="${esc(key)}"${asset.holdAt?` data-hold-at="${asset.holdAt}"`:''} muted playsinline preload="auto"><source src="assets/${asset.file}?v=97" type="${asset.type}"></video>`};
  const videoEffects=p=>[['bust',p.busted],['flip7',p.flip7],['lucky13',p.lucky13],['divide',p.divided],['x2',p.doubled],['freeze',p.frozen],['fire',p.hot],['electric',p.nearVictory]].filter(([,active])=>active).map(([name])=>name);
  const videoPriority=['bust','flip7','lucky13','divide','x2','freeze','fire','electric'];
  const MAX_ACTIVE_EFFECTS=1,START_TIMEOUT_MS=4500,STALL_GRACE_MS=1400,MAX_PLAYBACK_RETRIES=1,REVEAL_AFTER_SECONDS=.12,REVEAL_AFTER_FRAMES=3;
  const fx=(p,activeEffect)=>{const key=activeEffect?`${p.id}:${activeEffect}`:'';return `<span class="player-fx${activeEffect?` has-effect has-video fx-stage-${activeEffect}`:''}" aria-hidden="true">${activeEffect?vfxVideo(activeEffect,key):''}</span>`};
  const frozenFx=(playerId,effect)=>{if(!effect)return '';const asset=VFX[effect];return `<span class="player-fx effect-frozen fx-${effect}-frozen${effect==='x2'?' x2-frozen':''}" data-held-effect-key="${esc(`${playerId}:${effect}`)}" aria-hidden="true"><img class="fx-poster fx-${effect}-poster" src="assets/${asset.poster}?v=97" alt="">${effect==='x2'?'<span>×2</span>':''}</span>`};
  const warmedPosters=new Map();
  function warmPoster(name,key=name){const asset=VFX[name];if(!asset||warmedPosters.has(key))return;const image=new Image();warmedPosters.set(key,image);image.decoding='async';image.src=`assets/${asset.poster}?v=97`;image.decode?.().catch(()=>{})}
  let lastGameId=null,lastRound=null,previousLeaderId=null,previousDoubled=new Map(),effectState=new Map(),playbackRetries=new Map(),effectQueue=[],activeEffectKeys=new Set(),heldEffects=new Map(),lastData=null,decoderLimit=MAX_ACTIVE_EFFECTS,primerState='waiting-game',primerFrames=0,primerTimer=null,primerVideo=null,primerGameId=null,primerAttempt=0,primerGeneration=0,primerRetryTimer=null;
  const playerKey=key=>key.slice(0,key.lastIndexOf(':'));
  function discardVideo(key){for(const video of board.querySelectorAll('.fx-video[data-effect-key]'))if(!key||video.dataset.effectKey===key){video._retired=true;clearTimeout(video._startTimer);clearTimeout(video._stallTimer);clearTimeout(video._frameTimer);clearTimeout(video._progressTimer);if(video._frameRequest&&video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(video._frameRequest);if(video._canvasPump)cancelAnimationFrame(video._canvasPump);video.pause();video.remove()}}
  function clearEffects(){discardVideo();warmedPosters.clear();effectQueue=[];activeEffectKeys.clear();heldEffects.clear();effectState=new Map();playbackRetries.clear();decoderLimit=MAX_ACTIVE_EFFECTS}
  function takeQueued(excludedPlayers=new Set()){const index=effectQueue.findIndex(key=>!excludedPlayers.has(playerKey(key)));if(index<0)return null;return effectQueue.splice(index,1)[0]}
  function fillEffectSlots(){
    if(primerState==='armed'&&effectQueue.length){startPrimer(4);return}
    if(primerState!=='ready'&&primerState!=='failed')return;
    const occupiedPlayers=new Set([...activeEffectKeys].map(playerKey));
    while(activeEffectKeys.size<decoderLimit){const key=takeQueued(occupiedPlayers);if(!key)break;activeEffectKeys.add(key);occupiedPlayers.add(playerKey(key));effectState.set(key,'playing')}
  }
  function ensurePlayback(video){if(!video||video.dataset.held==='1')return;const key=video.dataset.effectKey||'',effect=key.slice(key.lastIndexOf(':')+1);warmPoster(effect,key);if(!video._startTimer)video._startTimer=setTimeout(()=>{if(!video.classList.contains('ready'))playbackFailed(video,'startup_timeout')},START_TIMEOUT_MS);if(video.paused){const started=video.play();if(started?.catch)started.catch(error=>playbackFailed(video,'play_rejected',error))}}
  function revealVideo(video){if(!video?.isConnected||video.classList.contains('ready')||video.currentTime<REVEAL_AFTER_SECONDS)return false;clearTimeout(video._startTimer);clearTimeout(video._frameTimer);clearTimeout(video._progressTimer);video._startTimer=null;video.classList.add('ready');video.closest('.player-fx')?.classList.add('video-ready');return true}
  function revealFromProgress(video){
    if(!video?.isConnected||video._retired||video.classList.contains('ready')||!video._sawPlaying||video.paused||video.ended||(video._decodedFrames||0)!==0||video.readyState<2||!(video.videoWidth>0&&video.videoHeight>0))return false;
    if(performance.now()-video._playingClock<600||video.currentTime-video._playingMediaTime<.2)return false;
    const revealed=revealVideo(video);if(revealed)recordReceiverEvent('frame_callback_fallback',{phase:'effect',evidence:'advancing_playback',...mediaFailureDetails(video,'frame_callback_missing')});return revealed;
  }
  function waitForVisibleFrame(video,metadata={}){if(!video?.isConnected)return;video._decodedFrames=Math.max(video._decodedFrames||0,Number(metadata.presentedFrames)||0);if(video._decodedFrames>=REVEAL_AFTER_FRAMES)revealVideo(video);if(video.requestVideoFrameCallback)video._frameRequest=video.requestVideoFrameCallback((now,next)=>waitForVisibleFrame(video,next))}
  function finishVideo(video){if(!video?.isConnected||video._retired||video.dataset.finished==='1')return;video.dataset.finished='1';clearTimeout(video._startTimer);clearTimeout(video._stallTimer);clearTimeout(video._frameTimer);clearTimeout(video._progressTimer);if(video._frameRequest&&video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(video._frameRequest);if(video._canvasPump)cancelAnimationFrame(video._canvasPump);video.pause();const key=video.dataset.effectKey;if(key){activeEffectKeys.delete(key);effectState.set(key,'done');heldEffects.set(playerKey(key),key.slice(key.lastIndexOf(':')+1))}video.remove();setTimeout(()=>lastData&&render(lastData),0)}
  function playbackFailed(video,reason='media_error',error){if(!video?.isConnected||video._retired||video.dataset.finished==='1'||video.dataset.held==='1')return;recordReceiverEvent('media_failure',{phase:'effect',...mediaFailureDetails(video,reason,error)});const key=video.dataset.effectKey,retries=(playbackRetries.get(key)||0)+1;clearTimeout(video._startTimer);clearTimeout(video._stallTimer);activeEffectKeys.delete(key);discardVideo(key);playbackRetries.set(key,retries);if(retries<=MAX_PLAYBACK_RETRIES){effectState.set(key,'queued');if(key&&!effectQueue.includes(key))effectQueue.unshift(key)}else effectState.set(key,'done');setTimeout(()=>lastData&&render(lastData),0)}
  board.addEventListener('ended',event=>{if(event.target.matches('.fx-video'))finishVideo(event.target)},true);
  board.addEventListener('timeupdate',event=>{const video=event.target;if(!video.matches('.fx-video'))return;if(!video.classList.contains('ready')){if(!video.requestVideoFrameCallback)revealVideo(video);else revealFromProgress(video);}if(!video.matches('[data-hold-at]'))return;const holdAt=Number(video.dataset.holdAt);if(video.currentTime>=holdAt)finishVideo(video)},true);
  board.addEventListener('error',event=>{const video=event.target?.closest?.('.fx-video');if(video)playbackFailed(video,'media_error')},true);
  board.addEventListener('playing',event=>{const video=event.target;if(!video.matches('.fx-video'))return;clearTimeout(video._stallTimer);if(video.classList.contains('ready'))return;if(!video._sawPlaying){video._sawPlaying=true;video._playingClock=performance.now();video._playingMediaTime=video.currentTime;}clearTimeout(video._frameTimer);clearTimeout(video._progressTimer);if(video.requestVideoFrameCallback)video._frameRequest=video.requestVideoFrameCallback((now,metadata)=>waitForVisibleFrame(video,metadata));else video._frameTimer=setTimeout(()=>revealVideo(video),220);video._progressTimer=setTimeout(()=>revealFromProgress(video),600)},true);
  const stall=event=>{const video=event.target;if(!video.matches('.fx-video')||video.dataset.held==='1'||video._stallTimer)return;video._stallTimer=setTimeout(()=>playbackFailed(video,'stalled'),STALL_GRACE_MS)};
  board.addEventListener('waiting',stall,true);board.addEventListener('stalled',stall,true);
  let wakeLock=null;
  async function keepScreenAwake(){
    if(!navigator.wakeLock||wakeLock||document.visibilityState==='hidden')return;
    try{wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener('release',()=>{wakeLock=null})}catch{}
  }
  keepScreenAwake();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')keepScreenAwake()});
  setInterval(keepScreenAwake,60000);
  // Never detach a playing video OR any ancestor: some Cast hardware loses
  // its surface even if the same video node is immediately reinserted.
  function updateGameBoard(markup){
    const template=document.createElement('template');template.innerHTML=markup;
    const next=template.content;
    for(const holder of next.querySelectorAll('[data-held-effect-key]')){const key=holder.dataset.heldEffectKey,effect=key.slice(key.lastIndexOf(':')+1),image=warmedPosters.get(key),placeholder=holder.querySelector('img');if(image&&placeholder){image.className=placeholder.className;image.alt='';placeholder.replaceWith(image)}}
    const container=board.querySelector(':scope > .players');
    if(!container){board.replaceChildren(next);return}
    for(const tag of ['header','footer'])board.querySelector(`:scope > ${tag}`)?.replaceWith(next.querySelector(tag));
    const incoming=next.querySelector('.players'),ids=new Set([...incoming.children].map(card=>card.dataset.playerId));
    for(const card of [...container.children])if(!ids.has(card.dataset.playerId))card.remove();
    for(const fresh of [...incoming.children]){
      const card=[...container.children].find(item=>item.dataset.playerId===fresh.dataset.playerId);
      if(!card){container.appendChild(fresh);continue}
      card.className=fresh.className;card.style.order=fresh.style.order;
      const live=card.querySelector('.fx-video[data-effect-key]'),replacement=fresh.querySelector('.fx-video[data-effect-key]');
      const preserve=live&&replacement&&live.dataset.effectKey===replacement.dataset.effectKey;
      if(!preserve){card.replaceChildren(...fresh.childNodes);continue}
      const surface=live.closest('.player-fx');
      // Update scores, badges and trim without touching the connected surface.
      for(const child of [...card.children])if(child!==surface)child.remove();
      for(const child of [...fresh.children])if(!child.contains(replacement))card.appendChild(child);
    }
  }
  function render(data){
    lastData=data;
    if(videoTest?.running)return;
    if(!data)return;idle.classList.add('hidden');board.classList.remove('hidden');
    if(data.status==='stats'){
      clearEffects();
      const stats=data.stats||[];board.className=`scoreboard stats-screen${stats.length>10?' dense-stats':''}`;board.innerHTML=`<header><div><span>ALL-TIME</span><h1>FlipCast stats</h1></div><div class="round"><b>${Number(data.totalGames)||0}</b><small>games tracked</small></div></header><div class="cast-stats">${stats.map((p,i)=>`<article class="cast-stat-row"><em>${i+1}</em><strong>${esc(p.name)}<small>${Number(p.games)||0} games · ${Math.round((Number(p.winPct)||0)*100)}% wins${p.avgPlace?` · avg place ${Number(p.avgPlace).toFixed(1)}`:''}</small></strong><b>${Number(p.wins)||0}<small>wins</small></b></article>`).join('')||'<p>No completed games yet.</p>'}</div><footer>All-time player leaderboard</footer>`;return;
    }
    if(!data?.players?.length)return;
    if(data.gameId!==lastGameId){lastGameId=data.gameId;lastRound=Number(data.round)||1;previousLeaderId=null;previousDoubled=new Map();clearEffects();armPrimer(data.gameId);if(data.status!=='winner')startPrimer(4)}
    else if((Number(data.round)||1)!==lastRound){lastRound=Number(data.round)||1;clearEffects()}
    const players=[...data.players].sort((a,b)=>b.score-a.score),cols=players.length>=6?2:1,rows=Math.ceil(players.length/cols),high=Math.max(...players.map(p=>p.score));
    const uniqueLeaderId=players.length&&(players.length===1||players[0].score>players[1].score)?players[0].id:null;
    const newLeaderId=previousLeaderId&&uniqueLeaderId&&uniqueLeaderId!==previousLeaderId?uniqueLeaderId:null;
    if(data.status==='winner'){
      clearEffects();
      const winner=players.find(p=>p.id===data.winnerId)||players[0];
      board.className='scoreboard winner-screen';
      board.innerHTML=`<div class="flying-crowns" aria-hidden="true">${Array.from({length:10},(_,i)=>`<i style="--i:${i}">👑</i>`).join('')}</div><div class="winner-cards" aria-hidden="true">${Array.from({length:7},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div><div class="winner-crown">👑</div><span class="winner-kicker">GAME WINNER</span><h1>${esc(winner.name)} wins!</h1><p>${Number(winner.score)||0} points · ${Number(data.completedRounds)||0} rounds</p><div class="final-board">${players.map((p,i)=>`<article class="final-row ${p.id===winner.id?'champion':''}"><em>${i+1}</em><strong>${esc(p.name)}</strong><b>${Number(p.score)||0}</b></article>`).join('')}</div>`;
      return;
    }
    board.className=`scoreboard${players.length>12?' dense':''}`;
    board.style.setProperty('--cols',cols);board.style.setProperty('--rows',rows);
    const activeEffects=players.flatMap(p=>videoEffects(p).map(effect=>[p,effect])),activeKeys=new Set(activeEffects.map(([p,effect])=>`${p.id}:${effect}`));
    for(const key of effectState.keys())if(!activeKeys.has(key)){effectState.delete(key);playbackRetries.delete(key);effectQueue=effectQueue.filter(item=>item!==key);activeEffectKeys.delete(key);if(heldEffects.get(playerKey(key))===key.slice(key.lastIndexOf(':')+1))heldEffects.delete(playerKey(key));discardVideo(key)}
    for(const [p,effect] of activeEffects)warmPoster(effect,`${p.id}:${effect}`);
    for(const [p,effect] of activeEffects.sort((a,b)=>videoPriority.indexOf(a[1])-videoPriority.indexOf(b[1])||b[0].score-a[0].score)){const key=`${p.id}:${effect}`;if(!effectState.has(key)){effectState.set(key,'queued');effectQueue.push(key)}}
    fillEffectSlots();
    const activeEffectById=new Map();
    for(const [p,effect] of activeEffects){const key=`${p.id}:${effect}`;if(activeEffectKeys.has(key))activeEffectById.set(p.id,{effect})}
    const markup=`<header><div><span>${data.roundActive?'CURRENT ROUND PREVIEW':'LIVE SCOREBOARD'}</span><h1>FlipCast</h1></div><div class="round">Round <b>${Number(data.round)||1}</b><small>First to ${Number(data.target)||200}</small></div></header><div class="players">${players.map((p,i)=>{const doublePulse=p.doubled&&previousDoubled.get(p.id)===false;const effects=`${p.flip7?' flip7':''}${p.frozen?' frozen':''}${p.hot?' hot':''}${p.busted?' busted':''}${p.nearVictory?' near-win':''}${doublePulse?' double-pulse':''}${p.id===newLeaderId?' new-leader':''}`;const badges=`${p.flip7?'<small class="effect-tag gold">✦ FLIP 7</small>':''}${p.lucky13?'<small class="effect-tag gold">LUCKY 13</small>':''}${p.divided?'<small class="effect-tag vengeance">÷2</small>':''}${p.frozen?'<small class="effect-tag ice">❄ FROZEN</small>':''}${p.doubled?'<small class="effect-tag double">×2</small>':''}${p.hot?'<small class="effect-tag fire">🔥 60+</small>':''}${p.nearVictory?'<small class="effect-tag electric">⚡ NEAR WIN</small>':''}${p.busted?'<small class="effect-tag bust">BUST</small>':''}`;const active=activeEffectById.get(p.id),held=active?null:heldEffects.get(String(p.id));return `<article data-player-id="${esc(p.id)}" style="order:${i}" class="player ${p.score===high&&high>0?'leader':''} ${data.roundActive?'preview':''}${effects}${active?' video-active':''}">${frozenFx(p.id,held)}${fx(p,active?.effect)}${active?'<span class="video-trim" aria-hidden="true"></span>':''}<em>${i===0?'♛':i+1}</em><strong>${esc(p.name)}<span class="effect-tags">${badges}</span>${p.score===high&&high>0?'<small class="leader-label">LEADER</small>':''}</strong><i><u style="width:${Math.min(100,p.score/data.target*100)}%"></u></i><b>${Number(p.score)||0}${data.roundActive?`<small><span>${Number(p.banked)||0}</span> <mark>+${Number(p.roundPoints)||0}</mark></small>`:''}</b></article>`}).join('')}</div><footer>${data.roundActive?'Projected totals if everyone stops now':`${Number(data.completedRounds)||0} rounds complete · ${players.length} players`}</footer>`;
    updateGameBoard(markup);
    for(const video of board.querySelectorAll('.fx-video[data-effect-key]'))ensurePlayback(video);
    if(uniqueLeaderId)previousLeaderId=uniqueLeaderId;
    previousDoubled=new Map(players.map(p=>[p.id,Boolean(p.doubled)]));
  }
  const lastSequenceBySender=new Map(),knownSenderIds=new Set(),receiverEvents=[];
  function reply(senderId,data){try{context.sendCustomMessage?.(NAMESPACE,senderId,data)}catch{}}
  function recordReceiverEvent(event,detail={}){const row={at:new Date().toISOString(),event:String(event),...detail};receiverEvents.push(row);if(receiverEvents.length>30)receiverEvents.shift();for(const senderId of knownSenderIds)reply(senderId,{type:'RECEIVER_EVENT',receiverBuild:RECEIVER_BUILD,...row});return row}
  function receiverDiagnostics(){return {receiverStartedAt,lastReceiverEvent:receiverEvents.at(-1)||null,videoTestStatus:videoTest?.status||{running:false}}}
  function primerStatus(){return {decoderState:primerState,decoderFrames:primerFrames,decoderGame:primerGameId,decoderAttempt:primerAttempt}}
  function publishPrimer(){for(const senderId of knownSenderIds)reply(senderId,{type:'DECODER',receiverBuild:RECEIVER_BUILD,...primerStatus()})}
  function mediaFailureDetails(video,reason,error){return {reason,effectKey:video?.dataset?.effectKey||'',source:(video?.currentSrc||video?.src||video?.querySelector?.('source')?.src||'').split('/').pop().slice(0,160),mediaErrorCode:Number(video?.error?.code)||0,mediaErrorMessage:String(video?.error?.message||error?.message||'').slice(0,160),errorName:String(error?.name||'').slice(0,80),readyState:Number(video?.readyState)||0,networkState:Number(video?.networkState)||0,currentTime:Number(video?.currentTime)||0,videoWidth:Number(video?.videoWidth)||0,videoHeight:Number(video?.videoHeight)||0,decodedFrames:Number(video?._decodedFrames)||0,paused:Boolean(video?.paused),ended:Boolean(video?.ended)}}
  function removePrimer(){primerGeneration+=1;clearTimeout(primerTimer);clearTimeout(primerRetryTimer);primerTimer=null;primerRetryTimer=null;if(primerVideo?._frameRequest&&primerVideo.cancelVideoFrameCallback)primerVideo.cancelVideoFrameCallback(primerVideo._frameRequest);primerVideo?.pause();primerVideo?.remove();primerVideo=null}
  function armPrimer(gameId){removePrimer();primerGameId=String(gameId??'');primerState='armed';primerFrames=0;primerAttempt=0;publishPrimer()}
  function finishPrimer(state){if(primerState==='ready'||primerState==='failed')return;removePrimer();primerState=state;publishPrimer();setTimeout(()=>lastData&&render(lastData),0)}
  function retryOrFailPrimer(reason,error){if(primerState!=='starting'&&!primerState.startsWith('playing-'))return;recordReceiverEvent('media_failure',{phase:'primer',attempt:primerAttempt,...mediaFailureDetails(primerVideo,reason,error)});if(primerAttempt===1){removePrimer();primerState='retrying';publishPrimer();const generation=primerGeneration;primerRetryTimer=setTimeout(()=>{if(generation===primerGeneration&&primerState==='retrying')startPrimer(1)},0)}else finishPrimer('failed')}
  function startPrimer(speed){
    if(primerState!=='armed'&&primerState!=='retrying')return;
    removePrimer();primerAttempt+=1;primerFrames=0;primerState='starting';primerVideo=document.createElement('video');
    const video=primerVideo,generation=primerGeneration,isCurrent=()=>generation===primerGeneration&&primerVideo===video;
    primerVideo.className='decoder-primer';video.muted=true;video.playsInline=true;video.preload='auto';video.defaultPlaybackRate=speed;video.playbackRate=speed;video.src='assets/divide-v87.mp4?v=97';document.body.appendChild(video);
    primerTimer=setTimeout(()=>{if(isCurrent())retryOrFailPrimer('primer_timeout')},4000);
    video.addEventListener('playing',()=>{if(!isCurrent())return;video._sawPlaying=true;primerState=`playing-${speed}x`;publishPrimer();if(video.requestVideoFrameCallback){const countFrames=(now,metadata)=>{if(!isCurrent())return;primerFrames=Math.max(primerFrames,Number(metadata.presentedFrames)||0);if(primerFrames===1||primerFrames===3)publishPrimer();video._frameRequest=video.requestVideoFrameCallback(countFrames)};video._frameRequest=video.requestVideoFrameCallback(countFrames)}});
    video.addEventListener('ended',()=>{if(!isCurrent())return;if(primerFrames>=3||!video.requestVideoFrameCallback)finishPrimer('ready');else if(primerFrames===0&&video._sawPlaying&&video.currentTime>=.12&&video.readyState>=2&&video.videoWidth>0&&video.videoHeight>0){recordReceiverEvent('frame_callback_fallback',{phase:'primer',evidence:'completed_playback',...mediaFailureDetails(video,'frame_callback_missing')});finishPrimer('ready')}else retryOrFailPrimer('insufficient_frames')});
    video.addEventListener('error',()=>{if(isCurrent())retryOrFailPrimer('media_error')});
    try{const started=video.play();if(started?.catch)started.catch(error=>{if(isCurrent())retryOrFailPrimer('play_rejected',error)})}catch(error){if(isCurrent())retryOrFailPrimer('play_rejected',error)}
  }
  const videoTest=window.createCastVideoTest?.({
    report:status=>{recordReceiverEvent('video_test',status);for(const senderId of knownSenderIds)reply(senderId,{type:'VIDEO_TEST_STATUS',receiverBuild:RECEIVER_BUILD,...status})},
    done:()=>{if(lastData)render(lastData)}
  })||null;
  let videoTestOwner='';
  function handleVideoTest(data,senderId){
    if(!videoTest){reply(senderId,{type:'VIDEO_TEST_STATUS',state:'unavailable',running:false});return}
    if(data.action==='stop'){videoTest.stop('user');return}
    if(data.action!=='start')return;
    if(!videoTest.running){clearEffects();removePrimer();if(primerState!=='ready'&&primerState!=='failed'){primerState='armed';primerFrames=0;primerAttempt=0}videoTestOwner=senderId}
    videoTest.start();
  }
  const systemEvents=cast.framework.system?.EventType||{};
  if(systemEvents.SENDER_CONNECTED)context.addEventListener(systemEvents.SENDER_CONNECTED,event=>recordReceiverEvent('sender_connected',{senderId:event.senderId||''}));
  if(systemEvents.SENDER_DISCONNECTED)context.addEventListener(systemEvents.SENDER_DISCONNECTED,event=>{recordReceiverEvent('sender_disconnected',{senderId:event.senderId||'',reason:String(event.reason||'')});knownSenderIds.delete(event.senderId||'');if(event.senderId===videoTestOwner)videoTest?.stop('sender_disconnected')});
  if(systemEvents.SHUTDOWN)context.addEventListener(systemEvents.SHUTDOWN,event=>recordReceiverEvent('shutdown',{reason:String(event.reason||'')}));
  context.addCustomMessageListener(NAMESPACE,event=>{const data=event.data||{},senderId=event.senderId||'';if(senderId)knownSenderIds.add(senderId);if(data.type==='VIDEO_TEST'){handleVideoTest(data,senderId);return}if(data.type==='HELLO'){reply(senderId,{type:'READY',receiverBuild:RECEIVER_BUILD,...receiverDiagnostics(),...primerStatus()});return}if(data.type==='PING'){reply(senderId,{type:'PONG',seq:Number(data.seq)||0,receiverBuild:RECEIVER_BUILD,...receiverDiagnostics(),...primerStatus()});return}if(data.type==='STATE'){const seq=Number(data.seq)||0,last=lastSequenceBySender.get(senderId)||0;if(seq>last){lastSequenceBySender.set(senderId,seq);render(data.scoreboard)}reply(senderId,{type:'ACK',seq,receiverBuild:RECEIVER_BUILD,...primerStatus()});return}render(data)});
  recordReceiverEvent('receiver_started',{receiverBuild:RECEIVER_BUILD});
  context.start();
})();

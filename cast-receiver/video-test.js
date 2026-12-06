// User-requested hardware rendering comparison; no inference of visible pixels.
window.createCastVideoTest = ({report,done}) => {
  let running=false,phase='',generation=0,root=null,video=null,timer=null,gap=null;
  const source='assets/bust-v92.mp4?v=97';
  const details=v=>({currentTime:Number(v?.currentTime)||0,readyState:Number(v?.readyState)||0,videoWidth:Number(v?.videoWidth)||0,videoHeight:Number(v?.videoHeight)||0,mediaErrorCode:Number(v?.error?.code)||0});
  function emit(state,extra={}){report({state,phase,running,source,...extra})}
  function removeVideo(){clearTimeout(timer);timer=null;if(video){const old=video;video=null;old.pause();old.removeAttribute('src');try{old.load()}catch{}old.remove()}}
  function stop(reason='user'){
    if(!running)return false;
    generation++;clearTimeout(gap);gap=null;removeVideo();root?.remove();root=null;running=false;emit(reason==='completed'?'completed':'canceled',{reason});phase='';done();return true;
  }
  function stage(index,token){
    if(!running||token!==generation)return;
    removeVideo();phase=index===0?'plain':'styled';root.className=phase;
    root.querySelector('h1').textContent=index===0?'1 of 2 — PLAIN VIDEO':'2 of 2 — STYLED OVERLAY';
    root.querySelector('p').textContent='Watch for moving artwork, not just an ending image. Each clip plays once.';
    const holder=root.querySelector('.player-fx');
    video=document.createElement('video');const current=video;
    current.className='fx-video fx-bust-video ready';current.muted=true;current.playsInline=true;current.preload='auto';current.src=source;holder.appendChild(current);
    let settled=false;
    const advance=reason=>{
      if(settled||!running||token!==generation||video!==current)return;
      settled=true;emit('stage_ended',{reason,...details(current)});removeVideo();
      if(index===0){root.querySelector('p').textContent='Next: the same video with the scoreboard styling.';gap=setTimeout(()=>stage(1,token),1000)}else stop('completed');
    };
    current.addEventListener('playing',()=>{if(running&&token===generation&&video===current)emit('playing',details(current))});
    current.addEventListener('ended',()=>advance('ended'));
    current.addEventListener('error',()=>advance('media_error'));
    timer=setTimeout(()=>advance('timeout'),15000);
    emit('stage_started');
    try{const promise=current.play();promise?.catch?.(()=>advance('play_rejected'))}catch{advance('play_rejected')}
  }
  function start(){
    if(running){emit('already_running');return false}
    running=true;const token=++generation;
    root=document.createElement('section');root.id='castVideoTest';root.innerHTML=`<style>
#castVideoTest{position:fixed;inset:0;z-index:2147483646;background:#071536;color:white;padding:7vh 6vw;font:24px system-ui}
#castVideoTest h1{font-size:3vw;margin:0 0 2vh}#castVideoTest p{font-size:1.5vw;margin:0 0 6vh}
#castVideoTest .player{position:relative;width:100%;height:18vh;margin:0;background:#142537;border-radius:1vw}
#castVideoTest.plain .player,#castVideoTest.plain .player-fx{contain:none!important;transform:none!important;filter:none!important;mix-blend-mode:normal!important;overflow:visible!important}
#castVideoTest.plain video{opacity:1!important;visibility:visible!important;clip-path:none!important;transform:none!important;filter:none!important;mix-blend-mode:normal!important;background:black!important}
</style><h1></h1><p></p><article class="player video-active"><span class="player-fx has-effect has-video fx-stage-bust"></span><span class="video-trim" aria-hidden="true"></span></article>`;
    document.body.appendChild(root);emit('started');stage(0,token);return true;
  }
  return {start,stop,get running(){return running},get status(){return {running,phase}}};
};

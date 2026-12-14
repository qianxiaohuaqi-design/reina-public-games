import {Match} from './match.js'
import {clearPath,clamp} from './space.js'
import {createAudio} from './audio.js'
import {createStage} from './stage.js'
import {createMenu,$} from './menu.js'
import {profile} from './profile.js'
import {story,signal,archiveScreen} from './archive.js'

function start(){
 const canvas=$('view'),diag=story?document.documentElement.hasAttribute('data-qa'):location.hash==='#qa'
 let storage
 try{storage=window.localStorage}catch{}
 const user=profile(storage,matchMedia('(prefers-reduced-motion: reduce)').matches)
 if(story)user.settings.light=1
 const s=user.settings,audio=createAudio(),stage=createStage(canvas,$('hud'),s)
 let mode='menu',quality=s.quality,pausedForShot=false,dirty=true
 let last=0,acc=0,ending=0,waiting='',fps=0,elapsed=0,frames=0,renderCount=0,ticks=0
 const keys=new Set(),held={fire:false,ads:false}
 let tap=false,events=[],retryLock='',leaving=false
 const m=new Match(e=>{
  stage.event(e,m);audio.event(e,m)
  if(diag){
   events.push({type:e.type,kind:e.hit?.kind,kill:e.kill,slot:m.slot,time:m.time});if(events.length>120)events.shift()
  }
 })
 const menu=createMenu(user,muted=>{
  audio.setVolume(muted?0:s.vol/100)
  if(quality!==s.quality){quality=s.quality;stage.resize()}
  dirty=true
 })
 function release(){
  tap=held.fire=held.ads=false;keys.clear();acc=last=elapsed=frames=0
 }
 function display(next){
  mode=next;waiting='';release();dirty=true;menu.display(mode,m)
  if(next!=='play'&&document.pointerLockElement===canvas)document.exitPointerLock()
  if(story)archiveScreen(mode,m)
 }
 function prepare(){
  clearTimeout(ending);stage.reset();m.reset();events=[];ticks=0
 }
 function pause(){
  if(mode!=='play'||m.done)return
  audio.pause();display('paused')
 }
 function finish(){
  user.finish(m);display('end')
  ending=setTimeout(()=>audio.pause(),2050)
 }
 function cancelLock(){
  if(!waiting)return
  retryLock=waiting
  waiting='';$('start').disabled=false
  $('notice').textContent='鼠标未锁定。请稍等一秒再点击，或在独立的 Chrome、Edge 窗口中打开。'
  audio.pause()
  signal('unlock')
 }
 function locked(){
  if(document.pointerLockElement!==canvas){if(mode==='play')pause();return}
  if(!waiting){if(mode!=='play')document.exitPointerLock();return}
  if(waiting==='new')prepare()
  retryLock=''
  display('play')
  if(m.phase==='ready')audio.event({type:'tick'},m)
  if(audio.status==='unavailable')menu.message('音频设备不可用，已进入静音模式')
 }
 function enter(resume){
  if(waiting||mode==='play'||leaving)return
  waiting=resume?'resume':'new';$('start').disabled=true
  clearTimeout(ending)
  if(!resume)audio.pause()
  audio.unlock()
  try{
   if(story)canvas.focus({preventScroll:true})
   const lock=canvas.requestPointerLock()
   lock?.catch(cancelLock)
  }catch{cancelLock()}
 }
 document.addEventListener('pointerlockchange',locked)
 document.addEventListener('pointerlockerror',cancelLock)
 $('start').onclick=()=>enter(mode==='paused')
 $('retry').onclick=()=>enter(false)
 $('return').onclick=()=>{
  audio.pause()
  if(story){
   if(leaving)return
   leaving=true;waiting='';clearTimeout(ending);release()
   signal('leave',{won:m.phase==='won',score:m.score,ended:m.done})
   return
  }
  prepare();display('menu')
 }
 const active=()=>mode==='play'&&!pausedForShot&&document.pointerLockElement===canvas
 document.addEventListener('mousemove',e=>{
  if(!active())return
  const dx=e.movementX,dy=e.movementY
  if(!Number.isFinite(dx+dy))return
  const gain=.00203*s.sens/100*Math.min(1,m.fov/70)
  m.yaw+=dx*gain;m.pitch=clamp(m.pitch-dy*gain,-1.48,1.48)
  stage.turn(dx,dy)
 })
 document.addEventListener('mousedown',e=>{
  if(!active())return
  if(e.button===0){held.fire=true;tap=true}
  if(e.button===2)held.ads=true
  e.preventDefault()
 })
 document.addEventListener('mouseup',e=>{
  if(e.button===0)held.fire=false
  if(e.button===2)held.ads=false
 })
 document.addEventListener('contextmenu',e=>{if(mode==='play'||e.target===canvas)e.preventDefault()})
 const bound=new Set(['KeyW','KeyS','KeyA','KeyD','KeyR','KeyL','KeyM','Digit1','Digit2','Digit3','ShiftLeft','ShiftRight','Tab','Escape','KeyP'])
 addEventListener('keydown',e=>{
  if(!active()||!bound.has(e.code))return
  e.preventDefault()
  if(e.repeat||keys.has(e.code))return
  keys.add(e.code)
  if(e.code.startsWith('Digit'))m.select(Number(e.code.at(-1))-1)
  if(e.code==='Escape'||e.code==='KeyP')pause()
  if(e.code==='KeyR')m.reload()
  if(e.code==='KeyL')menu.cycle()
  if(e.code==='KeyM')menu.toggleSound()
 })
 addEventListener('keyup',e=>keys.delete(e.code))
 function blur(){if(waiting)cancelLock();pause()}
 addEventListener('blur',blur)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)blur();last=0})
 addEventListener('resize',()=>{stage.resize();dirty=true})
 canvas.addEventListener('webglcontextlost',()=>{
  pause();$('loading').hidden=false;$('loading').querySelector('p').textContent='图形设备已断开，请刷新页面重新进入。'
  signal('error')
 })
 const input={},ui={}
 const dt=1/120
 function simulate(delta){
  acc+=delta
  input.forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
  input.side=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
  input.run=keys.has('ShiftLeft')||keys.has('ShiftRight')
  input.ads=held.ads
  while(acc>=dt&&!m.done){
   input.fire=held.fire||tap;tap=false
   const digit=Math.ceil(m.timer)
   m.step(dt,input);ticks++
   if(m.phase!=='active'&&!m.done&&Math.ceil(m.timer)<digit)audio.event({type:'tick'},m)
   acc-=dt
  }
  if(m.done)finish()
 }
 function render(delta){
  Object.assign(ui,{light:s.light,fps,showScore:keys.has('Tab'),best:user.best,reduced:s.reduce,story})
  stage.frame(m,delta,mode,ui);renderCount++;dirty=false
  if(diag)window.__THREE_GAME_DIAGNOSTICS__={renderer:stage.diagnostics(),phase:m.phase,mode}
 }
 function loop(now){
  if(leaving)return
  if(!document.hidden){
   const delta=last?Math.max(0,(now-last)/1000):0
   if(mode==='play'&&!pausedForShot){
    if(delta>1)pause()
    else if(delta>0){
     elapsed+=delta;frames++
     if(elapsed>=.5){fps=Math.round(frames/elapsed);elapsed=frames=0}
     simulate(delta)
    }
   }
   const animated=mode==='play'||(mode==='menu'&&!s.reduce&&!story)
   if(dirty||animated||pausedForShot)render(pausedForShot||!animated?0:Math.min(.1,delta))
   last=now
  }
  requestAnimationFrame(loop)
 }
 if(diag){
  // Test-only immutable snapshots. Browser progression tests use normal input.
  window.tideStatus=()=>({
   mode,locked:document.pointerLockElement===canvas,elapsed:m.elapsed,time:m.time,wave:m.wave,timer:m.timer,phase:m.phase,
   x:m.p.x,y:m.p.y,z:m.p.z,yaw:m.yaw,pitch:m.viewPitch,slot:m.slot,ads:m.ads,sprint:m.sprint,changing:m.changing,
   shots:m.shots,hits:m.hits,crits:m.crits,kills:m.kills,score:m.score,best:user.best,ammo:[...m.ammo],hp:m.hp,shield:m.shield,
   muted:menu.muted,audio:audio.status,light:s.light,fps,renderCount,ticks,events:events.slice(-18),tab:keys.has('Tab'),
   gain:.00203*s.sens/100*Math.min(1,m.fov/70),
   enemies:m.enemies.map(d=>({x:d.x,y:d.y,z:d.z,id:d.id,seen:clearPath(d,m.p)})),renderer:stage.diagnostics()
  })
  window.__THREE_GAME_TEST_HOOKS__={
   setPausedForScreenshot(on){pausedForShot=on;dirty=true},
   setState(name){
    if(!['active-play','late-wave','night'].includes(name))throw Error('Unknown capture')
    prepare();display('play')
    m.wave=name==='late-wave'?3:1;m.startWave()
    s.light=name==='night'?2:name==='late-wave'?1:0
    for(let i=0;i<102;i++)m.step(dt,{})
    render(0);return {state:name}
   }
  }
 }
 display('menu')
 render(0)
 $('loading').hidden=true
 if(story){
  canvas.tabIndex=-1
  window.beginArchive=()=>enter(retryLock?retryLock==='resume':mode==='paused')
  signal('ready')
 }
 requestAnimationFrame(loop)
}
try{start()}catch(e){
 signal('error')
 $('loading').querySelector('p').textContent='无法创建三维画面，请使用启用图形加速的桌面 Chrome 或 Edge。'
 console.error(e)
}

// All sounds are generated locally. Audio randomness never touches the match seed.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const jitter=()=>.974+Math.random()*.052
const MAX_VOICES=72

export function createAudio(){
 let ctx,bus,master,noise,volume=.7,active=false,unavailable=false,foot=1
 const voices=new Set()
 const safe=p=>p?.catch?.(()=>{})
 function setVolume(n){
  if(!Number.isFinite(n))return
  volume=clamp(n,0,1)
  if(master)master.gain.setTargetAtTime(volume,ctx.currentTime,.016)
 }
 function init(){
  const Audio=globalThis.AudioContext||globalThis.webkitAudioContext
  if(!Audio){unavailable=true;return}
  ctx=new Audio({latencyHint:'interactive'})
  bus=ctx.createDynamicsCompressor()
  bus.threshold.value=-15;bus.knee.value=13;bus.ratio.value=5
  bus.attack.value=.002;bus.release.value=.139
  master=ctx.createGain();master.gain.value=volume
  bus.connect(master);master.connect(ctx.destination)

  // Reuse one noise table for all transients and the slowly shifting sea air.
  noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*3.75),ctx.sampleRate)
  const data=noise.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
  const wind=ctx.createBufferSource(),wash=ctx.createBiquadFilter(),flow=ctx.createOscillator()
  const mod=ctx.createGain(),bed=ctx.createGain()
  wind.buffer=noise;wind.loop=true
  wash.type='bandpass';wash.frequency.value=424;wash.Q.value=.66
  flow.frequency.value=.093;mod.gain.value=185
  flow.connect(mod);mod.connect(wash.frequency)
  bed.gain.value=.047
  wind.connect(wash);wash.connect(bed);bed.connect(bus)
  wind.start();flow.start()
 }
 function unlock(){
  if(unavailable)return
  try{
   if(!ctx||ctx.state==='closed'){
    voices.clear()
    init()
   }
   if(unavailable)return
   active=true
   // Always enqueue resume, including when a recent suspend is still pending.
   return safe(ctx.resume())
  }catch{
   active=false;unavailable=true
   if(ctx)try{safe(ctx.close())}catch{}
  }
 }
 function clear(group){
  for(const v of voices){
   if(group&&v.group!==group)continue
   v.source.stop()
   v.output.disconnect()
   voices.delete(v)
  }
 }
 function pause(){
  active=false
  if(!ctx||ctx.state==='closed'||unavailable)return
  clear()
  return safe(ctx.suspend())
 }
 // Envelopes and delayed notes all use the audio clock. Stopping the group
 // also cancels future notes, even when the page lost focus mid-transition.
 function voice(type,startHz,endHz,level,length,at,pan,group,attack=.003){
  if(voices.size>=MAX_VOICES)return
  const filtered=type==='noise'
  let source,oscillator,tail
  if(filtered){
   source=ctx.createBufferSource();source.buffer=noise
   const band=ctx.createBiquadFilter()
   band.type='bandpass';band.Q.value=.77
   source.connect(band);oscillator=band.frequency;tail=band
  }else{
   source=ctx.createOscillator();source.type=type
   oscillator=source.frequency;tail=source
  }
  oscillator.setValueAtTime(startHz,at)
  if(startHz!==endHz)oscillator.exponentialRampToValueAtTime(endHz,at+length*.83)
  const g=ctx.createGain()
  g.gain.setValueAtTime(.00001,at)
  g.gain.linearRampToValueAtTime(level,at+attack)
  g.gain.exponentialRampToValueAtTime(.0001,at+length)
  tail.connect(g)
  let output=g
  if(pan&&ctx.createStereoPanner){
   output=ctx.createStereoPanner();output.pan.value=clamp(pan,-1,1);g.connect(output)
  }
  output.connect(bus)
  const v={source,group,output}
  voices.add(v)
  source.onended=()=>{voices.delete(v);source.disconnect();output.disconnect()}
  if(filtered)source.start(at,Math.random()*(noise.duration-length))
  else source.start(at)
  source.stop(at+length+.004)
 }
 function event(e,match={}){
  if(!ctx||!active||!volume||ctx.state==='closed'||!e)return
  const now=ctx.currentTime+.002
  const ratio=jitter(),slot=e.slot??match.slot??0
  const panOf=source=>{
   if(!source||!match.p)return 0
   const dx=source.x-match.p.x,dz=source.z-match.p.z
   const yaw=match.yaw||0
   return .83*(dx*Math.cos(yaw)+dz*Math.sin(yaw))/Math.max(.5,Math.hypot(dx,dz))
  }
  const note=(type,f,to,g,d,t=0,p=0,a=.003)=>voice(type,f,to,g,d,now+t,p,e.type,a)
  const sine=(...args)=>note('sine',...args)
  const tri=(...args)=>note('triangle',...args)
  const air=(...args)=>note('noise',...args)
  const bell=(f,g,d,t=0,p=0)=>sine(f,f*.996,g,d,t,p)
  const click=(t,p,f=1)=>{
   air(6500*f,1950*f,.21,.062,t,p)
   tri(1150*f,380*f,.082,.068,t+.003,p)
   bell(3210*f,.038,.072,t+.006,p)
  }
  function ending(notes,spacing,gain){
   notes.forEach((f,i)=>{
    const t=.07+spacing*i,p=i%2===0?-.16:.16
    bell(f,gain,.72,t,p)
    bell(f*2.005,gain*.36,.38,t+.018,-p)
    sine(f*.5,f*.5,gain*.6,.8,t,0,.03)
   })
  }
  switch(e.type){
   case 'pulse':{
    // Three distinct signatures: a two-note ripple, a long glass sweep,
    // and an interrupted rising arc. Keep the centre clear for hit cues.
    if(slot===0){
     sine(288*ratio,60,.31,.162)
     tri(1060*ratio,246,.102,.111,.002,-.14)
     air(5100,780,.145,.086,.003,.16)
     sine(624*ratio,305,.074,.153,.033,.22)
    }else if(slot===1){
     sine(168*ratio,39,.36,.53)
     tri(1750*ratio,99,.153,.337,.005,-.12)
     air(7010,478,.227,.381,0,.21)
     sine(1318,1318,.079,.427,.019,.28)
     sine(1976,988,.062,.59,.048,-.28)
     air(1190,284,.135,.62,.083,-.26,.031)
    }else{
     tri(467*ratio,1318,.127,.071,0,-.27)
     sine(410*ratio,77,.26,.173)
     air(3300,6700,.166,.065,.003)
     tri(927*ratio,189,.112,.134,.032,.29)
     sine(1730*ratio,540,.058,.112,.043,.15)
    }
    const hit=e.hit
    if(hit?.kind==='core'){
     bell(1480,.126,.135,.032,-.09)
     bell(2217,.129,.23,.068,.09)
     bell(2960,.046,.173,.084)
    }else if(hit?.kind==='body'){
     air(3900,1550,.234,.097,.028)
     bell(1087,.103,.102,.036)
    }else if(hit?.kind==='wall'||hit?.kind==='deck'){
     const t=.039+Math.min(.08,(hit.t||0)*.002)
     air(2760,820,.114,.121,t,.24)
     bell(1613*ratio,.038,.117,t+.01,.24)
    }
    if(e.kill){
     sine(225,52,.224,.314,.051)
     air(2060,177,.264,.39,.05)
     bell(988,.088,.25,.114,-.26)
     bell(1480,.072,.297,.173,.26)
    }
    break
   }
   case 'reload':{
    clear('reload')
    const d=match.weapon?.cycle||1.36
    click(0,.24,.79);click(.077,.18,1.11)
    air(1450,370,.17,.327,d*.21,-.29,.024)
    sine(162,626,.079,d*.57,d*.3,.1,.148)
    click(d*.71,-.21,.62)
    click(d*.88,.18,.95)
    break
   }
   case 'charged':
    clear('reload');bell(1046,.097,.156);bell(1568,.066,.183,.033);break
   case 'select':
    clear('reload');clear('select')
    air(497,2130,.186,.179,0,.25,.02)
    click(.078,.19,[1,.77,1.26][slot]||1)
    bell([784,523,988][slot]||784,.066,.125,.107);break
   case 'step':{
    foot=-foot
    const run=match.sprint||0,p=foot*.24
    sine(156*ratio,57,.115+.056*run,.147,0,p)
    air(632,164,.26+.105*run,.18,0,p)
    air(4200,1734,.077,.089,.028,p)
    bell((foot<0?720:751)*ratio,.032,.158,.013,p)
    break
   }
   case 'orb':{
    const p=panOf(e.orb),dist=e.orb&&match.p?Math.hypot(e.orb.x-match.p.x,e.orb.z-match.p.z):8
    const scale=1/(1+.052*dist)
    tri(258*ratio,873,.148*scale,.263,0,p,.016)
    sine(514*ratio,1218,.101*scale,.274,.018,p,.013)
    air(623,2045,.171*scale,.251,0,p,.025)
    break
   }
   case 'hurt':{
    const p=panOf(e.source)
    sine(145,41,.311,.333)
    air(2168,116,.36,.367,0,p)
    if(match.shield>0){tri(958,322,.11,.202,.01,p);bell(1921,.063,.191,.036,p)}
    else{tri(186,67,.164,.311,.015,p);sine(115,48,.134,.279,.127)}
    break
   }
   case 'tick':bell(784,.099,.138);bell(1568,.032,.117,.014);break
   case 'wave':
    clear('tick');clear('rest')
    tri(392,784,.115,.24);bell(1046,.118,.31,.068);bell(1568,.063,.24,.109);break
   case 'rest':
    clear('reload');air(380,1880,.116,.76,0,.14,.104)
    ending([523.25,659.25,784],.108,.091);break
   case 'won':
    clear('reload');clear('tick')
    ending([392,523.25,659.25,784,1046.5],.142,.131)
    air(1470,378,.179,1.1,.58,0,.041);break
   case 'lost':
    clear('reload');clear('tick')
    ending([392,311,261.63,196],.191,.127)
    sine(131,58,.207,.93,.218,0,.062);break
  }
 }
 return {unlock,event,setVolume,pause,get status(){return unavailable?'unavailable':ctx?.state||'idle'}}
}


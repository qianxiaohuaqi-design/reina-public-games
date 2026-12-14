import * as T from 'three'
import {createRig,createDrone} from './models.js'
import {createWorld} from './world.js'
import {createFX} from './fx.js'
import {createHUD} from './hud.js'
import {clamp} from './space.js'
import {Match} from './match.js'

export function createStage(canvas,overlay,settings){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
 renderer.autoClear=false
 renderer.info.autoReset=false
 const scene=new T.Scene()
 const cam=new T.PerspectiveCamera(70,1,.042,500)
 const world=createWorld(scene,renderer),rig=createRig()
 // Shared, low-contrast sky and horizon light for brushed and enameled metal.
 // Three generates the roughness mip chain once for the two passes.
 const env=document.createElement('canvas')
 env.width=512;env.height=256
 const painter=env.getContext('2d'),sky=painter.createLinearGradient(0,0,0,256)
 for(const [t,color] of [[0,'#859eb6'],[.28,'#aab9bf'],[.48,'#ede2d5'],[.5,'#6d858a'],[.61,'#19242c'],[1,'#32363a']])sky.addColorStop(t,color)
 painter.fillStyle=sky;painter.fillRect(0,0,512,256)
 for(const x of [39,140,213,412]){
  painter.fillStyle='#253848';painter.fillRect(x,105,60,44)
  painter.fillStyle='#c3dbce';painter.fillRect(x+4,111,52,2)
  painter.fillStyle='#ffecd3';painter.fillRect(x+10,88,38,4)
 }
 const skyMap=new T.CanvasTexture(env)
 skyMap.mapping=T.EquirectangularReflectionMapping;skyMap.colorSpace=T.SRGBColorSpace
 scene.environment=rig.scene.environment=skyMap
 rig.scene.environmentIntensity=.36
 const hud=createHUD(overlay),fx=createFX(scene)
 const backdrop=new T.Group(),actors=new T.Group()
 const shadow=document.createElement('canvas')
 shadow.width=shadow.height=128
 const ctx=shadow.getContext('2d'),fade=ctx.createRadialGradient(64,64,1,64,64,64)
 fade.addColorStop(0,'rgba(0,12,29,.72)');fade.addColorStop(.34,'rgba(0,12,29,.42)');fade.addColorStop(1,'rgba(0,12,29,0)')
 ctx.fillStyle=fade;ctx.fillRect(0,0,128,128)
 const contact=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadow),transparent:true,depthWrite:false})
 const plane=new T.PlaneGeometry(2.13,2.13)
 const fleet=[3,3,2].map((n,type)=>Array.from({length:n},()=>{
  const drone=createDrone(type)
  const ground=new T.Mesh(plane,contact)
  ground.rotation.x=-Math.PI/2
  actors.add(drone.root,ground)
  return {...drone,ground}
 }))
 const cover=[createDrone(0),createDrone(1),createDrone(2)]
 for(const d of cover)backdrop.add(d.root)
 scene.add(actors,backdrop)
 const pulses=[],origin=new T.Vector3(),direction=new T.Vector3(),point=new T.Vector3()
 let elapsed=0,light=-1,swayX=0,swayY=0
 function resize(){
  const w=innerWidth,h=innerHeight
  const d=Math.min(2,devicePixelRatio*settings.quality,Math.sqrt(4500000/(w*h)))
  renderer.setPixelRatio(d);renderer.setSize(w,h,false)
  world.resize(w,h,settings.quality)
  for(const c of [cam,rig.camera]){c.aspect=w/h;c.updateProjectionMatrix()}
  hud.resize(w,h,Math.min(devicePixelRatio,2))
 }
 function event(e,m){
  hud.event(e,m)
  if(e.type==='pulse')pulses.push(e)
  if(e.type==='wave'||e.type==='rest'){pulses.length=0;fx.reset()}
 }
 function reset(){
  pulses.length=0;fx.reset();hud.reset();swayX=swayY=0
 }
 function turn(dx,dy){
  swayX=clamp(swayX-dx*.012,-1,1);swayY=clamp(swayY+dy*.012,-1,1)
 }
 function coverView(){
  const time=settings.reduce?0:elapsed
  const narrow=clamp((1.48-cam.aspect)*1.14,0,1)
  cam.position.set(11+Math.sin(time*.17)*.41,8.6,18)
  cam.fov=53+9*narrow
  cam.lookAt(-13+15*narrow,9.6-6*narrow,-27)
  cam.updateProjectionMatrix();cam.updateMatrixWorld()
  const positions=[[.25,-.17,5.4],[-.03,.21,10.6],[.76,-.03,9.75]]
  cover.forEach((d,i)=>{
   const [x,y,depth]=positions[i]
   const dx=x*(1-narrow*.45)+Math.sin(time*.54+i*3)*.021
   const dy=y+narrow*.48+Math.sin(time*1.43+i*1.6)*.026
   point.set(dx,dy,.2).unproject(cam).sub(cam.position).normalize()
   d.root.position.copy(cam.position).addScaledVector(point,depth)
   d.root.lookAt(cam.position)
   d.root.rotateY(-.45+i*.16+.07*Math.cos(time*.7))
   d.root.rotateZ(-.25+i*.29+.085*Math.sin(time*1.7+i))
   d.update(time,0,.32)
  })
 }
 const counts=[0,0,0]
 function frame(m,dt,mode,ui){
  elapsed+=dt
  if(light!==settings.light){
   light=settings.light;world.setLight(light)
   scene.environmentIntensity=[.27,.21,.078][light]
   rig.scene.environmentIntensity=[.46,.38,.14][light]
  }
  world.update(dt,elapsed)
  const menu=mode==='menu'
  backdrop.visible=menu;actors.visible=!menu
  if(menu)coverView()
  else{
   cam.fov=m.fov
   cam.position.set(m.p.x,settings.reduce?1.58:m.p.y,m.p.z)
   const roll=settings.reduce?0:Math.sin(m.time*38)*m.hurt*m.hurt*.009
   cam.rotation.set(m.viewPitch,-m.yaw,roll,'YXZ')
   cam.updateProjectionMatrix();cam.updateMatrixWorld()
   counts.fill(0)
   for(const e of m.enemies){
    const d=fleet[e.variant][counts[e.variant]++]
    d.root.visible=d.ground.visible=true
    d.root.position.set(e.x,e.y,e.z);d.root.rotation.y=e.heading
    d.ground.position.set(e.x,.012,e.z)
    d.update(m.time+e.id,e.hit,e.charge)
   }
   for(let i=0;i<3;i++)for(let j=counts[i];j<fleet[i].length;j++){
    const d=fleet[i][j]
    d.root.visible=d.ground.visible=false
   }
   swayX*=Math.exp(-dt*11);swayY*=Math.exp(-dt*11)
   const scale=settings.reduce?.18:1
   rig.update(dt,{slot:m.slot,time:m.time,ads:m.ads,speed:m.speed*scale,sprint:m.sprint,
    kick:m.kick*scale,flash:m.flash*(settings.reduce?.6:1),reload:m.changing?1-m.changing/m.weapon.cycle:0,
    swap:m.swap,ammo:m.ammo[m.slot],swayX:swayX*scale,swayY:swayY*scale,light})
   // The hand model has its own lens. Reproject its tip through the scene lens.
   if(pulses.length){
    rig.camera.updateMatrixWorld()
    rig.tip.getWorldPosition(origin).project(rig.camera)
    direction.set(origin.x,origin.y,.1).unproject(cam).sub(cam.position).normalize()
    for(const e of pulses){
     origin.copy(cam.position).addScaledVector(direction,Math.min(.69,e.hit.t*.72))
     fx.pulse(e,origin)
    }
    pulses.length=0
   }
   fx.update(dt,m)
  }
  renderer.info.reset()
  renderer.clear()
  renderer.render(scene,cam)
  if(!menu){
   renderer.clearDepth();renderer.render(rig.scene,rig.camera)
   if(mode==='play')hud.draw(m,ui)
  }
 }
 function diagnostics(){
  const {calls,triangles}=renderer.info.render
  return {calls,drawCalls:calls,triangles,...renderer.info.memory,pixelRatio:renderer.getPixelRatio(),dpr:renderer.getPixelRatio(),
   shadowLights:1,shadowMapSize:2048,postPasses:0}
 }
 resize()
 // Submit the first shader variants while the loading cover is still up.
 // This isolated scene never dispatches gameplay or sound events.
 const warm=new Match()
 warm.startWave()
 warm.hurt=1;warm.flash=1
 const target=warm.enemies[0]
 event({type:'pulse',slot:0,kill:true,points:135,hit:{kind:'core',t:12,target,point:target}},warm)
 event({type:'hurt',source:target},warm)
 frame(warm,0,'play',{light:settings.light,fps:0,best:0,reduced:false})
 reset()
 return {frame,event,turn,resize,reset,diagnostics}
}

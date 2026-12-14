import * as T from 'three';
import { glow, PI } from './models/kit.js';
import { counter } from './models/readout.js';
import { buildEmitter, ends, hues } from './models/emitters.js';
export { createDrone } from './models/drone.js';

const mix=T.MathUtils.lerp;
const positions=[
  [.229,-.208,-.652,.112,.075,-.026],
  [.228,-.214,-.652,.106,.063,-.025],
  [.204,-.181,-.653,.136,.098,-.035]
];
const focusedY=[-.141,-.156,-.148];

// This secondary scene keeps the animated first-person geometry independent
// of world depth and field of view. The same tip drives light and projection.
export function createRig(){
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(56,16/9,.025,4);
  const pivot=new T.Group(), tip=new T.Object3D();
  pivot.name='First-person gauntlet';
  tip.name='Pulse origin';
  const kits=[0,1,2].map(buildEmitter);
  for(const item of kits)pivot.add(item.root);
  const screen=counter();
  screen.mesh.position.set(0,.0265,.1819);
  screen.mesh.rotation.x=-.28;
  pivot.add(screen.mesh,tip);
  const burst=glow(hues[0],.35,0), core=glow(0xffffff,.143,0);
  const flashLight=new T.PointLight(hues[0],0,.74,1.6);
  tip.add(burst,core,flashLight);
  const fill=new T.HemisphereLight(0xe7f8ff,0x8194a0,1.36);
  const key=new T.DirectionalLight(0xfff5e3,2.08);
  key.position.set(-2.3,4,2.9);
  const edge=new T.DirectionalLight(0xc8ecff,2.21);
  edge.position.set(3,1.2,-4);
  scene.add(pivot,fill,key,edge);
  let phase=0, currentLight=-1, currentSlot=-1;
  function update(dt,state){
    const {slot=0,time=0,ads=0,speed=0,sprint=0,kick=0,flash=0,reload=0,swap=0,ammo=0,
      swayX=0,swayY=0,light=0}=state;
    if(currentSlot!==slot){
      kits.forEach(({root},i)=>root.visible=slot===i);
      burst.material.color.setHex(hues[slot]);
      flashLight.color.setHex(hues[slot]);
      currentSlot=slot;
    }
    if(light!==currentLight){
      key.color.setHex([0xfff5e3,0xffc078,0x84b6ff][light]);
      edge.color.setHex([0xc8ecff,0xffdda6,0x28efff][light]);
      fill.color.setHex([0xe7f8ff,0xa9bce3,0x7a9cc8][light]);
      key.intensity=[2.08,2.0,1.13][light];
      fill.intensity=[1.36,1.09,.82][light];
      currentLight=light;
    }
    const {cell,orbit,shimmer}=kits[slot];
    // Blend spring and locomotion inputs without forcing a synthetic clock on pause.
    phase+=Math.min(dt,.05)*(8.1+5.2*sprint)*Math.min(1,speed*1.65);
    const move=speed*(1-ads*.9), breath=1-ads*.83;
    const side=Math.sin(phase)*move, rise=Math.cos(2*phase)*move;
    const cycle=Math.sin(PI*reload), lift=cycle*cycle;
    const [x,y,z,ry,rx,rz]=positions[slot];
    const width=Math.min(1,camera.aspect/1.54);
    const shift=(1-width)*.2;
    pivot.position.set(
      x*(1-ads)*width+(.012+.009*sprint)*side+Math.sin(time*1.64)*.0028*breath
          -.09*lift-.057*sprint+.018*swayX*breath,
      mix(y,focusedY[slot],ads)+(.009+.006*sprint)*rise+.0042*Math.sin(time*2.1)*breath
          -.063*sprint-.29*swap-.008*lift-.011*swayY*breath-shift*.45,
      z+.035*ads+.054*kick-.038*lift-.022*sprint-shift
    );
    pivot.rotation.set(
      rx*(1-ads)+kick*.085+rise*.014+.04*cycle-.29*swap-.061*sprint-.057*swayY*breath,
      ry*(1-ads)*width+.41*sprint+.33*lift+.016*side+.067*swayX*breath,
      rz*(1-ads)+.026*side-.32*sprint-.72*lift-.43*swap-.024*kick,'YXZ'
    );
    cell.rotation.z=time*.63+reload*PI*4+kick*.38;
    cell.position.y=.136*lift;
    cell.rotation.x=.37*cycle;
    orbit.rotation.z=-time*(1.1+.39*slot)+reload*PI*2-kick*.37;
    orbit.position.z=[-.443,-.473,-.144][slot]+kick*.018+.01*Math.sin(time*2.1);
    shimmer.position.y=.047+cell.position.y;
    shimmer.material.opacity=.17+.06*Math.sin(time*3.4)+lift*.43+flash*.4;
    tip.position.z=ends[slot];
    burst.visible=core.visible=flash>.001;
    core.material.opacity=flash;
    burst.material.opacity=flash;
    burst.scale.setScalar(.26+.19*flash);
    flashLight.intensity=flash*.095;
    screen.update(slot,ammo,reload);
  }
  update(0,{});
  return {scene,camera,tip,update};
}

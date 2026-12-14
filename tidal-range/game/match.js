import {START} from './layout.js';
import {move,trace,clamp,DRONE_R,clearPath,route,distance} from './space.js';
const PILOT_R=.45,SEPARATION=PILOT_R+DRONE_R;

export const tools=[
 {name:'流光',mode:'连续脉冲',size:32,delay:.099,power:27,cycle:1.42,kick:.0075,zoom:50},
 {name:'折镜',mode:'棱镜聚焦',size:7,delay:.72,power:86,cycle:1.76,kick:.026,zoom:23},
 {name:'弧闪',mode:'高速电弧',size:18,delay:.145,power:40,cycle:1.08,kick:.011,zoom:54}
];
export const names=['巡游机','迅行机','重装机'];
const patterns=[
 [[0,9,0],[-11,1,0],[12,6,0]],
 [[0,-5,2],[6,6,1],[-12,12,0],[-2,-12,1]],
 [[-3,6,1],[12,4,2],[-12,-5,2],[4,-17,0],[18,-24,1],[-24,0,1]]
];
export const soften=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
export function direction(yaw,pitch){
 const c=Math.cos(pitch);
 return {x:Math.sin(yaw)*c,y:Math.sin(pitch),z:-Math.cos(yaw)*c};
}
export class Match{
 constructor(emit=()=>{}){
  this.emit=emit;this.reset();
 }
 reset(){
  Object.assign(this,{p:{...START,y:1.58},yaw:0,pitch:0,lift:0,ads:0,speed:0,sprint:0,
   vx:0,vz:0,walk:0,kick:0,flash:0,bloom:0,hurt:0,slot:0,ammo:tools.map(w=>w.size),
   swap:0,changing:0,cool:0,hp:100,shield:60,score:0,kills:0,crits:0,hits:0,shots:0,
   time:0,elapsed:0,phase:'ready',timer:3,clearIn:0,wave:1,enemies:[],orbs:[],seed:820});
 }
 random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
 get done(){return this.phase==='won'||this.phase==='lost';}
 get weapon(){return tools[this.slot];}
 get viewPitch(){return clamp(this.pitch+this.lift,-1.51,1.51);}
 get spread(){return (this.speed*.017+this.bloom)*(1-this.ads*.87);}
 get fov(){return 70+6*this.sprint-(70-this.weapon.zoom)*this.ads;}
 select(n){
  if(this.done||this.slot===n||!tools[n])return;
  this.changing=0;this.slot=n;this.swap=1;this.ads=0;this.kick=0;this.flash=0;this.bloom=0;
  this.cool=Math.max(this.cool,.205);this.emit({type:'select'});
 }
 reload(){
  if(this.done||this.changing||this.ammo[this.slot]===this.weapon.size||this.swap>.25)return;
  this.changing=this.weapon.cycle;this.emit({type:'reload'});
 }
 startWave(){
  this.phase='active';this.timer=90;
  this.enemies=patterns[this.wave-1].map(([x,z,variant],id)=>{
   const hp=[90,75,152][variant];
   return {id,x,z,y:1.58,variant,hp,max:hp,heading:Math.atan2(this.p.x-x,this.p.z-z),
    hit:0,charge:0,delay:1.65+id*.41,route:[],planIn:0,age:0};
  });
  this.emit({type:'wave'});
 }
 pulse(){
  const w=this.weapon,theta=this.random()*Math.PI*2,r=Math.sqrt(this.random())*this.spread;
  const v=direction(this.yaw+Math.sin(theta)*r,this.viewPitch+Math.cos(theta)*r);
  const hit=trace(this.p,v,this.enemies);
  this.ammo[this.slot]--;this.shots++;this.cool+=w.delay;
  this.kick=1;this.flash=1;this.bloom=Math.min(.033,this.bloom+.009);
  this.lift=Math.min(.074,this.lift+w.kick*(1-.5*this.ads));
  const e=hit.target,critical=hit.kind==='core';
  let points=0;
  if(e){
   this.hits++;if(critical)this.crits++;
   e.hp-=w.power*(critical?2.5:1);e.hit=1;
   points=critical?35:10;
   if(e.hp<=0){
    this.enemies.splice(this.enemies.indexOf(e),1);this.kills++;points+=100+e.variant*25;
   }
   this.score+=points;
  }
  this.emit({type:'pulse',slot:this.slot,hit,points,kill:e?.hp<=0});
 }
 step(dt,keys={}){
  if(this.done)return;
  this.time+=dt;
  if(!this.clearIn)this.timer-=dt;
  this.swap=Math.max(0,this.swap-dt*4.95);this.cool=Math.max(0,this.cool-dt);
  this.flash=Math.max(0,this.flash-dt*13);this.hurt=Math.max(0,this.hurt-dt*2);
  this.kick*=Math.exp(-dt*14);this.lift*=Math.exp(-dt*9);this.bloom*=Math.exp(-dt*6.4);
  if(this.changing>0){
   this.changing=Math.max(0,this.changing-dt);
   if(!this.changing){this.ammo[this.slot]=this.weapon.size;this.emit({type:'charged'});}
  }
  this.ads=soften(this.ads,keys.ads&&!this.changing&&!this.swap?1:0,18,dt);
  if(this.phase!=='active'){
   if(this.timer<=0)this.startWave();
   return;
  }
  // Keep the last pulse and breakup visible at the point of contact before resetting the camera.
  if(this.clearIn){
   this.clearIn=Math.max(0,this.clearIn-dt);
   if(this.clearIn)return;
   if(this.wave===patterns.length){
    this.phase='won';this.emit({type:'won'});return;
   }
   this.phase='rest';this.wave++;this.timer=4;
   Object.assign(this,{p:{...START,y:1.58},yaw:0,pitch:0,lift:0,shield:60,hp:Math.min(100,this.hp+30),
    ammo:tools.map(w=>w.size),changing:0,speed:0,sprint:0,vx:0,vz:0,walk:0,hurt:0});
   this.emit({type:'rest'});return;
  }
  this.elapsed+=dt;this.pilot(dt,keys);
  if(keys.fire&&!this.changing&&!this.cool){
   if(this.ammo[this.slot])this.pulse();else this.reload();
  }
  if(!this.enemies.length){
   this.orbs.length=0;
   this.score+=Math.ceil(this.timer)*2;
   this.clearIn=.32;return;
  }
  for(const e of this.enemies)this.fly(e,dt);
  this.advanceOrbs(dt);
  if(this.hp<=0||this.timer<=0){this.phase='lost';this.emit({type:'lost'});}
 }
 pilot(dt,k){
  const f=k.forward||0,s=k.side||0,len=Math.hypot(f,s),dash=k.run&&len&&!k.fire&&!k.ads&&!this.changing;
  const speed=(dash?8.6:5.1)*(1-.46*this.ads)/Math.max(1,len);
  const a=Math.sin(this.yaw),b=Math.cos(this.yaw);
  this.vx=soften(this.vx,(a*f+b*s)*speed,len?17:24,dt);
  this.vz=soften(this.vz,(-b*f+a*s)*speed,len?17:24,dt);
  const x=this.p.x,z=this.p.z;
  move(this.p,this.vx*dt,this.vz*dt,PILOT_R);
  for(const e of this.enemies){
   const d=distance(this.p,e);
   if(d>=SEPARATION||!d)continue;
   const push=(SEPARATION-d)/d;
   move(this.p,(this.p.x-e.x)*push,(this.p.z-e.z)*push,PILOT_R);
  }
  // If a wall or second drone blocks the slide, keep the last valid position.
  for(const e of this.enemies)if(distance(this.p,e)<SEPARATION-1e-7){
   this.p.x=x;this.p.z=z;break;
  }
  const travel=Math.hypot(this.p.x-x,this.p.z-z);
  this.speed=soften(this.speed,Math.min(1,travel/(5.1*dt)),18,dt);
  this.sprint=soften(this.sprint,dash?this.speed:0,16,dt);
  this.walk+=travel;
  if(this.walk>1.86){this.walk-=1.86;this.emit({type:'step'});}
  this.p.y=1.58+Math.sin(this.walk*3.378)*.021*this.speed*(1-this.ads);
 }
 fly(e,dt){
  const p=this.p,d=distance(e,p),see=clearPath(e,p),type=e.variant;
  e.age+=dt;e.hit*=Math.exp(-dt*15);e.y=1.58+Math.sin(e.age*2.18+e.id)*.115;
  e.planIn-=dt;
  const pursue=!see||d>[10.5,7.8,13][type];
  let x=0,z=0;
  if(pursue){
   if(e.planIn<=0||!e.route.length){
    e.route=route(e,p);e.planIn=.44+e.id*.02;
   }
   const pt=e.route[0];
   if(pt){
    const dist=distance(pt,e);
    if(dist<.08)e.route.shift();
    else {x=(pt.x-e.x)/dist;z=(pt.z-e.z)/dist;}
   }
  }else{
   e.route.length=0;
   const toward=d<4.4?-1:0,side=Math.sin(e.age*1.23+e.id*4)*(type===1?.83:.48);
   const dx=(p.x-e.x)/(d||1),dz=(p.z-e.z)/(d||1);
   x=toward*dx-side*dz;z=toward*dz+side*dx;
  }
  for(const other of this.enemies){
   if(e===other)continue;
   const r=distance(e,other);
   if(r>0&&r<2.25){
    const force=(2.25-r)/r*1.45;x+=(e.x-other.x)*force;z+=(e.z-other.z)*force;
   }
  }
  const speed=[2.95,4.4,2.35][type]*dt*(1-.7*e.charge)/Math.max(1,Math.hypot(x,z));
  // Stay inside the same configuration space used by the corner graph.
  const tx=e.x+x*speed,tz=e.z+z*speed;
  const max=28-DRONE_R;
  if(Math.abs(tx)<=max&&Math.hypot(tx-p.x,e.z-p.z)>=SEPARATION&&clearPath(e,{x:tx,z:e.z},DRONE_R))e.x=tx;
  if(Math.abs(tz)<=max&&Math.hypot(e.x-p.x,tz-p.z)>=SEPARATION&&clearPath(e,{x:e.x,z:tz},DRONE_R))e.z=tz;
  e.heading=Math.atan2(p.x-e.x,p.z-e.z);
  e.delay-=dt;
  if(e.delay<=0&&d<19&&clearPath(e,p)){
   e.charge+=dt/(type===2?1.04:.76);
   if(e.charge>=1){
    const rate=[11.6,13,10][type];
    const orb={x:e.x,y:e.y,z:e.z,vx:Math.sin(e.heading)*rate,vz:Math.cos(e.heading)*rate,
      life:3,damage:[10,8,16][type],source:{x:e.x,z:e.z}};
    this.orbs.push(orb);this.emit({type:'orb',orb});
    e.delay=1.8+this.random()*.85;e.charge=0;
   }
  }else e.charge=0;
 }
 advanceOrbs(dt){
  for(let i=this.orbs.length-1;i>=0;i--){
   const o=this.orbs[i];o.life-=dt;
   const q={x:o.x+o.vx*dt,z:o.z+o.vz*dt};
   if(o.life<=0||!clearPath(o,q)){this.orbs.splice(i,1);continue;}
   o.x=q.x;o.z=q.z;
   if(distance(o,this.p)<.53){
    const shielded=Math.min(this.shield,o.damage);
    this.shield-=shielded;this.hp=Math.max(0,this.hp-o.damage+shielded);
    this.hurt=1;this.emit({type:'hurt',source:o.source});this.orbs.splice(i,1);
   }
  }
 }
}


import * as T from 'three';
import { ink, slate, steel, light, snow, yellow, orange, aqua, white, kit } from './station.js';
import { random } from './deck.js';

const PI=Math.PI, TAU=2*PI;
function ringScene(scene){
  const dock=new T.Group();
  dock.position.set(4,15,-38);
  dock.rotation.y=-.09;
  dock.name='Tide gate';
  scene.add(dock);
  const base=kit(dock,false);
  const {box,put}=base;
  const turn=new T.Group();
  turn.name='Induction rotor';
  dock.add(turn);
  const rotor=kit(turn,false);
  function arc(kit,c,n,index,r,w,d,z,arcWidth=.986,m='paint',bias=0) {
    const a=TAU*(index+bias)/n;
    kit.box(c,-Math.sin(a)*r,Math.cos(a)*r,z,2*r*Math.tan(PI/n)*arcWidth,w,d,0,0,a,m);
  }
  for(let i=0; i<64;i++){
    arc(base,ink,64,i,12.06,3.15,2.44,0,1.02);
    arc(base,steel,64,i,13.59,.25,2.62,0,.996);
    arc(base,(i+2)%16<4?yellow:snow,64,i,12.7,1.5,.61,1.46,.973);
    arc(base,steel,64,i,11.36,.98,.5,1.32,.97);
    arc(base,aqua,64,i,11.69,.13,.16,1.7,1.01,'glow');
    arc(base,slate,64,i,10.26,.54,.51,.63,1);
    if(i%4!==0)arc(base,white,64,i,10.13,.11,.1,.96,.94,'glow');
    if(i%8===0) {
      arc(base,slate,64,i,12.33,4.13,3.41,.16,1.33);
      arc(base,light,64,i,13,2.58,.4,1.88,1.35);
      arc(base,orange,64,i,12.56,2.7,.26,2.16,.7);
      arc(base,ink,64,i,11.06,1.49,.47,1.94,1.47);
      for(let j=-1;j<=1;j++)arc(base,aqua,64,i,11.13+j*.28,.108,.118,2.18,.95,'glow');
    } else {
      arc(base,ink,64,i,12.87,.1,.09,1.79,.56,'trim');
      arc(base,steel,64,i,13.16,.07,.09,1.79,.56,'trim');
    }
    if(i%4===2){
      arc(base,steel,64,i,13.81,.47,1.87,.11,.63);
      arc(base,white,64,i,13.83,.2,.11,1.1,.46,'glow');
    }
  }
  for(let i=0;i<48;i++){
    arc(rotor,slate,48,i,9.29,.64,1.24,0,1);
    if(i%12!==11) {
      arc(rotor,aqua,48,i,9.24,.27,.076,.65,.978,'glow');
      arc(rotor,i%12<3?yellow:light,48,i,9.62,.37,.18,.65,.986);
    }
    if(i%12<8)arc(rotor,white,48,i,8.73,.053,.079,.56,1.02,'glow');
    if(i%6===0){
      arc(rotor,ink,48,i,9.45,1.19,1.36,.01,.49);
      arc(rotor,orange,48,i,9.46,.51,.42,.7,.39);
    }
  }
  rotor.bake();
  // Thin animated energy field inside the rotor, with a transparent centre.
  const bloom=new T.Mesh(new T.RingGeometry(5.8,11.4,104),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock:{value:0},strength:{value:1}},
    vertexShader:`varying vec2 xy;
      void main(){xy=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 xy;uniform float clock, strength;
      void main(){
        float r=length(xy);
        float glow=exp(-1.16*abs(r-9.18));
        float f=atan(xy.y,xy.x)*6.+r*4.5-clock*1.38;
        gl_FragColor=vec4(.07,.82,1.,glow*(.56+.21*sin(f))*strength);
      }`
  }));
  bloom.position.z=1.04;
  dock.add(bloom);
  box(ink,0,-15.85,0,42,5,9.8);
  box(snow,0,-13.94,0,41.4,1.8,10.3);
  box(slate,0,-13,0,42,.43,10.67);
  box(aqua,0,-13.4,5.17,41,.11,.13,0,0,0,'glow');
  for(const s of [-1,1]) {
    box(steel,s*12.8,-8.6,0,2.84,12.7,4.06,0,0,-s*.22);
    box(ink,s*12.83,-8.73,2.03,1.86,11.9,.34,0,0,-s*.22);
    box(yellow,s*12.7,-9.43,2.22,.97,10.76,.45,0,0,-s*.22);
    box(steel,s*16.3,-7.8,0,2.18,10,3.2);
    box(snow,s*16.3,-7.9,1.61,1.86,9.8,.64);
    box(orange,s*16.3,-3.56,0,2.25,.95,3.84);
    box(ink,s*16.3,-2.33,0,1.21,1.78,2);
    put('pipe',steel,s*16.3,-.2,0,.21,4.19,.21);
    put('pipe',0xff9250,s*16.3,1.92,0,.29,.32,.29,0,0,0,'glow');
    for(let j=0;j<4;j++) {
      box(ink,s*16.32,-11.32+j*1.76,1.98,1.15,.41,.22);
      box(aqua,s*16.32,-11.32+j*1.76,2.12,.22,.13,.1,0,0,0,'glow');
    }
    put('pipe',steel,s*9,-12.21,0,4.6,2.76,4.6);
    put('pipe',orange,s*9,-11.36,0,4.89,.32,4.89);
    put('pipe',slate,s*9,-10.73,0,3.5,1.1,3.5);
  }
  base.bake();
  return {turn,bloom};
}

// An outlying turbine field and low offshore service platforms add parallax.
// Only the twelve rotors move; towers and distant structures share batches.
export function offshore(scene){
  const tide=ringScene(scene);
  const rnd=random(78), k=kit(scene,false);
  const rotors=[];
  const {put,box}=k;
  for(let i=0;i<13;i++) {
    const a=TAU*(i+.5)/13+.044;
    const r=74+rnd()*65;
    const x=Math.sin(a)*r,z=-Math.cos(a)*r,h=20+rnd()*15;
    put('pipe',ink,x,-2,z,6,4.3,6);
    put('pipe',yellow,x,.05,z,6.13,.58,6.13);
    put('cone',snow,x,h*.5,z,2.62,h,2.62);
    put('pipe',orange,x,2.14,z,2.66,1.36,2.66);
    box(snow,x,h,z,2.3,1.9,3.24,0,-a,0);
    const outer=new T.Group(), blade=new T.Group();
    scene.add(outer);
    outer.position.set(x,h,z);
    outer.rotation.y=-a+.32;
    outer.add(blade);
    blade.position.z=1.7;
    blade.rotation.z=rnd()*TAU;
    const geo=kit(blade,false);
    geo.put('bead',snow,0,0,.21,2.24,2.24,2.76);
    for(let b=0;b<3;b++){
      const theta=TAU*b/3,len=h*.616;
      const nx=-Math.sin(theta),ny=Math.cos(theta);
      geo.put('cone',snow,nx*len*.52,ny*len*.52,0,1.31,len,.59,0,0,theta);
      geo.box(orange,nx*len*1.044,ny*len*1.044,0,.57,len*.074,.23,0,0,theta);
    }
    geo.bake();
    rotors.push([blade,.19+rnd()*.256]);
  }
  for (let j=0;j<8;j++) {
    const a=TAU*(j+.39)/8;
    const r=50+rnd()*49, x=Math.sin(a)*r, z=Math.cos(a)*r;
    box(ink,x,-1.6,z,19,4.8,11);
    box(steel,x,.66,z,20,1.79,12);
    for(let i=-1;i<=1;i++) {
      const h=2.9+rnd()*3.63;
      put('pipe',light,x+i*5,h*.5+1.51,z,4.46,h,4.46);
      put('pipe',steel,x+i*5,h+1.6,z,4.69,.4,4.69);
      put('pipe',j%2?yellow:slate,x+i*5,h+.41,z,4.53,.61,4.53);
    }
    const mast=5+rnd()*13;
    box(slate,x+8,1.73+mast*.5,z,1.6,mast,1.7);
    box(yellow,x+8,mast,z,1.68,1.56,1.8);
    put('pipe',light,x+8,mast+3,z,.16,4.5,.16);
    put('pipe',0xff7434,x+8,mast+5.3,z,.27,.46,.27,0,0,0,'glow');
    box(aqua,x,1.38,z+(z>0?-1:1)*6,18.8,.13,.12,0,0,0,'glow');
  }
  for(let j=0;j<83;j++){
    const a=j*TAU/83,r=108+rnd()*100;
    const h=4+rnd()*6+10*Math.max(0,Math.sin(a*4));
    k.put('bead',0x507389,Math.sin(a)*r,-4,Math.cos(a)*r,30+rnd()*45,h*1.92,23+rnd()*25,0,a,.27*(rnd()-.5));
  }
  k.bake();
  return {
    change(i){tide.bloom.material.uniforms.strength.value=[.86,1,1.25][i];},
    tick(dt,t){
      tide.turn.rotation.z=-t*.12;
      tide.bloom.material.uniforms.clock.value=t;
      for(const [obj,speed] of rotors)obj.rotation.z+=speed*dt;
    }
  };
}

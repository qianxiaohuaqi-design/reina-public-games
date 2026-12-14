import * as T from 'three';
import {hues} from './models/emitters.js';

const V = T.Vector3, PI = Math.PI, TAU=PI*2;
const tones = hues.map(h => new T.Color(h));
const fire = new T.Color(0xff4823), gold = new T.Color(0xffbc49);
const ice = new T.Color(0xfffbe4), ash = new T.Color(0x182e38);
const FLASH=0, BEAM=1, RIPPLE=2, ORB=3, SCORCH=4;
const clamp = t => Math.min(1,Math.max(0,t));

// A single depth-tested quad batch handles trails, surface stamps and halos.
// Rays expand in camera space, marks instead use a basis on the hit surface.
function lightBatch(scene) {
  const capacity=512, stride=13;
  const data = new T.InstancedInterleavedBuffer(new Float32Array(capacity*stride),stride);
  data.setUsage(T.DynamicDrawUsage);
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(
    [-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  for (const [name,n,offset] of [['fromPt',3,0],['toPt',3,3],['tint',3,6],['params',4,9]]) {
    geo.setAttribute(name,new T.InterleavedBufferAttribute(data,n,offset));
  }
  geo.instanceCount=0;
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,depthWrite:false,transparent:true,toneMapped:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    vertexShader:`
      attribute vec3 fromPt, toPt, tint;
      attribute vec4 params;
      varying vec2 st;
      varying vec3 tone;
      varying vec3 style;
      void main(){
        st=position.xy;
        tone=tint;
        style=params.yzw;
        float radius=params.x;
        vec4 p=modelViewMatrix*vec4(fromPt,1.);
        if(params.z==1.){
          vec4 q=modelViewMatrix*vec4(toPt,1.);
          vec2 tangent=q.xy*(-p.z)-p.xy*(-q.z);
          float along=st.x*.5+.5;
          p=mix(p,q,along);
          vec2 across=vec2(-tangent.y,tangent.x)/max(.00001,length(tangent));
          float halfWidth=radius*mix(params.w,1.,along)*clamp(-p.z*.21,.23,4.5);
          p.xy+=across*st.y*min(halfWidth,.046*abs(p.z)/projectionMatrix[1][1]);
        }else if(params.z==4.){
          vec3 up=abs(toPt.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.);
          vec3 u=normalize(cross(up,toPt));
          vec3 v=cross(toPt,u);
          p=modelViewMatrix*vec4(fromPt+radius*(u*st.x+v*st.y),1.);
        }else{
          // A point-blank effect must never cover the whole view, even in focus.
          float maxRadius=(params.z==3.?.58:.41)*abs(p.z)/projectionMatrix[1][1];
          p.xy+=st*min(radius,maxRadius);
        }
        gl_Position=projectionMatrix*p;
        // Cancel perspective correction for the transverse coordinate. Otherwise
        // a long near-to-far ribbon pinches along its diagonal triangle seam.
        if(params.z==1.)st.y*=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 tone,style;
      void main(){
        float mode=floor(style.y+.5), aux=style.z, r=length(st);
        float power=style.x, opacity=0.;
        vec3 rgb=tone;
        if(mode==1.){
          float f=abs(st.y*gl_FragCoord.w);
          float core=1.-smoothstep(.055,.29,f);
          float plume=pow(max(1.-f,0.),2.8);
          opacity=(.58*plume+.38*core)*power;
          rgb=(tone*plume+vec3(.57*core))*power;
        }else if(mode==4.){
          float a=atan(st.y,st.x)+aux*12.;
          float d=r*(1.+.084*sin(a*11.)+.07*cos(a*17.)+.09*sin(a*7.));
          float rim=1.-smoothstep(.018,.085,abs(d-.46));
          float burn=1.-smoothstep(.13,.94,d);
          opacity=(burn*.87+rim*.13)*power;
          rgb=mix(vec3(.006,.014,.021),vec3(.067,.093,.107),d)*opacity;
          rgb+=tone*rim*pow(power,11.)*.76;
        }else if(mode==2.){
          float width=max(.014,fwidth(r)*1.15);
          float d=abs(r-.82);
          float rim=1.-smoothstep(width,width+.024,d);
          float sweep=1.-smoothstep(.01,.172,d);
          opacity=power*(rim*.62+sweep*.26);
          rgb=(tone*sweep*.75+vec3(rim*.48))*power;
        }else if(mode==3.){
          float hot=1.-smoothstep(.09,.22,r);
          float shell=1.-smoothstep(.24,.35,r);
          float rim=1.-smoothstep(.006,.028,abs(r-.42));
          float halo=pow(max(1.-r,0.),3.);
          opacity=power*clamp(shell+rim*.77+halo*.48,0.,1.);
          rgb=(tone*(shell+.75*rim+halo)+vec3(1.,.73,.37)*hot)*power;
        }else{
          float glow=pow(max(1.-r,0.),2.46);
          float core=1.-smoothstep(.04,.21,r);
          float spike=(1.-smoothstep(.0,.053,abs(st.y)))*(1.-smoothstep(.05,1.,abs(st.x)));
          opacity=(glow*.61+core*.32)*power;
          rgb=power*(tone*(glow+aux*.38*spike)+vec3(.84*core));
        }
        // Convert the finished light to the display space before premultiplied
        // blending, leaving dark stamp edges free of transparent fringes.
        gl_FragColor=vec4(max(vec3(0.),rgb),clamp(opacity,0.,1.));
        #include <colorspace_fragment>
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geo,material);
  mesh.name='Spectral wakes';
  mesh.frustumCulled=false;
  mesh.renderOrder=6;
  mesh.visible=false;
  scene.add(mesh);
  let count=0;
  function add(mode,a,b,r,c,alpha,aux=0) {
    if (count>=capacity || alpha<=.001 || r<=.00001) return;
    const f=data.array;
    let n=count++*stride;
    f[n++]=a.x;f[n++]=a.y;f[n++]=a.z;
    f[n++]=b.x;f[n++]=b.y;f[n++]=b.z;
    f[n++]=c.r;f[n++]=c.g;f[n++]=c.b;
    f[n++]=r;f[n++]=alpha;f[n++]=mode;f[n]=aux;
  }
  function flush() {
    mesh.visible=!!count;
    geo.instanceCount=count;
    if(count) {
      data.clearUpdateRanges();
      data.addUpdateRange(0,count*stride);
      data.needsUpdate=true;
    }
    count=0;
  }
  return {add,flush};
}

function pool(size) {
  let head=0;
  const items=Array.from({length:size},()=>({
    age:0,span:0,pos:new V(),end:new V(),velocity:new V(),normal:new V(),color:ice
  }));
  function take(span){
    const particle=items[head];
    head=(head+1)%size;
    particle.age=0;
    particle.span=span;
    return particle;
  }
  function clear(){
    head=0;
    for(const p of items)p.span=0;
  }
  return {items,take,clear};
}

export function createFX(scene) {
  const {add,flush}=lightBatch(scene);
  const pulses=pool(8),marks=pool(48),sparks=pool(112),shards=pool(48);
  const metal=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshStandardMaterial({roughness:.43,metalness:.11}),shards.items.length);
  metal.name='Drone ceramic fragments';
  metal.frustumCulled=false;
  metal.count=0;
  metal.visible=false;
  metal.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(metal);
  const pose=new T.Object3D(), a=new V(),b=new V(),c=new V();
  let seed=935;
  function rng(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  function pulse(event,origin) {
    const {hit,slot,kill}=event;
    const p=pulses.take(slot===1?.26:.175);
    const critical=hit.kind==='core';
    p.pos.copy(origin);
    p.end.copy(hit.point);
    p.normal.copy(hit.normal || a.subVectors(p.pos,p.end).normalize());
    p.slot=slot;
    p.hit=hit.kind!=='miss';
    p.kill=kill;
    p.color=tones[slot];
    p.critical=critical;
    p.phase=rng()*PI;
    if(!p.hit)return;
    if(hit.normal){
      const mark=marks.take(7.3);
      mark.pos.copy(p.end).addScaledVector(p.normal,hit.kind==='deck'?.009:.022);
      mark.normal.copy(p.normal);
      mark.radius=(slot===1?.258:.166)*(.86+.27*rng());
      mark.color=p.color;
      mark.phase=rng();
    }
    p.end.addScaledVector(p.normal,.034);
    const n=kill?30:critical?17:slot===1?14:9;
    for(let j=0;j<n;j++){
      const s=sparks.take((kill?.29:.16)+rng()*(kill?.46:.23));
      s.pos.copy(p.end);
      s.color=j%5===0?ice:(j%2===0?gold:p.color);
      s.radius=.024+rng()*.023;
      s.velocity.set(rng()-.5,rng()-.5,rng()-.5).normalize();
      if(hit.normal){
        const dot=s.velocity.dot(p.normal);
        if(dot<0)s.velocity.addScaledVector(p.normal,-2*dot);
      }
      s.velocity.multiplyScalar((1.6+rng()*4.3)*(kill?1.56:1));
      s.velocity.y+=kill?2:.32;
    }
    if(kill){
      for(let i=0;i<15;i++){
        const q=shards.take(.45+rng()*.41);
        q.pos.copy(hit.target||p.end);
        q.velocity.set(rng()-.5,rng()*.8-.16,rng()-.5).multiplyScalar(7);
        q.phase=rng()*TAU;
        q.color=i%3===0?ash:i%3===1?ice:p.color;
        q.radius=.048+rng()*.102;
      }
    }
  }

  function trace(p) {
    const t=p.age/p.span;
    const intensity=1-t;
    const width=[.039,.074,.028][p.slot];
    const gain=intensity*intensity;
    // A short bright front travels inside a fading, full-length wake.
    add(BEAM,p.pos,p.end,width,p.color,gain,.6);
    const progress=clamp(t*1.72);
    a.lerpVectors(p.pos,p.end,Math.max(0,progress-.24));
    b.lerpVectors(p.pos,p.end,Math.min(1,progress+.12));
    add(BEAM,a,b,width*1.54,p.color,gain,.08);
    add(FLASH,b,b,width*2.18,p.color,.49*gain);
    if(p.slot===2&&t<.68) {
      a.copy(p.pos);
      const jitter=Math.min(.085,p.pos.distanceTo(p.end)*.012);
      for(let i=1;i<=12;i++) {
        const u=i/12, q=p.phase+i*11.63;
        b.lerpVectors(p.pos,p.end,u);
        if(i<12) {
          b.x+=Math.cos(q)*jitter;
          b.y+=Math.sin(q*1.83)*jitter;
          b.z+=Math.cos(q*2.91)*jitter;
        }
        add(BEAM,a,b,.018,p.color,gain*.81,.82);
        a.copy(b);
      }
    }
    if(p.hit){
      const size=p.kill?1.78:p.critical?.84:p.slot===1?.64:.42;
      add(FLASH,p.end,p.end,size*(.82+t),p.critical?gold:p.color,gain,1);
      if(p.kill||p.critical||p.slot===1) {
        add(RIPPLE,p.end,p.end,size*(.18+Math.sqrt(t)),p.critical?gold:p.color,intensity*.87);
      }
      if(p.kill) {
        add(FLASH,p.end,p.end,size*.52,ice,gain*.82,1);
        add(RIPPLE,p.end,p.end,size*(.13+t*.69),p.color,gain);
      }
    }
  }
  function integrate(q,dt,gravity) {
    q.pos.addScaledVector(q.velocity,dt);
    q.velocity.y-=gravity*dt;
    if(q.pos.y<.026 && q.velocity.y<0){
      q.pos.y=.026;
      q.velocity.y*=-.29;
      q.velocity.x*=.65;
      q.velocity.z*=.65;
    }
  }
  function update(dt,match) {
    for(const s of marks.items) {
      if(s.age>=s.span)continue;
      add(SCORCH,s.pos,s.normal,s.radius,s.color,(.64+.36*Math.exp(-s.age*7))*clamp((s.span-s.age)*.72),s.phase);
      s.age+=dt;
    }
    for(const p of pulses.items) {
      if(p.age>=p.span)continue;
      trace(p);
      p.age+=dt;
    }
    for(const s of sparks.items) {
      if(s.age>=s.span)continue;
      integrate(s,dt,13.6);
      const remain=1-s.age/s.span;
      c.copy(s.pos).addScaledVector(s.velocity,-.037*remain);
      add(BEAM,c,s.pos,s.radius,s.color,remain,.09);
      add(FLASH,s.pos,s.pos,s.radius*1.59,s.color,remain);
      s.age+=dt;
    }
    let n=0;
    for(const q of shards.items) {
      if(q.age>=q.span)continue;
      integrate(q,dt,12.2);
      const w=q.radius*clamp((q.span-q.age)*5);
      pose.position.copy(q.pos);
      pose.rotation.set(q.phase+q.age*13.7,q.phase*2+q.age*8,q.age*4.83);
      pose.scale.set(w,.43*w,1.36*w);
      pose.updateMatrix();
      metal.setMatrixAt(n,pose.matrix);
      metal.setColorAt(n++,q.color);
      q.age+=dt;
    }
    metal.count=n;
    metal.visible=n>0;
    if(n) {
      metal.instanceMatrix.needsUpdate=true;
      metal.instanceColor.needsUpdate=true;
    }
    for(const o of match.orbs) {
      const r=(o.damage>=16?.61:.51)*(1+.058*Math.sin(o.life*19));
      const len=Math.min(.113,Math.max(0,3-o.life));
      a.set(o.x-o.vx*len,o.y,o.z-o.vz*len);
      add(BEAM,a,o,r*.38,fire,.93,.018);
      for(let j=1;j<=5;j++){
        const f=j/6;
        c.lerpVectors(o,a,f);
        add(FLASH,c,c,r*(.88-f*.75),fire,.5*(1-f));
      }
      add(ORB,o,o,r,fire,1);
    }
    flush();
  }
  function reset(){
    pulses.clear();
    sparks.clear();
    shards.clear();
    marks.clear();
    metal.count=0;
    metal.visible=false;
    seed=935;
    flush();
  }
  return {pulse,update,reset};
}

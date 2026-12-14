import { awningGeometry } from "./cottage-finishes.js";

// Coordinates share the walkable floor. Z points out of the workshop, Y is height above grass.
export function buildWorkshop(k, scene, brickMat) {
  const { T, parent: g, group, box, ball, stamp, mesh, stem, choose, colour, glass, lamp, roofing,
    dark, wood, honey, cream, teal, roofTile, label, vessel, planter, flowers, pane, cloth, panels } = k;
  const beam = 0x906342, light = 0xf0d29e, brass = 0xe2ad62;
  const roofPalette = [0xc88364,0xbc7558,0xce9068,0xb06952,0xc58062,0xc58567];
  const roof = group(g,0,0,0,"Hearth · roof");
  const z = 15.18;
  for (const [x,w] of [[-8.82,7.82],[4.47,12.74]]) {
    box(g,cream,x,4.8,z,w,9.6,.19,0,0,0,k.paint);
    box(g,0xffffff,x,1.08,15.35,w,1.96,.14,0,0,0,panels);
    for (const y of [.14,2.07,7.3,9.38]) box(g,beam,x,y,15.43,w,.21,.34);
    box(g,honey,x,1.95,15.47,w,.08,.27);
    box(g,wood,x,.32,15.39,w,.14,.26);
  }
  box(g,cream,-3.4,8.26,z,3.07,2.68,.19,0,0,0,k.paint);
  box(g,cream,-12.69,4.8,3.65,.12,9.6,23.2,0,0,0,k.paint);
  for (const x of [-12.56,-6.6,-5.12,-1.68,-.22,7.83,10.7]) {
    box(g,beam,x,4.8,15.51,.31,9.6,.36);
    for (const y of [.25,7.3,9.3]) box(g,wood,x,y,15.52,.49,.36,.5);
    for (const d of [-1,1]) box(g,dark,x+d*.38,8.97,15.55,.19,1.14,.17,0,0,-d*.78);
  }
  function peakedRoof(cx,half,rise,tint) {
    const top = 9.62+rise, slope = Math.atan2(rise, half), length = Math.hypot(half,rise);
    const tri = new T.Shape();
    tri.moveTo(-half,0); tri.lineTo(half,0); tri.lineTo(0,rise); tri.closePath();
    mesh(roof, new T.ShapeGeometry(tri), new T.MeshLambertMaterial({color:colour(cream)}),cx,9.57,15.24);
    box(roof,dark,cx,9.55,15.44,2*half,.33,.45);
    for (let i=-4;i<=4;i++){
      const h = rise*(1-Math.abs(i)/5);
      box(roof,beam,cx+i*half/5,9.57+h/2,15.48,i===0?.41:.16,h,.2);
    }
    for(const s of [-1,1]){
      const x = cx+s*half/2, y = 9.64+rise/2;
      box(roof,tint,x,y,4.28,length+1.1,.33,24.42,0,0,-s*slope,k.paint);
      // Ridges have rounded ends that break up the silhouette in grazing light.
      for (let i=0;i<38;i++){
        const from = [cx,top+.17,16.48-i*.65], to = [cx+s*(half+.55),9.65,from[2]];
        stem(roof, choose(roofPalette), from, to, .187);
      }
      for(let i=1;i<=12;i++){
        const t = i/12;
        box(roof, i%2 ? 0xa86955:0x9b604a,cx+s*half*t,top-rise*t+.21,4.28,.085,.09,24.42,0,0,-s*slope,k.paint);
      }
      box(roof,dark,x,y-.13,16.53,length+1.24,.56,.26,0,0,-s*slope);
      box(roof,light,x,y-.21,16.69,length+1.28,.1,.07,0,0,-s*slope);
      box(roof,0xb36d51,x,y+.16,16.7,length+1.4,.23,.29,0,0,-s*slope,k.paint);
      for(let i=1;i<13;i++) {
        ball(roof,0xda9b73,cx+s*(half+.5)*i/12,top+.24-(rise+.13)*i/12,16.72,.135,.135,.1);
      }
    }
    stem(roof,0xae674d,[cx,top+.27,-8.2],[cx,top+.27,17.03],.34);
    ball(roof,light,cx,top+.27,17.04,.195,.195,.08);
  }
  peakedRoof(-.92,11.84,4.18,0xbc7655);
  peakedRoof(20.46,9.63,2.8,0xb46c52);
  const chimney = mesh(roof,new T.BoxGeometry(1.48,4,1.55),brickMat,4.7,12.82,8.83);
  chimney.castShadow = true;
  for(const [y,w] of [[14.48,1.76],[15.08,2]]) box(roof,beam,4.7,y,8.83,w,.29,w);
  box(roof,dark,4.7,15.23,8.83,1.31,.06,1.31);
  const smoke = group(roof,4.7,15.3,8.83);
  const smokeMat = new T.MeshBasicMaterial({color:0xffedda,transparent:true,opacity:.45,depthWrite:false});
  const puffs = new T.InstancedMesh(k.crown,smokeMat,6);
  puffs.instanceMatrix.setUsage(T.DynamicDrawUsage);
  puffs.frustumCulled=false; // instances move outside the source sphere
  smoke.add(puffs);
  const pose = new T.Matrix4();
  let smokeTime;
  function animateSmoke(t,fast) {
    smoke.visible=!fast;
    if(fast || t===smokeTime) return;
    smokeTime=t;
    for(let i=0;i<puffs.count;i++){
      const f=(i/puffs.count+t*.16)%1;
      const r=.59*Math.sin(Math.PI*f)+.13;
      pose.makeScale(r,r,r).setPosition(-f*f*3,f*4.3,.22*Math.sin(t+i));
      puffs.setMatrixAt(i,pose);
    }
    puffs.instanceMatrix.needsUpdate=true;
  }
  animateSmoke(0,false);
  // Round upper window and gold ornament.
  const round = new T.CylinderGeometry(1,1,1,32);
  stamp(roof,round,dark,-.92,11.34,15.57,1.20,.25,1.20,Math.PI/2);
  stamp(roof,round,light,-.92,11.34,15.69,1.09,.1,1.09,Math.PI/2);
  stamp(roof,round,0xf2d4a4,-.92,11.34,15.76,.99,.13,.99,Math.PI/2,0,0,glass);
  box(roof,cream,-.92,11.34,15.85,2,.08,.1);
  box(roof,cream,-.92,11.34,15.85,.08,2,.1);
  const awning = awningGeometry(T);
  const pots = [0x86b99e,0xf3dfbd,0xd48e68,0x729fba,cream];
  for (const [x,w] of [[-9.58,4.66],[3.76,6.95]]) {
    // Keep the glazing recessed and the front edge of the muntins at z=15.52.
    box(g,dark,x,4.57,15.26,w+.54,4.9,.2);
    box(g,0xffffff,x,4.57,15.385,w,4.53,.056,0,0,0,pane);
    for (let i=0;i<=4;i++) {
      const rim=i===0 || i===4;
      box(g,rim ? wood : cream,x+w*(i/4-.5),4.57,15.45,rim ? .17 : .074,4.6,.11);
    }
    for(const y of [2.27,4.14,5.95,6.84]) box(g,cream,x,y,15.46,w+.19,.1,.12);
    // The upper board is deeper for the display jars. The lower one keeps
    // its original front edge so the walkable strip below stays clear.
    const shelfBack = 15.34, frameFront = 15.52;
    for(const [y,front,upper] of [[2.2,16.4,false],[4.12,16.55,true]]) {
      box(g,wood,x,y,(shelfBack+front)/2,w+.62,.22,front-shelfBack);
      box(g,dark,x,y-.15,15.92,w+.46,.09,.49);
      for (const side of [-1,1]) box(g,beam,x+side*w*.41,y-.34,15.91,.13,.48,.13,-.76);
      if (!upper && x>0) continue;
      for (let i=0;i<5;i++) {
        if (!upper && i===2) continue;
        const kind = upper ? [2,0,1,0,2][i] : i%3;
        const scale = upper ? [.87,1,.82,.76,.93][i]*w/5.8 : .80;
        const maxScale = kind===1 ? (upper ? .78 : .66) : scale;
        vessel(g,kind,pots[upper ? i : 4-i],x+w*(i-2)/5,y+.11,(frameFront+front)/2,Math.min(scale,maxScale));
      }
    }
    stamp(g,awning,0xffffff,x,0,0,w+.58,1,1,0,0,0,cloth);
    box(g,wood,x,7.74,15.25,w+.77,.14,.18);
  }

  // Door lives in scene space to share the original opening pivot.
  const door = group(scene,-3.4,.9,15.04,"Workshop green door");
  box(door,teal,0,-1.92,0,2.94,3.05,.22);
  box(door,0xffffff,0,1.44,0,2.67,3.7,.1,0,0,0,pane);
  for(const x of [-1.38,0,1.38]) box(door,teal,x,0,0,x===0?.11:.21,6.82,.26);
  for(const y of [-3.28,-.48,1.5,3.29]) box(door,teal,0,y,.03,2.91,.18,.27);
  for (let i=0;i<8;i++) box(door,0x5f9e8e,-1.15+i*.327,-1.91,.125,.305,2.39,.08);
  for(const y of [-.68,-3.16]) box(door,0x74a896,0,y,.149,2.55,.09,.07);
  box(door,brass,1.1,-.9,.18,.19,.4,.07);
  ball(door,brass,1.1,-.83,.28,.135,.135,.135);
  for (const x of [-5.02,-1.78]) box(g,teal,x,3.47,15.32,.18,6.94,.48);
  box(g,teal,-3.4,7.06,15.38,3.54,.28,.52);
  for (const x of [-5.52,-1.28]) {
    box(g,beam,x,3.79,17.03,.24,7.59,.29);
    box(g,0xb19375,x,.32,17.03,.46,.64,.46);
    box(g,honey,x,7.13,17.03,.43,.16,.51);
    box(g,dark,x,6.83,16.58,.18,1.49,.16,-.79);
  }
  box(g,beam,-3.4,7.65,16.56,5.56,.29,2.78,.22);
  for(let i=-6;i<=6;i++) stamp(g,roofTile,choose(roofPalette),-3.4+i*.44,7.85,16.56,.45,2.95,.43,Math.PI/2+.22,0,0,roofing);
  box(g,dark,-3.4,7.18,17.89,5.94,.32,.3);
  const sign = group(g,-3.4,9.62,17.23,"Kiln sign");
  box(sign,wood,0,-.76,0,4.3,1.43,.2);
  for (const x of [-1.48,1.48]) stem(sign,dark,[x,.5,0],[x,-.14,0],.04);
  label(sign,"小陶屋",0,-.76,.11,4.13,1.27,"#744b35","#fff2d9",true);
  for (const x of [-5.77,-1.03]){
    ball(g,0xf2ca87,x,5.96,17.5,.39,.66,.39,0,0,0,glass);
    for (const y of [5.38,6.55]) box(g,dark,x,y,17.5,.47,.15,.45);
    stem(g,dark,[x,6.6,17.5],[x,7.35,17.5],.033);
    stem(g,0xc47759,[x,5.31,17.5],[x,4.93,17.5],.06);
  }
  for(const [x,n] of [[-11,5],[-7.9,4],[.64,6],[6.35,5]]) {
    const bottom = 5.15;
    for(const s of [-1,1]) stem(g,dark,[x+s*.33,bottom+.64,16.76],[x,7.25,16.76],.024);
    planter(g,0xc5805e,x,bottom,16.76,1.05);
    flowers(g,x,bottom+.74,16.76,1.13,n*3);
    for(let j=0;j<n;j++) {
      const side=j%2 ? 1 : -1;
      stamp(g,k.leaf,j%2 ? 0x71986f : 0x93ac79,x+.32+side*.08,bottom+.54-j*.16,17.05,.16,.22,.12,0,0,side*.55,k.paint,false);
    }
  }
  const chime = group(g,-6.58,7.46,17.02,"Glass wind bell");
  stem(chime,dark,[0,0,0],[0,-1.79,0],.024);
  ball(chime,0x61bdc0,0,-.66,0,.29,.3,.29,0,0,0,k.clay);
  box(chime,0xe24327,0,-1.6,0,.27,.85,.046);
  for(let i=0;i<3;i++) box(chime,cream,0,-1.44-i*.18,.025,.086,.083,.014,0,0,.72);
  for(let i=0;i<26;i++) {
    const p = j=>[-13+j*.96,9.74-Math.abs(Math.sin(j/25*Math.PI*2))*.94,16.84];
    if(i) stem(g,dark,p(i-1),p(i),.018);
    const [x,y,z] = p(i);
    ball(g,0xffde85,x,y-.12,z,.119,.16,.12,0,0,0,lamp,false);
  }
  box(g,0xcdb698,-3.4,.09,16.01,4,.18,1.74,0,0,0,k.paint);
  box(g,0xeddbba,-3.4,.19,15.7,3.35,.16,.99,0,0,0,k.paint);
  // Single radial texture for warm diffusion around glass lamps.
  const glow = document.createElement("canvas");
  glow.width=glow.height=96;
  const ctx=glow.getContext("2d");
  const gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,"rgba(255,210,124,.86)");
  gradient.addColorStop(.36,"rgba(255,168,78,.34)");
  gradient.addColorStop(1,"rgba(255,130,42,0)");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const glowMaterial=new T.SpriteMaterial({ map:new T.CanvasTexture(glow),blending:T.AdditiveBlending,depthWrite:false,transparent:true });
  for(const [x,y,z,s] of [[-5.77,5.96,17.98,3.6],[-1.03,5.96,17.98,3.6],[-.92,11.34,16,4.1],[4.31,2.32,25.58,3.3]]){
    const light=new T.Sprite(glowMaterial);
    light.scale.setScalar(s);light.position.set(x,y,z);g.add(light);
  }
  return { door, smoke, animateSmoke, sign, chime, roof, glowMaterial };
}

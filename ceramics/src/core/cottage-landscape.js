function limestone(T) {
  const positions=[], colours=[], uv=[], indices=[];
  const count=16;
  const curve=n=>Math.sign(n)*Math.abs(n)**.61;
  for (const [radius,height,light] of [[.97,0,.53],[1,.58,.78],[.91,1,.99]]) {
    for (let i=0;i<count;i++) {
      const a=-i*2*Math.PI/count;
      const s=radius*(.982+.018*Math.sin(a*3+.4));
      const x=s*curve(Math.cos(a)),z=s*curve(Math.sin(a));
      positions.push(x,height,z); uv.push((x+1)/2,(z+1)/2);
      colours.push(light,light,light);
    }
  }
  positions.push(0,1,0); colours.push(1,1,1); uv.push(.5,.5);
  for(let i=0;i<count;i++) {
    const j=(i+1)%count;
    for(const offset of [0,count]) {
      const a=offset+i,b=offset+j;
      indices.push(a,b,a+count,b,b+count,a+count);
    }
    indices.push(3*count,2*count+i,2*count+j);
  }
  const geo=new T.BufferGeometry();
  geo.name="Limestone paver";
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colours,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// The outer ring gives both the entrance shot and all walk-around camera angles a horizon.
export function buildLandscape(k, obstacle) {
  const {T,parent:g, random, choose, colour, group, mesh, box, tuft, stamp, stem, flowers, leaf, lite, dark, wood, paint} = k;
  const skyGeo = new T.SphereGeometry(83,32,24);
  const skyColours = new T.BufferAttribute(new Float32Array(skyGeo.attributes.position.count*3),3);
  skyGeo.setAttribute("color",skyColours);
  const sky = mesh(g, skyGeo, new T.MeshBasicMaterial({ vertexColors:true,side:T.BackSide,toneMapped:false,depthWrite:false }),0,0,0);
  sky.renderOrder = -10;
  const cloudMat = new T.MeshBasicMaterial({toneMapped:false});
  const clouds = group(g,0,0,0,"Clouds");
  const hills = new T.MeshBasicMaterial({ toneMapped:false });
  const horizon = group(g,0,0,0,"Foothills");
  const hi = colour(0x83b8d5), low = colour(0xffefd2), deep = colour(0x162456), dusk = colour(0x9470a0);
  const tmp = new T.Color(), top = new T.Color(), bottom = new T.Color();
  function tintSky(night) {
    top.lerpColors(hi,deep,night);
    bottom.lerpColors(low,dusk,night);
    for (let i=0;i<skyColours.count;i++) {
      tmp.lerpColors(bottom,top,Math.min(1, Math.max(0,skyGeo.attributes.position.getY(i)/24+.05)));
      skyColours.setXYZ(i,tmp.r,tmp.g,tmp.b);
    }
    skyColours.needsUpdate = true;
    cloudMat.color.setRGB(1-.91*night,.95-.86*night,.88-.69*night);
    hills.color.setRGB(1-.9*night,1-.82*night,1-.61*night);
  }
  tintSky(0);
  const starsGeo = new T.BufferGeometry();
  const stars = new Float32Array(284*3);
  for(let i=0;i<284;i++) {
    const angle=i*2.399, y=4+54*((i*421)%311/311);
    stars[i*3]=Math.cos(angle)*51;
    stars[i*3+1]=y;stars[i*3+2]=Math.sin(angle)*51;
  }
  starsGeo.setAttribute("position",new T.BufferAttribute(stars,3));
  const starlight=new T.Points(starsGeo,new T.PointsMaterial({size:.156,color:0xffedbf,transparent:true,depthWrite:false}));
  sky.add(starlight);
  for(let i=0;i<27;i++){
    // Keep the ten-unit foothills beyond the back corner of the gallery.
    const a = i/27*Math.PI*2, radius = a > Math.PI*1.5 ? 48 : 42;
    const x = Math.cos(a)*radius+4, z = Math.sin(a)*radius+18;
    const h = 4+random()*8.1;
    stamp(horizon,k.crown,choose([0x90aca8,0x99b7ac,0x87a5a0]),x,0,z,10,h,10,0,0,0,hills,false);
    stamp(horizon,k.crown,choose([0xa7bfbc,0xa2bfc6]),x*1.19,0,(z-18)*1.2+18,13,h+4,13,0,0,0,hills,false);
    if (i%2) for(let m=-2;m<3;m++) {
      stamp(clouds,k.globe,0xffffff,x+m*2,17+h*.32,z,3.1,1+random()*1.45,2.75,0,0,0,cloudMat,false);
    }
  }
  // One colour texture carries meadow, soil and the soft contact shading,
  // including on the fast preset, where the shadow map is disabled.
  const meadow = 0xa6bf88;
  const earth = mesh(g,new T.PlaneGeometry(133,118),new T.MeshLambertMaterial({color:colour(meadow)}),7,-.017,15);
  earth.rotation.x = -Math.PI/2;
  const canvas = document.createElement("canvas");
  canvas.width=1536; canvas.height=648;
  const ctx = canvas.getContext("2d");
  ctx.scale(24,24);
  ctx.translate(24,-15.1);
  ctx.fillStyle="#a6bf88";
  ctx.fillRect(-24,15.1,64,27);
  // Keep canvas grain independent of the landscape seed and the tree layout.
  let seed=32081;
  const grain=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function wash(x,z,w,d,rgb,strength) {
    ctx.save();
    ctx.translate(x,z); ctx.scale(w,d);
    const grad=ctx.createRadialGradient(0,0,0,0,0,1);
    for(const [at,mul] of [[0,1],[.35,.71],[.68,.21],[1,0]]) {
      grad.addColorStop(at,"rgba("+rgb+","+(strength*mul)+")");
    }
    ctx.fillStyle=grad; ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  function shadow(x,z,w,d,a=.3) {
    wash(x,z,w,d,"55,51,35",a);
  }
  function fleck(x,z,w,d,a,tint) {
    ctx.fillStyle=tint;
    ctx.beginPath();ctx.ellipse(x,z,w,d,a,0,Math.PI*2);ctx.fill();
  }
  for(let i=0;i<134;i++) {
    wash(-17+grain()*53,16+grain()*20,2+grain()*5,1+grain()*3,
      i%2?"246,235,164":"90,144,113",.18);
  }
  const blades=["#60866640","#c7d69952","#7c9e7442","#ebe4a954"];
  for(let i=0;i<4400;i++){
    const tint=choose(blades), x=random()*64-24, z=15.1+random()*27;
    const w=.035+random()*.139, d=.011+random()*.025, a=random()*3;
    fleck(x,z,w,d,a,tint);
    if(i%3===0) fleck(x+.064,z+.025,w*.81,d,a+.85,tint);
  }
  function path(points,width) {
    ctx.beginPath();
    points.forEach(([x,z],i)=>i ? ctx.lineTo(x,z):ctx.moveTo(x,z));
    ctx.lineCap="round"; ctx.lineJoin="round";
    for(const [scale,tint] of [[1.16,"#d3c59b50"],[1,"#d5bb8f80"],[.9,"#dac69dbf"],[.79,"#e2d2b2"]]) {
      ctx.lineWidth=width*scale;
      ctx.strokeStyle=tint; ctx.stroke();
    }
  }
  path([[-3.4,15],[-3.5,19],[-3.2,24],[-3.4,32],[0,41]],3.52);
  path([[-3.4,21],[3,21.2],[10,20.8],[18,21],[18,15]],2.82);
  path([[18,21],[21,22],[25,23],[25,17]],2.05);
  path([[-3.3,22],[-7.1,23.3],[-9,21]],1.58);
  for(let i=0;i<5300;i++) {
    const x=grain()*44-13, z=grain()*18+15;
    fleck(x,z,.016+grain()*.058,.009+grain()*.022,grain()*3,i%2?"#fef3c849":"#64483922");
  }

  // Worn, bevelled limestone. The three rims share one geometry, and every
  // top is at the same height as the character's contact shadow.
  const tile=limestone(T);
  const stone=new T.MeshLambertMaterial({ map:paint.map, vertexColors:true });
  const stoneTints=[0xeadfc6,0xf4e7d3,0xddd9c7,0xe7d6bc,0xe2ddd0];
  function step(x,z,w,d){
    const a=(random()-.5)*.065;
    stamp(g,tile,choose(stoneTints),x,0,z,w,.08,d,0,a,0,stone,false);
    shadow(x+.015,z+.035,w*1.34,d*1.49,.36);
    ctx.save();
    ctx.translate(x,z+.036); ctx.rotate(-a);
    ctx.fillStyle="#826c4a40";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w*.97,-d*.97,w*1.94,d*2,.23);
    else ctx.ellipse(0,0,w,d,0,0,Math.PI*2);
    ctx.fill();ctx.restore();
  }
  for(let i=0;i<19;i++) {
    step(-3.4+Math.sin(i*1.7)*.093,17.53+i*1.13,1.09+random()*.13,.478);
    if(i<15) step(-1.32+i*1.245,21+Math.sin(i*.64)*.15,.535,.81+random()*.13);
    if(i<4) step(18,17.87+i*1.084,1.115,.469);
  }
  // Tiny pebbles are painted into the verge, keeping the walkable surface clear.
  for(let i=0;i<86;i++) {
    const main=i<52, side=i%2?-1:1;
    const x=main ? -3.4+side*(1.4+grain()*.36) : -.8+grain()*17;
    const z=main ? 17.35+grain()*13 : 21+side*(1.15+grain()*.26);
    if((main && Math.abs(z-21)<1.15) || Math.abs(x-18)<1.4) continue;
    const a=grain()*3,w=.043+grain()*.079,d=w*(.46+grain()*.32);
    fleck(x,z+.025,w*1.12,d*1.2,a,"#94816c85");
    fleck(x,z,w,d,a,i%3?"#eee2cb":"#bfb9a9");
  }
  const grassMap = new T.CanvasTexture(canvas);
  grassMap.encoding = T.sRGBEncoding;
  grassMap.anisotropy = 4;
  const lawn = mesh(g,new T.PlaneGeometry(64,27),new T.MeshLambertMaterial({map:grassMap}),8,.006,28.6);
  lawn.rotation.x = -Math.PI/2;
  for(let i=0;i<12;i++) shadow(-12+i*3.8,15.5,5.5,3.32,.24);
  for(const [x,z,w,d] of [[-3.4,16.79,2.85,.72],[2.71,17.53,3.1,1.37],[-.54,18.39,.88,.61],[6.13,18.36,1.15,.96],[11.82,25.01,1.84,1.6],[8.22,26.76,2.95,1.15],[22.8,25.66,2.74,2.6],[26.32,16.61,3.13,1.48],[22.43,17.96,1.64,1.52],[-7.27,18.83,1.21,.83],[-7.81,25,1.92,.85],[4.31,25.22,.78,.67]]) {
    shadow(x-.06,z+.1,w*1.23,d*1.33,.16);
    shadow(x,z,w,d,.37);
  }
  for(const [x,z,w,d] of [[-.54,18.39,.46,.37],[6.13,18.36,.72,.69],[4.31,25.22,.41,.36],[-7.27,18.83,.41,.33],[11.82,25.01,.71,.66]]) shadow(x,z,w,d,.48);
  for(const [x,z,w,d] of [[2.71,17.53,1.87,.47],[8.22,26.76,1.69,.35],[26.32,16.61,1.88,.48]]) {
    for(const i of [-1,1]) for(const j of [-1,1]) shadow(x+i*w,z+j*d,.27,.21,.49);
  }

  const pine = [0x547765,0x71966d,0x91ac76,0xaac58c,0xc2d698];
  const cherry = [0xb87d7f,0xd69898,0xe7adac,0xf4c7bd,0xffe6d1];
  // Near foliage has softer, irregular edges and slightly cooler undersides.
  // One shared geometry and material for all four trees, no new textures.
  const foliage=k.crown.clone(), positions=foliage.attributes.position;
  const tint=new T.BufferAttribute(new Float32Array(positions.count*3),3);
  for(let i=0;i<positions.count;i++) {
    const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i);
    const ripple=Math.sin(4*x+2*z)*Math.cos(3*y-z);
    const r=.96+.039*ripple;
    positions.setXYZ(i,x*r,y*r,z*r);
    const l=.87+.16*y+.065*ripple;
    tint.setXYZ(i,l+.026*y,l,l-.04*y);
  }
  foliage.setAttribute("color",tint);
  const leaves=paint.clone();
  leaves.vertexColors=true;
  const softTuft=(owner,c,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,shadow=true) =>
    stamp(owner,foliage,c,x,y,z,sx,sy,sz,rx,ry,rz,leaves,shadow);
  // Distant trees sit entirely beyond the fence and the shadowed play area.
  const farTuft=(owner,c,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0) =>
    tuft(owner,c,x,y,z,sx,sy,sz,rx,ry,rz,paint,false);
  function tree(x,z,s,blossom=false,near=false) {
    const base = near ? group(g,0,0,0,"Tree trunk and roots") : horizon;
    const o = near ? group(base,0,0,0,"Tree canopy") : horizon;
    const palette = blossom ? cherry : pine;
    const crown=near ? softTuft : farTuft;
    const bend = random()*.94-.47;
    const trunk = (from,to,r,owner=o) => stem(owner,dark,[x+s*from[0],s*from[1],z+s*from[2]],[x+s*to[0],s*to[1],z+s*to[2]],s*r,true);
    trunk([0,0,0],[bend,3.3,.15],.37,base);
    let branchRootZ = .1;
    if (near) {
      // Train the crowns away from the eaves. Anchor the courtyard-facing
      // edge, compressing only their depth, with no change to the roots.
      const reach = 3.3*s, front = z+reach, eaves = 17.45;
      if (z-reach < eaves) {
        o.scale.z = (front-eaves)/(2*reach);
        o.position.z = front*(1-o.scale.z);
        // Invert the canopy transform at the joint with the fixed trunk.
        branchRootZ = ((z+.1*s-o.position.z)/o.scale.z-z)/s;
      }
      // A crown can contain both bark and tinted foliage. Keep the original
      // materials intact while briefly fading a branch in front of the camera.
      const faded=new Map(), originals=new Map();
      let prior=1;
      base.userData.canopy = {
        radius:3.14*s,
        setOpacity(value) {
          if(prior===value) return;
          o.visible=value>0;
          if(value<1 && prior===1) {
            for(const child of o.children) {
              const original=child.material;
              if(!faded.has(original)) {
                const copy=original.clone();
                copy.transparent=true;
                copy.depthWrite=false;
                faded.set(original,copy);
              }
              originals.set(child,original);
              child.material=faded.get(original);
            }
          }
          if(value===1) for(const [child,original] of originals) child.material=original;
          else for(const copy of faded.values()) copy.opacity=value;
          prior=value;
        }
      };
      obstacle(x,z,.88*s,.86*s,"Tree",base);
      shadow(x-.47,z,3.65*s,2.46*s,.26);
      shadow(x,z,1.04*s,.75*s,.49);
      for(let n=0;n<11;n++) {
        const a=n*2.39;
        const dx=.93*Math.cos(a), dz=.76*Math.sin(a);
        trunk([0,.55,0],[dx,.03,dz],.093,base);
        softTuft(base,choose(pine),x+dx*s,.19,z+dz*s,.58,.58+random()*.36,.53);
        if(n%2) flowers(base,x+dx*s,.54,z+dz*s,.84,7);
      }
      for(let n=0;n<6;n++) {
        const a=n*1.03;
        stem(base,0xb4845f,[x+.3*s*Math.cos(a),.25,z+.3*s*Math.sin(a)],
          [x+(bend+.22*Math.cos(a))*s,2.7*s,z+(.19+.23*Math.sin(a))*s],.028*s,true);
      }
    }
    for(let i=0;i<6;i++) {
      const a = i*2.4+z, dx=Math.cos(a)*1.57, dz=Math.sin(a)*1.42;
      const h = 3.72+random()*.96;
      trunk([bend*.61,1.94,branchRootZ],[dx,h,dz],.2);
      crown(o,palette[1],x+s*dx,h*s,z+s*dz,1.49*s,1.05*s,1.42*s,.34,a,.1);
      crown(o,palette[2],x+s*dx,(h+.57)*s,z+s*dz,1.48*s,.97*s,1.52*s,.17,a,.08);
      if (near) {
        // Scatter light catches around individual branches. The lower flowers
        // and drooping shoots break the round edge without a texture billboard.
        for(let n=0;n<29;n++) {
          const f=n*2.399, v=(n%10)*.17-.54;
          const ex=x+s*(dx+1.5*Math.cos(f)*Math.cos(v)), ey=s*(h+.36+v), ez=z+s*(dz+1.48*Math.sin(f)*Math.cos(v));
          if (blossom && n%3===0) k.bloom(o,n%2?0xfff3e3:0xfad5cc,ex,ey,ez,.56*s);
          else stamp(o,leaf,n%3===0 ? palette[4] : palette[3],ex,ey,ez,.103*s,.056*s,.191*s,.34,f,n,paint,false);
          if(n%7===0) {
            const end=[ex+.13,ey-.53*s,ez+.07];
            stem(o,blossom?0xbe8977:0x7d9866,[ex,ey,ez],end,.022*s,true);
            stamp(o,leaf,palette[2],...end,.096*s,.247*s,.079*s,0,f,.32,paint,false);
          }
        }
      }
      if (near) for(let q=0;q<9;q++) {
        const f = q*2.4;
        const tint = palette[2+q%3], scale = (.48+random()*.33)*s;
        softTuft(o,tint,x+s*(dx+Math.cos(f)),s*(h+.77+random()*.57),z+s*(dz+Math.sin(f)),scale,scale*.79,scale,.4,f,0,false);
      }
    }
    crown(o,palette[3],x+bend,5.28*s,z,1.93*s,1.45*s,1.9*s);
    crown(o,palette[4],x+bend+.39*s,6.07*s,z,1.23*s,.85*s,1.45*s);
  }
  tree(-10.63,25,1.5,true,true);
  tree(-11.15,18.86,1.09,false,true);
  tree(9.73,17.96,1.43,false,true);
  tree(28,26.36,1.41,true,true);
  // Distant foliage is batched with the horizon, outside all exploration camera positions.
  for(const [x,z,s,b] of [
    [-23.5,9.47,2.16,1],[-23,17,1.95],[-23,23,1.99],[-22,27,1.5],[-7,40,1.28],
    [41,14,2],[41,23,1.95],[19,41,1.26],[41,31,1.92],[-22,4,1.86],[39,1,2]
  ]) tree(x,z,s,b);
  for(let i=0;i<270;i++) {
    const x = random()*51-17, z=16+random()*18;
    if((Math.abs(x+3.4)<2.21 || (Math.abs(z-21)<1.95 && x>-6)) || (Math.abs(x-18)<2 && z<20)) continue;
    for(let j=-1;j<=1;j++) stamp(lite,leaf,choose(pine.slice(2)),x+j*.12,.11,z,.048,.128+random()*.14,.038,.17,random(),-j*.45,paint,false);
    if (i%3===0) k.bloom(lite,choose([0xf8ce83,0xfff5dc,0xeead93]),x,.29,z,.66);
  }
  for(let i=0;i<90;i++) {
    const x = random()*9-13, z=18+random()*11;
    stamp(g,leaf,i%2 ? 0xffdad0 : 0xe5a29e,x,Math.abs(x+3.4)<1.34 ? .091 : .022,z,.081,.019,.04,.02,i,.04,paint,false);
  }
  for(let i=0;i<69;i++) {
    const x=-15+i*.71;
    if (Math.abs(x+3.4)<2.5) continue;
    const h=.44+random()*.94;
    softTuft(g,choose(pine),x,h*.46,30.6,.87,h,.8);
    if(i%3===0) flowers(lite,x,.5,29.77,1);
  }
  for (const [x,z,n] of [[-11.54,16.79,6],[5.33,16.68,5],[9.74,16.2,7],[20.97,15.88,3],[21.1,27.95,7]]) {
    obstacle(x+n*.37,z,n*.77,1.14,"Flower bed");
    for(let i=0;i<n;i++) {
      const a=x+i*.75;
      box(g,choose([wood,0xdabe91,0xc7986e]),a,.24,z,.741,.45,1.08);
      box(g,k.honey,a,.44,z+.53,.745,.078,.088);
      box(g,0x927659,a,.12,z+.54,.745,.045,.059);
      softTuft(g,choose(pine),a,.63,z,.59,.44,.55);
      flowers(g,a,.75,z+.32,.94,11);
      shadow(a,z,.94,1.13,.28);
    }
  }
  // Warm pollen in sunlight, soft green fireflies after dusk.
  const sparks = new T.BufferGeometry();
  const xyz = new Float32Array(93*3);
  const seeds = Array.from({length:93},()=>[random()*43-13,random()*6,random()*13+17]);
  sparks.setAttribute("position",new T.BufferAttribute(xyz,3));
  const points = new T.Points(sparks,new T.PointsMaterial({color:0xfff5c2,size:.089,transparent:true,depthWrite:false,opacity:.7}));
  points.frustumCulled=false; g.add(points);
  const petals = group(g,0,0,0,"Falling blossoms");
  const leafMat = new T.MeshLambertMaterial({color:colour(0xf2b8ba)});
  for(let i=0;i<12;i++) mesh(petals,k.leaf,leafMat,0,0,0).scale.set(.094,.026,.062);
  function animate(t,night,fast,reduced) {
    starlight.visible=night; starlight.material.opacity=.81+Math.sin(t*.63)*.14;
    points.visible = petals.visible = !reduced;
    if(reduced) return;
    if(fast && Math.floor(t*18)===petals.userData.frame) return;
    petals.userData.frame=Math.floor(t*18);
    clouds.position.x=Math.sin(t*.029)*4;
    points.material.color.setHex(night ? 0xf1ff6a : 0xffefce);
    points.material.size = night ? .14 : .066;
    for (let i=0;i<seeds.length;i++) {
      const [x,y,z]=seeds[i];
      xyz[i*3]=x+Math.sin(t*.6+y);
      xyz[i*3+1]=y+.25*Math.sin(t+x);
      xyz[i*3+2]=z+Math.sin(t*.28+x);
    }
    sparks.attributes.position.needsUpdate=true;
    petals.children.forEach((p,i)=>{
      const f = (t*.124+i*.063)%1;
      p.position.set(-12+i%6+f*4+Math.sin(i+t),9*(1-f),21+i%8+Math.sin(i+t*.6));
      p.rotation.set(t+i,t,i+t*.3);
    });
  }
  return { sky,tintSky,animate };
}

import * as T from 'three';
import { BOXES, HALF } from '../layout.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const TAU = Math.PI * 2;
export function random(seed = 117) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}

function paint(size, fn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  fn(c.getContext('2d'), size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function noiseTexture() {
  const r = random();
  const b = Uint8Array.from({ length: 256 * 256 }, () => 256 * r());
  const t = new T.DataTexture(b, 256, 256, T.RedFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// Paint at world scale so weathering, lane paint and soft contact shadows
// all share the same opaque, mipmapped deck draw.
export function deck(scene, noise) {
  const rnd = random(723);
  const map = paint(3072, (g, size) => {
    const L = 2 * HALF;
    g.translate(size / 2, size / 2);
    g.scale(size / L, size / L);
    const fill = (c, x, z, w, d) => {
      g.fillStyle = c;
      g.fillRect(x, z, w, d);
    };
    const stroke = (c, w, x, z, a, b) => {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.strokeRect(x, z, a, b);
    };
    const ring = (x,z,r,w,c,portion = 1, start=0) => {
      g.beginPath();
      g.arc(x, z, r, TAU * start, TAU * (start + portion));
      g.strokeStyle = c;
      g.lineWidth = w;
      g.stroke();
    };
    const text = (s,x,z,fs,c) => {
      g.font = '900 ' + fs + 'px Arial';
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillStyle = c;
      g.fillText(s,x,z);
    };
    const yellow = '#dfa745', white = '#c4c9c4', steel = '#435b69';
    fill('#152129', -HALF, -HALF, L, L);
    for (let j = -HALF; j < HALF; j += 2) {
      for (let i = -HALF; i < HALF; i += 4) {
        const k = Math.floor(rnd() * 16);
        const dark = i < -24 || i >= 24 || j < -24 || j >= 24 || (i === 0 || i === -4);
        const tone = (dark ? 75 : 99) + k;
        fill('rgb('+tone+','+(tone+9)+','+(tone+13)+')',i+.016,j+.016,3.968,1.968);
        fill('#efffff65',i+.012,j+.012,3.97,.02);
        fill('#eefbff55',i+.012,j+.03,.02,1.92);
        for (const x of [i+.13, i+3.87]) for (const z of [j+.13,j+1.87]) {
          ring(x,z,.036,.012,'#ccd9d974');
          ring(x,z,.018,.033,'#15242bd6');
        }
        for(const x of [i+.4,i+3.31]) {
          for(const v of [j+.07,j+1.88]){
            fill('#14272aa1',x,v,.29,.052);
            fill('#c6d1d277',x+.004,v+.04,.276,.014);
            fill('#738687',x+.105,v,.08,.052);
          }
        }
        if (rnd() < .14) {
          stroke('#475867',.023,i+.32,j+.4,1.1,1.1);
          for (let l=0;l<12;l++) fill('#536a77',i+.4+l*.08,j+.54,.04,.84);
        }
      }
    }
    for (const sign of [-1,1]) {
      fill('#314955',-24,sign*24-.24,48,.48);
      fill('#253d4a',sign*24-.24,-24,.48,48);
      for (let j=-24;j<24;j+=.095) {
        fill('#91a6b0',j,sign*24-.2,.033,.4);
        fill('#91a6b0',sign*24-.2,j,.4,.033);
      }
      for (let j=-23; j<24; j+=1) {
        fill(white,sign*23.5,j,.14,.46);
        fill(white,j,sign*23.5,.46,.14);
      }
      for (const [a,b] of [[-24,-19],[-15,-4],[4,24]]) {
        fill(yellow,sign*3.24,a,.13,b-a);
        fill(white,sign*3.48,a,.047,b-a);
        for (let j=a; j<b; j+=.4) fill(white,sign*3.02,j,.08,.08);
      }
      for (const z of [9, 16, -11]) {
        for (let i = 0; i<3; i++) {
          g.save();
          g.translate(0,z+.4*i);
          g.rotate(sign*.48);
          fill('#dfded45e',Math.min(0,sign*.92),-.08,.92,.13);
          g.restore();
        }
      }
      for (const x of [-24,4]) {
        fill(white,x, sign*1.85,20,.095);
        fill(yellow,x,sign*2,20,.055);
      }
    }
    stroke(yellow,.13,-26.9,-26.9,53.8,53.8);
    stroke(white,.08,-26.66,-26.66,53.32,53.32);
    for (let k=0;k<4;k++) {
      g.rotate(Math.PI/2);
      for (let t=-27.7;t<27.7;t+=.62) {
        g.save();
        g.translate(t,27.5);
        g.rotate(-.45);
        fill(yellow,-.14,-.3,.28,.6);
        g.restore();
      }
      text('T I D A L   /   0'+(k+1),0,25.4,.7,white);
    }
    ring(0,0,3.93,.17,white);
    ring(0,0,3.66,.07,yellow);
    for (let k=0; k<72; k++) ring(0,0,3.43,k%9===0?.29:.1,white,.006,k/72);
    ring(0,0,2.75,.18,steel);
    text('T  /  07',0,0,1.45,white);
    ring(0,21,2.28,.15,white);
    ring(0,21,2.06,.05,yellow);
    text('START',0,21,.87,white);
    for (const b of BOXES) {
      const x = b.x-b.w/2, z = b.z-b.d/2;
      stroke('#effaffad',.1,x-.34,z-.34,b.w+.68,b.d+.68);
      for (const a of [0,1]) for (const d of [0,1]) {
        const u = x-.48+(b.w+.96)*a, v = z-.48+(b.d+.96)*d;
        fill(yellow,u,v,.77*(1-2*a),.21*(1-2*d));
        fill(yellow,u,v,.21*(1-2*a),.77*(1-2*d));
      }
      for (let i=1.6; i>0; i-=.06) {
        g.fillStyle='rgba(7,25,41,'+(.073*Math.exp(-i*2.95))+')';
        g.beginPath();
        g.roundRect(x-i,z-i,b.w+2*i,b.d+2*i,i);
        g.fill();
      }
    }
    // Slim streaks from trolley wheels crossing the modular steel deck.
    for(let j=0;j<35;j++){
      const v=rnd()*36-18, d=rnd()*5+1;
      const u=(rnd()-.5)*4;
      for(const side of [-1,1])for(let l=0;l<5;l++){
        g.strokeStyle='#10171910';g.lineWidth=.019;
        g.beginPath();g.moveTo(u+side*.8+l*.028,v);
        g.quadraticCurveTo(u+side*.8+l*.028,v+d*.55,u+side*.8+l*.028+(v*.027),v+d);
        g.stroke();
      }
    }
    for (let i=0; i<20500; i++) {
      const x=rnd()*L-HALF, z=rnd()*L-HALF;
      fill(rnd()<.62?'#1a2e3f35':'#fffffb21',x,z,.02+rnd()**6*.33,.012+rnd()*.02);
    }
  });
  const grain = noise.clone();
  grain.repeat.set(8,8);
  grain.needsUpdate = true;
  // Project a low-resolution mirrored scene only onto the wet parts. Retain the
  // ordinary PBR shader, including the key light's shadow, on the steel below.
  const floor=new Reflector(new T.PlaneGeometry(HALF*2,HALF*2),{textureWidth:640,textureHeight:360,multisample:0});
  const {textureMatrix,tDiffuse}=floor.material.uniforms;
  const clock={value:0};
  // Do not require EXT_color_buffer_float just for puddles.
  const target=floor.getRenderTarget();
  target.texture.type=T.UnsignedByteType;
  target.texture.generateMipmaps=true;
  target.texture.minFilter=T.LinearMipmapLinearFilter;
  floor.material.dispose();
  floor.material=new T.MeshStandardMaterial({map,roughness:.48,bumpMap:grain,bumpScale:.004});
  floor.material.customProgramCacheKey=()=>'brine-deck';
  floor.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{uMirror:textureMatrix,uDeck:tDiffuse,uClock:clock,uGrain:{value:noise}});
    shader.vertexShader='uniform mat4 uMirror; varying vec4 vPuddle; varying vec3 vDeck;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vDeck=(modelMatrix*vec4(position,1.)).xyz;
        vPuddle=uMirror*vec4(position,1.);
      `);
    shader.fragmentShader=`
      uniform float uClock;
      uniform sampler2D uDeck,uGrain;
      varying vec3 vDeck;
      varying vec4 vPuddle;
      float rainNoise(vec2 p){return texture2D(uGrain,p/256.).r;}
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 planePos=vDeck.xz;
      vec2 m=planePos*vec2(.66,1.6);
      float salt=rainNoise(m*62.);
      float film=rainNoise(m)*.47+rainNoise(m*3.87)*.28+rainNoise(m*8.31)*.15+salt*.1;
      float wet=smoothstep(.46,.61,film);
      vec2 plate=abs(fract(planePos/vec2(4.,2.)+.5)-.5)*vec2(4.,2.);
      float gap=min(plate.x,plate.y);
      float edge=smoothstep(0.,.015+fwidth(gap)*.8,gap);
      float recess=1.-smoothstep(.02,.09,gap);
      float ox=rainNoise(planePos*95.);
      vec3 patina=mix(vec3(.65,.55,.4),vec3(1.),smoothstep(.085,.3,salt));
      diffuseColor.rgb*=patina*(.53+salt*.24+ox*.28+film*.18)*(.56+.44*edge-.2*recess)*(1.-.23*wet);
      roughnessFactor=mix(.66,.22,wet)+.1*(salt-.5);
    `).replace('#include <opaque_fragment>',`
      vec3 observer=normalize(cameraPosition-vDeck);
      float grazing=pow(1.-max(0.,observer.y),3.);
      vec2 tc=vPuddle.xy/vPuddle.w;
      vec2 cell=vec2(planePos.x*1.4,planePos.y*2.23);
      float t=uClock*.6;
      vec2 scuff=vec2(rainNoise(cell*5.+vec2(t,0.)),rainNoise(cell*13.+vec2(0.,t)))-.5;
      vec2 jitter=(scuff*.009+(vec2(salt,ox)-.5)*.021)*(1.55-.83*wet);
      vec3 mirrored=textureLod(uDeck,clamp(tc+jitter,vec2(0.),vec2(1.)),2.53-1.71*wet).rgb;
      float gloss=(.23+.77*grazing)*(.07+.42*wet)*edge;
      outgoingLight=mix(outgoingLight,mirrored,gloss);
      #include <opaque_fragment>
    `);
  };
  floor.name = 'Rain on steel';
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true;
  scene.add(floor);
  return {
    tick(t){clock.value=t;},
    resize(w,h,quality){
      const k=Math.min(.55,(quality<1?404:quality===1?700:940)/Math.max(w,h));
      target.setSize(Math.max(2,Math.round(w*k)),Math.max(2,Math.round(h*k)));
    }
  };
}

// One atlas for all facade prints, one batched decal mesh.
export function registry(scene) {
  const pos=[], uv=[], normal=[], idx=[];
  const pages = [
    ['01','控制舱','CONTROL'],['02','冷却站','COOLANT'],['03','信号塔','SIGNAL'],['04','储能站','STORAGE'],
    ['T7','潮汐能源','TIDAL ENERGY'], ['RX','储能单元','POWER CELL'], ['F6','海运单元','DECK CARGO'], ['07','潮汐回声','BH-0007']
  ];
  const map = paint(2048,(g,size)=>{
    for (let n=0; n<pages.length; n++) {
      const [no, title, en] = pages[n];
      g.save();
      g.translate(n%2*1024,Math.floor(n/2)*512);
      g.fillStyle = n===7?'#e7d7b4':n<4?'#d2d7d4':n===6?'#cf9c58':'#25373e';
      g.fillRect(0,0,1024,512);
      g.fillStyle=n===7?'#175044':n<4||n===6?'#273741':'#d9ded6';
      g.textAlign='center';
      g.font='900 374px Arial';
      g.fillText(no,270,377,480);
      g.textAlign='left';
      g.font='bold 95px "Microsoft YaHei", sans-serif';
      g.fillText(title,550,216,448);
      g.font='bold 57px Arial';
      g.fillText(en,556,309,423);
      for (let k=0;k<69;k++) g.fillRect(561+6*k,344,k%6===0?4:2,k%4===0?41:32);
      g.fillStyle=n===7?'#9c3b29':n===6?'#143749':'#d29248';
      g.fillRect(555,88,409,19);
      for(let k=0;k<4;k++) {
        g.beginPath();
        g.moveTo(48+k*79,448);
        g.lineTo(82+k*79,414);
        g.lineTo(143+k*79,414);
        g.lineTo(109+k*79,448);
        g.fill();
      }
      if(n===7){
        g.lineWidth=7;g.strokeStyle='#993a2f';
        g.strokeRect(308,362,219,99);
        g.font='bold 59px SimSun,serif';g.fillText('第 0 层',329,432,193);
        g.lineWidth=5;g.strokeStyle='#17493f';g.strokeRect(23,22,978,468);
      }
      g.restore();
    }
  });
  function add(page,x,y,z,width,angle=0) {
    const j=pos.length/3;
    const sn=Math.sin(angle), cs=Math.cos(angle);
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      pos.push(x+(u-.5)*width*cs,y+(v-.5)*width/2,z-(u-.5)*width*sn);
      uv.push((page%2+.01+u*.98)/2,1-(Math.floor(page/2)+.98-v*.96)/4);
      normal.push(sn,0,cs);
    }
    idx.push(j,j+1,j+2,j,j+2,j+3);
  }
  function flush() {
    const geo=new T.BufferGeometry();
    for (const [name,values,n] of [['position',pos,3],['normal',normal,3],['uv',uv,2]])
      geo.setAttribute(name,new T.Float32BufferAttribute(values,n));
    geo.setIndex(idx);
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.65,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
    mesh.receiveShadow=true;
    mesh.name='Station signage';
    scene.add(mesh);
  }
  return {add,flush};
}

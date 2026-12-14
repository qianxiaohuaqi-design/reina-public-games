import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PI = Math.PI;
export const ink = 0x10232e, carbon = 0x243843, steel = 0x697e86;
export const pearl = 0xe8efe9, alloy = 0xa6bfc4, gold = 0xffab15, neon = 0x40fcff;
const ceramic = new T.MeshStandardMaterial({ vertexColors:true, roughness:.39, metalness:.13 });
const machined = new T.MeshStandardMaterial({ vertexColors:true, roughness:.29, metalness:.57 });
const light = new T.MeshBasicMaterial({ vertexColors:true, fog:false });
const materials = [ceramic, machined, light];
const transform = new T.Matrix4();
const offset = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3();
const angle = new T.Euler(), pigment = new T.Color();

// Batch by finish while keeping colour and local contact shading per vertex.
export function kit(name) {
  const batches = [[],[],[]];
  function add(source, tone, x,y,z, rx=0,ry=0,rz=0, finish=0, sx=1,sy=1,sz=1) {
    const g = source.index ? source.toNonIndexed() : source;
    g.deleteAttribute('uv');
    transform.compose(offset.set(x,y,z), rotation.setFromEuler(angle.set(rx,ry,rz)), scale.set(sx,sy,sz));
    g.applyMatrix4(transform);
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    pigment.setHex(tone);
    for(let i=0;i<count;i++) pigment.toArray(colors, 3*i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    batches[finish].push(g);
  }
  function box(tone,x,y,z,w,h,d,r=0, rx=0,ry=0,rz=0, finish=0){
    add(r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),tone,x,y,z,rx,ry,rz,finish);
  }
  function drum(tone,x,y,z,r,d,finish=1,n=24,rx=PI/2,ry=0,rz=0,r2=r){
    add(new T.CylinderGeometry(r,r2,d,n),tone,x,y,z,rx,ry,rz,finish);
  }
  function hoop(tone,x,y,z,r,t,finish=1,rx=0,ry=0,rz=0,arc=PI*2,n=32){
    add(new T.TorusGeometry(r,t,6,n,arc),tone,x,y,z,rx,ry,rz,finish);
  }
  // Extruded panels specified in the local x/y plane. Rotate around Y for side profiles.
  function panel(tone,x,y,z,points,d,b=.003, ry=0,rz=0,rx=0,finish=0){
    const shape = new T.Shape(points.map(([a,b])=>new T.Vector2(a,b)));
    const g = new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:1});
    g.translate(0,0,-d/2);
    add(g,tone,x,y,z,rx,ry,rz,finish);
  }
  function group() {
    const root = new T.Group();
    root.name = name;
    batches.forEach((pieces,i)=>{
      if(!pieces.length) return;
      const geo = mergeGeometries(pieces);
      const m = new T.Mesh(geo,materials[i]);
      m.name = name + ['.shell','.trim','.emission'][i];
      root.add(m);
      pieces.length = 0;
    });
    return root;
  }
  return { add, box, drum, hoop, panel, group };
}

let aura;
export function glow(tone, size, opacity=.5){
  if(!aura){
    const n=64, data = new Uint8Array(n*n*4);
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      const i=(y*n+x)*4;
      const d=Math.hypot(x+.5-n/2,y+.5-n/2)/(n/2);
      data[i]=data[i+1]=data[i+2]=255;
      data[i+3]=Math.round(255*Math.pow(Math.max(0,1-d*d),4));
    }
    aura = new T.DataTexture(data,n,n);
    aura.magFilter = T.LinearFilter;
    aura.needsUpdate=true;
  }
  const sprite=new T.Sprite(new T.SpriteMaterial({map:aura,color:tone,blending:T.AdditiveBlending,depthWrite:false,transparent:true,opacity,fog:false}));
  sprite.scale.set(size,size,1);
  return sprite;
}

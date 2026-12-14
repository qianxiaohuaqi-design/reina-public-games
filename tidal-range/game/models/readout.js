import * as T from 'three';
import {PI, neon} from './kit.js';

const names=['FLUX','PRISM','ARC'];
const nums=['01','02','03'];
const colors=['#54fff5','#ffc563','#b5ff71'];
const atlas=new Map();

function texture(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function displayPlane(map,w,h){
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,fog:false}));
}

export function counter(){
  const map=texture(384,192);
  const ctx=map.image.getContext('2d');
  const mesh=displayPlane(map,.101,.0505);
  mesh.name='Onboard readout';
  let prevSlot,prevAmmo,prevFill;
  function update(slot,ammo,reload) {
    const fill=reload>0 ? Math.floor(reload*10) : -1;
    if(prevSlot===slot&&prevAmmo===ammo&&prevFill===fill)return;
    prevSlot=slot;prevAmmo=ammo;prevFill=fill;
    const color=ammo<=1&&fill<0?'#ff6335':colors[slot];
    const gradient=ctx.createLinearGradient(0,0,85,192);
    gradient.addColorStop(0,'#173342');gradient.addColorStop(.42,'#0a1f2c');gradient.addColorStop(1,'#04131b');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,384,192);
    ctx.fillStyle=color;
    ctx.font='bold 32px Arial';ctx.fillText(names[slot],19,44);
    ctx.fillRect(19,59,103,3);
    ctx.font='bold 62px Arial';ctx.fillText(nums[slot],21,127);
    ctx.font='italic bold 150px Consolas,monospace';
    ctx.shadowColor=color;ctx.shadowBlur=12;
    ctx.textAlign='right';
    ctx.fillText(String(ammo).padStart(2,'0'),353,128);
    ctx.textAlign='left';ctx.shadowBlur=0;
    const n=fill<0 ? (ammo>0?10:0) : fill;
    for(let i=0;i<10;i++){
      ctx.fillStyle=i<n?color:'#1b3648';
      ctx.fillRect(19+35*i,150,28,18);
    }
    map.needsUpdate=true;
  }
  return {mesh,update};
}

export function nameplate(slot) {
  if(!atlas.has(slot)){
    const map=texture(640,160);
    const ctx = map.image.getContext('2d');
    ctx.fillStyle='#182c36';ctx.fillRect(0,0,640,160);
    ctx.fillStyle='#ffc03f';ctx.fillRect(0,0,12,160);
    ctx.fillStyle='#ecf9fa';ctx.font='900 86px Arial';ctx.fillText('TD '+nums[slot],29,91);
    ctx.font='bold 29px Arial';ctx.fillText('W A V E   /   '+names[slot],32,135);
    ctx.fillStyle=colors[slot];ctx.fillRect(296,28,5,104);
    ctx.fillStyle='#d9e0d9';
    for(let x=326,i=0;x<615;i++){
      const w=(i*31%9)+2;ctx.fillRect(x,29,w,70);x+=w+((i*7)%5)+3;
    }
    ctx.font='bold 23px Arial';ctx.fillText('P O R T     4 1  /  X 0 '+slot,327,132);
    atlas.set(slot,map);
  }
  const mesh=displayPlane(atlas.get(slot),.101,.02525);
  mesh.rotation.y=-PI/2;
  mesh.name='Etched side ID';
  return mesh;
}

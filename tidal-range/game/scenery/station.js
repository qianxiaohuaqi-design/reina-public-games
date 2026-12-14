import * as T from 'three';
import { BOXES, HALF } from '../layout.js';
import { registry } from './deck.js';

export const snow=0xd5d7d2, light=0xb5bfbc, steel=0x66757d, slate=0x34444d, ink=0x1d272b;
export const yellow=0xe2a24c, orange=0xc76335, aqua=0x8bded5, white=0xfcf4da;
const PI=Math.PI;

// Static pieces grouped by geometry and material class. No per-frame
// matrix traversal for the individual facade panels, mullions and fasteners.
export function kit(parent,cast=true) {
  const batch=new Map(), pose=new T.Object3D();
  const shapes={
    box:new T.BoxGeometry(),
    pipe:new T.CylinderGeometry(.5,.5,1,12),
    cone:new T.CylinderGeometry(.24,.5,1,12),
    bead:new T.SphereGeometry(.5,12,8)
  };
  const materials={
    paint:new T.MeshStandardMaterial({roughness:.43,metalness:.17}),
    glow:new T.MeshBasicMaterial(),
    glass:new T.MeshStandardMaterial({roughness:.18,metalness:.24,emissive:0x143648}),
    trim:new T.MeshStandardMaterial({roughness:.35,metalness:.54}),
  };
  const color=new T.Color();
  function put(shape,c,x,y,z,w,h,d,rx=0,ry=0,rz=0,m='paint') {
    const k=shape+'_'+m;
    if(!batch.has(k))batch.set(k,{shape,m,items:[]});
    pose.position.set(x,y,z);
    pose.rotation.set(rx,ry,rz,'YXZ');
    pose.scale.set(w,h,d);
    pose.updateMatrix();
    batch.get(k).items.push([pose.matrix.clone(),c]);
  }
  function bake(){
    for (const [name,{shape,m,items}] of batch) {
      const obj=new T.InstancedMesh(shapes[shape],materials[m],items.length);
      obj.name='Station '+name;
      obj.receiveShadow=cast&&m!=='glow';
      obj.castShadow=cast&&m!=='glow'&&m!=='trim';
      items.forEach(([t,c],i)=>{
        obj.setMatrixAt(i,t);
        obj.setColorAt(i,color.set(c));
      });
      parent.add(obj);
    }
    batch.clear();
  }
  return {put,bake,box:(...args)=>put('box',...args),materials};
}

function station(b, no, k, mark) {
  const {x,z,w,d,h}=b;
  const {box,put}=k;
  const tall=h>5, bank=!tall&&h>3;
  const theme=tall?[snow, yellow, snow, light][no]:bank?snow:[yellow,0x407577,light][no%3];
  box(ink,x,h*.5,z,w-.13,h,d-.13);
  box(slate,x,.19,z,w,.38,d);
  box(steel,x,h-.14,z,w,.28,d);
  box(theme,x,h-.055,z,w-.32,.11,d-.32);

  // Each wall has its own local frame. Cladding stays inside the same
  // bounds used for movement, including corner posts and the sign panels.
  for(let side=0;side<4;side++) {
    const angle=side*PI/2, sx=Math.sin(angle), cz=Math.cos(angle);
    const span=side%2?d:w, reach=side%2?w:d;
    const X=x+sx*reach*.5, Z=z+cz*reach*.5;
    const face=(c,u,y,a,r,depth=.05,offset=0,m='paint',roll=0)=>{
      const v=offset+depth*.5;
      box(c,X+cz*u-sx*v,y,Z-sx*u-cz*v,a,r,depth,0,angle,roll,m);
    };
    const badge=(id,u,y,size,lift=.003)=>{
      mark.add(id,X+cz*u+sx*lift,y,Z-sx*u+cz*lift,size,angle);
    };
    const end=span*.5;
    const bays=Math.max(2,Math.round(span/(tall?1.65:1.1)));
    const bw=(span-.42)/bays;
    const mid=tall?h-2.22:h-.35;
    for (let j=0; j<bays;j++) {
      const px=-end+.21+bw*(j+.5);
      face(theme,px,(.44+mid)/2,bw-.029,mid-.44,.043,.017);
      face(light,px-.5*bw+.032,(.44+mid)/2,.026,mid-.44,.014,.007,'trim');
      if (tall) {
        face(j%3===0?0x3a5d68:0x203e4d,px,h-1.31,bw-.054,1.43,.02,.04,'glass');
        face(light,px,h-.79,bw-.06,.043,.023,.027,'trim');
        face(ink,px,h-.63,bw-.06,.052,.13,-.064,'trim');
        if((j+no+side)%4===1)face(0xffd499,px,h-.72,bw*.6,.046,.016,.018,'glow');
        face(steel,px-bw/2,h-1.29,.05,1.5,.05,.01);
        for(let row=0;row<3;row++){
          const y=.84+row*(mid-1.15)*.5;
          face(ink,px,y,bw-.022,.033,.022,.009,'trim');
          face(light,px,y-.026,bw-.022,.017,.022,.009,'trim');
        }
      }
      if(!tall&&!bank&&span>4) {
        face(ink,px-.43*bw,1.47,.072,1.74,.025,.009,'trim');
        face(slate,px-.36*bw,1.47,.04,1.73,.025,.008,'trim');
      }
      if (bank) {
        face(ink,px,2.57,bw*.78,.54,.016,.008,'trim');
        for(let a=0;a<5;a++)face(steel,px,2.36+a*.093,bw*.74,.036,.04,-.013,'trim');
        face(ink,px,.425,bw*.56,.052,.043,-.008,'trim');
      }
      if (tall || bank) {
        for(const sign of [-1,1])
          face(steel,px+sign*bw*.39,mid-.16,.04,.04,.014,.001,'trim');
      }
    }
    for(const sign of [-1,1]){
      const u=(end-.14)*sign;
      face(ink,u,h/2,.25,h-.27,.09,.004);
      face(tall?yellow:steel,u,h/2,.135,h-.4,.054);
      for (const a of [.24,h-.24]) {
        face(light,u,a,.25,.24,.07,-.004);
        face(slate,u,a,.11,.084,.013,-.009,'trim');
      }
    }
    face(slate,0,.55,span-.49,.22,.032,.01);
    face(tall?orange:light,0,.693,span-.5,.042,.028,.008);
    if(tall) {
      face(steel,0,h-2.14,span-.36,.16,.11);
      face(snow,0,h-.41,span-.34,.26,.105);
      face(slate,0,h-2.56,span-.6,.037,.03,.005);
      const sideNumber=(no%2===0?1:3);
      if (side===sideNumber || side===(no>1?0:2)) {
        const idSign=side%2?1:-1;
        const door=-idSign*span*.194;
        const dw=span*.4;
        face(ink,door,1.79,dw+.29,2.95,.056,.005);
        face(slate,door,1.72,dw,2.79,.035,.002);
        for (let j=0; j<11; j++)
          face(steel,door,.45+j*.24,dw-.05,.2,.025,-.001,'trim');
        for(const sign of [-1,1]) {
          face(yellow,door+(dw/2+.055)*sign,1.8,.087,2.85,.031,-.004);
          for (let a=0;a<6;a++) {
            face(ink,door+(dw/2+.056)*sign,.52+a*.18,.09,.061,.018,-.009,'trim',.43*sign);
          }
        }
        face(ink,door,3.27,dw+.26,.18,.028,-.005);
        face(white,door,3.26,dw*.64,.072,.026,-.011,'glow');
        badge(no,idSign*span*.247,2.14,Math.min(3.6,span*.41));
        face(slate,idSign*(end-.39),1.8,.16,1.98,.033);
        face(yellow,idSign*(end-.39),1.24,.16,.28,.02,-.006);
      } else {
        const m=span*.31;
        badge(no,0,2.1,Math.min(4.35,span*.55));
        for (const sign of [-1,1]) {
          face(slate,sign*(m+.41),2.05,.83,1.96,.045,.006);
          for (let j=0;j<10;j++)face(ink,sign*(m+.41),1.3+j*.165,.76,.095,.032,.001,'trim');
        }
      }
      face(ink,0,h-.26,span*.4,.22,.09);
      face(aqua,0,h-.26,span*.37,.083,.03,-.006,'glow');
    } else {
      const archive=no===7&&side===0;
      const sz=archive?1.74:bank?1.38:1.19, tag=-end+sz*.5+.53;
      face(ink,tag,1.64,sz+.075,sz*.5+.062,.036,-.049);
      badge(archive?7:bank?5:no%3===0?4:6,tag,1.64,sz,.052);
      if(archive){
        face(slate,tag,2.205,1.16,.1,.155,-.116);
        face(0xffedbf,tag,2.162,1.03,.043,.066,-.124,'glow');
      }
      // Hasp, hinge plates, raised stiles and recessed corner castings.
      for(const sign of [-1,1]){
        const u=sign*(end-.395);
        const lockX=span*.159+sign*.105;
        face(ink,u,h*.5,.057,h-.75,.08,.002);
        face(light,lockX,h*.48,.038,h-.98,.073,-.018,'trim');
        for(const y of [.88,h-1,1.25]){
          face(steel,lockX,y,.127,.105,.05,-.026,'trim');
          face(light,u,y,.14,.056,.075,-.009,'trim');
        }
        face(ink,lockX,1.14,.098,.28,.073,-.025);
        face(steel,lockX+sign*.118,1.19,.272,.045,.092,-.038,'trim');
        face(steel,sign*(end-.612),1.04,.37,.14,.066,-.015,'trim');
        face(ink,sign*(end-.612),1.04,.26,.058,.07,-.02,'trim');
        for(let j=0;j<3;j++)face(sign<0?yellow:light,sign*(end-.39-j*.145),.38,.081,.16,.061,-.011,'trim',-.37);
      }
      if(!bank){
        const n=Math.floor(span*2.4);
        for(let i=1;i<n;i++){
          const x=(i/n-.5)*(span-1.28);
          if(Math.abs(x-span*.159)<.29)continue;
          face(slate,x,1.52,.093,1.39,.03,.009);
          face(theme,x+.03,1.52,.067,1.39,.037,-.008,'trim');
        }
      }
      face(ink,0,h-.245,span-.28,.19,.065,.003);
      for(const s of [-1,1]){
        face(bank?aqua:0xffcd89,s*(end-.59),h-.245,.46,.059,.03,-.003,'glow');
        face(bank?orange:steel,s*(end-.41),1.62,.062,.76,.043,.001);
      }
    }
  }
  if(tall){
    // Recessed roof ventilation banks and compact telemetry mast.
    box(slate,x,h+.13,z,w-1.2,.26,d-1.2);
    box(light,x,h+.23,z,w-1.47,.16,d-1.47);
    for(let i=0;i<3;i++) {
      const xx=x+(i-1)*1.86;
      box(steel,xx,h+.56,z+1.17,1.7,.64,1.58);
      put('pipe',ink,xx,h+.89,z+1.17,1.31,.08,1.31);
      put('pipe',light,xx,h+.945,z+1.17,.48,.086,.48);
    }
    const a=x+(x>0?1:-1)*w*.32, f=z-d*.28, rise=[3.3,1.7,4.3,2.6][no];
    box(slate,a,h+.74,f,.73,1,.76);
    put('cone',steel,a,h+1+rise*.5,f,.24,rise,.24);
    for(let j=0; j<3; j++) box(light,a,h+1+rise*.46+j*.27,f,1.01-j*.14,.082,.085);
    put('pipe',0xff6434,a,h+1+rise,f,.139,.29,.139,0,0,0,'glow');
    box(snow,a-.99,h+1,f,1,1.6,.35);
    // Raised maintenance catwalk on top of each cabin.
    for(const s of [-1,1]){
      const cz=z+s*(d/2-.51),cx=x+s*(w/2-.51);
      for(const t of [.7,1.17]){
        box(steel,x,h+t,cz,w-.92,.048,.049);
        box(steel,cx,h+t,z,.048,.049,d-.92);
      }
      for(let j=-3;j<=3;j++){
        box(steel,x+j*(w-1)/6,h+.61,cz,.055,1.14,.057);
        box(steel,cx,h+.61,z+j*(d-1)/6,.055,1.14,.057);
      }
      box(yellow,cx,h+1.23,cz,.1,.23,.11,0,0,0,'glow');
    }
  } else {
    for(const s of [-1,1]) {
      box(slate,x+s*(w*.5-.4),h-.02,z,.15,.045,d-.31);
      box(slate,x,h-.02,z+s*(d*.5-.4),w-.31,.045,.15);
    }
    if(bank) {
      for (let i=-1;i<=1;i++) {
        const ax=w>d?[i*2,0]:[0,i*2];
        put('pipe',steel,x+ax[0],h-.045,z+ax[1],1.69,.11,1.69);
        put('pipe',ink,x+ax[0],h-.016,z+ax[1],1.4,.07,1.4);
      }
    }
  }
}

function rails(k) {
  for (let side=0;side<4;side++){
    const a=side*PI/2, sn=Math.sin(a), cs=Math.cos(a);
    const bar=(c,x,y,w,h,d,m,z=HALF+.08)=>k.box(c,cs*x+sn*z,y,cs*z-sn*x,w,h,d,0,a,0,m);
    bar(steel,0,-.18,56.4,.34,.32);
    bar(ink,0,.112,56.24,.224,.17);
    bar(slate,0,.66,56,.043,.067);
    bar(yellow,0,1.14,56,.088,.096);
    for(let i=0;i<20;i++){
      const u=-28+i*2.8;
      bar(steel,u,.59,.09,1.15,.109);
      bar(snow,u,.44,.132,.4,.142);
      bar(aqua,u+1.39,.137,1.89,.053,.034,'glow',HALF-.013);
      if(i%5===0) {
        bar(slate,u,1.51,.23,3.02,.29,undefined,HALF+.25);
        bar(yellow,u,2.64,.25,.58,.33,undefined,HALF+.25);
        bar(white,u,2.58,.135,.3,.044,'glow',HALF+.068);
      }
    }
  }
}

export function stationDeck(scene) {
  const k=kit(scene);
  const mark=registry(scene);
  BOXES.forEach((b,i)=>station(b,i,k,mark));
  rails(k);
  mark.flush();
  k.bake();
  return k.materials.glass;
}

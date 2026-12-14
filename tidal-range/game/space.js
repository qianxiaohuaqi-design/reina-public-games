import {BOXES, HALF} from './layout.js';
export const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const walls=BOXES.map(b=>({x0:b.x-b.w/2,x1:b.x+b.w/2,z0:b.z-b.d/2,z1:b.z+b.d/2,h:b.h}));
export function free(p,r){
 return Math.max(Math.abs(p.x),Math.abs(p.z))<=HALF-r+1e-7 && walls.every(b=>{
  const dx=p.x-clamp(p.x,b.x0,b.x1),dz=p.z-clamp(p.z,b.z0,b.z1);
  return dx*dx+dz*dz>=r*r-1e-7;
 });
}
// Slide a disk against edges and rounded corners, including long test steps.
export function move(p,dx,dz,r){
 const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(r*.45)));
 const lim=HALF-r;
 for(let i=0;i<n;i++){
  p.x=clamp(p.x+dx/n,-lim,lim);
  p.z=clamp(p.z+dz/n,-lim,lim);
  for(const b of walls){
   if(p.x<=b.x0-r||p.x>=b.x1+r||p.z<=b.z0-r||p.z>=b.z1+r)continue;
   const x=clamp(p.x,b.x0,b.x1),z=clamp(p.z,b.z0,b.z1),vx=p.x-x,vz=p.z-z,d=Math.hypot(vx,vz);
   if(d<r && d>0){p.x=x+vx*r/d;p.z=z+vz*r/d;}
  }
 }
}
function sphere(o,v,c,r){
 const x=c.x-o.x,y=c.y-o.y,z=c.z-o.z;
 const proj=v.x*x+v.y*y+v.z*z, disc=proj*proj-x*x-y*y-z*z+r*r;
 if(disc<0||proj<0)return Infinity;
 return Math.max(0,proj-Math.sqrt(disc));
}
// Direction is unit-length. The glowing lens is a separate volume, facing the viewer.
export function trace(o,v,targets){
 let t=84,kind='miss',target=null,normal=null;
 if(v.y<0){
  const td=-o.y/v.y;
  if(td<t && Math.max(Math.abs(o.x+td*v.x),Math.abs(o.z+td*v.z))<=HALF){
   t=td;kind='deck';normal={x:0,y:1,z:0};
  }
 }
 boxes:for(const b of walls){
  let start=0,end=t,axis=null;
  for(const k of ['x','z','y']){
   const lo=k==='y'?0:b[k+'0'],hi=k==='y'?b.h:b[k+'1'];
   if(Math.abs(v[k])<1e-9){if(o[k]<lo||o[k]>hi)continue boxes;continue;}
   const a=(lo-o[k])/v[k],c=(hi-o[k])/v[k];
   if(Math.min(a,c)>start){start=Math.min(a,c);axis=k;}
   end=Math.min(end,Math.max(a,c));
   if(start>end)continue boxes;
  }
  if(start<t && axis){
   t=start;kind='wall';normal={x:0,y:0,z:0}; normal[axis]=-Math.sign(v[axis]);
  }
 }
 const wallT=t;
 for(const drone of targets){
  const a=drone.heading??0;
  const lens={x:drone.x+Math.sin(a)*.54,y:drone.y,z:drone.z+Math.cos(a)*.54};
  const tc=sphere(o,v,lens,.245),tb=sphere(o,v,drone,.68);
  const near=Math.min(tc,tb);
  if(near>=t)continue;
  t=near;kind=tc<wallT?'core':'body';target=drone;normal=null;
 }
 return {t,kind,target,normal,point:{x:o.x+t*v.x,y:o.y+t*v.y,z:o.z+t*v.z}};
}
export const DRONE_R=.91;
export function clearPath(a,b,r=0){
 const dx=b.x-a.x,dz=b.z-a.z;
 for(const w of walls){
  let lo=0,hi=1;
  if(Math.abs(dx)<1e-9){if(a.x<w.x0-r||a.x>w.x1+r)continue;}
  else{
   const p=(w.x0-r-a.x)/dx,q=(w.x1+r-a.x)/dx;
   lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
   if(hi<lo)continue;
  }
  if(Math.abs(dz)<1e-9){if(a.z<w.z0-r||a.z>w.z1+r)continue;}
  else{
   const p=(w.z0-r-a.z)/dz,q=(w.z1+r-a.z)/dz;
   lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
  }
  if(lo<=hi)return false;
 }
 return true;
}
// Static visibility graph. Precompute the shortest paths between padded corners once.
const nodes=[],pad=DRONE_R+.22;
for(const b of walls)for(const x of [b.x0-pad,b.x1+pad])for(const z of [b.z0-pad,b.z1+pad]){
 const p={x,z};
 if(free(p,DRONE_R)&&clearPath(p,p,DRONE_R))nodes.push(p);
}
const costs=nodes.map(a=>nodes.map(b=>clearPath(a,b,DRONE_R)?distance(a,b):Infinity));
const next=nodes.map(()=>nodes.map((_,i)=>i));
for(let k=0;k<nodes.length;k++)for(let i=0;i<nodes.length;i++)for(let j=0;j<nodes.length;j++){
 const d=costs[i][k]+costs[k][j];
 if(d+1e-7<costs[i][j]){costs[i][j]=d;next[i][j]=next[i][k];}
}
export function route(p,goal){
 if(clearPath(p,goal,DRONE_R))return [{x:goal.x,z:goal.z}];
 const end=nodes.map(n=>clearPath(n,goal,DRONE_R)?distance(n,goal):Infinity);
 let i=-1,j=-1,best=Infinity,reach=true;
 // A pilot can stand nearer to a wall than a drone. Select a visible stop in that case.
 if(!end.some(Number.isFinite)){
  reach=false;
  nodes.forEach((n,id)=>{if(clearPath(n,goal))end[id]=distance(n,goal)*2;});
 }
 for(let a=0;a<nodes.length;a++){
  if(!clearPath(p,nodes[a],DRONE_R))continue;
  const start=distance(p,nodes[a]);
  for(let b=0;b<nodes.length;b++){
   const d=start+costs[a][b]+end[b];
   if(d<best){best=d;i=a;j=b;}
  }
 }
 if(i<0)return [];
 const path=[nodes[i]];
 while(i!==j){i=next[i][j];path.push(nodes[i]);}
 if(reach)path.push({x:goal.x,z:goal.z});
 return path;
}


import {test} from 'node:test';
import assert from 'node:assert/strict';
import {move, free} from '../game/space.js';
import {BOXES,START} from '../game/layout.js';

test('高速位移不能穿墙，斜着碰墙后沿墙滑动，边界不能越过',()=>{
 const p={...START};
 move(p,20,3,0.45);
 assert.ok(p.x>7.53 && p.x<=7.551);
 assert.ok(Math.abs(p.z-24)<1e-6);
 move(p,0,50,0.45);
 assert.equal(p.z,27.55);
 assert.ok(free(p,.45));
});
import {trace} from '../game/space.js';
test('光束取最近实体，核心边沿、外壳和擦空独立，舱体遮挡优先',()=>{
 const o={x:0,y:1.58,z:21},v={x:0,y:0,z:-1};
 const a={x:0,y:1.58,z:9},b={...a,z:13};
 assert.equal(trace(o,v,[a,b]).target,b);
 for(const [x,kind] of [[0,'core'],[.244,'core'],[.246,'body'],[.679,'body'],[.681,'miss']]){
  assert.equal(trace({...o,x},v,[b]).kind,kind);
 }
 const hit=trace({...o,x:7},v,[{...a,x:7}]);
 assert.equal(hit.kind,'wall'); assert.equal(hit.t,8); assert.equal(hit.normal.z,1);
 assert.equal(trace(o,{x:0,y:-1,z:0},[]).kind,'deck');
});
import {route,clearPath,distance,DRONE_R} from '../game/space.js';
test('从各个甲板分区出发能绕过舱壁，移动全程留有机身余量',()=>{
 let count=0;
 for(let x=-26;x<=26;x+=4)for(let z=-26;z<=26;z+=4){
  const p={x,z};
  if(!free(p,1.1))continue;
  for(const goal of [START,{x:-26,z:25},{x:26,z:-26},{x:-3,z:-22}]){
   const way=route(p,goal);
   assert.ok(way.length,'无路径 '+JSON.stringify({p,goal}));
   const q={...p};
   for(const wp of way){
    assert.ok(clearPath(q,wp,DRONE_R),JSON.stringify({p,goal,q,wp,way}));
    const steps=Math.ceil(distance(q,wp)/.22);
    const dx=(wp.x-q.x)/steps,dz=(wp.z-q.z)/steps;
    for(let i=0;i<steps;i++){move(q,dx,dz,DRONE_R);assert.ok(free(q,DRONE_R));}
   }
   assert.ok(distance(q,goal)<.02);count++;
  }
 }
 assert.ok(count>320);
});


import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../game/match.js';
import {free,DRONE_R,clearPath} from '../game/space.js';
const run=(g,n,input={})=>{for(let i=0;i<n;i++)g.step(1/120,input);};
test('倒数期间锁定计分，初始光轴命中核心，换能中切换保留各自的余量',()=>{
 const events=[],g=new Match(e=>events.push(e));
 run(g,350,{fire:true});assert.equal(g.shots,0);
 run(g,12);assert.equal(g.phase,'active');
 run(g,1,{fire:true});assert.equal(g.hits,1);assert.equal(g.crits,1);
 assert.ok(events.some(e=>e.type==='pulse'&&e.hit.kind==='core'));
 const left=g.ammo[0];g.reload();run(g,30);assert.ok(g.changing);
 g.select(1);run(g,200);assert.equal(g.ammo[0],left);assert.equal(g.slot,1);
 g.select(0);run(g,33);g.reload();run(g,210);assert.equal(g.ammo[0],left+1);
});
test('无人机在玩家静止时绕障进入视野，预警后才会受击，失败重开清空状态',()=>{
 const events=[],g=new Match(e=>events.push(e.type));
 run(g,361);const seen=new Set();
 for(let i=0;i<120*55&&!g.done;i++){
  for(const d of g.enemies){
   assert.ok(free(d,DRONE_R));
   if(clearPath(d,g.p))seen.add(d.id);
  }
  g.step(1/120);
 }
 assert.equal(seen.size,3);
 assert.equal(g.phase,'lost');assert.ok(events.indexOf('orb')>=0 && events.indexOf('orb')<events.indexOf('hurt'));
 g.reset();assert.equal(g.hp,100);assert.equal(g.shield,60);assert.equal(g.orbs.length,0);
 assert.equal(g.phase,'ready');assert.equal(g.wave,1);
});
test('三波共 13 架无人机，正常切换视角发射可通关，结算后输入冻结',()=>{
 const g=new Match();let wave=1;
 for(let i=0;i<120*100&&!g.done;i++){
  const e=g.enemies.find(a=>clearPath(a,g.p));
  if(e){
   g.yaw=Math.atan2(e.x-g.p.x,g.p.z-e.z);
   g.pitch=Math.atan2(e.y-g.p.y,Math.hypot(e.x-g.p.x,e.z-g.p.z)) - g.lift;
  }
  if(g.wave>wave){wave++;assert.equal(g.shield,60);assert.equal(g.ammo[0],32);}
  g.step(1/120,{fire:!!e,ads:true});
 }
 assert.equal(g.phase,'won');assert.equal(wave,3);assert.equal(g.kills,13);
 const score=g.score;run(g,1000,{fire:true});assert.equal(g.score,score);
});
test('连续斜向冲刺沿舱壁滑动且不越界',()=>{
 const g=new Match();run(g,361);
 for(let i=0;i<120*12;i++){
  g.yaw+=.0023;g.step(1/120,{run:true,side:1,forward:1});
  assert.ok(free(g.p,.45));
 }
 assert.ok(g.walk>0);
});
import {BOXES} from '../game/layout.js';
import {distance} from '../game/space.js';
test('冲刺时视点不会穿进迎面飞行的无人机，双方均保留碰撞半径',()=>{
 const g=new Match();g.startWave();g.yaw=-.105;
 for(let i=0;i<420;i++){
  g.step(1/120,{run:true,forward:1});
  assert.ok(free(g.p,.45));
  for(const e of g.enemies)assert.ok(distance(g.p,e)>=.45+DRONE_R-1e-7,'穿入机身，步数 '+i);
 }
});
test('最后一次脉冲保留原始视点，反馈播放后再进入补给',()=>{
 const g=new Match();g.startWave();g.p.z=18;g.enemies.length=1;g.enemies[0].hp=1;
 g.step(1/120,{fire:true});
 assert.equal(g.kills,1);assert.equal(g.p.z,18);
 run(g,30,{fire:true,forward:1});
 assert.equal(g.shots,1);assert.equal(g.p.z,18);
 run(g,10);assert.equal(g.phase,'rest');assert.equal(g.p.z,21);assert.equal(g.wave,2);
});
test('61 个静止位置 × 三波，793 架次均能绕障靠近且全程在甲板有效范围内',()=>{
 const samples=[[0,21],[-27.55,27.55],[27.55,-27.55],[-27.55,-27.55],[27.55,27.55]];
 for(const b of BOXES)for(const s of [-1,1])samples.push([b.x+(b.w/2+.45)*s,b.z],[b.x,b.z+(b.d/2+.45)*s]);
 let tested=0;
 for(const [x,z] of samples)for(const wave of [1,2,3]){
  const g=new Match();g.p.x=x;g.p.z=z;g.wave=wave;g.startWave();tested+=g.enemies.length;
  const reached=new Set();
  for(let i=0;i<1800&&reached.size<g.enemies.length;i++){
   for(const e of g.enemies){
    g.fly(e,1/60);assert.ok(free(e,DRONE_R));
    if(e.charge>0||distance(e,g.p)<14&&clearPath(e,g.p))reached.add(e.id);
   }
   g.orbs.length=0;
  }
  assert.equal(reached.size,g.enemies.length,JSON.stringify({x,z,wave}));
 }
 assert.equal(tested,793);
});
test('计时耗尽会进入失败状态，重复更新不会重复结算',()=>{
 let losses=0;
 const g=new Match(e=>{if(e.type==='lost')losses++;});
 g.startWave();g.timer=.02;run(g,4);assert.equal(g.phase,'lost');assert.equal(g.hp,100);
 run(g,35);assert.equal(losses,1);
});

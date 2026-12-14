import test from 'node:test';
import assert from 'node:assert/strict';
import { findGardenStop, GARDEN_STOPS } from '../src/ui/garden-guide.js';

test('every landmark has one route and a usable name',()=>{
  assert.equal(new Set(GARDEN_STOPS.map(stop=>stop.key)).size,12);
  assert.ok(GARDEN_STOPS.every(stop=>stop.title && stop.task));
});
test('choose a spot near the object, outside furniture and within manual interaction range',()=>{
  const room={isPointWalkable:(x,z,radius)=>x>3.2 && z>16 && radius===.72};
  const item={x:3,z:18,radius:2.4,yardOnly:true};
  const stop=findGardenStop(item,[item],room);
  assert.ok(stop.x>3.2);
  assert.ok(Math.hypot(stop.x-3,stop.z-18)<2.35);
  assert.equal(findGardenStop(item,[item],{isPointWalkable:()=>false}),null);
});
test('a path never ends on the wrong interaction even if a neighbour is very close',()=>{
  const room={isPointWalkable:(x,z)=>z>19.8 && x>2.9 && x<3.1};
  const item={x:3,z:18,radius:2.5,yardOnly:true};
  assert.equal(findGardenStop(item,[item,{...item,z:20}],room),null);
});

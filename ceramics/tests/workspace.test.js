import test from 'node:test';
import assert from 'node:assert/strict';
import { frameWheel } from '../src/ui/workspace.js';

test('Open palette never covers the working area of the pot',()=>{
  for (const [w,h,tools] of [
    [1551,816,{left:1195,top:100}], [1024,768,{left:683,top:106}],
    [390,844,{left:10,top:508}], [320,568,{left:8,top:303}],
    [768,1024,{left:16,top:655}], [844,390,{left:540,top:67}]
  ]) {
    const {x,y,scale}=frameWheel(w,h,tools);
    const r=Math.min(h*.29,w*.43)*scale;
    assert.ok(x-r>=0 && y-r>=50,'upper toolbar remains clear');
    assert.ok(x+r<tools.left||y+r<tools.top,'clay must stay in view at '+w);
    assert.ok(scale>=.45 && scale<=1);
  }
});
test('No camera offset remains after closing the palette or leaving the wheel',()=>{
  assert.equal(frameWheel(900,720,null),null);
});

import assert from 'node:assert/strict';
import { CartridgeMotion } from '../hub-next/cartridge-motion.js';
const near = (a,b) => assert(Math.abs(a-b)<1e-7, `${a} != ${b}`);

for (const hz of [20,30,60,120,144]) {
  for (const [from,to] of [['draw','hana'], ['hana',null], [null,'tidal']]) {
    const slot=new CartridgeMotion(from);
    slot.select(to);
    if (!from) assert(slot.height()>1.5,'start a fresh card above the slot');
    let peak=0, tilt=0, depth=0, slide=0, frames=0;
    while(slot.moving) {
      assert(slot.physical);
      const h=slot.height();
      assert(h>=0 && h<1.81);
      peak=Math.max(peak,h);
      tilt=Math.max(tilt,Math.abs(slot.pitch));
      depth=Math.max(depth,slot.depth);
      if(h<.65) {
        near(slot.pitch,0);
        near(slot.yaw,0);
        near(slot.depth,0);
      }
      if(slot.advance(1/hz)==='slide')slide++;
      assert(++frames<1.1*hz);
    }
    assert(peak>1.5 && tilt>.18 && depth>.16,'release and present the face of the card');
    assert.equal(slide,to ? 1 : 0);
    assert.equal(slot.physical,to);
    near(slot.height(),0); near(slot.pitch,0); near(slot.yaw,0);
    const seconds=(from ? .38 : 0)+(to ? .54 : 0);
    assert(Math.abs(frames/hz-seconds)<1.01/hz);
  }
}

const slot = new CartridgeMotion('draw');
slot.select('hana');
slot.advance(.3799);
assert.equal(slot.physical,'draw');
const pose=()=>[slot.height(),slot.pitch,slot.yaw,slot.depth];
const apex=pose();
slot.select('ceramics');
assert.deepEqual(pose(),apex);
slot.advance(.0002);
assert.equal(slot.physical,'ceramics');
pose().forEach((p,i)=>assert(Math.abs(p-apex[i])<.001,'no snapping at label change'));
slot.advance(.23);
const descending=pose();
slot.select('tidal');
assert.deepEqual(pose(),descending);
assert.equal(slot.physical,'tidal');
slot.advance(.32);
assert(!slot.moving && slot.physical==='tidal');
slot.select(null);
slot.advance(.01,true);
assert(!slot.moving && !slot.physical);
slot.select('hana');
slot.advance(.01,true);
assert(!slot.moving && slot.physical==='hana');
console.log('OK eject, face tilt, alignment, lock, retarget and reduced motion');

// If the latch is released while the card is descending it must still
// engage the spring. Never hide the shell in the middle of the stroke.
slot.select('draw');
slot.advance(.5);
slot.select(null);
assert.equal(slot.advance(.42 + .001),'release');
assert.equal(slot.physical,'draw');
slot.advance(.38);
assert.equal(slot.physical,null);
assert(!slot.moving);

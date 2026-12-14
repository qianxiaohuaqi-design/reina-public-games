// node tests/deck-feedback.mjs
// Exercise the real controller, OLED and Three.js scene without a browser or GPU.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import THREE from '../hub-next/assets/three.min.js';
import { FlagshipConsole3D } from '../hub-next/console-3d.js';
import { FlagshipOLEDDisplay } from '../hub-next/screen-os.js';

const noop = () => {};
const gradient = () => ({ addColorStop: noop });
function canvas() {
  const ctx = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient },
    { get: (obj, key) => obj[key] ?? noop });
  return { clientWidth: 1440, clientHeight: 900, getContext: () => ctx, addEventListener: noop };
}
class NullRenderer {
  capabilities = { isWebGL2: true, getMaxAnisotropy: () => 1 };
  setClearColor() {}
  setSize() {}
  render() {}
}

function fixture(t, reduced = false) {
  let now = 0, pending;
  t.mock.method(performance, 'now', () => now);
  const globals = {
    window: { THREE: { ...THREE, WebGLRenderer: NullRenderer } },
    document: { hidden: false, createElement: canvas, addEventListener: noop },
    Image: class { complete = true; naturalWidth = 1440; naturalHeight = 810; },
    ResizeObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: reduced }),
    devicePixelRatio: 1,
    requestAnimationFrame: callback => { pending = callback; return 1; }
  };
  Object.assign(globalThis, globals);
  t.after(() => { for (const name in globals) delete globalThis[name]; });

  const sounds = [];
  const oled = new FlagshipOLEDDisplay('draw');
  const controller = new FlagshipConsole3D(canvas(), oled, {
    initialGameId: 'draw',
    onCartridgeEjectStart: () => sounds.push('eject'),
    onCartridgeSlide: () => sounds.push('slide'),
    onCartridgeInserted: id => sounds.push('lock-' + id),
    onCartridgeEjected: () => sounds.push('empty')
  });
  const { deck, cart, dock } = controller.model;
  const labels = t.mock.method(controller.model, 'setLabel');
  const pose = () => ({
    lift: deck.position.y, roll: deck.rotation.z, y: cart.position.y,
    visible: cart.visible, dock: dock.position.toArray(),
    label: labels.mock.calls.at(-1)?.arguments[0].id,
    cue: sounds.at(-1)
  });
  const rest = pose();
  // Only run frames requested by the controller. A lost invalidation would
  // leave the deck stuck; a non-settling spring would keep requesting frames.
  function advance(ms = 10) {
    const frames = [];
    for (let i = 0; i < ms; i += 10) {
      now += 10;
      const callback = pending;
      pending = undefined;
      callback?.(now);
      frames.push(pose());
    }
    return frames;
  }
  function settle() {
    const frames = advance(2500);
    assert(!pending, 'animation did not return to idle');
    assert.equal(pose().lift, rest.lift);
    assert.equal(pose().roll, rest.roll);
    return frames;
  }
  return { controller, oled, sounds, rest, advance, settle, pose };
}

test('release, rail and lock play once while the body rocks and settles in its dock', t => {
  const { controller, sounds, settle, rest } = fixture(t);
  controller.insertCartridge('hana', 1);
  const frames = settle();
  assert.deepEqual(sounds, ['eject', 'slide', 'lock-hana']);
  assert(frames.some(f => f.lift > rest.lift && f.roll !== rest.roll));
  assert(frames.some(f => f.cue === 'lock-hana' && f.lift < rest.lift));
  assert(frames.every(f => f.dock.every((v, i) => v === rest.dock[i])));
  assert.equal(frames.at(-1).y, rest.y);
  assert.equal(frames.at(-1).label, 'hana');
});

test('B clears the slot and insertion from empty does not replay release', t => {
  const { controller, sounds, settle, pose } = fixture(t);
  controller.ejectCurrentCartridge();
  settle();
  assert(!pose().visible);
  controller.insertCartridge('ceramics');
  settle();
  assert(pose().visible);
  assert.deepEqual(sounds, ['eject', 'empty', 'slide', 'lock-ceramics']);
});

test('reduced motion seats the card in one frame without recoil or rail sound', t => {
  const { controller, sounds, advance, pose, rest, settle } = fixture(t, true);
  controller.insertCartridge('hana', -1);
  advance();
  assert.equal(pose().label, 'hana');
  assert([...advance(), ...settle()].every(f =>
    f.y === rest.y && f.lift === rest.lift && f.roll === rest.roll));
  assert.deepEqual(sounds, ['eject', 'lock-hana']);
});

test('P during release powers down before insertion finishes and suppresses pending cues', t => {
  const { controller, sounds, oled, advance, settle } = fixture(t);
  controller.insertCartridge('hana');
  advance(180);
  controller.setSleepState(true);
  advance(450);
  assert(oled.powerAnim < .01 || controller.model.panel.material.color.r < .01,
    'screen still lit while asleep');
  settle();
  assert.deepEqual(sounds, ['eject']);
  controller.setSleepState(false);
  settle();
  assert.equal(oled.powerAnim, 1);
  assert.equal(oled.insertedGameId, 'hana');
});

test('changing choice during descent replaces the sticker on the next frame', t => {
  const { controller, sounds, advance, settle, pose } = fixture(t);
  controller.insertCartridge('hana');
  advance(460);
  const previous = pose();
  assert.equal(previous.label, 'hana');
  controller.insertCartridge('ceramics');
  controller.insertCartridge('tidal');
  advance();
  assert.equal(pose().label, 'tidal');
  assert(pose().y < previous.y);
  settle();
  assert.deepEqual(sounds, ['eject', 'slide', 'lock-tidal']);
});

test('B during descent reaches the slot, springs out again and stays empty', t => {
  const { controller, sounds, advance, settle, pose, rest } = fixture(t);
  controller.insertCartridge('hana');
  advance(460);
  controller.ejectCurrentCartridge();
  const frames = settle();
  const bottom = frames.findIndex(f => f.visible && Math.abs(f.y - rest.y) < .05);
  assert(bottom > 0, 'cartridge never reached the slot');
  assert(frames.slice(bottom + 1).some(f => f.visible && f.y > rest.y + 1),
    'cartridge did not spring out a second time');
  assert.equal(sounds.filter(c => c === 'eject').length, 2);
  assert(!sounds.includes('lock-hana'));
  assert.equal(sounds.at(-1), 'empty');
  assert(!pose().visible);
  assert.equal(controller.insertedGameId, null);
});

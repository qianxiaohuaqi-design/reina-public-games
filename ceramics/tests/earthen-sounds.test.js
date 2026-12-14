import test from 'node:test';
import assert from 'node:assert/strict';
import { createPotteryPlayer } from '../src/ui/earthen-sounds.js';

test('a muted or suspended context creates no sound sources', () => {
  let bus = null;
  const play=createPotteryPlayer(()=>bus);
  assert.equal(play('tap'),false);
  bus={ctx:{state:'suspended'},output:{}};
  assert.equal(play('reveal'),false);
});

test('repeated shaping does not pile up sound sources or suppress a different cue', () => {
  let sources=0,stops=0;
  const param = {setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  const target={};
  const ctx={
    state:'running',currentTime:0,
    createOscillator(){sources++;return {frequency:param,connect(){},start(){},stop(){stops++;}}},
    createGain(){return {gain:param,connect(output){assert.equal(output,target)}}}
  };
  const play=createPotteryPlayer(()=>({ctx,output:target}));
  assert.ok(play('clay'));
  ctx.currentTime=.01;
  assert.equal(play('clay'),false);
  assert.ok(play('glaze'));
  ctx.currentTime=1;
  assert.ok(play('clay'));
  assert.ok(sources>0);
  assert.equal(sources,stops);
});

import test from "node:test";
import assert from "node:assert/strict";
import {scopedStorageKey} from "../src/core/local-save.js";
import {CLASSIC_PRACTICE_CHALLENGES, readPotteryChallenge, evaluatePotteryAgainstPrompt} from "../src/modes/sketch-analyzer.js";
import {createGardenJournal} from "../src/core/cottage-garden.js";

test("solo progress does not read or overwrite pre-existing profiles", () => {
  const data = new Map([["xiaotaowu_garden_v1__guest", JSON.stringify({night:true})]]);
  const storage = { getItem:key=>data.get(key), setItem:(key,value)=>data.set(key,value) };
  const journal = () => createGardenJournal({storage,accountId:"local"});
  assert.equal(journal().read().night,false);
  journal().setNight(true);
  assert.equal(journal().read().night,true);
  journal().setNight(false);
  assert.equal(JSON.parse(data.get("xiaotaowu_garden_v1__guest")).night,true);
  assert.equal(scopedStorageKey("xiaotaowu_tycoon_v1"),"ceramics.solo.local.xiaotaowu_tycoon_v1");
});

test("every practice card renders and scores its reference shape locally", () => {
  assert.equal(CLASSIC_PRACTICE_CHALLENGES.length,3);
  for (const spec of CLASSIC_PRACTICE_CHALLENGES) {
    const target = readPotteryChallenge(spec);
    assert.match(target.image,/^data:image\/svg/);
    const snapshot = {phase:"fired",piece:{
      profile:target.sampleProfile(22),heightFactor:spec.target.height,glaze:"custom",
      glazeHex:spec.glaze_hex,stability:100,decorCount:3
    }};
    const grade = evaluatePotteryAgainstPrompt(snapshot,target,target.sampleProfile);
    assert.equal(grade.total,100);
    assert.equal(grade.grade,"S");
  }
});

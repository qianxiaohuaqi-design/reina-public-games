import test from "node:test";
import assert from "node:assert/strict";
import {
  createFpsWatchdog, measureFrame, createFramePacer, scenePixelRatio, createShadowPacer,
  detectRecommendedQuality,
  QUALITY_PRESETS,
  resolveActivePreset
} from "../src/core/perf-quality.js";
import { resolveCharacterModelUrls } from "../src/core/glb-loader.js";

test("detectRecommendedQuality maps software, integrated, and discrete GPUs to safe tiers", () => {
  assert.equal(detectRecommendedQuality({ gpuRenderer: "Google SwiftShader" }), "fast");
  assert.equal(detectRecommendedQuality({ gpuRenderer: "Intel(R) UHD Graphics 620", hardwareConcurrency: 4 }), "fast");
  assert.equal(detectRecommendedQuality({ gpuRenderer: "Intel(R) Iris(R) Xe Graphics", hardwareConcurrency: 8, deviceMemory: 8 }), "balanced");
  assert.equal(detectRecommendedQuality({ gpuRenderer: "ANGLE (NVIDIA GeForce RTX 3060 Direct3D11)", deviceMemory: 16 }), "high");
  assert.equal(detectRecommendedQuality({ gpuRenderer: "Unknown GPU", deviceMemory: 4 }), "fast");
});

test("resolveActivePreset respects explicit user preference and falls back to auto detection", () => {
  const manual = resolveActivePreset("fast", { gpuRenderer: "NVIDIA GeForce RTX 4070" });
  assert.equal(manual.effectiveId, "fast");
  assert.equal(manual.preset.shadows, false);
  assert.equal(manual.preset.characterTier, "lite");

  const autoDiscrete = resolveActivePreset("auto", { gpuRenderer: "NVIDIA GeForce RTX 4070", deviceMemory: 16 });
  assert.equal(autoDiscrete.effectiveId, "high");
  assert.equal(autoDiscrete.preset.characterTier, "hd");

  assert.ok(QUALITY_PRESETS.balanced.maxDpr <= 1.0);
  assert.ok(QUALITY_PRESETS.fast.frameCapFps <= 30);
});

test("FPS watchdog triggers downgrade only after sustained low FPS while visible", () => {
  const events = [];
  const dog = createFpsWatchdog({
    onDowngrade: (fps) => events.push(fps),
    thresholdFps: 18,
    lowSecondsRequired: 3
  });

  // Hidden frames never trigger downgrade
  for (let i = 0; i < 60; i++) dog.sample(0.1, true);
  assert.equal(events.length, 0);

  // 2 seconds of 10 FPS (0.1s per frame -> 10 frames/sec) -> not yet 3 seconds
  for (let i = 0; i < 20; i++) dog.sample(0.1, false);
  assert.equal(events.length, 0);

  // 1 more second of 10 FPS -> triggers once
  for (let i = 0; i < 10; i++) dog.sample(0.1, false);
  assert.equal(events.length, 1);
  assert.equal(events[0], 10);
});

test("resolveCharacterModelUrls selects lite assets for fast/balanced and keeps HD fallback", () => {
  const lite = resolveCharacterModelUrls(QUALITY_PRESETS.fast);
  assert.equal(lite.tier, "lite");
  assert.match(lite.potter.url, /potter-lite\.glb/);
  assert.match(lite.potter.fallbackUrl, /potter\.glb/);

  const hd = resolveCharacterModelUrls(QUALITY_PRESETS.high);
  assert.equal(hd.tier, "hd");
  assert.match(hd.potter.url, /potter\.glb/);

  const fallback = resolveCharacterModelUrls(null);
  assert.equal(fallback.tier, "hd");
});

test("the FPS detector sees slow frames while movement still uses bounded collision steps", () => {
  const drops=[];
  const dog=createFpsWatchdog({onDowngrade:fps=>drops.push(fps),lowSecondsRequired:2});
  for(let i=0;i<20;i++){
    const frame=measureFrame(.1,false);
    dog.sample(frame.sample,false);
    assert.equal(frame.steps,2);
    assert.equal(frame.step,.05);
  }
  assert.deepEqual(drops,[10]);
  const stall=measureFrame(3,false);
  assert.ok(stall.step<=.05 && stall.steps<=5 && stall.elapsed<=.25);
  assert.equal(measureFrame(1,true).elapsed,0);
});

test("render cadence respects 30/60 FPS on high-refresh screens without drifting down to 48", () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    for (const target of [30, 60]) {
      const due = createFramePacer();
      let count = 0;
      for (let i = 0; i < hz * 10; i++) if (due(1000 * i / hz, target)) count++;
      assert.ok(Math.abs(count - 10 * target) <= 1, hz + " Hz at " + target + " produced " + count);
    }
  }
  const due = createFramePacer();
  assert.ok(due(10, 30));
  assert.ok(!due(14, 30));
  assert.ok(due(18, 60));  // start the transition immediately
  assert.ok(due(5020, 60));
  assert.ok(!due(5022, 60)); // no catch-up burst
  assert.ok(!due(5030, 0));
  assert.ok(due(5032, 60));
});

test("3D resolution fits a pixel budget, keeping CSS text separate and the original HD tier", () => {
  const auto = resolveActivePreset("auto", {gpuRenderer:"NVIDIA RTX 5060"});
  const hd = resolveActivePreset("high");
  const ratio = (w, h, scale, active=auto, reduced=false) => scenePixelRatio(w,h,scale,active,reduced);
  assert.equal(ratio(1536,864,1.5), 1.25);
  assert.equal(ratio(1536,864,1.5,hd), 1.5);
  assert.equal(ratio(1536,864,1.5,hd,true), 1.5);
  assert.equal(ratio(1536,864,1.5,auto,true), 1600/1536);
  assert.equal(auto.preset.characterTier, "hd");
  assert.equal(ratio(1366,768,1),1);
  for (const [pref, budget] of [["high",2560*1440],["balanced",1600*900],["fast",1280*720]]) {
    const px = ratio(3840,2160,2,resolveActivePreset(pref));
    assert.ok(px > 0 && px * px * 3840 * 2160 <= budget + 1);
  }
});

test("visible stalls count toward recovery, background or deliberately capped frames break the streak", () => {
  const events=[];
  const dog=createFpsWatchdog({thresholdFps:38,lowSecondsRequired:3,onDowngrade:fps=>events.push(fps)});
  for(let i=0;i<20;i++) dog.sample(.1);
  dog.sample(2,true);
  for(let i=0;i<6;i++) dog.sample(1/3);
  assert.deepEqual(events,[]);
  for(let i=0;i<3;i++) dog.sample(1/3);
  assert.deepEqual(events,[3]);
});

test("automatic shadows reuse the last map, refreshing on view changes or choosing manual high", () => {
  const update = createShadowPacer();
  const auto = resolveActivePreset("auto", {gpuRenderer:"NVIDIA RTX 5060"});
  const high = resolveActivePreset("high");
  let updates = 0;
  for (let f=0;f<60;f++) if (update(f*1000/60, auto, "room")) updates++;
  assert.equal(updates,20);
  assert.ok(update(990,auto,"yard"));
  assert.ok(!update(996,auto,"yard"));
  assert.ok(update(997,high,"yard"));
  assert.ok(update(998,high,"yard"));
  assert.ok(!update(999,resolveActivePreset("fast"),"yard"));
  assert.ok(update(1000,auto,"yard"));
  assert.ok(update(1001,auto,"enter"));
  assert.ok(update(1002,auto,"enter"));
});

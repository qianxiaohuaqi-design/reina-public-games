import { createContactShadowDisc } from "./perf-quality.js";
import { ROOM_BOUNDS } from "./cottage-layout.js";

// Stone pavers sit 0.08 units above the grass. Keep the shadow fixed to the
// walking surface even when a jump or a swaying animation lifts the anchor.
export function characterShadowOffset({x, y, z}) {
  let surface = 0;
  if (z > 14.7) {
    const studioPath = Math.abs(x - ROOM_BOUNDS.studioDoor.x) < 1.76;
    const galleryPath = Math.abs(x - ROOM_BOUNDS.shopDoor.x) < 1.82 && z < 21.9;
    const crossing = x > -4 && x < 19 && Math.abs(z - 21) < 1.35;
    surface = studioPath || galleryPath || crossing ? .08 : .006;
  } else if (x > 12.9 && x < 24.7 && z > 5.3 && z < 10.3) {
    surface = .032;
  } else if (Math.hypot(x,z - 1.6) < 3.25) {
    surface = .035;
  }
  return ROOM_BOUNDS.floorY + surface + .011 - y;
}

/**
 * 小陶匠 GLB 模型与动画加载
 * - 统一比例尺：1 场景单位 = 30 cm（真实米制模型开启 meterScale: true 自动乘以 1 / 0.3 ≈ 3.3333）
 * - J_Bip_* 骨骼锚点控制陶匠捧起陶器的姿势
 * - 二次元 MToon 风格明亮补光 + 眼部透明层排序优化，防止室内发灰或眼睛穿插
 * - 支持按画质档位自动选择轻量/高清角色模型（lite/hd），轻量包缺失时无缝回退原版，并用脚底柔和接触影替代高耗能骨骼实时投影
 */
const SCENE_UNITS_PER_METER = 1 / 0.3;

const CHARACTER_MODEL_CATALOG = {
  potter: {
    hd: "./assets/models/potter.glb?v=20261125-rig2",
    lite: "./assets/models/potter-lite.glb?v=20261129-lite1"
  },
};

export function resolveCharacterModelUrls(preset) {
  const useLite = Boolean(preset && preset.characterTier === "lite");
  return {
    tier: useLite ? "lite" : "hd",
    potter: {
      url: useLite ? CHARACTER_MODEL_CATALOG.potter.lite : CHARACTER_MODEL_CATALOG.potter.hd,
      fallbackUrl: CHARACTER_MODEL_CATALOG.potter.hd
    },
  };
}

function yieldFrames(count = 1) {
  if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let left = Math.max(1, count);
    const step = () => {
      left -= 1;
      if (left <= 0) resolve();
      else window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
  });
}

function disposeObject3D(root) {
  if (!root || typeof root.traverse !== "function") return;
  const disposedMats = new Set();
  const disposedTex = new Set();
  const disposedRigs = new Set();
  root.traverse((obj) => {
    if (obj.skeleton && !disposedRigs.has(obj.skeleton)) {
      disposedRigs.add(obj.skeleton);
      obj.skeleton.dispose?.();
    }
    if (obj.geometry && typeof obj.geometry.dispose === "function") {
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m || disposedMats.has(m)) return;
      disposedMats.add(m);
      ["map", "emissiveMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap"].forEach((k) => {
        const tex = m[k];
        if (tex && !disposedTex.has(tex) && typeof tex.dispose === "function") {
          disposedTex.add(tex);
          tex.dispose();
        }
      });
      if (typeof m.dispose === "function") m.dispose();
    });
  });
}

const FACE_LAYER_ORDER = [
  ["Face_00_SKIN", 1],
  ["EyeWhite", 2],
  ["FaceMouth", 3],
  ["EyeIris", 4],
  ["EyeHighlight", 5],
  ["FaceEyeline", 6],
  ["FaceEyelash", 7],
  ["FaceBrow", 8],
  ["VEE_Atlas", 9]
];

function ensureGLTFLoader() {
  return new Promise((resolve, reject) => {
    if (typeof window.THREE === "undefined") {
      reject(new Error("Three.js 未就绪"));
      return;
    }
    if (window.THREE.GLTFLoader) {
      resolve(window.THREE.GLTFLoader);
      return;
    }
    const sc = document.createElement("script");
    sc.src = "./vendor/three/GLTFLoader.js";
    sc.onload = () => resolve(window.THREE.GLTFLoader);
    sc.onerror = () => reject(new Error("GLTFLoader 本地加载失败"));
    document.head.appendChild(sc);
  });
}

function applyAnimeMaterialPolish(root, THREE, opts = {}) {
  let triangles = 0;
  let meshes = 0;
  const castShadow = !!opts.castShadow;
  const anisotropy = typeof opts.anisotropy === "number" ? opts.anisotropy : 2;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    meshes++;
    obj.frustumCulled = false; // 骨骼蒙皮边界盒防误裁切
    obj.castShadow = castShadow; // 默认关闭高面骨骼实时投影，由脚底轻量接触影替代，省去 50% 角色 GPU 开销
    obj.receiveShadow = false; // 二次元角色避免生硬自阴影花脸

    if (obj.geometry) {
      const geo = obj.geometry;
      if (geo.index) triangles += geo.index.count / 3;
      else if (geo.attributes && geo.attributes.position) triangles += geo.attributes.position.count / 3;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      const name = m.name || "";
      // 柔和二次元赛璐璐质感：低金属、高漫射 + 轻微贴图自发光，还原鲜亮发色与肤色
      if ("roughness" in m) m.roughness = 0.92;
      if ("metalness" in m) m.metalness = 0.0;
      if (m.map) {
        m.map.encoding = THREE.sRGBEncoding;
        if ("anisotropy" in m.map) m.map.anisotropy = anisotropy;
        if ("emissive" in m) {
          m.emissive = new THREE.Color(0xffffff);
          m.emissiveMap = m.map;
          m.emissiveIntensity = /Face|Eye|Skin/i.test(name) ? 0.36 : 0.28;
        }
      }
      if (m.transparent) {
        m.depthWrite = false;
      }
      for (const [key, ord] of FACE_LAYER_ORDER) {
        if (name.includes(key)) {
          obj.renderOrder = Math.max(obj.renderOrder || 0, ord);
        }
      }
      m.needsUpdate = true;
    });
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  return {
    meshes,
    triangles: Math.round(triangles),
    heightUnits: +size.y.toFixed(3),
    heightMeters: +(size.y * 0.3).toFixed(2),
    minY: +box.min.y.toFixed(3)
  };
}

function collectBones(root) {
  const map = {};
  root.traverse((obj) => {
    if (obj.isBone || /^J_(Bip|Opt|Sec|Adj)_/.test(obj.name || "")) {
      map[obj.name] = obj;
    }
  });
  return map;
}

function setupPotterAnimRig(root, animations, THREE) {
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  (animations || []).forEach((clip) => {
    if (!clip || !clip.name) return;
    const act = mixer.clipAction(clip);
    act.setLoop(THREE.LoopRepeat, Infinity);
    actions[clip.name] = act;
  });

  const bones = collectBones(root);
  const handL = bones["J_Bip_L_Hand"] || null;
  const handR = bones["J_Bip_R_Hand"] || null;
  const vL = new THREE.Vector3();
  const vR = new THREE.Vector3();
  const vMid = new THREE.Vector3();

  let currentName = "";
  const switchTo = (name, fadeSec = 0.18) => {
    const targetName = actions[name] ? name : (actions.Idle ? "Idle" : Object.keys(actions)[0] || "");
    if (!targetName || targetName === currentName) return;
    const prev = actions[currentName];
    const next = actions[targetName];
    if (next) {
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      if (prev) next.crossFadeFrom(prev, fadeSec, false);
      next.play();
      currentName = targetName;
    }
  };

  return function tickPotter(dt, _now, resumed) {
    const st = window.__potterAnimState || {};
    const moveK = Math.max(0, Math.min(1, Number(st.moveK || 0)));
    const carrying = !!st.carrying;
    const walking = moveK >= 0.08;

    const desired = carrying
      ? (walking ? "CarryWalk" : "CarryIdle")
      : (walking ? "Walk" : "Idle");
    // First visible frame must already match the tray, even after a hidden
    // action change. Keep normal cross-fades while the player is in view.
    if (resumed && currentName) {
      mixer.stopAllAction();
      currentName = "";
    }
    switchTo(desired, carrying ? 0.16 : 0.20);

    const curAct = actions[currentName];
    if (curAct) {
      if (currentName === "Walk" || currentName === "CarryWalk") {
        curAct.timeScale = 0.72 + moveK * 0.72;
      } else {
        curAct.timeScale = 1.0;
      }
    }

    const safeDt = Math.min(0.06, Math.max(0.001, Number(dt) || 0.016));
    mixer.update(safeDt);

    // 实时计算双掌世界坐标中点，让陶瓷托盘严丝合缝托在玩家双掌上
    if (handL && handR) {
      // Three r128 getWorldPosition updates the hand and all its ancestors.
      // The renderer will update the rest of the skeleton once before drawing.
      handL.getWorldPosition(vL);
      handR.getWorldPosition(vR);
      vMid.copy(vL).add(vR).multiplyScalar(0.5);
      // 略微沿角色正前方与上方偏移，使托盘底部刚好落在双掌指尖上方
      const face = Number(st.face || 0);
      window.__potterHandAnchor = {
        x: vMid.x + Math.sin(face) * 0.32,
        y: vMid.y + 0.04,
        z: vMid.z + Math.cos(face) * 0.32,
        valid: true
      };
    }
  };
}

function characterVisible(root) {
  if (!root.parent) return false;
  for (let node = root; node; node = node.parent) {
    if (node.visible === false) return false;
  }
  return true;
}

export function initGlbLoader() {
  const actors = new Map();
  const shadows = new Map();
  let loaderRequest;
  window.__glbTickFn = (dt, now) => {
    for (const [slot, actor] of actors) {
      if (!characterVisible(actor.root)) {
        actor.paused = true;
        if (slot === "potter") window.__potterHandAnchor = null;
        continue;
      }
      try {
        actor.tick(dt, now, actor.paused);
        actor.paused = false;
      } catch { /* ignore */ }
    }
    for (const disc of shadows.values()) {
      if (disc.parent?.visible) disc.position.y = characterShadowOffset(disc.parent.position);
    }
  };

  async function fetchGlbBuffer(url, bypassCache = false, signal) {
    const res = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      signal,
      cache: bypassCache ? "no-store" : "default"
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 1024) {
      throw new Error(`GLB 数据不完整 (${buf ? buf.byteLength : 0} bytes)`);
    }
    // 校验 GLB 魔数 "glTF" (0x46546C67)，彻底防止 206 断包或 HTML 错误页污染解析器
    const header = new DataView(buf);
    const magic = header.getUint32(0, true);
    if (magic !== 0x46546c67) {
      throw new Error(`非法 GLB 头部 (0x${magic.toString(16)})`);
    }
    if (header.getUint32(8, true) !== buf.byteLength) {
      throw new Error(`GLB 文件长度不完整 (${buf.byteLength} bytes)`);
    }
    return buf;
  }

  async function loadCharacterGLB(url, opts = {}) {
    const engine = window.__ceramicsEngine;
    if (!engine) throw new Error("核心引擎未初始化");
    const ctx = engine.getThreeContext();
    if (!ctx.threeOK || !ctx.THREE) throw new Error("3D 渲染未就绪");

    loaderRequest ??= ensureGLTFLoader().catch((error) => {
      loaderRequest = undefined;
      throw error;
    });
    const Loader = await loaderRequest;
    if (opts.signal?.aborted) return;
    const buf = await fetchGlbBuffer(url, !!opts.bypassCache, opts.signal);
    await yieldFrames(1);
    if (opts.signal?.aborted) return;
    const gltf = await new Promise((resolve, reject) => {
      new Loader().parse(buf, "", resolve, reject);
    });
    if (!opts.signal?.aborted) await yieldFrames(1);

    const root = gltf.scene;
    // GLTFLoader.parse cannot be aborted. A late decode still owns its
    // resources, but must never replace the actor selected in the meantime.
    if (opts.signal?.aborted) {
      disposeObject3D(root);
      return;
    }
    const scale = typeof opts.scale === "number"
      ? opts.scale
      : (opts.meterScale !== false ? SCENE_UNITS_PER_METER : 1);
    if (scale !== 1) root.scale.multiplyScalar(scale);

    // 脚底自动贴地 y = 0
    if (opts.alignFeet !== false) {
      root.updateMatrixWorld(true);
      const box = new ctx.THREE.Box3().setFromObject(root);
      if (Number.isFinite(box.min.y)) root.position.y -= box.min.y;
    }

    const preset = typeof engine.getPerformancePreset === "function" ? engine.getPerformancePreset() : null;
    const stats = applyAnimeMaterialPolish(root, ctx.THREE, {
      castShadow: !!(preset && preset.characterCastShadow),
      anisotropy: preset && typeof preset.propAnisotropy === "number" ? preset.propAnisotropy : 2
    });
    const slot = "potter";
    const hasAnims = Array.isArray(gltf.animations) && gltf.animations.length > 0;
    let hasSkeletalAnim = false;
    let tick;

    if (slot === "potter" && hasAnims) {
      tick = setupPotterAnimRig(root, gltf.animations, ctx.THREE);
      hasSkeletalAnim = true;
    } else {
      const baseScaleY = root.scale.y;
      tick = (_dt, now) => {
        const t = now * 0.001;
        root.scale.y = baseScaleY * (1 + Math.sin(t * 2.1) * 0.007);
      };
    }

    const prevRoot = actors.get(slot)?.root;
    if (window.__npcApi && window.__npcApi.replaceWithGLB) {
      window.__npcApi.replaceWithGLB(root, slot, { hasSkeletalAnim });
      // Use the anchor, not the scaled/animated model. Re-attach on a quality swap.
      if (root.parent && slot === "potter") {
        const disc = shadows.get(slot) || createContactShadowDisc(ctx.THREE, 1.04, .36);
        disc.scale.y = .79;
        disc.position.z = slot === "potter" ? .34 : .08;
        disc.position.y = characterShadowOffset(root.parent.position);
        disc.raycast = () => {};
        shadows.set(slot, disc);
        root.parent.add(disc);
      }
    }
    if (prevRoot && prevRoot !== root) {
      disposeObject3D(prevRoot);
    }
    actors.set(slot, { root, tick, paused: true, assetUrl: opts.assetUrl || url });

    console.info("[glb-loader] 已载入模型:", url, "slot:", slot, "anims:", (gltf.animations || []).map((a) => a.name), "stats:", stats);
    return { ok: true, url, slot, stats };
  }


  const initialPreset = typeof window.__ceramicsEngine?.getPerformancePreset === "function"
    ? window.__ceramicsEngine.getPerformancePreset()
    : null;
  const models = [
    { name: "小陶匠", options: { slot: "potter", scale: SCENE_UNITS_PER_METER * 1.05 }, status: "载入中" },
  ];
  const titleStatus = document.getElementById("titleModelStatus");
  const bootText = document.getElementById("bootLoaderText");
  const bootFill = document.getElementById("bootLoaderFill");
  const loadPill = document.createElement("div");
  loadPill.id = "glbLoadingPill";
  loadPill.style.cssText = "position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:25;padding:5px 12px;border-radius:999px;background:rgba(21,35,31,0.82);color:#f4f7f5;font-size:11.5px;text-align:center;max-width:calc(100vw - 32px);pointer-events:none;transition:opacity .3s ease;opacity:0;";
  document.body.appendChild(loadPill);
  const updateModelStatus = () => {
    const text = models.map(({ name, status }) => `${name}${status}`).join(" · ");
    const doneCount = models.filter(({ status }) => status === "已就绪").length;
    if (titleStatus) titleStatus.textContent = text;
    if (bootText && bootText !== titleStatus) bootText.textContent = doneCount === models.length ? "小陶屋已点亮，正在推门进入…" : `正在准备 3D 陶艺工坊 · ${text}`;
    if (bootFill && bootFill !== titleStatus && bootFill.style) {
      bootFill.style.animation = doneCount > 0 ? "none" : "";
      bootFill.style.width = `${Math.min(100, 34 + doneCount * 66 / models.length)}%`;
    }
    loadPill.textContent = text;
  };
  updateModelStatus();
  const pillShowTimer = setTimeout(() => { loadPill.style.opacity = "1"; }, 1200);

  function loadWithRetry({ url, fallbackUrl }, opts, maxAttempts, signal) {
    let attempt = 0;
    let usingFallback = false;
    const canFallback = Boolean(fallbackUrl && fallbackUrl !== url);
    const run = () => {
      if (signal.aborted) return;
      attempt += 1;
      const bypassCache = attempt > 1;
      const baseUrl = usingFallback ? fallbackUrl : url;
      const tryUrl = attempt === 1 ? baseUrl : `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}retry=${attempt}&t=${Date.now()}`;
      return loadCharacterGLB(tryUrl, { ...opts, bypassCache, signal, assetUrl: baseUrl }).catch((err) => {
        if (signal.aborted) return;
        console.warn(`[glb-loader] 第 ${attempt}/${maxAttempts} 次加载 ${opts.slot || "model"} 失败 (${usingFallback ? "HD回退" : "主源"}):`, err);
        if (canFallback && !usingFallback && attempt >= 2) {
          usingFallback = true;
          console.info(`[glb-loader] ${opts.slot || "model"} 轻量包不可用，自动无缝回退高清原版`);
          if (actors.get(opts.slot)?.assetUrl === fallbackUrl) return;
          return run();
        }
        if (attempt < maxAttempts) {
          const delay = Math.min(5000, attempt * 1400);
          return new Promise(resolve => {
            let timer;
            const finish = () => {
              clearTimeout(timer);
              signal.removeEventListener("abort", finish);
              resolve();
            };
            signal.addEventListener("abort", finish, { once: true });
            timer = setTimeout(finish, delay);
          }).then(run);
        }
        throw err;
      });
    };
    return run();
  }

  let currentLoad = null;
  let finishBoot;
  const readyPromise = new Promise(resolve => { finishBoot = resolve; });

  async function applyTier(urls, signal) {
    const booting = !!finishBoot;
    async function loadModel(model) {
      const { slot } = model.options;
      if (signal.aborted) return;
      if (actors.get(slot)?.assetUrl === urls[slot].url) {
        model.status = "已就绪";
        updateModelStatus();
        return;
      }
      if (booting) {
        model.status = "载入中";
        updateModelStatus();
      }
      try {
        await loadWithRetry(urls[slot], model.options, booting ? 5 : 3, signal);
        if (signal.aborted) return;
      } catch (err) {
        if (signal.aborted) return;
        console.warn(`[glb-loader] ${model.name} (${urls.tier}) 加载失败，保留现有模型:`, err);
        if (slot === "potter" && !actors.has(slot)) {
          const parts = window.__ceramicsEngine?.getThreeContext?.()?.explorerRig?.group?.userData?.proceduralParts;
          parts?.forEach((part) => { part.visible = true; });
        }
      }
      model.status = actors.has(slot) ? "已就绪" : "载入失败";
      updateModelStatus();
    }

    // A quality change transfers the furniture queue to the latest load.
    if (booting) await Promise.all(models.map(loadModel));
    else for (const model of models) await loadModel(model);
    if (signal.aborted) return;
    clearTimeout(pillShowTimer);
    if (models.some(({ status }) => status === "载入失败")) {
      loadPill.style.opacity = "1";
    } else if (booting || loadPill.style.opacity === "1") {
      loadPill.style.opacity = "0";
      setTimeout(() => loadPill.remove(), 350);
    }
    if (!booting && typeof window.__ceramicsEngine?.getRenderStats === "function") {
      console.info("[perf-stats]", JSON.stringify(window.__ceramicsEngine.getRenderStats()));
    }
  }

  // Compare the actually installed assets, including HD fallback, so failed
  // or partially completed switches can retry without reloading good slots.
  window.__reloadCharacterTier = (nextTier) => {
    const urls = resolveCharacterModelUrls({ characterTier: nextTier });
    if (currentLoad?.tier === urls.tier) return currentLoad.promise;
    currentLoad?.controller.abort();
    const controller = new AbortController();
    const job = { tier: urls.tier, controller };
    currentLoad = job;
    job.promise = applyTier(urls, controller.signal).finally(() => {
      if (currentLoad !== job) return;
      currentLoad = null;
      finishBoot?.();
      finishBoot = null;
    });
    return job.promise;
  };
  window.__reloadCharacterTier(initialPreset?.characterTier);

  return { loadCharacterGLB, readyPromise };
}

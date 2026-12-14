/**
 * 小屋 3D 家具与道具 GLB 加载器（暖木 × 陶土风格化 PBR 套装）
 * - 异步加载精制轻量低模 GLB：拱形砖窑+铁门、手工橡木工作台、通透拱顶展示架（无下柜）、
 *   抱枕橘猫、黑板框、陶瓷钟形吊灯（同步复用至二期展厅）、陶盆绿植（同步复用至二期展厅）、
 *   条板晾坯架、右墙敞开双开木拱门
 * - 已按用户反馈移除地上「牛奶与鸡蛋」泥料箱（clay_crate）
 */

import { batchStaticPropGroup } from "./mesh-batcher.js";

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
    sc.onerror = () => reject(new Error("GLTFLoader 加载失败"));
    document.head.appendChild(sc);
  });
}

function polishPropMaterials(root, THREE, opts = {}) {
  const castShadow = opts.castShadow !== false;
  const receiveShadow = opts.receiveShadow !== false;
  const ambientLift = typeof opts.ambientLift === "number" ? opts.ambientLift : 0.08;
  const anisotropy = typeof opts.anisotropy === "number" ? opts.anisotropy : 2;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mName = (obj.material && obj.material.name) || obj.name || "";
    const isGlass = /Glass|Frosted|Water/i.test(mName);
    const isBulb = /LampBulb|LampInnerGlow/i.test(mName);

    obj.castShadow = castShadow && !isGlass && !isBulb;
    obj.receiveShadow = receiveShadow && !isBulb;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.map) {
        m.map.encoding = THREE.sRGBEncoding;
        if ("anisotropy" in m.map) m.map.anisotropy = anisotropy;
      }
      if ("metalness" in m && m.metalness > 0.34) {
        m.metalness = 0.34;
      }
      if (isGlass) {
        m.transparent = true;
        m.opacity = 0.56;
        m.roughness = 0.24;
        m.depthWrite = false;
      } else if (!isBulb && ambientLift > 0 && "emissive" in m && m.color) {
        const hasEmissive = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05;
        if (!hasEmissive) {
          m.emissive = m.color.clone().multiplyScalar(ambientLift);
          m.emissiveIntensity = 1.0;
        }
      }
      m.needsUpdate = true;
    });
  });
}

function hideObjects(list) {
  if (!Array.isArray(list)) return;
  list.forEach((o) => {
    if (o) o.visible = false;
  });
}

async function loadGlb(loader, url, maxAttempts = 4) {
  const sep = url.includes("?") ? "&" : "?";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const reqUrl = attempt === 1
      ? `${url}${sep}v=20261125-3`
      : `${url}${sep}v=20261125-3&r=${attempt}&t=${Date.now()}`;
    try {
      const res = await fetch(reqUrl, {
        method: "GET",
        credentials: "same-origin",
        cache: attempt === 1 ? "default" : "no-store"
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < 256 || new DataView(buf).getUint32(0, true) !== 0x46546c67) {
        throw new Error("GLB 数据截断");
      }
      await yieldFrames(1);
      const gltf = await new Promise((resolve, reject) => {
        loader.parse(buf, "", resolve, reject);
      });
      await yieldFrames(1);
      return gltf.scene;
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      await new Promise((r) => setTimeout(r, attempt * 900));
    }
  }
}

async function runWithConcurrency(taskFns, limit = 2) {
  const results = new Array(taskFns.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < taskFns.length) {
      const idx = cursor++;
      try {
        results[idx] = { status: "fulfilled", value: await taskFns[idx]() };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, taskFns.length) }, worker));
  return results;
}

export async function initCottageProps() {
  const engine = window.__ceramicsEngine;
  if (!engine || typeof engine.getThreeContext !== "function") return;
  const ctx = engine.getThreeContext();
  if (!ctx.threeOK || !ctx.THREE || !ctx.scene || !ctx.cottageAnchors) return;

  const { THREE, cottageAnchors: A } = ctx;
  const preset = typeof engine.getPerformancePreset === "function" ? engine.getPerformancePreset() : null;
  const enableBatching = !preset || preset.propBatching !== false;
  const propAnisotropy = preset && typeof preset.propAnisotropy === "number" ? preset.propAnisotropy : 2;
  const propCastShadow = !preset || preset.id === "high";
  const concurrency = preset && preset.id !== "high" ? 1 : 2;

  let totalBeforeMeshes = 0;
  let totalAfterMeshes = 0;

  const maybeBatch = (root, opts = {}) => {
    if (!enableBatching) return root;
    const res = batchStaticPropGroup(root, THREE, opts);
    totalBeforeMeshes += res.beforeMeshes;
    totalAfterMeshes += res.afterMeshes;
    return res.group;
  };

  const Loader = await ensureGLTFLoader();
  const loader = new Loader();
  const base = "./assets/props/";

  // 彻底隐藏地上泥料箱（「牛奶和鸡蛋」已移除）
  if (A.clayCrate && A.clayCrate.group) {
    A.clayCrate.group.visible = false;
  }

  const tasks = [];

  // 1) 拱形砖窑炉体 + 独立铰链铁门
  if (A.kiln && A.kiln.group && A.kiln.doorPivot) {
    tasks.push(async () => {
      const bodyRaw = await loadGlb(loader, `${base}kiln_body.glb`);
      const doorRaw = await loadGlb(loader, `${base}kiln_door.glb`);
      polishPropMaterials(bodyRaw, THREE, { castShadow: propCastShadow, ambientLift: 0.09, anisotropy: propAnisotropy });
      polishPropMaterials(doorRaw, THREE, { castShadow: propCastShadow, ambientLift: 0.10, anisotropy: propAnisotropy });
      const bodyRoot = maybeBatch(bodyRaw);
      const doorRoot = maybeBatch(doorRaw);
      hideObjects(A.kiln.bodyOld);
      hideObjects(A.kiln.doorOld);
      A.kiln.group.add(bodyRoot);
      A.kiln.doorPivot.add(doorRoot);
      await yieldFrames(1);
    });
  }

  // 2) 手工橡木拉坯工作台 + 角落陶艺工具
  if (A.workbench && A.workbench.slotGroup) {
    tasks.push(async () => {
      const raw = await loadGlb(loader, `${base}workbench.glb`);
      polishPropMaterials(raw, THREE, { castShadow: propCastShadow, ambientLift: 0.08, anisotropy: propAnisotropy });
      const root = maybeBatch(raw);
      hideObjects(A.workbench.oldParts);
      A.workbench.slotGroup.add(root);
      await yieldFrames(1);
    });
  }

  // 3) 通透壁挂拱顶暖木展示架（已移除下方厚重木柜，保持 6 个 shelfSlots 零偏差）
  if (A.displayShelf && A.displayShelf.group) {
    tasks.push(async () => {
      const raw = await loadGlb(loader, `${base}display_shelf.glb`);
      polishPropMaterials(raw, THREE, { castShadow: propCastShadow, ambientLift: 0.08, anisotropy: propAnisotropy });
      const root = maybeBatch(raw);
      root.position.set(0, 0, -5.02);
      hideObjects(A.displayShelf.oldParts);
      A.displayShelf.group.add(root);
      await yieldFrames(1);
    });
  }

  // 4) 抱枕橘猫（保留 CatBody / CatHead / CatTail 呼吸与摸猫互动节点，不做静态合批）
  if (A.cat && A.cat.group && A.cat.rig) {
    tasks.push(async () => {
      const root = await loadGlb(loader, `${base}sleeping_cat.glb`);
      polishPropMaterials(root, THREE, { castShadow: false, ambientLift: 0.10, anisotropy: propAnisotropy });
      hideObjects(A.cat.oldParts);
      A.cat.group.scale.setScalar(1);
      A.cat.group.add(root);
      const bodyNode = root.getObjectByName("CatBody");
      const headNode = root.getObjectByName("CatHead");
      const tailNode = root.getObjectByName("CatTail");
      if (bodyNode && headNode && tailNode) {
        A.cat.rig.isGlb = true;
        A.cat.rig.body = bodyNode;
        A.cat.rig.headG = headNode;
        A.cat.rig.tail = tailNode;
      }
      await yieldFrames(1);
    });
  }

  // 5) 暖木铜包角小黑板框（保留 chalkFace 动态菜单画布）
  if (A.blackboard && A.blackboard.group) {
    tasks.push(async () => {
      const raw = await loadGlb(loader, `${base}blackboard_frame.glb`);
      polishPropMaterials(raw, THREE, { castShadow: false, ambientLift: 0.09, anisotropy: propAnisotropy });
      const root = maybeBatch(raw);
      hideObjects(A.blackboard.oldParts);
      A.blackboard.group.add(root);
      await yieldFrames(1);
    });
  }

  // 6) 暖瓷钟形吊灯（一期 ×2 + 二期展厅 ×2 零额外下载直接复用，合批灯罩保留 LampBulb 发光体）
  if (Array.isArray(A.lamps) && A.lamps.length) {
    tasks.push(async () => {
      const templateRaw = await loadGlb(loader, `${base}pendant_lamp.glb`);
      polishPropMaterials(templateRaw, THREE, { castShadow: false, receiveShadow: false, ambientLift: 0.08, anisotropy: propAnisotropy });
      const template = maybeBatch(templateRaw, { preserveNames: ["LampBulb"] });
      A.lamps.forEach((lp) => {
        const inst = template.clone(true);
        hideObjects(lp.oldParts);
        const bulb = inst.getObjectByName("LampBulb");
        if (bulb && bulb.material) {
          bulb.material = bulb.material.clone();
          bulb.material.color.setHex(0xffe9bb);
          if (bulb.material.emissive) {
            bulb.material.emissive.setHex(0xffe4a8);
            bulb.material.emissiveIntensity = 1.0;
          }
          lp.bulbMat = bulb.material;
        }
        lp.group.add(inst);
      });
      const r2Lamps = window.__cottageArch?.room2LampSlots || [];
      r2Lamps.forEach((lg) => {
        const inst = template.clone(true);
        lg.add(inst);
      });
      await yieldFrames(1);
    });
  }

  // 7) 陶盆绿植（先对模板合批再复用至一期室内外 + 二期展厅，从 360+ Mesh 骤降至极少 Draw Call）
  if (Array.isArray(A.plants) && A.plants.length) {
    tasks.push(async () => {
      const templateRaw = await loadGlb(loader, `${base}potted_plant.glb`);
      polishPropMaterials(templateRaw, THREE, { castShadow: false, ambientLift: 0.09, anisotropy: propAnisotropy });
      const template = maybeBatch(templateRaw);
      A.plants.forEach((g, idx) => {
        hideObjects(g.children.slice());
        const inst = template.clone(true);
        inst.rotation.y = (idx * 1.37) % (Math.PI * 2);
        g.add(inst);
      });
      const r2Plants = window.__cottageArch?.room2PlantSlots || [];
      r2Plants.forEach((pg, idx) => {
        const inst = template.clone(true);
        inst.rotation.y = ((idx + 3) * 1.61) % (Math.PI * 2);
        pg.add(inst);
      });
      await yieldFrames(1);
    });
  }

  // 8) 木质条板晾坯架 + 釉料罐
  if (A.dryingRack && A.dryingRack.group) {
    tasks.push(async () => {
      const raw = await loadGlb(loader, `${base}drying_rack.glb`);
      polishPropMaterials(raw, THREE, { castShadow: propCastShadow, ambientLift: 0.09, anisotropy: propAnisotropy });
      const root = maybeBatch(raw);
      hideObjects(A.dryingRack.oldParts);
      A.dryingRack.group.add(root);
      await yieldFrames(1);
    });
  }

  // 9) 右墙敞开双开木拱门过道（直通二期展厅）
  if (A.expansionSlot) {
    tasks.push(async () => {
      const raw = await loadGlb(loader, `${base}expansion_arch.glb`);
      polishPropMaterials(raw, THREE, { castShadow: false, receiveShadow: true, ambientLift: 0.09, anisotropy: propAnisotropy });
      const root = maybeBatch(raw);
      A.expansionSlot.position.set(10.80, -2.6, 8.2);
      A.expansionSlot.add(root);
      await yieldFrames(1);
    });
  }

  // 低/中画质下串行加载 + 分帧挂载，避免低配 CPU 与显卡上传阻塞主线程
  const results = await runWithConcurrency(tasks, concurrency);
  const okCount = results.filter((r) => r.status === "fulfilled").length;
  const fails = results.filter((r) => r.status === "rejected");
  if (fails.length) {
    console.warn("[cottage-props] 部分小屋道具加载失败:", fails.map((f) => f.reason));
  }
  console.info(
    `[cottage-props] 小屋 3D 家具套装加载完成 (${okCount}/${tasks.length}) | 静态合批 Mesh: ${totalBeforeMeshes} -> ${totalAfterMeshes}`
  );
  await yieldFrames(2);
  if (typeof engine.getRenderStats === "function") {
    console.info("[perf-stats]", JSON.stringify(engine.getRenderStats()));
  }
  return { ok: okCount, total: tasks.length, beforeMeshes: totalBeforeMeshes, afterMeshes: totalAfterMeshes };
}

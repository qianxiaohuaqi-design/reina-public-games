import { ROOM_BOUNDS } from "./cottage-layout.js";
import { STORY_NPCS } from "../modes/story-catalog.js";

/**
 * Phase 3 二期展厅 3D 访客管理器（方案 C：Q 版大头二头身比例，贴合主控 potter.glb 画风）：
 * - 总高 ~4.85 单位，采用柔和圆润二头身比例（大圆头 R=0.96 + 蓬松分层刘海与两侧鬓发 + 闪亮大眼 + 钟形长裙/外套）
 * - 客人从二期透明玻璃正门外的阳光小庭院推门进店，沿 2D A* 走到前台或茶歇角
 * - 完整预留 replaceNpcWithGLB(npcId, url) 接口，后续有 GLB 角色可直接替换
 */

function makeChibiFaceTexture(THREE, appearance) {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 512;
  const c = cv.getContext("2d");

  const skinHex = "#" + (appearance.skinColor || 0xfbe5d6).toString(16).padStart(6, "0");
  c.fillStyle = skinHex;
  c.fillRect(0, 0, 512, 512);

  // 柔粉双颊红晕
  [[146, 318], [366, 318]].forEach(([bx, by]) => {
    const grad = c.createRadialGradient(bx, by, 6, bx, by, 44);
    grad.addColorStop(0, "rgba(244, 152, 152, 0.52)");
    grad.addColorStop(1, "rgba(244, 152, 152, 0)");
    c.fillStyle = grad;
    c.beginPath();
    c.ellipse(bx, by, 44, 28, 0, 0, Math.PI * 2);
    c.fill();
  });

  // 萌系二次元大眼（位置偏低显软萌，带渐变虹膜 + 双高光 + 上睫毛）
  const irisHex = appearance.eyeColor || "#463952";
  [[178, 266], [334, 266]].forEach(([ex, ey]) => {
    // 眼白底
    c.fillStyle = "#fffdfd";
    c.beginPath();
    c.ellipse(ex, ey, 34, 42, 0, 0, Math.PI * 2);
    c.fill();

    // 渐变瞳孔
    const irisGrad = c.createLinearGradient(ex, ey - 32, ex, ey + 34);
    irisGrad.addColorStop(0, "#241d2c");
    irisGrad.addColorStop(0.55, irisHex);
    irisGrad.addColorStop(1, "#8c7ba8");
    c.fillStyle = irisGrad;
    c.beginPath();
    c.ellipse(ex, ey + 2, 28, 35, 0, 0, Math.PI * 2);
    c.fill();

    // 中心深瞳
    c.fillStyle = "#1c1522";
    c.beginPath();
    c.ellipse(ex, ey + 3, 13, 16, 0, 0, Math.PI * 2);
    c.fill();

    // 双星高光
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(ex - 11, ey - 13, 10, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(ex + 10, ey + 14, 5.2, 0, Math.PI * 2);
    c.fill();

    // 柔和上睫毛弧线
    c.strokeStyle = "#2d2226";
    c.lineWidth = 8.5;
    c.lineCap = "round";
    c.beginPath();
    c.arc(ex, ey + 6, 36, Math.PI * 1.15, Math.PI * 1.85);
    c.stroke();

    // 柔和细眉
    c.strokeStyle = "#5d4338";
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(ex - 24, ey - 54);
    c.quadraticCurveTo(ex, ey - 62, ex + 24, ey - 54);
    c.stroke();
  });

  // 小巧浅笑唇线
  c.strokeStyle = "#a86258";
  c.lineWidth = 5.5;
  c.lineCap = "round";
  c.beginPath();
  c.arc(256, 336, 18, 0.2 * Math.PI, 0.8 * Math.PI);
  c.stroke();

  const tex = new THREE.CanvasTexture(cv);
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function makeBadgeSprite(THREE, text, bg = "#fdf7ea", fg = "#4b3828") {
  const cv = document.createElement("canvas");
  cv.width = 400;
  cv.height = 96;
  const c = cv.getContext("2d");

  const drawText = (label, bgColor, fgColor) => {
    c.clearRect(0, 0, 400, 96);
    c.fillStyle = bgColor;
    c.strokeStyle = "rgba(110, 82, 54, 0.35)";
    c.lineWidth = 5;
    c.beginPath();
    c.roundRect(12, 14, 376, 68, 34);
    c.fill();
    c.stroke();

    c.fillStyle = fgColor;
    c.font = "700 29px 'Noto Sans SC', sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(label, 200, 50);
  };

  drawText(text, bg, fg);
  const tex = new THREE.CanvasTexture(cv);
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.55, 0.62, 1);
  sprite.position.set(0, 5.25, 0);
  sprite.renderOrder = 10;

  return {
    sprite,
    setText(newText, newBg = "#fdf7ea", newFg = "#4b3828") {
      drawText(newText, newBg, newFg);
      tex.needsUpdate = true;
    }
  };
}

/**
 * 构建 Q 版大头二头身风格化 NPC（总高 ~4.85 单位，与主控 potter.glb 同比例同风格）
 */
function buildChibiNpcMesh(THREE, npcDef) {
  const app = npcDef.appearance || {};
  const root = new THREE.Group();
  root.name = `NpcVisitor_${npcDef.id}`;

  const skinMat = new THREE.MeshStandardMaterial({ color: app.skinColor || 0xfbe5d6, roughness: 0.62 });
  const coatMat = new THREE.MeshStandardMaterial({ color: app.coatColor || 0x7b8c76, roughness: 0.78 });
  const accentMat = new THREE.MeshStandardMaterial({ color: app.accentColor || 0xc98a5b, roughness: 0.68 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfbf5ea, roughness: 0.80 });
  const hairMat = new THREE.MeshStandardMaterial({ color: app.hairColor || 0x45352d, roughness: 0.52 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x513b2e, roughness: 0.70 });

  const bodyG = new THREE.Group();
  root.add(bodyG);

  // 1) 短萌 Q 版双腿 + 圆头小皮鞋（y: 0..1.18）
  const makeLeg = (sx) => {
    const lg = new THREE.Group();
    lg.position.set(sx * 0.28, 1.15, 0);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.92, 14), creamMat);
    sock.position.y = -0.46;
    sock.castShadow = true;
    lg.add(sock);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), shoeMat);
    shoe.scale.set(0.95, 0.68, 1.32);
    shoe.position.set(0, -1.00, 0.08);
    shoe.castShadow = true;
    lg.add(shoe);
    return lg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  bodyG.add(legL, legR);

  // 2) 圆润 A 字小外套/钟形裙摆躯干（y: 0.92..2.52）
  const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.82, 1.48, 22), coatMat);
  dress.position.y = 1.72;
  dress.castShadow = true;
  bodyG.add(dress);

  // 奶油色荷叶边裙底/衣摆
  const hemRuffle = new THREE.Mesh(new THREE.TorusGeometry(0.80, 0.10, 10, 26), creamMat);
  hemRuffle.rotation.x = Math.PI / 2;
  hemRuffle.position.y = 0.98;
  bodyG.add(hemRuffle);

  // 领口蝴蝶结 / 翻领
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.11, 10, 22), creamMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 2.42;
  bodyG.add(collar);
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.12), accentMat);
  bow.position.set(0, 2.34, 0.44);
  bodyG.add(bow);

  // 3) 圆润小短手（微张更显 Q 版可爱）
  const makeArm = (sx) => {
    const ag = new THREE.Group();
    ag.position.set(sx * 0.56, 2.32, 0);
    ag.rotation.z = sx * 0.24;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), coatMat);
    puff.position.y = -0.10;
    ag.add(puff);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.68, 12), coatMat);
    sleeve.position.y = -0.45;
    sleeve.castShadow = true;
    ag.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 8, 16), creamMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.78;
    ag.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), skinMat);
    hand.position.y = -0.90;
    ag.add(hand);
    return ag;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  bodyG.add(armL, armR);

  // 4) Q 版大头（R = 0.98，位于 y = 3.45，贴合 potter.glb 二头身视觉比例！）
  const headG = new THREE.Group();
  headG.position.set(0, 3.45, 0);
  bodyG.add(headG);

  const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.96, 28, 24), skinMat);
  headSphere.scale.set(1.06, 0.98, 0.98);
  headSphere.castShadow = true;
  headG.add(headSphere);

  // 正面柔和弯曲萌系五官贴片（精准贴合脸颊前方）
  const faceTex = makeChibiFaceTexture(THREE, app);
  const facePatch = new THREE.Mesh(
    new THREE.SphereGeometry(0.975, 24, 18, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.26, Math.PI * 0.50),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.62 })
  );
  facePatch.scale.set(1.06, 0.98, 0.98);
  facePatch.rotation.y = Math.PI / 2;
  headG.add(facePatch);

  // 5) 蓬松分层 Q 版头发（顶冠 + 前额空气刘海 + 两侧修饰脸型鬓发 + 蓬松后发）
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(1.04, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
    hairMat
  );
  hairCrown.scale.set(1.07, 1.02, 1.02);
  hairCrown.position.set(0, 0.08, -0.02);
  hairCrown.castShadow = true;
  headG.add(hairCrown);

  // 前额分层刘海（5 缕微翘柔和刘海，彻底摆脱光秃球体感）
  [-0.56, -0.28, 0, 0.28, 0.56].forEach((bx, bi) => {
    const bang = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), hairMat);
    bang.scale.set(0.95, 1.42, 0.52);
    bang.position.set(bx, 0.42 - Math.abs(bx) * 0.14, 0.86 - Math.abs(bx) * 0.26);
    bang.rotation.z = -bx * 0.25;
    bang.rotation.x = -0.18 + (bi % 2) * 0.05;
    headG.add(bang);
  });

  // 两侧柔和修饰脸型鬓发
  [-1, 1].forEach((sg) => {
    const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), hairMat);
    sideLock.scale.set(0.75, 2.25, 0.82);
    sideLock.position.set(sg * 0.92, -0.22, 0.28);
    sideLock.rotation.z = sg * 0.12;
    sideLock.castShadow = true;
    headG.add(sideLock);
  });

  // 蓬松圆润后发
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(1.02, 22, 18), hairMat);
  backHair.scale.set(1.08, 1.12, 0.82);
  backHair.position.set(0, -0.20, -0.34);
  backHair.castShadow = true;
  headG.add(backHair);

  // 6) 6 位常客专属萌系配饰
  if (app.accessory === "bun_shawl") {
    // 林婆婆：圆润银白发髻 + 暖针织小披肩 + 圆框金丝老花镜
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), hairMat);
    bun.position.set(0, 0.72, -0.78);
    headG.add(bun);
    const shawl = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.86, 0.58, 22), accentMat);
    shawl.position.y = 2.15;
    bodyG.add(shawl);
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.65 });
    [-0.30, 0.30].forEach((gx) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.022, 8, 20), glassMat);
      rim.position.set(gx, -0.02, 1.00);
      headG.add(rim);
    });
  } else if (app.accessory === "beret") {
    // 小满：斜戴暖黄画师贝雷帽 + 帽顶小揪揪
    const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.84, 0.32, 24), accentMat);
    beret.position.set(0.18, 0.98, -0.04);
    beret.rotation.z = -0.24;
    headG.add(beret);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), accentMat);
    stem.position.set(0.24, 1.18, -0.04);
    headG.add(stem);
  } else if (app.accessory === "ribbon_basket") {
    // 花见小姐：粉白大蝴蝶结头饰 + 手提小花篮
    [-0.22, 0.22].forEach((rx) => {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), accentMat);
      wing.scale.set(1.25, 0.75, 0.5);
      wing.position.set(0.46 + rx, 0.88, -0.10);
      wing.rotation.z = -0.35;
      headG.add(wing);
    });
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.24, 0.42, 14),
      new THREE.MeshStandardMaterial({ color: 0xc1935e, roughness: 0.8 })
    );
    basket.position.set(0.04, -1.06, 0.22);
    armR.add(basket);
  } else if (app.accessory === "apron") {
    // 陆川：咖啡师棕色前围裙
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.84, 1.25, 18, 1, true, -Math.PI * 0.35, Math.PI * 0.70), accentMat);
    apron.position.y = 1.66;
    bodyG.add(apron);
  } else if (app.accessory === "scarf") {
    // 阿哲：厚实奶油围巾 + 垂摆
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.16, 12, 24), accentMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 2.40;
    bodyG.add(scarf);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.78, 0.12), accentMat);
    tail.position.set(0.26, 2.02, 0.52);
    tail.rotation.z = -0.12;
    bodyG.add(tail);
  } else if (app.accessory === "cloak_camera") {
    // 风间旅人：暖灰旅人披风 + 胸前复古相机
    const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.94, 0.92, 22), coatMat);
    cloak.position.y = 2.04;
    bodyG.add(cloak);
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.25, 0.20), new THREE.MeshStandardMaterial({ color: 0x2c2927, roughness: 0.45, metalness: 0.4 }));
    cam.position.set(0, 1.95, 0.68);
    bodyG.add(cam);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 12), accentMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 1.95, 0.80);
    bodyG.add(lens);
  }

  return { root, bodyG, legL, legR, armL, armR, headG };
}

export function createNpcVisitorManager({ engine, onInteractNpc }) {
  if (!engine || typeof engine.getThreeContext !== "function") return null;
  const ctx = engine.getThreeContext();
  if (!ctx || !ctx.threeOK || !ctx.THREE || !ctx.scene) return null;

  const { THREE, scene, archAnchors: AA } = ctx;
  const FLOOR_Y = ROOM_BOUNDS.floorY;

  const visitors = new Map();
  let rafId = 0;
  let lastT = performance.now();

  function removeActor(slotKey) {
    const rec = visitors.get(slotKey);
    if (!rec) return;
    scene.remove(rec.rig.root);
    if (AA && Array.isArray(AA.exColliders)) {
      const ci = AA.exColliders.indexOf(rec.collider);
      if (ci >= 0) AA.exColliders.splice(ci, 1);
    }
    if (AA && Array.isArray(AA.interactives)) {
      const ii = AA.interactives.indexOf(rec.interactive);
      if (ii >= 0) AA.interactives.splice(ii, 1);
    }
    visitors.delete(slotKey);
  }

  function spawnVisitor(slotKey, npcId, opts = {}) {
    const npcDef = STORY_NPCS[npcId];
    if (!npcDef) return null;
    const existing = visitors.get(slotKey);
    if (existing && existing.npcId === npcId && !existing.exiting) {
      updateVisitorStatus(slotKey, opts.badgeText, opts.canDeliverCarry, opts.carryLabel);
      return existing;
    }
    removeActor(slotKey);

    const rig = buildChibiNpcMesh(THREE, npcDef);
    const badge = makeBadgeSprite(THREE, opts.badgeText || `${npcDef.avatar} ${npcDef.name}`);
    rig.root.add(badge.sprite);

    const instant = !!opts.instant;
    const target = opts.target || ROOM_BOUNDS.counter.npcSpot;
    const startPos = instant
      ? { x: target.x, z: target.z }
      : { x: ROOM_BOUNDS.shopDoor.x, z: ROOM_BOUNDS.shopDoor.outsideZ };

    rig.root.position.set(startPos.x, FLOOR_Y, startPos.z);
    rig.root.rotation.y = instant ? 0 : Math.PI;
    scene.add(rig.root);

    const collider = { x: startPos.x, z: startPos.z, r: 0.72 };
    if (AA && Array.isArray(AA.exColliders)) AA.exColliders.push(collider);

    const interactive = {
      obj: rig.root,
      x: startPos.x,
      z: startPos.z,
      radius: 3.1,
      kind: slotKey === "primary" ? "npc_customer" : "npc_guest",
      label: `${npcDef.name} · 聊一聊`,
      carryLabel: opts.carryLabel || `🎁 交付给${npcDef.name}`,
      canDeliverCarry: !!opts.canDeliverCarry,
      action: () => {
        if (typeof onInteractNpc === "function") onInteractNpc(npcId, slotKey);
      },
      exploreOnly: false
    };
    if (AA && Array.isArray(AA.interactives)) AA.interactives.push(interactive);

    const path = [];
    if (!instant) {
      const arch = window.__cottageArch;
      if (arch && typeof arch.setShopDoorOpen === "function") {
        arch.setShopDoorOpen(true);
        setTimeout(() => {
          if (arch.setShopDoorOpen) arch.setShopDoorOpen(false);
        }, 2200);
      }
      if (typeof engine.playShopChime === "function") engine.playShopChime();
      path.push({ x: ROOM_BOUNDS.shopDoor.x, z: ROOM_BOUNDS.shopDoor.insideZ });
      if (arch && typeof arch.findPath === "function") {
        const routed = arch.findPath(ROOM_BOUNDS.shopDoor.x, ROOM_BOUNDS.shopDoor.insideZ, target.x, target.z, 0.58);
        path.push(...routed);
      } else {
        path.push({ x: target.x, z: target.z });
      }
    }

    const rec = {
      slotKey,
      npcId,
      npcDef,
      rig,
      badge,
      collider,
      interactive,
      pos: { x: startPos.x, z: startPos.z },
      face: instant ? 0 : Math.PI,
      walkPhase: 0,
      moveK: 0,
      path,
      exiting: false,
      onExitDone: null
    };
    visitors.set(slotKey, rec);
    return rec;
  }

  function updateVisitorStatus(slotKey, badgeText, canDeliverCarry, carryLabel) {
    const rec = visitors.get(slotKey);
    if (!rec) return;
    if (badgeText) {
      const isHighlight = badgeText.includes("可交付") || badgeText.includes("新委托") || badgeText.includes("按 E 交付");
      rec.badge.setText(badgeText, isHighlight ? "#fff3d6" : "#fdf7ea", isHighlight ? "#8a4221" : "#4b3828");
    }
    if (typeof canDeliverCarry === "boolean") {
      rec.interactive.canDeliverCarry = canDeliverCarry;
    }
    if (carryLabel) {
      rec.interactive.carryLabel = carryLabel;
    }
  }

  function sendVisitorOut(slotKey, onDone) {
    const rec = visitors.get(slotKey);
    if (!rec) {
      if (typeof onDone === "function") onDone();
      return;
    }
    rec.exiting = true;
    rec.onExitDone = onDone;
    rec.interactive.canDeliverCarry = false;
    rec.badge.setText(`${rec.npcDef.avatar} 心满意足地离开`);
    const arch = window.__cottageArch;
    const routed = (arch && typeof arch.findPath === "function")
      ? arch.findPath(rec.pos.x, rec.pos.z, ROOM_BOUNDS.shopDoor.x, ROOM_BOUNDS.shopDoor.insideZ, 0.58)
      : [{ x: ROOM_BOUNDS.shopDoor.x, z: ROOM_BOUNDS.shopDoor.insideZ }];
    rec.path = [...routed, { x: ROOM_BOUNDS.shopDoor.x, z: ROOM_BOUNDS.shopDoor.outsideZ }];
  }

  function replaceNpcWithGLB(npcId, glbUrl) {
    if (!THREE.GLTFLoader || !glbUrl) return Promise.resolve(false);
    return new Promise((resolve) => {
      new THREE.GLTFLoader().load(
        glbUrl,
        (gltf) => {
          for (const rec of visitors.values()) {
            if (rec.npcId !== npcId) continue;
            rec.rig.bodyG.visible = false;
            rec.rig.root.add(gltf.scene);
            rec.rig.glbRoot = gltf.scene;
          }
          resolve(true);
        },
        undefined,
        () => resolve(false)
      );
    });
  }

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;

    const playerPos = window.__ceramicsPlayerPos;
    const arch = window.__cottageArch;

    for (const [slotKey, rec] of Array.from(visitors.entries())) {
      let speed = 0;
      if (rec.path.length > 0) {
        const nextPt = rec.path[0];
        const dx = nextPt.x - rec.pos.x;
        const dz = nextPt.z - rec.pos.z;
        const dist = Math.hypot(dx, dz);

        if (rec.exiting && rec.pos.z > 12.6 && arch && typeof arch.setShopDoorOpen === "function") {
          arch.setShopDoorOpen(true);
        }

        if (dist < 0.22) {
          rec.path.shift();
          if (rec.path.length === 0 && rec.exiting) {
            if (arch && typeof arch.setShopDoorOpen === "function") {
              setTimeout(() => arch.setShopDoorOpen(false), 600);
            }
            const cb = rec.onExitDone;
            removeActor(slotKey);
            if (typeof cb === "function") cb();
            continue;
          }
        } else {
          speed = 3.1;
          const step = Math.min(dist, speed * dt);
          rec.pos.x += (dx / dist) * step;
          rec.pos.z += (dz / dist) * step;
          const tf = Math.atan2(dx, dz);
          let df = tf - rec.face;
          while (df > Math.PI) df -= Math.PI * 2;
          while (df < -Math.PI) df += Math.PI * 2;
          rec.face += df * (1 - Math.exp(-dt * 9));
        }
      } else if (playerPos && playerPos.active) {
        const pdx = playerPos.x - rec.pos.x;
        const pdz = playerPos.z - rec.pos.z;
        if (Math.hypot(pdx, pdz) < 6.5) {
          const tf = Math.atan2(pdx, pdz);
          let df = tf - rec.face;
          while (df > Math.PI) df -= Math.PI * 2;
          while (df < -Math.PI) df += Math.PI * 2;
          rec.face += df * (1 - Math.exp(-dt * 5));
        }
      }

      rec.moveK += ((speed > 0.1 ? 1 : 0) - rec.moveK) * (1 - Math.exp(-dt * 9));
      if (speed > 0.1) rec.walkPhase += dt * 7.8;

      const sw = Math.sin(rec.walkPhase);
      const bob = Math.abs(Math.cos(rec.walkPhase));
      rec.rig.root.position.set(rec.pos.x, FLOOR_Y, rec.pos.z);
      rec.rig.root.rotation.y = rec.face;

      if (!rec.rig.glbRoot) {
        rec.rig.legL.rotation.x = sw * 0.56 * rec.moveK;
        rec.rig.legR.rotation.x = -sw * 0.56 * rec.moveK;
        rec.rig.armL.rotation.x = -sw * 0.45 * rec.moveK;
        rec.rig.armR.rotation.x = sw * 0.45 * rec.moveK;
        rec.rig.bodyG.position.y = bob * 0.11 * rec.moveK + Math.sin(now * 0.0024 + rec.pos.x) * 0.025;
        rec.rig.headG.rotation.z = sw * 0.04 * rec.moveK + Math.sin(now * 0.0014 + rec.pos.z) * 0.03;
      }

      rec.collider.x = rec.pos.x;
      rec.collider.z = rec.pos.z;
      rec.interactive.x = rec.pos.x;
      rec.interactive.z = rec.pos.z;
    }
  }

  rafId = requestAnimationFrame(tick);

  return {
    spawnVisitor,
    updateVisitorStatus,
    sendVisitorOut,
    removeActor,
    replaceNpcWithGLB,
    getActiveNpcIds() {
      return Array.from(visitors.values()).map((v) => v.npcId);
    },
    destroy() {
      cancelAnimationFrame(rafId);
      for (const k of Array.from(visitors.keys())) removeActor(k);
    }
  };
}

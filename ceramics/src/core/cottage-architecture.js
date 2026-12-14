import { createCottageLayoutController, ROOM_BOUNDS } from "./cottage-layout.js";
import { createCourtyardDoors } from "./cottage-interactions.js";
import { batchStaticPropGroup } from "./mesh-batcher.js";
import { installInteriorCulling } from "./cottage-view.js";

/**
 * 小陶屋室内建筑硬装 & 扩建模块（方案 A 空间扩容 + Lv.2 精品展厅 + Lv.3 雅藏阁）：
 * - Lv.1 拉坯工坊（x: -12.6..+10.8, z: -7.8..+15.0）：暖奶油灰泥 × 竖槽护墙板 × 胡桃木梁柱 × 4 扇立体阳光木窗
 * - Lv.2 精品展厅 & 客人接待厅（x: +10.8..+26.4, z: -1.6..+15.0，面积 +35%）：
 *   * 宽弧阵 3 尊可替换玩家代表作的博物馆展台 + 前台接待柜台 + 东南阳光茶歇角 + 可铰链开合商店正门
 *   * 北墙东侧 x=19.6..22.8 干净预留 Lv.3「雅藏阁」月洞门，彻底消除窗门冲突
 * - Lv.3 雅藏阁私密茶陶厅（x: +10.8..+26.4, z: -7.8..-1.6）：声望 Lv.3 解锁后一键掀帘打通
 * - 统一 AABB 碰撞、2D A* 寻路与第三人称防穿墙相机由 cottage-layout.js 提供（window.__cottageArch）
 */

function makeCanvasTexture(THREE, w, h, drawFn, rx = 1, ry = 1) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function buildArchMaterials(THREE) {
  const texWainscot = makeCanvasTexture(THREE, 512, 512, (c, w, h) => {
    c.fillStyle = "#efe6d4";
    c.fillRect(0, 0, w, h);
    const cols = 12;
    const cw = w / cols;
    for (let i = 0; i < cols; i++) {
      const x = i * cw;
      c.fillStyle = ["#f1e8d7", "#ece2ce", "#f3ebd9", "#e9dfc9"][i % 4];
      c.fillRect(x, 0, cw, h);
      for (let g = 0; g < 8; g++) {
        c.strokeStyle = "rgba(155, 120, 82, 0.06)";
        c.lineWidth = 1;
        const gx = x + 4 + Math.random() * (cw - 8);
        c.beginPath();
        c.moveTo(gx, 0);
        c.lineTo(gx + (Math.random() - 0.5) * 4, h);
        c.stroke();
      }
      c.fillStyle = "rgba(120, 88, 56, 0.24)";
      c.fillRect(x, 0, 2.5, h);
      c.fillStyle = "rgba(255, 252, 245, 0.45)";
      c.fillRect(x + 2.5, 0, 2, h);
    }
  }, 3, 1);

  const texOak = makeCanvasTexture(THREE, 512, 256, (c, w, h) => {
    c.fillStyle = "#cfa06a";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const y = Math.random() * h;
      c.strokeStyle = i % 3 === 0 ? "rgba(110, 68, 30, 0.14)" : "rgba(245, 220, 180, 0.12)";
      c.lineWidth = 1 + Math.random() * 2;
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(w * 0.35, y + 4, w * 0.65, y - 4, w, y + 1);
      c.stroke();
    }
  }, 2, 1);

  const texWalnut = makeCanvasTexture(THREE, 512, 256, (c, w, h) => {
    c.fillStyle = "#7e5334";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 65; i++) {
      const y = Math.random() * h;
      c.strokeStyle = i % 2 === 0 ? "rgba(50, 28, 12, 0.18)" : "rgba(180, 130, 88, 0.11)";
      c.lineWidth = 1 + Math.random() * 2.2;
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(w * 0.3, y + 3, w * 0.7, y - 3, w, y);
      c.stroke();
    }
  }, 2, 1);

  const texWindowSky = makeCanvasTexture(THREE, 256, 320, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0.0, "#a8cde6");
    grd.addColorStop(0.56, "#d7eaf4");
    grd.addColorStop(0.84, "#f7f3e4");
    grd.addColorStop(1.0, "#dbe8cf");
    c.fillStyle = grd;
    c.fillRect(0, 0, w, h);

    c.fillStyle = "rgba(255, 255, 255, 0.68)";
    [
      [62, 86, 44, 18], [96, 80, 36, 16], [190, 122, 48, 17],
      [158, 128, 32, 14], [116, 176, 54, 15]
    ].forEach(([cx, cy, rx, ry]) => {
      c.beginPath();
      c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    });

    c.fillStyle = "rgba(122, 168, 120, 0.55)";
    for (let i = 0; i < 7; i++) {
      c.beginPath();
      c.arc(20 + i * 38, h - 18 + (i % 2) * 8, 28 + (i % 3) * 7, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "rgba(100, 148, 102, 0.45)";
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.arc(36 + i * 42, h - 4, 24 + (i % 2) * 8, 0, Math.PI * 2);
      c.fill();
    }
  }, 1, 1);

  const texCurtain = makeCanvasTexture(THREE, 128, 256, (c, w, h) => {
    c.fillStyle = "#faf5ea";
    c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, "rgba(175, 155, 130, 0.16)");
      g.addColorStop(0.5, "rgba(255, 255, 255, 0.25)");
      g.addColorStop(1, "rgba(175, 155, 130, 0.16)");
      c.fillStyle = g;
      c.fillRect(x, 0, 16, h);
    }
  }, 1, 1);

  const texPoster1 = makeCanvasTexture(THREE, 256, 320, (c, w, h) => {
    c.fillStyle = "#f7f1e3";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#c96c48";
    c.lineWidth = 6;
    c.strokeRect(18, 18, w - 36, h - 36);
    c.fillStyle = "#c96c48";
    c.beginPath();
    c.ellipse(128, 182, 52, 62, 0, 0, Math.PI * 2);
    c.fill();
    c.fillRect(104, 96, 48, 42);
    c.fillStyle = "#f7f1e3";
    c.fillRect(80, 174, 96, 12);
    c.fillStyle = "#6e4e35";
    c.font = "700 22px 'Noto Serif SC', sans-serif";
    c.textAlign = "center";
    c.fillText("手作陶艺工坊", 128, 280);
  });

  const texPoster2 = makeCanvasTexture(THREE, 256, 320, (c, w, h) => {
    c.fillStyle = "#eef3eb";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#6c9b7e";
    c.lineWidth = 6;
    c.strokeRect(18, 18, w - 36, h - 36);
    c.fillStyle = "#7ba98c";
    c.beginPath();
    c.arc(128, 166, 56, 0, Math.PI, false);
    c.fill();
    c.fillStyle = "#e2b555";
    c.beginPath();
    c.arc(128, 118, 24, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#4d6b57";
    c.font = "700 22px 'Noto Serif SC', sans-serif";
    c.textAlign = "center";
    c.fillText("1280°C 窑变之美", 128, 280);
  });

  const texGallerySign = makeCanvasTexture(THREE, 512, 140, (c, w, h) => {
    c.fillStyle = "#704a2c";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#e0b860";
    c.lineWidth = 8;
    c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = "#fdf4de";
    c.font = "900 54px 'Noto Serif SC', 'Noto Sans SC', serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("小陶屋 · 精品展厅", w / 2, h / 2 + 4);
  });

  return {
    wainscot: new THREE.MeshStandardMaterial({ map: texWainscot, roughness: 0.78, color: 0xffffff }),
    oak: new THREE.MeshStandardMaterial({ map: texOak, roughness: 0.60, color: 0xffffff }),
    walnut: new THREE.MeshStandardMaterial({ map: texWalnut, roughness: 0.64, color: 0xffffff }),
    creamTrim: new THREE.MeshStandardMaterial({ color: 0xf7f2e6, roughness: 0.56 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd8ad4c, roughness: 0.34, metalness: 0.32 }),
    linenTerra: new THREE.MeshStandardMaterial({ color: 0xd87e5e, roughness: 0.88 }),
    linenSage: new THREE.MeshStandardMaterial({ color: 0x89ae94, roughness: 0.90 }),
    curtain: new THREE.MeshStandardMaterial({
      map: texCurtain,
      color: 0xfdf9f0,
      roughness: 0.90,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide
    }),
    sunbeam: new THREE.MeshBasicMaterial({
      color: 0xfff0c8,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    }),
    glassFrost: new THREE.MeshStandardMaterial({
      color: 0xdceae8,
      roughness: 0.22,
      transparent: true,
      opacity: 0.58
    }),
    texWindowSky,
    texPoster1,
    texPoster2,
    texGallerySign
  };
}

function addMesh(THREE, parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, shadow = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = !!shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function buildWainscotRun(THREE, M, width, loc, rotY) {
  const g = new THREE.Group();
  g.position.set(loc[0], loc[1], loc[2]);
  g.rotation.y = rotY;

  const panelH = 2.22;
  const matW = M.wainscot.clone();
  matW.map = M.wainscot.map.clone();
  matW.map.needsUpdate = true;
  matW.map.repeat.set(Math.max(1, width / 3.4), 1);

  addMesh(THREE, g, new THREE.BoxGeometry(width, panelH, 0.07), matW, 0, panelH / 2, 0.035);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.02, 0.28, 0.11), M.creamTrim, 0, 0.14, 0.055);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.02, 0.045, 0.13), M.oak, 0, 0.29, 0.065);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.04, 0.11, 0.14), M.walnut, 0, panelH + 0.04, 0.07);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.04, 0.04, 0.10), M.oak, 0, panelH - 0.03, 0.05);

  return g;
}

function buildCraftedWindow(THREE, M, opts) {
  const {
    width = 2.4,
    height = 2.9,
    loc = [0, 2.75, 0],
    rotY = 0,
    hasCurtains = true,
    hasSunbeam = false,
    hasSillVases = false,
    paneMats = null
  } = opts;

  const g = new THREE.Group();
  g.position.set(loc[0], loc[1], loc[2]);
  g.rotation.y = rotY;

  const frameT = 0.15;
  const frameD = 0.22;
  const innerW = width - frameT * 2;
  const innerH = height - frameT * 2;

  const skyMat = new THREE.MeshStandardMaterial({
    map: M.texWindowSky,
    color: 0xffffff,
    roughness: 0.35,
    emissive: new THREE.Color(0xfff6e5),
    emissiveMap: M.texWindowSky,
    emissiveIntensity: 0.38
  });
  addMesh(THREE, g, new THREE.PlaneGeometry(innerW + 0.04, innerH + 0.04), skyMat, 0, 0, 0.03);
  if (Array.isArray(paneMats)) {
    paneMats.push({ mat: skyMat, day: 0xffffff });
  }

  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.16, frameT + 0.03, frameD), M.walnut, 0, height / 2, frameD / 2);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.16, frameT, frameD), M.walnut, 0, -height / 2, frameD / 2);
  addMesh(THREE, g, new THREE.BoxGeometry(frameT, height, frameD), M.walnut, -width / 2, 0, frameD / 2);
  addMesh(THREE, g, new THREE.BoxGeometry(frameT, height, frameD), M.walnut, width / 2, 0, frameD / 2);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.36, 0.10, 0.28), M.oak, 0, height / 2 + 0.12, 0.14);

  const inT = 0.055;
  addMesh(THREE, g, new THREE.BoxGeometry(innerW, inT, 0.14), M.creamTrim, 0, innerH / 2 - inT / 2, 0.09);
  addMesh(THREE, g, new THREE.BoxGeometry(innerW, inT, 0.14), M.creamTrim, 0, -innerH / 2 + inT / 2, 0.09);
  addMesh(THREE, g, new THREE.BoxGeometry(inT, innerH, 0.14), M.creamTrim, -innerW / 2 + inT / 2, 0, 0.09);
  addMesh(THREE, g, new THREE.BoxGeometry(inT, innerH, 0.14), M.creamTrim, innerW / 2 - inT / 2, 0, 0.09);

  addMesh(THREE, g, new THREE.BoxGeometry(0.06, innerH, 0.08), M.creamTrim, 0, 0, 0.09);
  addMesh(THREE, g, new THREE.BoxGeometry(innerW, 0.06, 0.08), M.creamTrim, 0, innerH * 0.16, 0.09);
  addMesh(THREE, g, new THREE.BoxGeometry(innerW, 0.055, 0.07), M.creamTrim, 0, -innerH * 0.22, 0.09);

  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.44, 0.11, 0.40), M.oak, 0, -height / 2 - 0.04, 0.20);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.24, 0.12, 0.14), M.walnut, 0, -height / 2 - 0.14, 0.08);
  [-width * 0.40, width * 0.40].forEach((cx) => {
    addMesh(THREE, g, new THREE.BoxGeometry(0.11, 0.22, 0.24), M.walnut, cx, -height / 2 - 0.19, 0.13);
  });

  if (hasSillVases) {
    const sillY = -height / 2 + 0.015;
    const pot1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.12, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: 0x7ba98c, roughness: 0.28 })
    );
    pot1.position.set(-width * 0.28, sillY + 0.12, 0.26);
    g.add(pot1);
    const bud1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.10, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x5d996c, roughness: 0.65 })
    );
    bud1.scale.set(1.1, 0.85, 1.1);
    bud1.position.set(-width * 0.28, sillY + 0.28, 0.26);
    g.add(bud1);

    const pot2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.11, 0.30, 16),
      new THREE.MeshStandardMaterial({ color: 0xe6c79c, roughness: 0.30 })
    );
    pot2.position.set(width * 0.26, sillY + 0.15, 0.25);
    g.add(pot2);
  }

  if (hasCurtains) {
    const rodY = height / 2 + 0.24;
    const rodW = width + 0.96;
    addMesh(THREE, g, new THREE.CylinderGeometry(0.028, 0.028, rodW, 12), M.brass, 0, rodY, 0.26, 0, 0, Math.PI / 2);
    [-rodW / 2, rodW / 2].forEach((fx) => {
      addMesh(THREE, g, new THREE.SphereGeometry(0.062, 12, 10), M.brass, fx, rodY, 0.26);
    });
    [-width * 0.45, width * 0.45].forEach((bx) => {
      addMesh(THREE, g, new THREE.BoxGeometry(0.05, 0.06, 0.24), M.walnut, bx, rodY, 0.13);
    });
    [-1, 1].forEach((sg) => {
      const cx = sg * (width * 0.5 + 0.18);
      const curtH = height + 0.42;
      const topCurt = addMesh(THREE, g, new THREE.BoxGeometry(0.42, curtH * 0.58, 0.10), M.curtain, cx, rodY - curtH * 0.29 - 0.02, 0.26);
      topCurt.rotation.z = -sg * 0.04;
      const botCurt = addMesh(THREE, g, new THREE.BoxGeometry(0.48, curtH * 0.44, 0.11), M.curtain, cx + sg * 0.03, rodY - curtH * 0.78 - 0.02, 0.26);
      botCurt.rotation.z = sg * 0.05;
      addMesh(THREE, g, new THREE.BoxGeometry(0.46, 0.07, 0.14), M.oak, cx, rodY - curtH * 0.56, 0.26);
    });
  }

  if (hasSunbeam) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(innerW * 0.92, 4.4), M.sunbeam);
    beam.position.set(0, -0.9, 1.55);
    beam.rotation.x = -0.82;
    g.add(beam);
  }

  return g;
}

function buildBracketedShelf(THREE, M, width, depth, loc, rotY) {
  const g = new THREE.Group();
  g.position.set(loc[0], loc[1], loc[2]);
  g.rotation.y = rotY;

  addMesh(THREE, g, new THREE.BoxGeometry(width, 0.11, depth), M.oak, 0, 0, depth / 2, 0, 0, 0, true);
  addMesh(THREE, g, new THREE.BoxGeometry(width + 0.02, 0.055, 0.055), M.walnut, 0, -0.02, depth + 0.015);
  addMesh(THREE, g, new THREE.BoxGeometry(width - 0.08, 0.18, 0.05), M.walnut, 0, -0.08, 0.025);
  const brkX = width * 0.36;
  [-brkX, brkX].forEach((bx) => {
    addMesh(THREE, g, new THREE.BoxGeometry(0.09, 0.36, 0.12), M.walnut, bx, -0.22, 0.07);
    addMesh(THREE, g, new THREE.BoxGeometry(0.09, 0.10, depth * 0.78), M.walnut, bx, -0.10, depth * 0.40);
    addMesh(THREE, g, new THREE.BoxGeometry(0.07, 0.34, 0.08), M.oak, bx, -0.22, depth * 0.34, 0.72, 0, 0);
  });

  return g;
}

function makeShowcaseVessel(THREE, kind, hexColor, scale = 1.0) {
  const profiles = {
    vase: [[0.01, 0], [0.22, 0], [0.30, 0.08], [0.42, 0.32], [0.38, 0.56], [0.20, 0.78], [0.18, 1.02], [0.24, 1.12], [0.20, 1.12], [0.15, 0.82], [0.26, 0.35], [0.01, 0.08]],
    jar: [[0.01, 0], [0.28, 0], [0.46, 0.16], [0.52, 0.40], [0.42, 0.64], [0.26, 0.76], [0.30, 0.82], [0.24, 0.82], [0.20, 0.66], [0.32, 0.30], [0.01, 0.08]],
    bottle: [[0.01, 0], [0.24, 0], [0.38, 0.14], [0.40, 0.38], [0.20, 0.62], [0.13, 0.92], [0.17, 1.06], [0.13, 1.06], [0.10, 0.76], [0.24, 0.28], [0.01, 0.06]]
  };
  const pts = (profiles[kind] || profiles.vase).map((p) => new THREE.Vector2(p[0] * scale, p[1] * scale));
  const mat = new THREE.MeshPhysicalMaterial({
    color: hexColor,
    roughness: 0.24,
    clearcoat: 0.72,
    clearcoatRoughness: 0.22,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// 展厅门廊随外墙保留；两翼共用庭院，地面与户外物件由庭院模块统一创建。
function buildShopPorch(THREE, M, group, doorX, wallZ) {
  const floorY = ROOM_BOUNDS.floorY;
  const cream = M.creamTrim;
  const pottery = new THREE.MeshStandardMaterial({ color: 0xb55f45, roughness: 0.81 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xd2bf9e, roughness: 0.92 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x486d5b, roughness: 0.72 });
  const trim = (w, h, d, mat, x, y, z) =>
    addMesh(THREE, group, new THREE.BoxGeometry(w, h, d), mat, x, y, wallZ + z);
  trim(5.4, 0.14, 2.2, stone, doorX, floorY + 0.01, 1.1);
  for (const x of [doorX - 2.65, doorX + 2.65]) {
    trim(0.17, 6.28, 0.17, frame, x, floorY + 3.14, 2.05);
    trim(0.32, 0.36, 0.32, stone, x, floorY + 0.18, 2.05);
    trim(0.31, 0.15, 0.31, cream, x, 3.49, 2.05);
  }
  trim(5.85, 0.17, 0.20, frame, doorX, 3.64, 2.05);
  for (let i = 0; i < 9; i++) {
    const x = doorX + (i - 4) * 0.65;
    const fabric = i % 2 === 0 ? pottery : cream;
    trim(0.65, 0.095, 2.52, fabric, x, 4.08, 1.24).rotation.x = 0.27;
    trim(0.65, 0.3, 0.08, fabric, x, 3.6, 2.43);
  }
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
  for (const x of [doorX - 1.96, doorX + 1.96]) {
    trim(0.13, 0.19, 0.54, M.walnut, x, 2.41, 0.28);
    addMesh(THREE, group, new THREE.CylinderGeometry(0.23, 0.18, 0.41, 12), glow, x, 2.17, wallZ + 0.42);
    trim(0.43, 0.055, 0.43, M.walnut, x, 1.95, 0.42);
  }
  const sign = new THREE.MeshStandardMaterial({ map: M.texGallerySign, roughness: 0.55 });
  trim(2.9, 0.75, 0.10, sign, doorX, 3.08, 0.20);
  for (const x of [11.36, 14.72, 21.32, 25.25, 29.45]) trim(0.23, 9.28, 0.20, M.walnut, x, 2.1, 0.2);
  trim(19.2, 0.24, 0.28, M.walnut, 20.4, 6.64, 0.22);
  for (const [x, width] of [[13.62, 5.64], [24.78, 10.44]]) {
    trim(width, 0.72, 0.19, stone, x, floorY + 0.36, 0.18);
    trim(width, 0.11, 0.26, cream, x, floorY + 0.75, 0.22);
  }
  const panes = new THREE.MeshStandardMaterial({ color: 0xffd792, emissive: 0x7b4122, emissiveIntensity: 0.27, roughness: 0.32 });
  for (const x of [13.1, 23.28, 27.34]) {
    trim(2.42, 3.21, 0.18, frame, x, 1.68, 0.18);
    trim(2.15, 2.95, 0.09, panes, x, 1.68, 0.29);
    trim(0.11, 3.0, 0.12, frame, x, 1.68, 0.31);
    for (const y of [1.17, 2.17]) trim(2.2, 0.11, 0.12, frame, x, y, 0.31);
    trim(2.82, 0.13, 0.53, cream, x, 0.07, 0.38);
  }
}

/**
 * 构建二期「宽敞迎宾大厅 & 手作买手展厅」（x: +10.8 .. +30.0，净宽 19.2，z: -1.6 .. +15.0）
 * - 中央地面完全清空通透（告别挡路方柱与奇怪默认大花瓶！）
 * - 3 个玩家自制作品策展位改靠东墙暖橡木低矮展示边柜（初始留白，等玩家摆上自己的作品）
 * - 南墙正门处真正挖空门洞，透过透明玻璃门直望门外阳光庭院！
 */
function buildRoom2ExhibitionHall(THREE, M, AA, plasterMat, floorMat, paneMats) {
  const g = new THREE.Group();
  g.name = "Room2ExhibitionHall";
  const FLOOR_Y = ROOM_BOUNDS.floorY;
  const CEIL_Y = ROOM_BOUNDS.ceilY;
  const wallH = CEIL_Y - FLOOR_Y;
  const colMidY = (FLOOR_Y + CEIL_Y) / 2;

  const X0 = ROOM_BOUNDS.room2.minX; // 10.8
  const X1 = ROOM_BOUNDS.room2.maxX; // 30.0
  const Z0 = ROOM_BOUNDS.room2.minZ; // -1.6
  const Z1 = ROOM_BOUNDS.room2.maxZ; // 15.0
  const W = X1 - X0;   // 19.2
  const D = Z1 - Z0;   // 16.6
  const CX = (X0 + X1) / 2; // 20.4
  const CZ = (Z0 + Z1) / 2; // 6.7

  // 1) 橡木拼板地板 + 大片暖系迎宾编织地毯（大厅中央宽敞通透！）
  const r2FloorMat = floorMat ? floorMat.clone() : new THREE.MeshStandardMaterial({ color: 0xd0a26c, roughness: 0.85 });
  if (r2FloorMat.map) {
    r2FloorMat.map = r2FloorMat.map.clone();
    r2FloorMat.map.needsUpdate = true;
    r2FloorMat.map.repeat.set(3.8, 3.4);
  }
  const r2Floor = addMesh(THREE, g, new THREE.PlaneGeometry(W + 0.4, D + 0.4), r2FloorMat, CX, FLOOR_Y, CZ, -Math.PI / 2);
  r2Floor.receiveShadow = true;

  // 宽大迎宾地毯（视野从拱门与正门直通接待台）
  addMesh(THREE, g, new THREE.BoxGeometry(11.8, 0.025, 5.0), M.linenTerra, 18.8, FLOOR_Y + 0.012, 7.8);
  addMesh(THREE, g, new THREE.BoxGeometry(11.2, 0.032, 4.4), M.linenSage, 18.8, FLOOR_Y + 0.016, 7.8);

  // 2) 天花板 + 暖木顶角线 + 3 道贯穿实木横梁 + 3 盏暖色大厅点光源
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xfaf6ea, roughness: 1.0 });
  addMesh(THREE, g, new THREE.PlaneGeometry(W + 0.4, D + 0.4), ceilMat, CX, CEIL_Y, CZ, Math.PI / 2);

  addMesh(THREE, g, new THREE.BoxGeometry(W, 0.22, 0.22), M.walnut, CX, CEIL_Y - 0.12, Z0 + 0.10);
  addMesh(THREE, g, new THREE.BoxGeometry(W, 0.22, 0.22), M.walnut, CX, CEIL_Y - 0.12, Z1 - 0.10);
  addMesh(THREE, g, new THREE.BoxGeometry(0.22, 0.22, D), M.walnut, X1 - 0.10, CEIL_Y - 0.12, CZ);
  addMesh(THREE, g, new THREE.BoxGeometry(0.22, 0.22, D), M.walnut, X0 + 0.10, CEIL_Y - 0.12, CZ);

  [1.6, 6.6, 11.6].forEach((bz) => {
    addMesh(THREE, g, new THREE.BoxGeometry(W, 0.34, 0.28), M.walnut, CX, CEIL_Y - 0.20, bz);
    addMesh(THREE, g, new THREE.BoxGeometry(W, 0.08, 0.34), M.oak, CX, CEIL_Y - 0.38, bz);
  });
  [16.2, 23.8].forEach((px) => {
    addMesh(THREE, g, new THREE.BoxGeometry(0.18, 0.18, D), M.oak, px, CEIL_Y - 0.12, CZ);
  });

  const r2PointLights = [];
  [[16.0, 4.0, 0.74], [24.2, 4.6, 0.70], [20.4, 11.2, 0.72]].forEach(([lx, lz, inten]) => {
    const pt = new THREE.PointLight(0xffe8c4, inten, 28, 1.32);
    pt.position.set(lx, 4.6, lz);
    g.add(pt);
    r2PointLights.push(pt);
  });

  // 3) 二期外墙（北墙挖空 Lv.3 月洞门 + 南墙真正挖空商店正门洞，推门可见门外阳光庭院！）
  const r2WallMat = plasterMat.clone();
  r2WallMat.side = THREE.DoubleSide;
  const r3Door = ROOM_BOUNDS.room3Door; // x: 21.2..24.4, center 22.8
  // 北墙
  addMesh(THREE, g, new THREE.BoxGeometry(r3Door.minX - X0, wallH, 0.18), r2WallMat, (X0 + r3Door.minX) / 2, colMidY, Z0);
  addMesh(THREE, g, new THREE.BoxGeometry(X1 - r3Door.maxX, wallH, 0.18), r2WallMat, (r3Door.maxX + X1) / 2, colMidY, Z0);
  addMesh(THREE, g, new THREE.BoxGeometry(r3Door.maxX - r3Door.minX, 3.8, 0.18), r2WallMat, r3Door.centerX, 5.1, Z0);
  // 东墙 x = 30.0
  addMesh(THREE, g, new THREE.PlaneGeometry(D + 0.2, wallH + 0.2), r2WallMat, X1, colMidY, CZ, 0, -Math.PI / 2);
  // 南墙 z = 15.0（在商店正门 x = doorX ± 1.50, y = -2.6..+2.50 处真正挖空！）
  const doorX = ROOM_BOUNDS.shopDoor.x; // 18.0
  const doorHalfW = 1.50;
  const doorTopY = FLOOR_Y + 5.10; // +2.50
  const frontage = new THREE.Group();
  frontage.name = "GalleryFrontage";
  addMesh(THREE, frontage, new THREE.BoxGeometry((doorX - doorHalfW) - X0, wallH, 0.22), r2WallMat, (X0 + (doorX - doorHalfW)) / 2, colMidY, Z1);
  addMesh(THREE, frontage, new THREE.BoxGeometry(X1 - (doorX + doorHalfW), wallH, 0.22), r2WallMat, ((doorX + doorHalfW) + X1) / 2, colMidY, Z1);
  addMesh(THREE, frontage, new THREE.BoxGeometry(doorHalfW * 2, CEIL_Y - doorTopY, 0.22), r2WallMat, doorX, (doorTopY + CEIL_Y) / 2, Z1);

  // 月洞门实木门套 + Lv.1~2 筹备中锦帘
  const r3FrameG = new THREE.Group();
  r3FrameG.position.set(r3Door.centerX, FLOOR_Y, Z0);
  addMesh(THREE, r3FrameG, new THREE.BoxGeometry(3.48, 0.22, 0.30), M.walnut, 0, 5.80, 0);
  [-1.62, 1.62].forEach((sx) => {
    addMesh(THREE, r3FrameG, new THREE.BoxGeometry(0.22, 5.82, 0.30), M.walnut, sx, 2.91, 0);
  });
  const texR3Sign = makeCanvasTexture(THREE, 512, 160, (c, w, h) => {
    c.fillStyle = "#5c3f26";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#d9b468";
    c.lineWidth = 6;
    c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = "#faf2df";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "900 58px 'Noto Serif SC', 'Noto Sans SC', serif";
    c.fillText("雅 藏 阁", w / 2, h / 2 + 2);
  }, 1, 1);
  addMesh(THREE, r3FrameG, new THREE.BoxGeometry(2.4, 0.72, 0.08), new THREE.MeshStandardMaterial({ map: texR3Sign, roughness: 0.5 }), 0, 6.45, 0.14);
  g.add(r3FrameG);

  const room3CurtainGroup = new THREE.Group();
  room3CurtainGroup.name = "Room3LockCurtain";
  room3CurtainGroup.position.set(r3Door.centerX, FLOOR_Y, Z0 + 0.08);
  addMesh(THREE, room3CurtainGroup, new THREE.BoxGeometry(3.04, 5.64, 0.08), M.linenSage, 0, 2.82, 0);
  const texLockPlaque = makeCanvasTexture(THREE, 512, 220, (c, w, h) => {
    c.fillStyle = "#f7f1e3";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#8a6640";
    c.lineWidth = 8;
    c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = "#5c3f26";
    c.textAlign = "center";
    c.font = "900 44px 'Noto Serif SC', 'Noto Sans SC', serif";
    c.fillText("雅藏阁 · 筹备中", w / 2, 86);
    c.fillStyle = "#6c7f6f";
    c.font = "700 28px 'Noto Sans SC', sans-serif";
    c.fillText("店铺声望达到 Lv.3 后开启", w / 2, 152);
  }, 1, 1);
  addMesh(THREE, room3CurtainGroup, new THREE.BoxGeometry(2.15, 0.96, 0.06), new THREE.MeshStandardMaterial({ map: texLockPlaque, roughness: 0.7 }), 0, 3.05, 0.08);
  g.add(room3CurtainGroup);

  // 护墙板
  g.add(buildWainscotRun(THREE, M, r3Door.minX - X0, [(X0 + r3Door.minX) / 2, FLOOR_Y, Z0 + 0.12], 0));
  g.add(buildWainscotRun(THREE, M, X1 - r3Door.maxX, [(r3Door.maxX + X1) / 2, FLOOR_Y, Z0 + 0.12], 0));
  g.add(buildWainscotRun(THREE, M, D, [X1 - 0.04, FLOOR_Y, CZ], -Math.PI / 2));
  g.add(buildWainscotRun(THREE, M, 8.15, [X0 + 0.04, FLOOR_Y, 2.475], Math.PI / 2));
  g.add(buildWainscotRun(THREE, M, 5.15, [X0 + 0.04, FLOOR_Y, 12.425], Math.PI / 2));
  g.add(buildWainscotRun(THREE, M, (doorX - 1.6) - X0, [(X0 + (doorX - 1.6)) / 2, FLOOR_Y, Z1 - 0.12], Math.PI));
  g.add(buildWainscotRun(THREE, M, X1 - (doorX + 1.6), [((doorX + 1.6) + X1) / 2, FLOOR_Y, Z1 - 0.12], Math.PI));

  // 二期角落木立柱
  [[X1 - 0.16, Z0 + 0.16], [X1 - 0.16, Z1 - 0.16], [X0 + 0.16, Z0 + 0.16]].forEach(([cx, cz]) => {
    addMesh(THREE, g, new THREE.BoxGeometry(0.36, wallH, 0.36), M.walnut, cx, colMidY, cz);
    addMesh(THREE, g, new THREE.BoxGeometry(0.46, 0.42, 0.46), M.oak, cx, FLOOR_Y + 0.21, cz);
    addMesh(THREE, g, new THREE.BoxGeometry(0.48, 0.22, 0.48), M.oak, cx, CEIL_Y - 0.16, cz);
  });

  // 4) 三扇大阳光木窗（东墙高窗两扇 + 南墙东侧大落地景窗）
  g.add(buildCraftedWindow(THREE, M, {
    width: 3.2, height: 2.8, loc: [X1 - 0.04, 3.05, 3.8], rotY: -Math.PI / 2,
    hasCurtains: true, hasSunbeam: true, hasSillVases: true, paneMats
  }));
  g.add(buildCraftedWindow(THREE, M, {
    width: 3.2, height: 2.8, loc: [X1 - 0.04, 3.05, 10.6], rotY: -Math.PI / 2,
    hasCurtains: true, hasSunbeam: true, hasSillVases: true, paneMats
  }));
  g.add(buildCraftedWindow(THREE, M, {
    width: 3.4, height: 2.8, loc: [24.6, 2.75, Z1 - 0.12], rotY: Math.PI,
    hasCurtains: true, hasSunbeam: false, hasSillVases: true, paneMats
  }));

  // 5) 全屋唯一「小陶屋正式商店大门」（x=18.0, z=14.94，清透玻璃 + 铰链推门直通门外阳光庭院！）
  const shopDoorG = new THREE.Group();
  shopDoorG.position.set(doorX, FLOOR_Y, Z1 - 0.04);
  shopDoorG.rotation.y = Math.PI;
  addMesh(THREE, shopDoorG, new THREE.BoxGeometry(3.26, 0.20, 0.32), M.walnut, 0, 5.10, 0);
  [-1.52, 1.52].forEach((sx) => {
    addMesh(THREE, shopDoorG, new THREE.BoxGeometry(0.24, 5.20, 0.32), M.walnut, sx, 2.60, 0);
  });
  const clearGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf4fa,
    roughness: 0.12,
    transparent: true,
    opacity: 0.24,
    depthWrite: false
  });
  const shopDoorPivot = new THREE.Group();
  shopDoorPivot.position.set(-1.40, 0, 0.02);
  addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(2.80, 1.75, 0.12), M.oak, 1.40, 0.88, 0);
  addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(2.26, 1.28, 0.05), M.walnut, 1.40, 0.88, 0.06);
  addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(2.80, 0.18, 0.12), M.oak, 1.40, 4.88, 0);
  [0.08, 2.72].forEach((sx) => {
    addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(0.18, 3.15, 0.12), M.oak, sx, 3.32, 0);
  });
  addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(2.46, 3.02, 0.03), clearGlassMat, 1.40, 3.32, 0);
  addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(0.06, 3.02, 0.07), M.creamTrim, 1.40, 3.32, 0.01);
  addMesh(THREE, shopDoorPivot, new THREE.BoxGeometry(2.46, 0.06, 0.07), M.creamTrim, 1.40, 3.32, 0.01);
  addMesh(THREE, shopDoorPivot, new THREE.CylinderGeometry(0.035, 0.035, 0.62, 12), M.brass, 2.44, 2.25, 0.12);
  shopDoorG.add(shopDoorPivot);
  addMesh(THREE, shopDoorG, new THREE.BoxGeometry(2.8, 0.04, 1.25), M.linenTerra, 0, 0.02, 0.95);
  addMesh(THREE, shopDoorG, new THREE.BoxGeometry(2.90, 0.78, 0.09), new THREE.MeshStandardMaterial({ map: M.texGallerySign, roughness: 0.55 }), 0, 5.75, 0.14);
  frontage.add(shopDoorG);
  buildShopPorch(THREE, M, frontage, doorX, Z1);
  const backdrop = addMesh(THREE, frontage, new THREE.PlaneGeometry(3.2, 5.2),
    new THREE.MeshBasicMaterial({ color: 0xc98c54 }), doorX, FLOOR_Y + 2.55, Z1 - 0.32);

  let shopDoorOpen = false;
  let shopDoorAnimId = 0;
  function setShopDoorOpen(open, instant = false) {
    if (!instant && shopDoorOpen === !!open) return;
    shopDoorOpen = !!open;
    const targetRot = shopDoorOpen ? -1.72 : 0;
    const token = ++shopDoorAnimId;
    if (instant) {
      shopDoorPivot.rotation.y = targetRot;
      return;
    }
    const startRot = shopDoorPivot.rotation.y;
    const t0 = performance.now();
    const dur = 390;
    function step(now) {
      if (token !== shopDoorAnimId) return;
      const k = Math.min(1, (now - t0) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      shopDoorPivot.rotation.y = startRot + (targetRot - startRot) * e;
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // 6) 前台接待 / 定制接单台（北侧 x=15.2, z=1.0）
  const counterG = new THREE.Group();
  counterG.position.set(ROOM_BOUNDS.counter.x, FLOOR_Y, ROOM_BOUNDS.counter.z);
  addMesh(THREE, counterG, new THREE.BoxGeometry(4.4, 2.25, 1.35), M.creamTrim, 0, 1.125, 0, 0, 0, 0, true);
  addMesh(THREE, counterG, new THREE.BoxGeometry(4.65, 0.18, 1.56), M.oak, 0, 2.33, 0.02, 0, 0, 0, true);
  addMesh(THREE, counterG, new THREE.BoxGeometry(4.50, 0.22, 1.44), M.walnut, 0, 0.11, 0);
  for (let i = -8; i <= 8; i++) {
    addMesh(THREE, counterG, new THREE.BoxGeometry(0.08, 1.84, 0.07), M.oak, i * 0.24, 1.18, 0.69);
  }
  const bellBase = addMesh(THREE, counterG, new THREE.CylinderGeometry(0.16, 0.18, 0.05, 18), M.walnut, 1.35, 2.45, 0.36);
  const bellDome = addMesh(THREE, counterG, new THREE.SphereGeometry(0.14, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.brass, 1.35, 2.47, 0.36);
  addMesh(THREE, counterG, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.brass, 1.35, 2.63, 0.36);
  addMesh(THREE, counterG, new THREE.BoxGeometry(0.76, 0.06, 0.54), M.walnut, -0.25, 2.45, 0.15, 0, 0.18, 0);
  addMesh(THREE, counterG, new THREE.BoxGeometry(0.68, 0.07, 0.48), M.creamTrim, -0.25, 2.46, 0.15, 0, 0.18, 0);
  addMesh(THREE, g, new THREE.BoxGeometry(3.8, 0.98, 0.08), new THREE.MeshStandardMaterial({ map: M.texGallerySign, roughness: 0.55 }), ROOM_BOUNDS.counter.x, 3.25, Z0 + 0.14);
  g.add(counterG);

  // 7) 靠东墙暖橡木低矮展示边柜（彻底替代厅中 3 根柱子！默认留白，摆上玩家亲手烧制的作品）
  const credenzaG = new THREE.Group();
  credenzaG.position.set(29.05, FLOOR_Y, 6.4);
  addMesh(THREE, credenzaG, new THREE.BoxGeometry(1.42, 1.56, 7.6), M.creamTrim, 0, 0.88, 0, 0, 0, 0, true);
  addMesh(THREE, credenzaG, new THREE.BoxGeometry(1.56, 0.14, 7.85), M.oak, -0.02, 1.72, 0, 0, 0, 0, true);
  addMesh(THREE, credenzaG, new THREE.BoxGeometry(1.36, 0.18, 7.4), M.walnut, 0, 0.09, 0);
  // 柜面横向暖木饰条
  for (let s = -3; s <= 3; s++) {
    addMesh(THREE, credenzaG, new THREE.BoxGeometry(0.06, 1.24, 0.08), M.oak, -0.72, 0.90, s * 1.02);
  }
  g.add(credenzaG);

  const pedestalSlots = [];
  ROOM_BOUNDS.pedestals.forEach((pd, idx) => {
    const pg = new THREE.Group();
    pg.position.set(pd.x, FLOOR_Y, pd.z);
    // 精致圆橡木展示托垫 + 黄铜小铭牌（默认留白不放怪花瓶！）
    addMesh(THREE, pg, new THREE.CylinderGeometry(0.56, 0.60, 0.06, 24), M.walnut, 0, 1.82, 0, 0, 0, 0, true);
    addMesh(THREE, pg, new THREE.TorusGeometry(0.56, 0.018, 8, 28), M.brass, 0, 1.85, 0, Math.PI / 2, 0, 0);
    // 留白小立牌提示
    const emptyTag = addMesh(THREE, pg, new THREE.BoxGeometry(0.06, 0.30, 0.54), M.creamTrim, -0.25, 1.98, 0, 0, 0, -0.18);
    g.add(pg);

    const slotMeta = {
      index: idx,
      group: pg,
      defaultPot: emptyTag,
      customPot: null,
      title: pd.title,
      desc: pd.desc,
      pieceId: null
    };
    pedestalSlots.push(slotMeta);

    if (typeof AA.regInteractive === "function") {
      AA.regInteractive(pg, pd.x - 1.1, pd.z, 2.4, `东墙展位 ${idx + 1} · 查看作品`, () => {
        if (typeof AA.showStagePop === "function") AA.showStagePop(slotMeta.title, slotMeta.desc);
      });
    }
  });

  // 8) 东南阳光茶歇角（x=26.0, z=12.2，靠近南窗与东窗）
  const teaG = new THREE.Group();
  teaG.position.set(ROOM_BOUNDS.teaCorner.x, FLOOR_Y, ROOM_BOUNDS.teaCorner.z);
  addMesh(THREE, teaG, new THREE.CylinderGeometry(1.18, 1.18, 0.12, 28), M.oak, 0, 1.88, 0, 0, 0, 0, true);
  addMesh(THREE, teaG, new THREE.CylinderGeometry(0.14, 0.18, 1.82, 16), M.walnut, 0, 0.91, 0);
  addMesh(THREE, teaG, new THREE.CylinderGeometry(0.62, 0.68, 0.12, 20), M.walnut, 0, 0.06, 0);
  addMesh(THREE, teaG, new THREE.CylinderGeometry(0.46, 0.42, 0.05, 22), M.walnut, 0, 1.97, 0);
  const teaPot = makeShowcaseVessel(THREE, "jar", 0x7ba98c, 0.42);
  teaPot.position.set(-0.08, 1.99, -0.04);
  teaG.add(teaPot);
  [[0.22, 0.14], [-0.20, 0.20]].forEach(([tx, tz]) => {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.06, 0.14, 14),
      new THREE.MeshPhysicalMaterial({ color: 0xf4eee0, roughness: 0.25, clearcoat: 0.6 })
    );
    cup.position.set(tx, 2.06, tz);
    teaG.add(cup);
  });
  [-1.65, 1.65].forEach((cx) => {
    const ch = new THREE.Group();
    ch.position.set(cx, 0, 0);
    ch.rotation.y = cx < 0 ? Math.PI / 2 : -Math.PI / 2;
    addMesh(THREE, ch, new THREE.BoxGeometry(0.95, 0.10, 0.92), M.oak, 0, 1.15, 0, 0, 0, 0, true);
    addMesh(THREE, ch, new THREE.BoxGeometry(0.84, 0.09, 0.80), M.linenTerra, 0, 1.24, 0);
    [[-0.38, -0.36], [0.38, -0.36], [-0.38, 0.36], [0.38, 0.36]].forEach(([lx, lz]) => {
      addMesh(THREE, ch, new THREE.BoxGeometry(0.09, 1.15, 0.09), M.walnut, lx, 0.575, lz);
    });
    [-0.38, 0.38].forEach((lx) => {
      addMesh(THREE, ch, new THREE.BoxGeometry(0.09, 1.25, 0.09), M.walnut, lx, 1.78, -0.38);
    });
    addMesh(THREE, ch, new THREE.BoxGeometry(0.86, 0.24, 0.08), M.oak, 0, 2.22, -0.38);
    addMesh(THREE, ch, new THREE.BoxGeometry(0.80, 0.12, 0.06), M.oak, 0, 1.72, -0.38);
    teaG.add(ch);
  });
  g.add(teaG);

  let customCounterHandler = null;
  if (Array.isArray(AA.exColliders)) {
    AA.exColliders.push(
      { x: 14.0, z: 1.0, r: 1.15 },
      { x: 16.4, z: 1.0, r: 1.15 },
      { x: ROOM_BOUNDS.teaCorner.x, z: ROOM_BOUNDS.teaCorner.z, r: 1.65 }
    );
  }
  if (typeof AA.regInteractive === "function") {
    const counterIt = AA.regInteractive(counterG, ROOM_BOUNDS.counter.x, 2.75, 2.9, "前台接待台 · 查看委托 / 交单", () => {
      if (bellDome && bellBase) {
        bellDome.position.y = 2.51;
        setTimeout(() => { bellDome.position.y = 2.47; }, 160);
      }
      if (typeof customCounterHandler === "function" && customCounterHandler()) return;
      if (typeof AA.showStagePop === "function") {
        AA.showStagePop("叮咚～ 前台接待处", "清脆的铜铃响起来了！点顶栏「📖 经营」或走近在店客人即可接单与交付成品。");
      }
    });
    if (counterIt) counterIt.kind = "counter";

    AA.regInteractive(teaG, ROOM_BOUNDS.teaCorner.x, ROOM_BOUNDS.teaCorner.z, 2.7, "客人茶歇角 · 歇一会", () => {
      if (typeof AA.showStagePop === "function") {
        AA.showStagePop("阳光茶歇角", "青瓷茶壶里泡着温热的乌龙茶，阳光洒进窗台暖洋洋的。");
      }
    });
  }

  // 吊灯与绿植锚点（复用 GLB 零额外下载）
  const r2LampSlots = [];
  [[16.0, 4.0], [24.2, 4.6], [20.4, 11.2]].forEach(([lx, lz]) => {
    const lg = new THREE.Group();
    lg.position.set(lx, 0, lz);
    g.add(lg);
    r2LampSlots.push(lg);
  });
  const r2PlantSlots = [];
  [[29.05, -0.6, 1.15], [29.05, 13.95, 1.10], [11.8, -0.7, 1.05]].forEach(([px, pz, sc]) => {
    const pg = new THREE.Group();
    pg.position.set(px, FLOOR_Y, pz);
    pg.scale.setScalar(sc);
    g.add(pg);
    r2PlantSlots.push(pg);
    if (Array.isArray(AA.exColliders)) AA.exColliders.push({ x: px, z: pz, r: 0.55 });
  });

  return {
    group: g,
    frontage, backdrop, shopDoorG,
    lampSlots: r2LampSlots,
    plantSlots: r2PlantSlots,
    pointLights: r2PointLights,
    pedestalSlots,
    room3CurtainGroup,
    setShopDoorOpen,
    shopDoorClear: () => Math.abs(shopDoorPivot.rotation.y) > 1.18,
    shopDoorClosed: () => !shopDoorOpen && Math.abs(shopDoorPivot.rotation.y) < 0.001,
    setCounterInteractHandler(fn) { customCounterHandler = typeof fn === "function" ? fn : null; }
  };
}

/**
 * 构建三期「雅藏阁」私密茶陶厅（Lv.3 解锁，x: +10.8 .. +26.4, z: -7.8 .. -1.6）
 */
function buildRoom3PrivateGallery(THREE, M, AA, plasterMat, floorMat, paneMats) {
  const g = new THREE.Group();
  g.name = "Room3PrivateGallery";
  g.visible = false;

  const FLOOR_Y = ROOM_BOUNDS.floorY;
  const CEIL_Y = ROOM_BOUNDS.ceilY;
  const wallH = CEIL_Y - FLOOR_Y;
  const colMidY = (FLOOR_Y + CEIL_Y) / 2;

  const X0 = ROOM_BOUNDS.room3.minX; // 10.8
  const X1 = ROOM_BOUNDS.room3.maxX; // 26.4
  const Z0 = ROOM_BOUNDS.room3.minZ; // -7.8
  const Z1 = ROOM_BOUNDS.room3.maxZ; // -1.6
  const W = X1 - X0; // 15.6
  const D = Z1 - Z0; // 6.2
  const CX = (X0 + X1) / 2; // 18.6
  const CZ = (Z0 + Z1) / 2; // -4.7

  // 地板 + 榻榻米织席地毯
  const r3FloorMat = floorMat ? floorMat.clone() : new THREE.MeshStandardMaterial({ color: 0xb88b5a, roughness: 0.85 });
  const r3Floor = addMesh(THREE, g, new THREE.PlaneGeometry(W + 0.4, D + 0.4), r3FloorMat, CX, FLOOR_Y, CZ, -Math.PI / 2);
  r3Floor.receiveShadow = true;
  addMesh(THREE, g, new THREE.BoxGeometry(6.8, 0.03, 3.8), M.linenSage, 15.4, FLOOR_Y + 0.015, -4.5);

  // 天花板与横梁 + 暖色射灯
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e3, roughness: 1.0 });
  addMesh(THREE, g, new THREE.PlaneGeometry(W + 0.4, D + 0.4), ceilMat, CX, CEIL_Y, CZ, Math.PI / 2);
  [-5.8, -3.4].forEach((bz) => {
    addMesh(THREE, g, new THREE.BoxGeometry(W, 0.30, 0.24), M.walnut, CX, CEIL_Y - 0.18, bz);
  });
  const r3PointLights = [];
  [[15.2, -4.5], [22.8, -4.5]].forEach(([lx, lz]) => {
    const pt = new THREE.PointLight(0xffdfb0, 0.85, 18, 1.3);
    pt.position.set(lx, 4.4, lz);
    g.add(pt);
    r3PointLights.push(pt);
  });

  // 三面墙（北 z=-7.8 / 东 x=26.4 / 西 x=10.8 背面）+ 护墙板
  const wMat = plasterMat.clone();
  wMat.side = THREE.DoubleSide;
  addMesh(THREE, g, new THREE.PlaneGeometry(W + 0.2, wallH + 0.2), wMat, CX, colMidY, Z0);
  addMesh(THREE, g, new THREE.PlaneGeometry(D + 0.2, wallH + 0.2), wMat, X1, colMidY, CZ, 0, -Math.PI / 2);
  addMesh(THREE, g, new THREE.PlaneGeometry(D + 0.2, wallH + 0.2), wMat, X0 + 0.09, colMidY, CZ, 0, Math.PI / 2);
  g.add(buildWainscotRun(THREE, M, W, [CX, FLOOR_Y, Z0 + 0.04], 0));
  g.add(buildWainscotRun(THREE, M, D, [X1 - 0.04, FLOOR_Y, CZ], -Math.PI / 2));
  g.add(buildWainscotRun(THREE, M, D, [X0 + 0.12, FLOOR_Y, CZ], Math.PI / 2));

  // 北墙宽景阳光木窗
  g.add(buildCraftedWindow(THREE, M, {
    width: 3.6, height: 2.8, loc: [19.4, 2.85, Z0 + 0.04], rotY: 0,
    hasCurtains: true, hasSunbeam: true, hasSillVases: true, paneMats
  }));

  // 雅藏茶席（矮几 + 茶具 + 两只蒲团）
  const teaSeatG = new THREE.Group();
  teaSeatG.position.set(15.4, FLOOR_Y, -4.5);
  addMesh(THREE, teaSeatG, new THREE.BoxGeometry(3.2, 0.14, 1.5), M.walnut, 0, 1.08, 0, 0, 0, 0, true);
  [[-1.3, -0.55], [1.3, -0.55], [-1.3, 0.55], [1.3, 0.55]].forEach(([lx, lz]) => {
    addMesh(THREE, teaSeatG, new THREE.BoxGeometry(0.14, 1.04, 0.14), M.walnut, lx, 0.52, lz);
  });
  const r3Pot = makeShowcaseVessel(THREE, "jar", 0x769fa3, 0.58);
  r3Pot.position.set(-0.35, 1.15, 0);
  teaSeatG.add(r3Pot);
  [-1.2, 1.2].forEach((cz) => {
    addMesh(THREE, teaSeatG, new THREE.CylinderGeometry(0.55, 0.58, 0.20, 20), M.linenTerra, 0, 0.10, cz);
  });
  g.add(teaSeatG);

  // 4 座典藏高柜（靠墙摆放，默认放雅致底座，支持摆上玩家 S 级代表作）
  const cabinetCoords = [
    { x: 11.95, z: -7.05, title: "雅藏一号展柜" },
    { x: 16.05, z: -7.05, title: "雅藏二号展柜" },
    { x: 27.60, z: -7.05, title: "雅藏三号展柜" },
    { x: 29.10, z: -4.05, title: "雅藏四号展柜" }
  ];
  const cabinetSlots = [];
  cabinetCoords.forEach((cc, idx) => {
    const cg = new THREE.Group();
    cg.position.set(cc.x, FLOOR_Y, cc.z);
    addMesh(THREE, cg, new THREE.BoxGeometry(1.3, 2.05, 1.1), M.walnut, 0, 1.025, 0, 0, 0, 0, true);
    addMesh(THREE, cg, new THREE.BoxGeometry(1.38, 0.10, 1.18), M.brass, 0, 2.08, 0);
    const emptyPad = addMesh(THREE, cg, new THREE.CylinderGeometry(0.45, 0.48, 0.05, 20), M.oak, 0, 2.15, 0);
    g.add(cg);
    const meta = { index: idx, group: cg, defaultPot: emptyPad, customPot: null, title: cc.title, desc: "雅藏阁专属典藏柜，点顶栏「📖 经营 → 升级」即可把你的高分代表作摆进来。" };
    cabinetSlots.push(meta);
    if (typeof AA.regInteractive === "function") {
      AA.regInteractive(cg, cc.x, cc.z, 2.2, `典藏展柜 ${idx + 1}`, () => {
        if (typeof AA.showStagePop === "function") AA.showStagePop(meta.title, meta.desc);
      });
    }
  });

  if (typeof AA.regInteractive === "function") {
    AA.regInteractive(teaSeatG, 15.4, -4.5, 2.6, "雅藏阁茶席 · 品茶赏陶", () => {
      if (typeof AA.showStagePop === "function") {
        AA.showStagePop("雅藏阁 · 终章茶席", "从一团湿泥到整间人气满满的小陶屋——在这里沏一壶热茶，慢慢欣赏你亲手做出的每一件器物吧。");
      }
    });
  }

  return { group: g, cabinetSlots, pointLights: r3PointLights };
}

// Combine only fixed, opaque trim within each existing parent. Keeping a
// separate batch per wall section preserves frustum culling and ray picking on
// the doors, counter and chairs. Lamps, artwork, bell and hinges stay live.
function batchArchitecturalTrim(T, root, editable) {
  if (!root) return;
  const parents = [];
  root.traverse(node => { if (node.children.length >= 3) parents.push(node); });
  for (const parent of parents) {
    const groups = new Map();
    for (const obj of parent.children) {
      if (!obj.isMesh || obj.children.length || obj.geometry.type !== "BoxGeometry" ||
          obj.name || !obj.visible || obj.castShadow || editable.has(obj) ||
          Array.isArray(obj.material) || obj.material.transparent) continue;
      const p = obj.position;
      const key = [obj.material.id,obj.receiveShadow,Math.round(p.x/8),Math.round(p.z/8)].join("/");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(obj);
    }
    for (const group of groups.values()) {
      if (group.length < 3) continue;
      const temp = new T.Group();
      temp.add(...group);
      const {group: merged} = batchStaticPropGroup(temp, T);
      parent.add(...merged.children);
    }
  }
}

export function initCottageArchitecture() {
  const engine = window.__ceramicsEngine;
  if (!engine || typeof engine.getThreeContext !== "function") return null;
  const ctx = engine.getThreeContext();
  if (!ctx.threeOK || !ctx.THREE || !ctx.scene || !ctx.archAnchors) return null;

  const { THREE, scene, archAnchors: AA } = ctx;
  const M = buildArchMaterials(THREE);

  // 1) 隐藏旧版墙面便签色块、旧假蓝块窗户、旧吊顶木条、旧隔板与旧前墙绿门
  if (Array.isArray(AA.oldArchParts)) {
    AA.oldArchParts.forEach((o) => { if (o) o.visible = false; });
  }
  if (Array.isArray(AA.oldFrontDoorParts)) {
    AA.oldFrontDoorParts.forEach((o) => { if (o) o.visible = false; });
  }

  // 2) 统一四面墙共享暖奶油灰泥质感，并隐藏实心旧 rightWall（下面重建成真正挖空的拱门隔断墙！）
  let sharedPlasterMat = new THREE.MeshStandardMaterial({ color: 0xf5eee0, roughness: 0.94 });
  if (Array.isArray(AA.wallMeshes) && AA.wallMeshes.length) {
    const sharedPlasterMap = (AA.wallMeshes[0] && AA.wallMeshes[0].material && AA.wallMeshes[0].material.map) || null;
    AA.wallMeshes.forEach((w) => {
      if (w && w.material) {
        if (sharedPlasterMap && !w.material.map) {
          w.material.map = sharedPlasterMap;
          w.material.bumpMap = sharedPlasterMap;
          w.material.bumpScale = 0.22;
        }
        w.material.color.setHex(sharedPlasterMap ? 0xfcf9f2 : 0xf5eee0);
        w.material.roughness = 0.94;
        w.material.needsUpdate = true;
      }
    });
    if (AA.wallMeshes[0] && AA.wallMeshes[0].material) {
      sharedPlasterMat = AA.wallMeshes[0].material.clone();
      sharedPlasterMat.transparent = false;
      sharedPlasterMat.opacity = 1;
    }
  }
  if (AA.rightWallMesh) AA.rightWallMesh.visible = false;
  if (AA.frontWallMesh) AA.frontWallMesh.visible = false;

  const archGroup = new THREE.Group();
  archGroup.name = "CottageArchitecture";
  scene.add(archGroup);

  const FLOOR_Y = -2.6;
  const CEIL_Y = 7.0;
  const wallH = CEIL_Y - FLOOR_Y;
  const colMidY = (FLOOR_Y + CEIL_Y) / 2;

  // ============================================================================
  // 0. 右墙真正挖空打通（x = +10.8，在 z=[6.65..9.75], y=[-2.6..+3.28] 留出实打实的穿行拱门洞！）
  // ============================================================================
  const divMat = sharedPlasterMat.clone();
  divMat.side = THREE.DoubleSide;
  // 北段 z = -7.8 .. +6.65（长 14.45，中心 z = -0.575）
  addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, wallH, 14.45), divMat, 10.8, colMidY, -0.575);
  // 南段 z = +9.75 .. +15.0（长 5.25，中心 z = +12.375）
  addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, wallH, 5.25), divMat, 10.8, colMidY, 12.375);
  // 拱门洞上方过梁墙段（y = +3.28 .. +7.0，高 3.72，中心 y = 5.14）
  addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, 3.72, 3.10), divMat, 10.8, 5.14, 8.20);
  // 拱门上沿左右两角灰泥弧形遮角
  [-1, 1].forEach((sg) => {
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, 0.85, 0.62), divMat, 10.8, 3.05, 8.20 + sg * 1.38, sg * 0.62, 0, 0);
  });

  // ============================================================================
  // A. 一期四面墙连续暖木半高护墙板 + 腰线 + 踢脚线（方案 A：x: -12.6..+10.8, z: -7.8..+15.0）
  // ============================================================================
  const r1X0 = ROOM_BOUNDS.room1.minX; // -12.6
  const r1X1 = ROOM_BOUNDS.room1.maxX; // +10.8
  const r1Z0 = ROOM_BOUNDS.room1.minZ; // -7.8
  const r1Z1 = ROOM_BOUNDS.room1.maxZ; // +15.0
  const r1W = r1X1 - r1X0;             // 23.4
  const r1D = r1Z1 - r1Z0;             // 22.8
  const r1CX = (r1X0 + r1X1) / 2;      // -0.9
  const r1CZ = (r1Z0 + r1Z1) / 2;      // +3.6

  archGroup.add(buildWainscotRun(THREE, M, r1W, [r1CX, FLOOR_Y, r1Z0 + 0.04], 0));
  archGroup.add(buildWainscotRun(THREE, M, r1D, [r1X0 + 0.04, FLOOR_Y, r1CZ], Math.PI / 2));
  // 右墙一期侧（面向 -X，在拱门洞 z=6.60..9.80 处断开）
  archGroup.add(buildWainscotRun(THREE, M, 14.35, [10.70, FLOOR_Y, -0.575], -Math.PI / 2));
  archGroup.add(buildWainscotRun(THREE, M, 5.15, [10.70, FLOOR_Y, 12.375], -Math.PI / 2));
  // 工坊前墙、踢脚线和护墙板都在绿门处断开，门页与标题镜头共用。
  const studioX = ROOM_BOUNDS.studioDoor.x;
  const lintelY = 4.38;
  for (const [left, right] of [[r1X0, studioX - 1.55], [studioX + 1.55, r1X1]]) {
    const cx = (left + right) * 0.5;
    addMesh(THREE, archGroup, new THREE.BoxGeometry(right - left, wallH, 0.08), divMat, cx, colMidY, r1Z1 + 0.04);
    archGroup.add(buildWainscotRun(THREE, M, right - left, [cx, FLOOR_Y, r1Z1 - 0.04], Math.PI));
  }
  addMesh(THREE, archGroup, new THREE.BoxGeometry(3.1, CEIL_Y - lintelY, 0.08), divMat, studioX, (CEIL_Y + lintelY) / 2, r1Z1 + 0.04);
  for (const x of [studioX - 1.56, studioX + 1.56]) {
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.21, 7.1, 0.31), M.walnut, x, 0.95, r1Z1 - 0.02);
  }
  addMesh(THREE, archGroup, new THREE.BoxGeometry(3.43, 0.26, 0.31), M.walnut, studioX, 4.48, r1Z1 - 0.02);
  addMesh(THREE, archGroup, new THREE.BoxGeometry(3.25, 0.075, 0.51), M.oak, studioX, FLOOR_Y, r1Z1);

  [[-9.7, M.texPoster1], [-7.35, M.texPoster2]].forEach(([px, tex]) => {
    const pg = new THREE.Group();
    pg.position.set(px, 2.45, r1Z1 - 0.08);
    pg.rotation.y = Math.PI;
    addMesh(THREE, pg, new THREE.BoxGeometry(1.56, 1.94, 0.08), M.walnut, 0, 0, 0);
    addMesh(THREE, pg, new THREE.PlaneGeometry(1.36, 1.74), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 }), 0, 0, 0.048);
    archGroup.add(pg);
  });

  // ============================================================================
  // B. 一期四角胡桃木结构立柱 + 装饰壁柱
  // ============================================================================
  [
    [r1X0 + 0.16, r1Z0 + 0.16], [r1X1 - 0.16, r1Z0 + 0.16],
    [r1X0 + 0.16, r1Z1 - 0.16], [r1X1 - 0.16, r1Z1 - 0.16]
  ].forEach(([cx, cz]) => {
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.36, wallH, 0.36), M.walnut, cx, colMidY, cz);
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.46, 0.42, 0.46), M.oak, cx, FLOOR_Y + 0.21, cz);
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.48, 0.22, 0.48), M.oak, cx, CEIL_Y - 0.16, cz);
  });

  [
    { loc: [10.66, colMidY, 5.55], size: [0.18, wallH, 0.26] },
    { loc: [r1X0 + 0.10, colMidY, 3.95], size: [0.18, wallH, 0.26] },
    { loc: [-6.25, colMidY, -7.70], size: [0.24, wallH, 0.18] },
    { loc: [6.25, colMidY, -7.70], size: [0.24, wallH, 0.18] }
  ].forEach(({ loc, size }) => {
    addMesh(THREE, archGroup, new THREE.BoxGeometry(size[0], size[1], size[2]), M.oak, loc[0], loc[1], loc[2]);
  });

  // ============================================================================
  // C. 吊顶四周顶角线 + 四道厚实木桁架横梁 + 贴墙斜撑牛腿 + 纵檩条
  // ============================================================================
  const crownY = CEIL_Y - 0.12;
  addMesh(THREE, archGroup, new THREE.BoxGeometry(r1W, 0.22, 0.22), M.walnut, r1CX, crownY, r1Z0 + 0.10);
  addMesh(THREE, archGroup, new THREE.BoxGeometry(r1W, 0.22, 0.22), M.walnut, r1CX, crownY, r1Z1 - 0.10);
  addMesh(THREE, archGroup, new THREE.BoxGeometry(0.22, 0.22, r1D), M.walnut, r1X0 + 0.10, crownY, r1CZ);
  addMesh(THREE, archGroup, new THREE.BoxGeometry(0.22, 0.22, r1D), M.walnut, 10.66, crownY, r1CZ);

  [-4.6, 0.2, 5.0, 10.2].forEach((bz) => {
    addMesh(THREE, archGroup, new THREE.BoxGeometry(r1W, 0.34, 0.28), M.walnut, r1CX, CEIL_Y - 0.20, bz);
    addMesh(THREE, archGroup, new THREE.BoxGeometry(r1W, 0.08, 0.34), M.oak, r1CX, CEIL_Y - 0.38, bz);
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, 0.96, 0.18), M.oak, r1X0 + 0.38, CEIL_Y - 0.58, bz, 0, 0, -0.785);
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, 0.96, 0.18), M.oak, r1X1 - 0.38, CEIL_Y - 0.58, bz, 0, 0, 0.785);
  });
  [-5.8, 5.2].forEach((px) => {
    addMesh(THREE, archGroup, new THREE.BoxGeometry(0.18, 0.18, r1D), M.oak, px, CEIL_Y - 0.12, r1CZ);
  });

  // ============================================================================
  // D. 一期四扇精修立体凹陷阳光木窗
  // ============================================================================
  const paneMats = AA.paneMats || null;
  if (AA.backWinGroup) {
    AA.backWinGroup.children.forEach((ch) => { ch.visible = false; });
    const backWin = buildCraftedWindow(THREE, M, {
      width: 2.38, height: 3.05, loc: [0, 0, -0.14], rotY: 0,
      hasCurtains: true, hasSunbeam: false, hasSillVases: false, paneMats
    });
    AA.backWinGroup.add(backWin);
  }
  archGroup.add(buildCraftedWindow(THREE, M, {
    width: 2.42, height: 2.95, loc: [r1X0 + 0.04, 2.75, -2.0], rotY: Math.PI / 2,
    hasCurtains: true, hasSunbeam: true, hasSillVases: true, paneMats
  }));
  archGroup.add(buildCraftedWindow(THREE, M, {
    width: 2.42, height: 2.95, loc: [10.70, 2.75, 2.8], rotY: -Math.PI / 2,
    hasCurtains: true, hasSunbeam: true, hasSillVases: true, paneMats
  }));
  archGroup.add(buildCraftedWindow(THREE, M, {
    width: 2.42, height: 2.70, loc: [3.4, 2.65, r1Z1 - 0.04], rotY: Math.PI,
    hasCurtains: true, hasSunbeam: false, hasSillVases: true, paneMats
  }));

  // ============================================================================
  // E. 精致带牛腿托架的壁挂置物架 + 挂画 + 挂钟
  // ============================================================================
  const shelfSpecs = [
    { loc: [-4.55, 1.48, -7.76], rotY: 0, w: 2.85, d: 0.78, pots: AA.decorPots ? AA.decorPots.backL1 : [] },
    { loc: [-4.55, 2.82, -7.76], rotY: 0, w: 2.85, d: 0.78, pots: AA.decorPots ? AA.decorPots.backL2 : [] },
    { loc: [4.55, 1.48, -7.76], rotY: 0, w: 2.85, d: 0.78, pots: AA.decorPots ? AA.decorPots.backR1 : [] },
    { loc: [4.55, 2.82, -7.76], rotY: 0, w: 2.85, d: 0.78, pots: AA.decorPots ? AA.decorPots.backR2 : [] },
    { loc: [r1X0 + 0.04, 1.48, 1.7], rotY: Math.PI / 2, w: 3.10, d: 0.78, pots: AA.decorPots ? AA.decorPots.left1 : [] },
    { loc: [r1X0 + 0.04, 2.82, 1.7], rotY: Math.PI / 2, w: 3.10, d: 0.78, pots: AA.decorPots ? AA.decorPots.left2 : [] },
    { loc: [10.70, 1.48, -1.6], rotY: -Math.PI / 2, w: 3.10, d: 0.78, pots: AA.decorPots ? AA.decorPots.right1 : [] },
    { loc: [10.70, 2.82, -1.6], rotY: -Math.PI / 2, w: 3.10, d: 0.78, pots: AA.decorPots ? AA.decorPots.right2 : [] },
    { loc: [0.55, 1.35, r1Z1 - 0.04], rotY: Math.PI, w: 3.05, d: 0.76, pots: AA.decorPots ? AA.decorPots.front1 : [] }
  ];

  shelfSpecs.forEach((sp) => {
    const sh = buildBracketedShelf(THREE, M, sp.w, sp.d, sp.loc, sp.rotY);
    archGroup.add(sh);
    if (Array.isArray(sp.pots) && sp.pots.length) {
      const n = sp.pots.length;
      const usable = sp.w - 0.65;
      sp.pots.forEach((pot, idx) => {
        if (!pot) return;
        const localX = n === 1 ? 0 : -usable / 2 + (idx / (n - 1)) * usable;
        pot.position.set(localX, 0.055, sp.d * 0.52);
        pot.rotation.set(0, idx * 0.6, 0);
        sh.add(pot);
      });
    }
  });

  if (Array.isArray(AA.artFrames)) {
    const artPos = [[-4.55, 4.72, -7.72], [4.55, 4.72, -7.72]];
    AA.artFrames.forEach((fg, idx) => {
      if (!fg || !artPos[idx]) return;
      fg.position.set(artPos[idx][0], artPos[idx][1], artPos[idx][2]);
      const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.77, 0.045), M.walnut);
      outerFrame.position.z = -0.015;
      fg.add(outerFrame);
    });
  }

  const clockBezel = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.065, 12, 36), M.walnut);
  clockBezel.position.set(-0.9, 3.7, r1Z1 - 0.10);
  archGroup.add(clockBezel);
  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.018, 8, 36), M.brass);
  clockRim.position.set(-0.9, 3.7, r1Z1 - 0.12);
  archGroup.add(clockRim);
  for (let h = 0; h < 12; h++) {
    const ang = (h / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(h % 3 === 0 ? 0.036 : 0.02, h % 3 === 0 ? 0.09 : 0.05, 0.015),
      M.walnut
    );
    tick.position.set(-0.9 + Math.sin(ang) * 0.44, 3.7 + Math.cos(ang) * 0.44, r1Z1 - 0.105);
    tick.rotation.z = -ang;
    archGroup.add(tick);
  }

  // ============================================================================
  // F. 二期「精品展厅 & 接待大厅」（方案 A 扩容版）+ 三期「雅藏阁」（Lv.3 解锁）
  // ============================================================================
  const room2 = buildRoom2ExhibitionHall(THREE, M, AA, sharedPlasterMat, AA.floorMat, paneMats);
  archGroup.add(room2.group, room2.frontage);

  const room3 = buildRoom3PrivateGallery(THREE, M, AA, sharedPlasterMat, AA.floorMat, paneMats);
  archGroup.add(room3.group);
  const editable = new Set([...room2.pedestalSlots,...room3.cabinetSlots].map(slot => slot.defaultPot));
  batchArchitecturalTrim(THREE, archGroup, editable);
  batchArchitecturalTrim(THREE, AA.backWinGroup, editable);
  const setInteriorCulling = installInteriorCulling(THREE, scene, ctx.camera, AA.studioDoor);

  // ============================================================================
  // G. 统一 AABB 碰撞盒 + 2D A* 寻路 + 防穿墙相机控制器（由 cottage-layout.js 驱动）
  // ============================================================================
  const expansionState = createCottageLayoutController(2);
  expansionState.room2LampSlots = room2.lampSlots;
  expansionState.room2PlantSlots = room2.plantSlots;
  const doors = createCourtyardDoors();
  expansionState.setShopDoorOpen = doors.requestShopDoor;
  expansionState.shopDoorClear = room2.shopDoorClear;
  expansionState.shopDoorClosed = room2.shopDoorClosed;
  expansionState.updateDoors = (now, player) => {
    const open = doors.update(now, player);
    room2.setShopDoorOpen(open.shop);
    return open;
  };
  expansionState.walkPlayerTo = AA.walkPlayerTo;
  const exitThrough = door => AA.walkPlayerTo(door.x, door.yardZ, 0, true);
  expansionState.walkToYard = () => exitThrough(
    window.__ceramicsPlayerPos?.x > ROOM_BOUNDS.archDoor.x ? ROOM_BOUNDS.shopDoor : ROOM_BOUNDS.studioDoor
  );
  const bench = ROOM_BOUNDS.wheelApproach;
  expansionState.walkToBench = () => AA.walkPlayerTo(bench.x, bench.z, Math.atan2(-bench.x, 1.2 - bench.z));
  expansionState.registerYardInteraction = (obj, x, z, radius, label, action) => {
    const item = AA.regInteractive(obj, x, z, radius, label, action, true);
    item.yardOnly = true;
    return item;
  };
  for (const [obj, door, returnLabel] of [
    [AA.studioDoor, ROOM_BOUNDS.studioDoor, "回工坊"],
    [room2.shopDoorG, ROOM_BOUNDS.shopDoor, "进展厅"]
  ]) {
    const interaction = AA.regInteractive(obj, door.x, 15, 3.25, "去小院", () => {
      const entering = window.__ceramicsPlayerPos?.z > 15;
      if (entering) AA.walkPlayerTo(door.x, 11.7, Math.PI);
      else exitThrough(door);
    }, true);
    Object.assign(interaction, { kind: "courtyardDoor", returnLabel });
  }
  for (const x of [-5.52, -1.28, 15.35, 20.65]) {
    const halfWidth = x < 0 ? 0.23 : 0.16;
    expansionState.addYardObstacle({
      minX: x - halfWidth, maxX: x + halfWidth,
      minZ: 17.04 - halfWidth, maxZ: 17.04 + halfWidth, label: "porch"
    });
  }
  expansionState.setCounterInteractHandler = room2.setCounterInteractHandler;

  function applyShowcasePiece(slot, pieceData, makeMeshFn, baseY) {
    if (!slot) return false;
    if (!slot.placeholder) slot.placeholder = { title:slot.title, desc:slot.desc };
    // Piece data can be a live collection object (including a Three mesh), or a
    // plain shop save. Only inputs that affect the fired mesh invalidate a copy.
    const p = pieceData;
    const shape = p && JSON.stringify([p.id, p.profile, p.heightFactor, p.openDepth, p.glaze,
      p.finish, p.baseCoat, p.decorLayers, p.paintStrokes]);
    if (!p || !slot.customPot || shape !== slot.shape) {
      const next = p ? makeMeshFn?.(p) : null;
      if (p && !next) {
        applyShowcasePiece(slot, null, makeMeshFn, baseY);
        return false;
      }
      if (slot.customPot) {
        slot.group.remove(slot.customPot);
        engine.releasePieceMesh(slot.customPot);
      }
      if (next) {
        next.position.set(0, baseY, 0);
        next.scale.multiplyScalar(1.32);
        slot.group.add(next);
      }
      slot.customPot = next;
      slot.shape = shape;
      if (slot.defaultPot) slot.defaultPot.visible = !next;
    }
    slot.pieceId = p?.id ?? null;
    slot.title = p ? `${p.name || "自制佳作"} · 店主展品` : slot.placeholder.title;
    slot.desc = p ? `你亲手烧制的精品（口径 ${p.top || "-"} · 腹径 ${p.belly || "-"}），正摆在展厅迎客。` : slot.placeholder.desc;
    return true;
  }

  expansionState.setPedestalPiece = function (slotIdx, pieceData, makeMeshFn) {
    const slot = room2.pedestalSlots[slotIdx];
    return applyShowcasePiece(slot, pieceData, makeMeshFn, 1.85);
  };
  expansionState.setRoom3CabinetPiece = function (slotIdx, pieceData, makeMeshFn) {
    const slot = room3.cabinetSlots[slotIdx];
    return applyShowcasePiece(slot, pieceData, makeMeshFn, 2.15);
  };
  expansionState.getPedestalSlots = function () {
    return room2.pedestalSlots.map((s) => ({ index: s.index, pieceId: s.pieceId, title: s.title }));
  };
  expansionState.unlockRoom3Gallery = function () {
    expansionState.level = 3;
    if (room2.room3CurtainGroup) room2.room3CurtainGroup.visible = false;
    room3.group.visible = true;
    return true;
  };
  expansionState.lockRoom3Gallery = function () {
    expansionState.level = 2;
    if (room2.room3CurtainGroup) room2.room3CurtainGroup.visible = true;
    room3.group.visible = false;
    return true;
  };

  let allowRoomLights = true;
  expansionState.applyQualityPreset = function (preset) {
    allowRoomLights = preset ? preset.roomLights !== false : true;
    if (Array.isArray(room2.pointLights)) {
      room2.pointLights.forEach((l) => { l.visible = allowRoomLights && room2.group.visible; });
    }
    if (Array.isArray(room3.pointLights)) {
      room3.pointLights.forEach((l) => { l.visible = allowRoomLights && room3.group.visible; });
    }
  };
  // 门廊不随室内裁剪，整个庭院始终能看到两翼建筑。工作台状态只绘制室内。
  expansionState.updateRoomCulling = function (exploreOn, playerPos, isTitle) {
    const r2Active = !isTitle && !!exploreOn;
    setInteriorCulling(r2Active || window.__cottageYard?.traveling);
    const r3Active = r2Active && expansionState.level >= 3 && (!playerPos || playerPos.x > 8.5);
    room2.frontage.visible = !!isTitle || r2Active;
    room2.backdrop.visible = !r2Active;
    if (room2.group.visible !== r2Active) {
      room2.group.visible = r2Active;
      if (Array.isArray(room2.pointLights)) {
        room2.pointLights.forEach((l) => { l.visible = allowRoomLights && r2Active; });
      }
      room2.group.traverse((o) => {
        if (o.isPointLight) o.visible = allowRoomLights && r2Active;
      });
    }
    if (room3.group.visible !== r3Active) {
      room3.group.visible = r3Active;
      if (Array.isArray(room3.pointLights)) {
        room3.pointLights.forEach((l) => { l.visible = allowRoomLights && r3Active; });
      }
    }
    return { showR2: r2Active, r2Active, r3Active };
  };

  if (engine && typeof engine.getPerformancePreset === "function") {
    expansionState.applyQualityPreset(engine.getPerformancePreset());
  }

  window.__cottageArch = expansionState;
  console.info("[cottage-arch] 方案 A 扩容硬装 + 二期精品展厅(+35%) + 三期雅藏阁预留 + 防穿墙拉近相机已就绪 (Lv.2)");
  return expansionState;
}

import { FRONT_DOORS, RIGHT_WALL_PLANT } from "./cottage-interactions.js";

/**
 * 小陶屋空间常量、统一矩形 AABB 碰撞盒、2D A* 寻路与第三人称防穿墙拉近相机。
 * - 一期拉坯工坊：x -12.6 .. +10.8, z -7.8 .. +15.0
 * - 二期宽敞迎宾展厅：x +10.8 .. +30.0（净宽 19.2）, z -1.6 .. +15.0
 *   中央彻底留空通透（无阻挡大柱子），3 个玩家策展位改靠东墙暖木低柜！
 * - 三期雅藏阁（Lv.3 解锁）：x +10.8 .. +30.0, z -7.8 .. -1.6
 */
export const ROOM_BOUNDS = {
  floorY: -2.6,
  ceilY: 7.0,
  room1: { minX: -12.6, maxX: 10.8, minZ: -7.8, maxZ: 15.0 },
  room2: { minX: 10.8, maxX: 30.0, minZ: -1.6, maxZ: 15.0 },
  room3: { minX: 10.8, maxX: 30.0, minZ: -7.8, maxZ: -1.6 },
  archDoor: { x: 10.8, centerZ: 8.2, minZ: 6.65, maxZ: 9.75, walkMinZ: 6.75, walkMaxZ: 9.65 },
  room3Door: { z: -1.6, centerX: 22.8, minX: 21.2, maxX: 24.4, walkMinX: 21.4, walkMaxX: 24.2 },
  yard: { minX: -11.6, maxX: 29.0, minZ: 16.0, maxZ: 28.7 },
  studioDoor: FRONT_DOORS.studio,
  shopDoor: FRONT_DOORS.shop,
  wheelApproach: { x: -1.1, z: 4.35 },
  counter: { x: 15.2, z: 1.0, playerSpot: { x: 15.2, z: 3.3 }, npcSpot: { x: 17.0, z: 3.4 } },
  // 东墙暖橡木低矮展示边柜的 3 个玩家自制作品策展位（默认留白不塞怪花瓶）
  pedestals: [
    { x: 28.95, z: 3.8, title: "东墙展柜 1 号位", desc: "留给你的专属展位——在「📖 经营 → 升级」里把你亲手烧制的满意作品摆上来吧。" },
    { x: 28.95, z: 6.4, title: "东墙展柜 2 号位", desc: "暖木低柜上的中心展位，阳光从东窗洒下来时最衬釉光。" },
    { x: 28.95, z: 9.0, title: "东墙展柜 3 号位", desc: "留给你的专属展位，摆上代表作后客人进门一眼就能看见。" }
  ],
  teaCorner: { x: 26.0, z: 12.2, npcWaitSpot: { x: 23.0, z: 11.4 } }
};

const { yard, shopDoor, studioDoor } = ROOM_BOUNDS;
const INDOOR_EDGE = 14;
const FRONT_WALL = ROOM_BOUNDS.room1.maxZ;

function passageAtX(x, level) {
  if (Math.abs(x - studioDoor.x) <= studioDoor.walkHalfWidth + 1e-6) return studioDoor;
  if (level >= 2 && Math.abs(x - shopDoor.x) <= shopDoor.walkHalfWidth + 1e-6) return shopDoor;
  return null;
}

export function createFurnitureBoxes() {
  return [
    // 一期拉坯工坊
    { minX: -2.75, maxX: 2.75, minZ: -0.45, maxZ: 2.85, label: "workbench", minLevel: 1 },
    { minX: -3.25, maxX: 3.25, minZ: -7.80, maxZ: -6.55, label: "displayShelf", minLevel: 1 },
    { minX: 3.20, maxX: 5.20, minZ: -7.80, maxZ: -6.75, label: "dryingRack", minLevel: 1 },
    { minX: 7.05, maxX: 10.65, minZ: -7.80, maxZ: -4.75, label: "kiln", minLevel: 1 },
    { minX: -12.60, maxX: -11.15, minZ: 4.10, maxZ: 8.30, label: "bookcase", minLevel: 1 },
    { minX: 1.18, maxX: 2.62, minZ: 3.22, maxZ: 4.58, label: "cat", minLevel: 1 },
    { minX: -8.45, maxX: -7.15, minZ: -5.25, maxZ: -3.95, label: "leftDecor", minLevel: 1 },
    { minX: 3.55, maxX: 4.65, minZ: 2.65, maxZ: 3.75, label: "stool", minLevel: 1 },
    { minX: -4.40, maxX: -3.40, minZ: 2.60, maxZ: 3.60, label: "bucket", minLevel: 1 },
    { minX: -12.15, maxX: -10.50, minZ: -0.25, maxZ: 1.45, label: "leftJar1", minLevel: 1 },
    { minX: -12.25, maxX: -10.55, minZ: -7.55, maxZ: -5.85, label: "leftJar2", minLevel: 1 },
    { minX: -12.32, maxX: -11.28, minZ: -5.52, maxZ: -4.48, label: "plant1", minLevel: 1 },
    { minX: 9.48, maxX: 10.52, minZ: 10.68, maxZ: 11.72, label: "plant2", minLevel: 1 },
    { minX: 9.48, maxX: 10.52, minZ: 2.88, maxZ: 3.92, label: "plant3", minLevel: 1 },
    { minX: -11.92, maxX: -10.88, minZ: 13.58, maxZ: 14.62, label: "plant4", minLevel: 1 },
    { minX: 9.08, maxX: 10.12, minZ: 13.58, maxZ: 14.62, label: "plant5", minLevel: 1 },
    {
      minX: RIGHT_WALL_PLANT.x - RIGHT_WALL_PLANT.halfWidth,
      maxX: RIGHT_WALL_PLANT.x + RIGHT_WALL_PLANT.halfWidth,
      minZ: RIGHT_WALL_PLANT.z - RIGHT_WALL_PLANT.halfWidth,
      maxZ: RIGHT_WALL_PLANT.z + RIGHT_WALL_PLANT.halfWidth,
      label: "rightWallPlant",
      minLevel: 1
    },

    // 二期宽敞迎宾大厅（x: 10.8..30.0, z: -1.6..15.0，中央全敞开！）
    { minX: 12.90, maxX: 17.50, minZ: 0.15, maxZ: 1.85, label: "counter", minLevel: 2 },
    { minX: 28.15, maxX: 29.95, minZ: 2.40, maxZ: 10.40, label: "eastCredenza", minLevel: 2 },
    { minX: 23.85, maxX: 28.20, minZ: 10.90, maxZ: 13.50, label: "teaCorner", minLevel: 2 },
    { minX: 28.50, maxX: 29.60, minZ: -1.12, maxZ: -0.08, label: "r2Plant1", minLevel: 2 },
    { minX: 28.50, maxX: 29.60, minZ: 13.45, maxZ: 14.48, label: "r2Plant2", minLevel: 2 },
    { minX: 11.28, maxX: 12.32, minZ: -1.22, maxZ: -0.18, label: "r2Plant3", minLevel: 2 },

    // 三期「雅藏阁」私密茶陶厅（Lv.3 解锁，x: 10.8..30.0, z: -7.8..-1.6）
    { minX: 14.20, maxX: 18.00, minZ: -5.40, maxZ: -3.60, label: "r3TeaTable", minLevel: 3 },
    { minX: 11.20, maxX: 12.70, minZ: -7.75, maxZ: -6.35, label: "r3Cabinet1", minLevel: 3 },
    { minX: 15.20, maxX: 16.90, minZ: -7.75, maxZ: -6.45, label: "r3Cabinet2", minLevel: 3 },
    { minX: 26.60, maxX: 28.60, minZ: -7.75, maxZ: -6.35, label: "r3Cabinet3", minLevel: 3 },
    { minX: 28.35, maxX: 29.85, minZ: -4.90, maxZ: -3.20, label: "r3Cabinet4", minLevel: 3 }
  ];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// While going outside, track the player from the garden side of the doorway.
// Ease into a three-quarter view after the porch, keeping the house in frame on phones.
export function yardCameraFrame(x, z, aspect) {
  const door = Math.abs(x - studioDoor.x) < Math.abs(x - shopDoor.x) ? studioDoor : shopDoor;
  const t = clamp((z - 15.5) / (door.yardZ - 15.5), 0, 1);
  const out = t * t * (3 - 2 * t);
  const narrow = aspect < .85;
  const arrival = narrow ? .14 : (door === studioDoor ? .28 : .39);
  const throughDoor = clamp(Math.atan2(door.x - x, Math.max(1.4, 15 - z)), -.48, .48);
  return {
    yaw: throughDoor + (arrival - throughDoor) * out,
    lift: out * (narrow ? .63 : .95),
    range: 1 + out * (narrow ? .12 : .20)
  };
}

function rayVerticalWallT(ox, oz, dx, dz, wallX, zMin, zMax) {
  if (Math.abs(dx) < 1e-6) return null;
  const t = (wallX - ox) / dx;
  if (t <= 0.001 || t > 1) return null;
  const zHit = oz + dz * t;
  if (zHit < zMin || zHit > zMax) return null;
  return t;
}

function rayHorizontalWallT(ox, oz, dx, dz, wallZ, xMin, xMax) {
  if (Math.abs(dz) < 1e-6) return null;
  const t = (wallZ - oz) / dz;
  if (t <= 0.001 || t > 1) return null;
  const xHit = ox + dx * t;
  if (xHit < xMin || xHit > xMax) return null;
  return t;
}

export function createCottageLayoutController(initialLevel = 2) {
  const furnitureBoxes = createFurnitureBoxes();
  const occluders = [];

  const ctrl = {
    level: initialLevel,
    furnitureBoxes,
    addYardObstacle(box) {
      if (![box.minX, box.maxX, box.minZ, box.maxZ].every(Number.isFinite) ||
          box.minX >= box.maxX || box.minZ >= box.maxZ) {
        throw new TypeError("庭院障碍物必须有有效的矩形范围");
      }
      furnitureBoxes.push(box);
      if (box.occluder) occluders.push({ box, hidden: false });
      return box;
    },
    updateYardOcclusion(player, camera) {
      for (const item of occluders) {
        const { box } = item;
        const obj = box.occluder;
        if (!item.hidden && !obj.visible) continue;
        let blocked = false;
        const canopy = obj.userData?.canopy;
        let opacity = 1;
        if (player && camera && Math.max(player.z, camera.z) > FRONT_WALL) {
          const dx = camera.x - player.x, dz = camera.z - player.z;
          const cx = (box.minX + box.maxX) * 0.5 - player.x;
          const cz = (box.minZ + box.maxZ) * 0.5 - player.z;
          const t = (cx * dx + cz * dz) / Math.max(1e-5, dx * dx + dz * dz);
          if (canopy && t > 0) {
            // Measure clearance from the whole view segment, including a camera
            // sitting just inside the crown even when the trunk is behind it.
            const k = Math.min(1, t);
            const distance = Math.hypot(cx - dx * k, cz - dz * k);
            opacity = clamp((distance - canopy.radius - .45) / 1.15, 0, 1);
          }
          const tolerance = item.hidden ? 0.85 : 0.65;
          blocked = t > 0 && t < 1.08 &&
            Math.abs(cx - dx * t) < (box.maxX - box.minX) / 2 + tolerance &&
            Math.abs(cz - dz * t) < (box.maxZ - box.minZ) / 2 + tolerance;
        }
        if (canopy) canopy.setOpacity(opacity);
        if (item.hidden !== blocked) {
          item.hidden = blocked;
          obj.visible = !blocked;
        }
      }
    },
    zones: {
      yard,
      lv1Studio: { minX: -11.5, maxX: 9.85, minZ: -6.7, maxZ: 14.0 },
      lv2Doorway: { x: 10.8, minZ: 7.0, maxZ: 9.4 },
      lv2ExhibitionHall: { minX: 11.55, maxX: 29.0, minZ: -0.65, maxZ: 14.0 },
      lv3Doorway: { z: -1.6, minX: 21.4, maxX: 24.2 },
      lv3PrivateGallery: { minX: 11.55, maxX: 29.0, minZ: -6.75, maxZ: -2.45 }
    },

    getRoomZone(x, z) {
      if (z > FRONT_WALL) return "yard";
      if (x <= ROOM_BOUNDS.archDoor.x) return "room1";
      if (this.level >= 3 && z < ROOM_BOUNDS.room3Door.z) return "room3";
      return "room2";
    },

    getWalkBounds() {
      return {
        minX: -11.5,
        maxX: this.level >= 2 ? 29.0 : 9.7,
        minZ: -6.7,
        maxZ: INDOOR_EDGE,
        yard,
        dividerX: ROOM_BOUNDS.archDoor.x,
        doorMinZ: ROOM_BOUNDS.archDoor.walkMinZ,
        doorMaxZ: ROOM_BOUNDS.archDoor.walkMaxZ,
        room2MinZ: -0.65,
        room3WallZ: ROOM_BOUNDS.room3Door.z,
        room3DoorMinX: ROOM_BOUNDS.room3Door.walkMinX,
        room3DoorMaxX: ROOM_BOUNDS.room3Door.walkMaxX,
        room3MinZ: -6.75
      };
    },

    constrainPosition(prevX, x, z, prevZ = null) {
      const b = this.getWalkBounds();
      const lastZ = prevZ ?? z;
      // The camera, automatic walking and player movement share the same two doorways.
      // The interior divider stops at the facade; it must never split the courtyard.
      if (lastZ > INDOOR_EDGE || z > INDOOR_EDGE) {
        const inThreshold = lastZ > INDOOR_EDGE && lastZ < yard.minZ;
        const door = inThreshold ? passageAtX(prevX, this.level) : passageAtX(x, this.level);
        if (door && inThreshold) x = clamp(x, door.x - door.walkHalfWidth, door.x + door.walkHalfWidth);
        if (!door) z = lastZ > FRONT_WALL ? Math.max(yard.minZ, z) : Math.min(INDOOR_EDGE, z);
        if (z >= yard.minZ) return { x: clamp(x, yard.minX, yard.maxX), z: Math.min(z, yard.maxZ) };
        if (z > INDOOR_EDGE) return { x, z };
      }
      let nx = clamp(x, b.minX, b.maxX);
      let nz = clamp(z, b.minZ, b.maxZ);

      if (this.level < 2) {
        nx = Math.min(9.7, nx);
        return { x: nx, z: nz };
      }

      const inDoorBand = (nz >= b.doorMinZ && nz <= b.doorMaxZ);
      const wasInArchPassage = (prevX > 9.95 && prevX < 11.65);
      if (inDoorBand) {
        // 拱门畅通
      } else if (wasInArchPassage && nx > 9.95 && nx < 11.65) {
        nz = clamp(nz, b.doorMinZ + 0.02, b.doorMaxZ - 0.02);
      } else {
        if (prevX < b.dividerX && nx > 9.95) nx = 9.95;
        else if (prevX >= b.dividerX && nx < 11.65) nx = 11.65;
      }

      if (nx > b.dividerX) {
        if (this.level < 3) {
          if (nz < b.room2MinZ) nz = b.room2MinZ;
        } else {
          const pz = typeof prevZ === "number" ? prevZ : nz;
          const inRoom3Door = (nx >= b.room3DoorMinX && nx <= b.room3DoorMaxX);
          const wasInR3Passage = (pz < -0.75 && pz > -2.45);
          if (inRoom3Door) {
            nz = Math.max(b.room3MinZ, nz);
          } else if (wasInR3Passage && nz < -0.75 && nz > -2.45) {
            nx = clamp(nx, b.room3DoorMinX + 0.02, b.room3DoorMaxX - 0.02);
          } else {
            if (pz >= b.room3WallZ && nz < b.room2MinZ) nz = b.room2MinZ;
            else if (pz < b.room3WallZ && nz > -2.45) nz = -2.45;
          }
          nz = Math.max(b.room3MinZ, nz);
        }
      }

      return { x: nx, z: nz };
    },

    resolvePosition(prevX, x, z, radius = 0.72, prevZ = null) {
      const r = Math.max(0.35, Number(radius) || 0.72);
      let p = this.constrainPosition(prevX, x, z, prevZ);
      let px = p.x;
      let pz = p.z;

      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < furnitureBoxes.length; i++) {
          const box = furnitureBoxes[i];
          if ((box.minLevel || 1) > this.level) continue;
          const cx = clamp(px, box.minX, box.maxX);
          const cz = clamp(pz, box.minZ, box.maxZ);
          const dx = px - cx;
          const dz = pz - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              px = cx + (dx / d) * r;
              pz = cz + (dz / d) * r;
            } else {
              const dL = Math.abs(px - box.minX);
              const dR = Math.abs(box.maxX - px);
              const dT = Math.abs(pz - box.minZ);
              const dB = Math.abs(box.maxZ - pz);
              const m = Math.min(dL, dR, dT, dB);
              if (m === dL) px = box.minX - r;
              else if (m === dR) px = box.maxX + r;
              else if (m === dT) pz = box.minZ - r;
              else pz = box.maxZ + r;
            }
          }
        }
        p = this.constrainPosition(prevX, px, pz, prevZ);
        px = p.x;
        pz = p.z;
      }
      return { x: px, z: pz };
    },

    isPointWalkable(x, z, radius = 0.62) {
      const b = this.getWalkBounds();
      if (z >= yard.minZ) {
        if (x < yard.minX || x > yard.maxX || z > yard.maxZ) return false;
      } else if (z > INDOOR_EDGE) {
        if (!passageAtX(x, this.level)) return false;
      } else if (x < b.minX || x > b.maxX || z < b.minZ) return false;

      const inArchBand = (z >= b.doorMinZ + 0.12 && z <= b.doorMaxZ - 0.12);
      if (z <= INDOOR_EDGE && !inArchBand && x > 9.95 && x < 11.65) return false;

      if (x > b.dividerX) {
        if (this.level < 3) {
          if (z < b.room2MinZ) return false;
        } else {
          if (z < b.room3MinZ) return false;
          const inR3Door = (x >= b.room3DoorMinX + 0.12 && x <= b.room3DoorMaxX - 0.12);
          if (!inR3Door && z < b.room2MinZ && z > -2.45) return false;
        }
      }

      for (let i = 0; i < furnitureBoxes.length; i++) {
        const box = furnitureBoxes[i];
        if ((box.minLevel || 1) > this.level) continue;
        const dx = Math.max(box.minX - x, x - box.maxX, 0);
        const dz = Math.max(box.minZ - z, z - box.maxZ, 0);
        if (dx * dx + dz * dz < radius * radius - 1e-7) return false;
      }
      return true;
    },

    isSegmentClear(x0, z0, x1, z1, radius = 0.62) {
      const dist = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(2, Math.ceil(dist / 0.1));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        if (!this.isPointWalkable(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, radius)) {
          return false;
        }
      }
      return true;
    },

    /** A* 寻路共用工坊、展厅、雅藏阁和庭院的可行走区域。 */
    findPath(fromX, fromZ, toX, toZ, radius = 0.62) {
      const safeStart = this.resolvePosition(fromX, fromX, fromZ, radius, fromZ);
      const safeGoal = this.resolvePosition(toX, toX, toZ, radius, toZ);
      if (this.isSegmentClear(safeStart.x, safeStart.z, safeGoal.x, safeGoal.z, radius)) {
        return [{ x: safeGoal.x, z: safeGoal.z }];
      }

      const STEP = 0.8;
      const XMIN = -12.0;
      const ZMIN = -7.2;
      const NX = 53; // -12.0 .. +29.6
      const NZ = Math.ceil((yard.maxZ - ZMIN) / STEP) + 1;
      const toGx = (x) => clamp(Math.round((x - XMIN) / STEP), 0, NX - 1);
      const toGz = (z) => clamp(Math.round((z - ZMIN) / STEP), 0, NZ - 1);
      const toWx = (gx) => XMIN + gx * STEP;
      const toWz = (gz) => ZMIN + gz * STEP;
      const idxOf = (gx, gz) => gz * NX + gx;

      const walkable = new Uint8Array(NX * NZ);
      for (let gz = 0; gz < NZ; gz++) {
        for (let gx = 0; gx < NX; gx++) {
          walkable[idxOf(gx, gz)] = this.isPointWalkable(toWx(gx), toWz(gz), radius) ? 1 : 0;
        }
      }

      const nearestOpen = (gx0, gz0) => {
        if (walkable[idxOf(gx0, gz0)]) return [gx0, gz0];
        for (let rad = 1; rad <= 5; rad++) {
          for (let dz = -rad; dz <= rad; dz++) {
            for (let dx = -rad; dx <= rad; dx++) {
              const gx = gx0 + dx;
              const gz = gz0 + dz;
              if (gx >= 0 && gx < NX && gz >= 0 && gz < NZ && walkable[idxOf(gx, gz)]) {
                return [gx, gz];
              }
            }
          }
        }
        return [gx0, gz0];
      };

      const [sx, sz] = nearestOpen(toGx(safeStart.x), toGz(safeStart.z));
      const [ex, ez] = nearestOpen(toGx(safeGoal.x), toGz(safeGoal.z));
      const startIdx = idxOf(sx, sz);
      const goalIdx = idxOf(ex, ez);
      walkable[startIdx] = 1;
      walkable[goalIdx] = 1;

      const gScore = new Float32Array(NX * NZ).fill(1e9);
      const fScore = new Float32Array(NX * NZ).fill(1e9);
      const cameFrom = new Int32Array(NX * NZ).fill(-1);
      const closed = new Uint8Array(NX * NZ);
      const open = [startIdx];
      const inOpen = new Uint8Array(NX * NZ);
      inOpen[startIdx] = 1;
      gScore[startIdx] = 0;
      fScore[startIdx] = Math.hypot(ex - sx, ez - sz);

      const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
      ];

      let found = false;
      let iter = 0;
      while (open.length > 0 && iter++ < 2800) {
        let bestPos = 0;
        let bestF = fScore[open[0]];
        for (let i = 1; i < open.length; i++) {
          const cf = fScore[open[i]];
          if (cf < bestF) {
            bestF = cf;
            bestPos = i;
          }
        }
        const cur = open.splice(bestPos, 1)[0];
        inOpen[cur] = 0;
        if (cur === goalIdx) {
          found = true;
          break;
        }
        closed[cur] = 1;
        const cx = cur % NX;
        const cz = (cur - cx) / NX;

        for (let d = 0; d < dirs.length; d++) {
          const nx = cx + dirs[d][0];
          const nz = cz + dirs[d][1];
          if (nx < 0 || nx >= NX || nz < 0 || nz >= NZ) continue;
          const nIdx = idxOf(nx, nz);
          if (closed[nIdx] || !walkable[nIdx]) continue;
          if (dirs[d][0] !== 0 && dirs[d][1] !== 0) {
            if (!walkable[idxOf(cx + dirs[d][0], cz)] || !walkable[idxOf(cx, cz + dirs[d][1])]) continue;
          }
          const candG = gScore[cur] + dirs[d][2];
          if (candG < gScore[nIdx]) {
            cameFrom[nIdx] = cur;
            gScore[nIdx] = candG;
            fScore[nIdx] = candG + Math.hypot(ex - nx, ez - nz);
            if (!inOpen[nIdx]) {
              open.push(nIdx);
              inOpen[nIdx] = 1;
            }
          }
        }
      }

      if (!found) return [];

      const raw = [];
      let cur = goalIdx;
      while (cur !== -1 && cur !== startIdx) {
        const gx = cur % NX;
        const gz = (cur - gx) / NX;
        raw.push({ x: toWx(gx), z: toWz(gz) });
        cur = cameFrom[cur];
      }
      raw.reverse();
      raw.push({ x: safeGoal.x, z: safeGoal.z });

      const smoothed = [];
      let anchorX = safeStart.x;
      let anchorZ = safeStart.z;
      let i = 0;
      while (i < raw.length) {
        let farthest = i;
        for (let j = raw.length - 1; j > i; j--) {
          if (this.isSegmentClear(anchorX, anchorZ, raw[j].x, raw[j].z, radius)) {
            farthest = j;
            break;
          }
        }
        smoothed.push(raw[farthest]);
        anchorX = raw[farthest].x;
        anchorZ = raw[farthest].z;
        i = farthest + 1;
      }
      return smoothed;
    },

    beginWalk(from, target) {
      const points = this.findPath(from.x, from.z, target.x, target.z, 0.72);
      if (!points.length) return null;
      let index = 0, stalled = 0, lastDistance = Infinity;
      return {
        velocity(pos, dt) {
          while (index < points.length) {
            const dx = points[index].x - pos.x, dz = points[index].z - pos.z;
            const distance = Math.hypot(dx, dz);
            if (distance <= 0.065) {
              index++;
              lastDistance = Infinity;
              continue;
            }
            stalled = distance >= lastDistance - 1e-5 ? stalled + dt : 0;
            lastDistance = distance;
            if (stalled > 0.9) return { x: 0, z: 0, blocked: true };
            const speed = Math.min(4.6, distance / Math.max(dt, 0.001),
              index === points.length - 1 ? 1.4 + distance * 2.2 : Infinity);
            return { x: dx / distance * speed, z: dz / distance * speed };
          }
          return { x: 0, z: 0, done: true };
        }
      };
    },

    clampExploreCamera(tx, ty, tz, rawDesX, rawDesY, rawDesZ, openDoors = null) {
      const margin = 0.55;
      const dx = rawDesX - tx;
      const dz = rawDesZ - tz;
      const horizDist = Math.hypot(dx, dz);

      const minX = ROOM_BOUNDS.room1.minX + margin;
      const maxX = (this.level >= 2 ? ROOM_BOUNDS.room2.maxX : ROOM_BOUNDS.room1.maxX) - margin;
      const minZ = ROOM_BOUNDS.room1.minZ + margin;
      const outside = tz > FRONT_WALL;
      const maxZ = FRONT_WALL - margin;

      let bestT = 1.0;
      const consider = (t) => {
        if (t !== null && t < bestT) bestT = t;
      };

      consider(rayVerticalWallT(tx, tz, dx, dz, minX, minZ - 1, FRONT_WALL));
      consider(rayVerticalWallT(tx, tz, dx, dz, maxX, minZ - 1, FRONT_WALL));
      consider(rayHorizontalWallT(tx, tz, dx, dz, minZ, minX - 1, maxX + 1));

      // Only the open aperture, not the entire south wall, is transparent to the camera.
      // Keep the view below the awning as the player passes underneath it.
      const wallZ = outside ? Math.min(tz - 0.05, FRONT_WALL + 1.45) : Math.max(tz + 0.05, maxZ);
      const wallT = Math.abs(dz) > 1e-6 ? clamp((FRONT_WALL - tz) / dz, 0, 1) : 0;
      const hitX = tx + dx * wallT;
      const passage = [studioDoor, shopDoor].find((door) =>
        (door === studioDoor || this.level >= 2) &&
        Math.abs(door.x - hitX) <= 1.04 &&
        (openDoors ? openDoors[door === studioDoor ? "studio" : "shop"] :
          Math.hypot(tx - door.x, tz - FRONT_WALL) < 4)
      );
      if (!passage && (outside ? dz < 0 : dz > 0)) {
        consider(rayHorizontalWallT(tx, tz, dx, dz, wallZ, minX - 1, maxX + 1));
      } else if (passage && ((outside && rawDesZ < FRONT_WALL + 2.5) || (!outside && rawDesZ > maxZ))) {
        const eaveT = Math.abs(dz) > 1e-6 ? clamp((FRONT_WALL + 2.6 - tz) / dz, 0, 1) : 0;
        const clearanceAt = Math.max(wallT, eaveT);
        if (clearanceAt > 0.01) rawDesY = Math.min(rawDesY, ty + (passage.topY - ty - 0.2) / clearanceAt);
      }

      if (this.level >= 2) {
        const divX = ROOM_BOUNDS.archDoor.x + (tx < ROOM_BOUNDS.archDoor.x ? -margin : margin);
        consider(rayVerticalWallT(tx, tz, dx, dz, divX, ROOM_BOUNDS.room1.minZ, ROOM_BOUNDS.archDoor.minZ + 0.15));
        consider(rayVerticalWallT(tx, tz, dx, dz, divX, ROOM_BOUNDS.archDoor.maxZ - 0.15, ROOM_BOUNDS.room1.maxZ));

        const r2WallZ = ROOM_BOUNDS.room2.minZ + (tz >= ROOM_BOUNDS.room2.minZ ? margin : -margin);
        if (this.level < 3) {
          consider(rayHorizontalWallT(tx, tz, dx, dz, r2WallZ, ROOM_BOUNDS.room2.minX - 0.2, ROOM_BOUNDS.room2.maxX + 0.2));
        } else {
          consider(rayHorizontalWallT(tx, tz, dx, dz, r2WallZ, ROOM_BOUNDS.room2.minX - 0.2, ROOM_BOUNDS.room3Door.minX + 0.15));
          consider(rayHorizontalWallT(tx, tz, dx, dz, r2WallZ, ROOM_BOUNDS.room3Door.maxX - 0.15, ROOM_BOUNDS.room2.maxX + 0.2));
        }
      }

      const effT = bestT < 1.0 ? bestT * 0.97 : 1.0;
      const z = clamp(tz + dz * effT, minZ, yard.maxZ + 5);
      const x = clamp(tx + dx * effT, minX - (z > FRONT_WALL ? 4 : 0), maxX + (z > FRONT_WALL ? 4 : 0));
      // Rise above the avatar instead of zooming into the back of its head along a solid wall.
      const nearWall = bestT < 1 ? clamp(1 - horizDist * effT / 6, 0, 1) : 0;
      const underAwning = z > FRONT_WALL && z < 17.65;
      let ceiling = underAwning ? (Math.abs(x - shopDoor.x) < 3.2 ? 3.15 : 4.05) : 6.1;
      const arch = ROOM_BOUNDS.archDoor;
      const cross = rayVerticalWallT(tx, tz, x - tx, z - tz, arch.x, arch.minZ, arch.maxZ);
      if (cross !== null) {
        // The oak transom starts at y=1.86, lower than the opening in the plaster.
        ceiling = Math.min(ceiling, ty + (.72 - ty) / cross);
      }
      const y = clamp(rawDesY + (ceiling - rawDesY) * nearWall, -2.2, ceiling);
      return { x, y, z, pulledIn: effT < 0.995 };
    }
  };

  return ctrl;
}

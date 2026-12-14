export const RIGHT_WALL_PLANT = { x: 9.75, z: 0, radius: 1.6, halfWidth: 0.52 };
export const KILN_STATION = {
  x: 8.85, z: -6.55, radius: 3.1,
  approach: { x: 8.05, z: -3.85 }
};

export const FRONT_DOORS = {
  studio: { x: -3.4, z: 15, walkHalfWidth: 0.68, yardZ: 21.6, insideZ: 11.8, topY: 4.3 },
  shop: { x: 18.0, z: 14.94, walkHalfWidth: 0.62, yardZ: 21.6, outsideZ: 17.0, insideZ: 12.8, topY: 2.4 }
};

export function createCourtyardDoors() {
  let shopRequested = false;
  const holdUntil = { studio: 0, shop: 0 };
  const nearby = (pos, door, range) =>
    pos && Math.abs(pos.x - door.x) < 2.5 && Math.abs(pos.z - door.z) < range;
  return {
    requestShopDoor(open) { shopRequested = !!open; },
    update(now, player) {
      for (const name of ["studio", "shop"]) {
        const door = FRONT_DOORS[name];
        if (nearby(player, door, 5.45) || (name === "shop" && shopRequested)) {
          holdUntil[name] = now + 650;
        }
      }
      return { studio: now < holdUntil.studio, shop: now < holdUntil.shop };
    }
  };
}

const CARRY_INTERACTIONS = {
  toKiln: { kinds: ["kiln"], label: "把陶放进窑里烧" },
  firing: { kinds: ["kiln"], label: "窑炉 · 正在烧" },
  toPickup: { kinds: ["kiln"], label: "取出烧好的陶" },
  toShelf: { kinds: ["shelf", "counter", "npc_customer"], label: "把陶摆上展示架" }
};

// Keyboard, controller prompts and pointer picking must agree on which side of the facade is active.
export function isExploreItemAccessible(item, player) {
  if (item.obj?.visible === false) return false;
  if (item.kind === "courtyardDoor") return true;
  return (player.z > 15) === (item.yardOnly || item.z > 15);
}

export function getExploreInteraction(interactives, player, carryState) {
  const carryInteraction = CARRY_INTERACTIONS[carryState];
  let target = null;
  let bestDistance = Infinity;
  for (const item of interactives) {
    if (!isExploreItemAccessible(item, player)) continue;
    const distance = Math.hypot(player.x - item.x, player.z - item.z);
    if (distance >= item.radius) continue;
    if (carryInteraction && carryInteraction.kinds.includes(item.kind)) {
      if (item.kind === "counter" || item.kind === "npc_customer") {
        if (item.canDeliverCarry !== false) return { target: item, label: item.carryLabel || "🎁 前台交付成品" };
        if (item.kind === "npc_customer") continue;
        // A non-matching piece can still be carried to the desk to check the brief.
      } else {
        return { target: item, label: carryInteraction.label };
      }
    }
    if (distance < bestDistance) {
      target = item;
      bestDistance = distance;
    }
  }
  if (!target) return null;
  const entering = target.kind === "courtyardDoor" && player.z > 15;
  return { target, label: entering ? target.returnLabel : target.label };
}

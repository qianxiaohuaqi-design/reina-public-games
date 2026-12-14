/* Persist the glaze the pot actually fired with. In v2 slots the single shared
   custom glaze is the best available colour for earlier custom pieces. */
function readFinish(raw) {
  const rgb = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffff;
  if (!raw || !rgb(raw.fired) || !rgb(raw.wet)) return null;
  return {
    name: String(raw.name || "自定义釉").slice(0, 24),
    wet: raw.wet, fired: raw.fired,
    rough: Number.isFinite(raw.rough) ? Math.max(0.1, Math.min(1, raw.rough)) : 0.32
  };
}

export function describeArtwork(piece) {
  return {
    id: piece.id, createdAt: piece.createdAt, name: piece.name,
    glaze: piece.glaze, glazeName: piece.finish.name, glazeHex: piece.glazeHex,
    kind: piece.kind, top: piece.top, belly: piece.belly,
    onShelf: !!piece.onShelf, dedication: piece.dedication || ""
  };
}

export function readArtwork(source, catalog) {
  const finish = readFinish(source?.finish) || readFinish(catalog[source?.glaze]);
  if (!finish || !Array.isArray(source.profile) || !source.profile.length) return null;
  // Older releases used the creation timestamp for a piece's id.
  const date = Number(source.createdAt || source.id);
  const createdAt = date > 1000000000000 && date <= 8640000000000000 ? date : null;
  return {
    id: source.id, createdAt, name: String(source.name || "无题").slice(0, 24),
    dedication: String(source.dedication || "").slice(0, 100),
    glaze: source.glaze, finish, glazeHex: "#" + finish.fired.toString(16).padStart(6, "0"),
    kind: source.kind, profile: source.profile.slice(),
    heightFactor: source.heightFactor, openDepth: source.openDepth, stability: source.stability,
    top: source.top, belly: source.belly, baseCoat: source.baseCoat || null,
    decorLayers: structuredClone(source.decorLayers || []),
    paintStrokes: structuredClone(source.paintStrokes || []),
    onShelf: !!source.onShelf, collected: !!source.collected, mesh: null
  };
}

export function writeArtwork(piece, isCurrent = false) {
  const { mesh, ...saved } = readArtwork(piece, {});
  return { ...saved, isCurrent };
}

export function restoreArtworkSet(save, catalog, maxShelf) {
  const available = { ...catalog, custom: save.customGlaze };
  const collection = [];
  let currentPiece = null;
  let placed = 0;
  for (const raw of save.pieces || []) {
    const piece = readArtwork(raw, available);
    if (!piece) continue;
    if (piece.onShelf) piece.onShelf = ++placed <= maxShelf;
    // The old save could contain uncollected pieces, e.g. the one on the tray.
    // A save loads at the wheel, so these need a home in the collection.
    piece.collected = true;
    collection.push(piece);
    if (raw.isCurrent) currentPiece = piece;
  }
  return { collection, currentPiece };
}

export function chooseShelfSlot(shelf, limit, replaceId) {
  if (shelf.length < limit) return { ok: true, replace: null };
  const replace = shelf.find((piece) => String(piece.id) === String(replaceId));
  return replace ? { ok: true, replace } : { ok: false };
}

// The six-second kiln is a time lapse. Never indicate "ready" at peak heat.
export function kilnProgress(fraction) {
  const t = Math.min(1, Math.max(0, fraction));
  const heat = Math.min(1, t / 0.66, (1 - t) / 0.22);
  const eased = heat * heat * (3 - 2 * heat);
  const ambient = t >= 0.78 ? 40 : 25;
  return {
    stage: t < 0.66 ? "升温" : t < 0.78 ? "熔釉" : "冷却",
    temperature: Math.round(ambient + eased * (1280 - ambient)),
    glow: Math.max(0, (eased - 0.16) / 0.84)
  };
}

export function pieceSurfaceV(vertex, pointsPerSector, rings) {
  return Math.max(0, Math.min(1, (vertex % pointsPerSector - 1) / (rings - 1)));
}

export function firedProfile(profile, height, opening = 1, subdivisions = 1) {
  const outer = [];
  const inside = [];
  const segments = profile.length - 1;
  const floor = height - (0.1 + height * 0.62 * opening);
  const thickness = 0.15;
  const sample = i => profile[Math.max(0, Math.min(segments, i))];
  for (let n = 0; n <= segments * subdivisions; n++) {
    const i = Math.floor(n / subdivisions), t = n / subdivisions - i;
    const a = sample(i - 1), b = sample(i), c = sample(i + 1), d = sample(i + 2);
    // Interpolate only between the actual handmade samples. At a sharp waist
    // the curve must stay within its adjacent radii.
    const r = b + 0.5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (-a + 3*b - 3*c + d)));
    outer.push({ x: Math.max(Math.min(b, c), Math.min(Math.max(b, c), r)), y: height * n / (segments * subdivisions) });
  }
  // Turn over a rounded lip and follow the original silhouette back down.
  // The inside shares each outer ring's height, even on a very narrow neck.
  for (let i = 1; i < 6; i++) {
    const angle = i * Math.PI / 6;
    inside.push({
      x: outer.at(-1).x - thickness * (1 - Math.cos(angle)) / 2,
      y: height + thickness * Math.sin(angle) / 2
    });
  }
  for (let i = outer.length - 1; i >= 0; i--) {
    const p = outer[i];
    if (p.y >= floor) inside.push({ x: Math.max(0.02, p.x - thickness), y: p.y });
    else {
      const prev = outer[i + 1];
      if (prev.y > floor) {
        const r = p.x + (prev.x - p.x) * (floor - p.y) / (prev.y - p.y);
        inside.push({ x: Math.max(0.02, r - thickness), y: floor });
      }
      break;
    }
  }
  inside.push({ x: 0, y: floor });
  return { outer, inside };
}

export function shouldReturnToWheel({ currentPiece, delivered, phase, carrying, viewing }) {
  return !!currentPiece && currentPiece.id === delivered?.id && phase === "fired" && !carrying && !viewing;
}

export function selectDisplayedArt({ activeAccount, account, started, saved, includeSaved, collection, catalog = {}, limit = 6 }) {
  if (account !== activeAccount) return [];
  if (started || !includeSaved || !saved) return collection;
  return restoreArtworkSet(saved, catalog, limit).collection;
}

export function persistSlots(storage, key, slots, index, next) {
  const snapshot = slots.slice();
  snapshot[index] = next;
  try {
    storage.setItem(key, JSON.stringify(snapshot));
    slots[index] = next;
    return true;
  } catch {
    return false;
  }
}

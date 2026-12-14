import { scopedStorageKey } from "./local-save.js";

// This journal owns only the garden. Fired pieces stay in the workshop collection.
export function createGardenJournal({ storage, accountId, now = Date.now }) {
  let key = scopedStorageKey("xiaotaowu_garden_v1", accountId);
  let data = load();
  function load() {
    let saved;
    try { saved = JSON.parse(storage.getItem(key)); } catch { /* private browsing */ }
    return {
      night: saved?.night === true,
      wheel: [1, 2, 3, 4].includes(saved?.wheel) ? saved.wheel : 0,
      dryAt: Math.min(now() + 12000, Number(saved?.dryAt) || 0),
      planter: [1, 2, 3].includes(saved?.planter) ? saved.planter : 0,
      growth: [1, 2, 3].includes(saved?.growth) ? saved.growth : 0,
      variety: [1, 2].includes(saved?.variety) ? saved.variety : 0,
      waterAt: Math.min(now() + 8000, Number(saved?.waterAt) || 0),
      pieceId: validId(saved?.pieceId) ? saved.pieceId : null,
    };
  }
  function validId(id) {
    return (typeof id === "string" && id.length > 0 && id.length < 160) || Number.isSafeInteger(id);
  }
  function save() {
    try { storage.setItem(key, JSON.stringify(data)); } catch { /* keep session state */ }
  }
  return {
    switchAccount(nextId) {
      const target = scopedStorageKey("xiaotaowu_garden_v1", nextId);
      if (target === key) return false;
      key = target;
      data = load();
      return true;
    },
    water() {
      if (now() < data.waterAt) return "rest";
      data.waterAt = now() + 8000;
      if (data.growth === 3) {
        data.growth = 0;
        data.variety = (data.variety + 1) % 3;
      }
      data.growth++;
      save();
      return ["", "sprout", "bud", "bloom"][data.growth];
    },
    throwClay() {
      if (data.wheel === 4) return "occupied";
      if (data.wheel < 3) data.wheel++;
      save();
      return ["", "center", "raise", "shape"][data.wheel];
    },
    dry() {
      if (data.wheel < 3) return "empty";
      if (data.wheel === 3) {
        data.wheel = 4;
        data.dryAt = now() + 12000;
        save();
        return "drying";
      }
      if (now() < data.dryAt) return "wait";
      data.wheel = 0;
      data.planter = data.planter % 3 + 1;
      save();
      return "planter";
    },
    setNight(night) {
      data.night = !!night;
      save();
    },
    read: () => ({ ...data }),
    exhibit(id, pieces) {
      if (id !== null && (!validId(id) || !pieces.some(p => p.id === id))) return false;
      data.pieceId = id;
      save();
      return true;
    },
    matchExhibit(pieces) {
      if (data.pieceId === null) return null;
      const match = pieces.find(p => p.id === data.pieceId);
      if (match) return match;
      data.pieceId = null;
      save();
      return null;
    },
  };
}

// Solo progress belongs to this browser. Keep it separate from existing saves.
export function scopedStorageKey(baseKey, profile = "local") {
  return "ceramics.solo." + profile + "." + baseKey;
}

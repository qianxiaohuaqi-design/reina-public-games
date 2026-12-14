export function resolveGameUrls() {
  const local = typeof location !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const base = local ? "" : "https://reina.wiki";
  return {
    ceramics: "/ceramics/",
    draw: "/draw/",
    hana: base + "/lab-apps/hana-ikebana/index.html",
    tidal: base + "/lab-apps/tidal-range/index.html",
  };
}


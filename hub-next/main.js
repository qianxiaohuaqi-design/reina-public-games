import { resolveGameUrls } from "./hub-store.js?v=deck13b";
import { flagshipSfx } from "./console-sfx.js?v=deck14a";
import { FlagshipOLEDDisplay, GAMES } from "./screen-os.js?v=deck14a";

function resolveInitialGameId() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = (params.get("game") || "").trim().toLowerCase();
    if (GAMES.some((g) => g.id === fromQuery)) return fromQuery;
    const hashMatch = /^#(?:game[=/]|menu\/)?([a-z0-9_-]+)$/i.exec(window.location.hash || "");
    const fromHash = (hashMatch?.[1] || "").trim().toLowerCase();
    if (GAMES.some((g) => g.id === fromHash)) return fromHash;
  } catch {
    // ignore malformed URL
  }
  return "draw";
}

const INITIAL_GAME_ID = resolveInitialGameId();
if (document.body) {
  document.body.setAttribute("data-accent", INITIAL_GAME_ID);
}

const BACKDROP_SPEC_MAP = {
  ceramics: { angle: -24, label: "CART 01 // 3D STUDIO" },
  draw: { angle: -8, label: "CART 02 // LIVE ROOMS" },
  hana: { angle: 8, label: "CART 03 // 3D IKEBANA" },
  empty: { angle: 0, label: "NO CARTRIDGE" },
  tidal: { angle: 24, label: "CART 04 // 3D FPS" },
};

function syncBackdropReticle(gameId) {
  const cfg = BACKDROP_SPEC_MAP[gameId] || BACKDROP_SPEC_MAP.draw;
  const dial = document.getElementById("bgDialSvg");
  if (dial) dial.style.setProperty("--dial-angle", `${cfg.angle}deg`);
  const spec = document.getElementById("marginCartSpec");
  if (spec) spec.textContent = cfg.label;
}

const $ = (id) => document.getElementById(id);

const urls = resolveGameUrls();

let oled = null;
let console3d = null;
let drawerOpen = false;
let drawerCursor = Math.max(0, GAMES.findIndex((g) => g.id === INITIAL_GAME_ID));
let toastTimer = null;
let launching = false;

function showToast(msg) {
  const el = $("hubToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

async function loadThree() {
  if (window.THREE) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./assets/three.min.js?v=deck13b";
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  if (!window.THREE) throw new Error("Three.js unavailable");
}

// The plain image mode shares the same keyboard controls and destinations.
function createImageDeck(gameId, index = 0) {
  document.body.classList.add("no-webgl");
  $("consoleCanvas").hidden = true;
  $("fallback").hidden = false;
  $("shellSwatches")?.querySelectorAll("button").forEach(btn => btn.disabled = true);
  if ($("orbitReset")) $("orbitReset").disabled = true;
  oled = null;
  return {
    insertedGameId: gameId, slideIndex: index, asleep: false,
    insertCartridge(id) {
      if (this.insertedGameId !== id) {
        this.insertedGameId = id;
        this.slideIndex = 0;
        flagshipSfx.playCartridgeInsert();
      }
    },
    ejectCurrentCartridge() {
      this.insertedGameId = null;
      this.slideIndex = 0;
      flagshipSfx.playCartridgeEject();
    },
    setSleepState(value) { this.asleep = value; },
    stepSlide(delta) {
      const count = GAMES.find(g => g.id === this.insertedGameId)?.slides.length;
      if (count) this.slideIndex = (this.slideIndex + delta + count) % count;
    }
  };
}

function syncControls() {
  if (!console3d) return;
  const game = GAMES.find(g => g.id === console3d.insertedGameId);
  const asleep = Boolean(console3d.asleep);
  const index = oled?.slideIndex ?? console3d.slideIndex ?? 0;
  const count = game?.slides.length || 0;
  const format = n => String(n).padStart(2, "0");
  const label = asleep ? "唤醒掌机" : game ? "进入游戏" : "未插卡";
  document.body.dataset.accent = game?.id || "empty";
  document.body.dataset.sleep = String(asleep);
  syncBackdropReticle(document.body.dataset.accent);
  syncDrawerCards();
  const activeCard = document.querySelector(".cart-ui-card.is-loaded .cart-ui-meta span");
  const info = $("mobileGame");
  info.querySelector("strong").textContent = game?.title || "未插卡";
  info.querySelector("span").textContent = asleep ? "休眠中" : activeCard?.textContent || "打开卡带菜单选择游戏";
  const launch = $("launchGame");
  if (launch) {
    launch.disabled = !game && !asleep;
    const span = launch.querySelector("span");
    if (span && span.textContent !== label) span.textContent = label;
    launch.setAttribute("aria-label", !asleep && game ? label + " · " + game.title : label);
  }
  $("soundToggle")?.setAttribute("aria-pressed", String(flagshipSfx.isEnabled()));
  $("sleep")?.setAttribute("aria-pressed", String(asleep));
  if ($("shotCount")) $("shotCount").textContent =
    format(count ? index + 1 : 0) + " / " + format(count);
  for (const id of ["prevShot", "nextShot"]) {
    if ($(id)) $(id).disabled = count < 2 || asleep;
  }
  $("zoomShot").disabled = !game || asleep;
  const fallback = $("fallback");
  if (fallback && !fallback.hidden) {
    fallback.disabled = !game && !asleep;
    const img = $("fallbackImage");
    fallback.setAttribute("aria-label", launch?.getAttribute("aria-label") || label);
    img.hidden = !game || asleep;
    if (!img.hidden) {
      const src = game.slides[index] || game.slides[0];
      if (img.getAttribute("src") !== src) img.src = src;
      img.alt = game.title + " 实机预览";
    }
    if ($("fallbackLabel")) {
      $("fallbackLabel").hidden = !img.hidden;
      $("fallbackLabel").textContent = label;
    }
  }
}

function syncDrawerCards() {
  const loadedId = console3d?.insertedGameId || null;
  document.querySelectorAll("#cartCards .cart-ui-card").forEach((card, idx) => {
    const id = card.getAttribute("data-game");
    card.classList.toggle("is-loaded", id === loadedId);
    card.setAttribute("aria-pressed", String(id === loadedId));
    card.classList.toggle("is-selected", drawerOpen && idx === drawerCursor);
  });
  const labelEl = $("drawerTriggerLabel");
  if (labelEl) {
    const activeGame = GAMES.find((g) => g.id === loadedId);
    labelEl.textContent = " · " + (activeGame?.title || "未插卡");
  }
}

function syncFinishSwatches(activeId) {
  document.querySelectorAll("#shellSwatches .swatch-dot").forEach((btn) => {
    const on = btn.getAttribute("data-finish") === activeId;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
}

function focusCursor() {
  const card = $("cartCards")?.querySelector(".is-selected");
  card?.focus({ preventScroll: true });
  card?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
}

function setDrawerOpen(next, { silent = false } = {}) {
  if (drawerOpen === Boolean(next)) return;
  drawerOpen = Boolean(next);
  const trigger = $("btnDrawerTrigger");
  const drawer = $("cartDrawer");
  if (!drawerOpen && drawer.contains(document.activeElement)) {
    trigger.focus({ preventScroll: true });
  }
  drawer.inert = !drawerOpen;
  $("drawerDismiss").hidden = !drawerOpen;
  $("cartDrawerZone").classList.toggle("is-open", drawerOpen);
  trigger.setAttribute("aria-expanded", String(drawerOpen));
  if (drawerOpen) {
    const idx = GAMES.findIndex(g => g.id === console3d?.insertedGameId);
    if (idx >= 0) drawerCursor = idx;
  }
  syncDrawerCards();
  if (drawerOpen) focusCursor();
  console3d?.setDrawerFocus?.(drawerOpen);
  if (!silent) flagshipSfx.playDrawer(drawerOpen);
}

function selectAndLoadCartridge(gameId, direction = 0) {
  const idx = GAMES.findIndex(g => g.id === gameId);
  if (idx < 0 || !console3d || launching) return;
  setDrawerOpen(false, { silent: true });
  drawerCursor = idx;
  if (console3d.asleep) console3d.setSleepState(false);
  console3d.insertCartridge(gameId, direction);
  syncControls();
}

function cycleCartridge(delta) {
  const idx = GAMES.findIndex(g => g.id === console3d.insertedGameId);
  const base = idx < 0 ? drawerCursor : idx;
  selectAndLoadCartridge(GAMES[(base + delta + GAMES.length) % GAMES.length].id, delta);
}

function launchActiveGame() {
  if (!console3d || launching) return;
  if (console3d.asleep) {
    console3d.setSleepState(false);
    flagshipSfx.playPower(true);
    return;
  }
  if (drawerOpen) {
    const target = GAMES[drawerCursor]?.id;
    if (target) selectAndLoadCartridge(target);
    return;
  }
  const id = console3d.insertedGameId;
  if (!id) {
    console3d.triggerShakeError?.();
    flagshipSfx.playErrorBuzz();
    $("btnDrawerTrigger").focus({preventScroll:true});
    return;
  }
  const targetUrl = urls[id];
  if (!targetUrl) {
    flagshipSfx.playErrorBuzz();
    showToast("该卡带入口暂不可用");
    return;
  }
  const activeGame = GAMES.find((g) => g.id === id);
  launching = true;
  oled?.triggerLaunchFlash();
  flagshipSfx.playLaunchChord();
  showToast(`正在启动「${activeGame ? activeGame.title : id}」…`);
  setTimeout(() => {
    window.location.href = targetUrl;
    launching = false;
  }, 260);
}

function showPreview() {
  const game = GAMES.find(g => g.id === console3d.insertedGameId);
  if (!game || console3d.asleep) return;
  if (drawerOpen) setDrawerOpen(false, { silent: true });
  const index = (oled || console3d).slideIndex;
  $("viewerImage").src = game.slides[index];
  $("viewerImage").alt = game.title + " 实机图 " + (index + 1);
  $("viewerTitle").textContent = game.title;
  $("viewerPosition").textContent = (index + 1) + " / " + game.slides.length;
  if (!$("viewer").open) $("viewer").showModal();
}

function previewStep(delta) {
  (oled || console3d).stepSlide(delta);
  syncControls();
  showPreview();
}

function handleHardwareAction(meta) {
  if (!console3d || launching || $("viewer").open) return;
  const type = meta.type;
  if (type === "volume") {
    const enabled = flagshipSfx.toggle();
    oled?.showVolumeOSD(enabled);
  } else if (type === "power" || console3d.asleep) {
    const nextSleep = !console3d.asleep;
    setDrawerOpen(false, { silent: true });
    console3d.setSleepState(nextSleep);
    flagshipSfx.playPower(!nextSleep);
    showToast(nextSleep ? "掌机休眠中，按任意实体键唤醒" : "掌机已唤醒");
  } else if (type === "shoulder_l" || type === "shoulder_r") {
    flagshipSfx.playShoulderClick();
    cycleCartridge(type === "shoulder_l" ? -1 : 1);
  } else if (type === "dpad") {
    flagshipSfx.playDpadTick();
    const delta = ["left", "up"].includes(meta.dir) ? -1 : 1;
    if (drawerOpen) {
      drawerCursor = (drawerCursor + delta + GAMES.length) % GAMES.length;
      syncDrawerCards();
      focusCursor();
    } else if (meta.dir === "up" || meta.dir === "down") {
      cycleCartridge(delta);
    } else {
      (oled || console3d).stepSlide(delta);
    }
  } else if (type === "stick_l" || type === "stick_r") {
    const delta = type === "stick_l" ? -1 : 1;
    flagshipSfx.playDpadTick();
    console3d.nudgeStickVisual?.(delta === -1 ? "left" : "right", delta * 0.32, 0.1);
    console3d.targetYaw = Math.max(-0.6, Math.min(0.6, console3d.targetYaw + delta * 0.18));
  } else if (type === "btn_a" || type === "screen") {
    flagshipSfx.playButtonPress();
    launchActiveGame();
  } else if (type === "btn_b" || type === "cart_eject_tap") {
    flagshipSfx.playButtonPress();
    if (drawerOpen) setDrawerOpen(false);
    else if (console3d.insertedGameId) console3d.ejectCurrentCartridge();
    else $("btnDrawerTrigger").focus({preventScroll:true});
  } else if (type === "btn_x") {
    flagshipSfx.playButtonPress();
    setDrawerOpen(!drawerOpen);
  } else if (type === "btn_y") {
    flagshipSfx.playButtonPress();
    showPreview();
  } else if (type === "btn_home") {
    flagshipSfx.playButtonPress();
    console3d.resetOrbit?.();
  }
  syncControls();
}

async function fetchLiveRoomsBadge() {
  const isLocalStatic =
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost") &&
    !window.location.search.includes("liveApi=1");
  if (isLocalStatic) return;
  try {
    const response = await fetch("/draw/api/room/preview");
    if (!response.ok) return;
    const preview = (await response.json()).data;
    if (Number.isInteger(preview?.count)) oled?.setLiveRoomCount(preview.count);
  } catch {
    // 离线静默忽略
  }
}

const hardware = {
  up: ["dpad_up", "dpad", "up"], down: ["dpad_down", "dpad", "down"],
  left: ["dpad_left", "dpad", "left"], right: ["dpad_right", "dpad", "right"],
  l: ["btn_l", "shoulder_l"], r: ["btn_r", "shoulder_r"],
  a: ["btn_a"], b: ["btn_b"], x: ["btn_x"], y: ["btn_y"],
  h: ["btn_home"], m: ["btn_vol", "volume"], p: ["btn_pwr", "power"]
};

function press(key) {
  const [visual, type = visual, dir] = hardware[key];
  console3d?.pressButtonVisual?.(visual);
  handleHardwareAction({ type, dir });
}

function onKeyDown(e) {
  if ($("viewer").open) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      previewStep(e.key === "ArrowRight" ? 1 : -1);
    } else if (["b","y"].includes(e.key.toLowerCase()) && !e.repeat) {
      e.preventDefault();
      $("viewer").close();
    }
    return;
  }
  if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
      e.target.closest("input, textarea, select, [contenteditable=true]")) return;
  const k = e.key.toLowerCase();
  // Let browsers activate the currently focused control (also works for switch input).
  if ((k === "enter" || k === " ") && e.target.closest("button, a[href]")) {
    if (e.repeat) e.preventDefault();
    return;
  }
  if (/^[1-4]$/.test(k)) {
    e.preventDefault();
    if (e.repeat) return;
    selectAndLoadCartridge(GAMES[Number(k) - 1].id);
    $("launchGame")?.focus({ preventScroll: true });
    return;
  }
  const aliases = {
    arrowup: "up", arrowdown: "down", arrowleft: "left", arrowright: "right",
    enter: "a", " ": "a", backspace: "b", escape: "b",
    "[": "l", "]": "r", home: "h"
  };
  const key = aliases[k] || k;
  if (!Object.prototype.hasOwnProperty.call(hardware, key)) return;
  e.preventDefault();
  if (!e.repeat || k.startsWith("arrow")) press(key);
}

function bindDomEvents() {
  for (const [id, key] of Object.entries({
    prevShot: "left", nextShot: "right", zoomShot: "y",
    soundToggle: "m", orbitReset: "h", sleep: "p", launchGame: "a", fallback: "a"
  })) {
    $(id)?.addEventListener("click", () => press(key));
  }
  $("cartDrawer").inert = true;
  $("viewerPrev").onclick = () => previewStep(-1);
  $("viewerNext").onclick = () => previewStep(1);
  $("viewerClose").onclick = () => $("viewer").close();
  let swipe = null;
  const image = $("viewerImage");
  image.addEventListener("pointerdown", e => {
    if (e.isPrimary && e.button === 0) {
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
      image.setPointerCapture(e.pointerId);
    } else swipe = null;
  });
  image.addEventListener("pointercancel", () => { swipe = null; });
  image.addEventListener("pointerup", e => {
    if (swipe?.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > Math.max(38, Math.abs(dy)*1.5)) previewStep(dx < 0 ? 1 : -1);
  });
  $("viewer").addEventListener("click", e => {
    if (e.target === $("viewer")) $("viewer").close();
  });
  document.addEventListener("keydown", onKeyDown);
  const zone = $("cartDrawerZone");
  $("btnDrawerTrigger").addEventListener("click", () => setDrawerOpen(!drawerOpen));
  $("btnDrawerClose")?.addEventListener("click", () => setDrawerOpen(false));
  const dismissDrawer = e => {
    if (drawerOpen && !zone.contains(e.target)) setDrawerOpen(false);
  };
  document.addEventListener("pointerdown", dismissDrawer);
  document.addEventListener("focusin", dismissDrawer);

  $("shellSwatches")?.addEventListener("click", (e) => {
    const dot = e.target.closest(".swatch-dot[data-finish]");
    if (!dot) return;
    const finishId = dot.dataset.finish;
    flagshipSfx.playButtonPress();
    const cfg = console3d?.applyShellFinish?.(finishId);
    syncFinishSwatches(finishId);
    if (cfg) {
      console3d.pulseRailLeds?.();
      if (cfg.label) oled?.showBannerOSD("FINISH // " + cfg.label);
      if (cfg.cnLabel) showToast("机身配色 · " + cfg.cnLabel);
    }
  });

  $("cartCards")?.addEventListener("click", (e) => {
    const card = e.target.closest(".cart-ui-card[data-game]");
    if (!card) return;
    flagshipSfx.playButtonPress();
    selectAndLoadCartridge(card.dataset.game);
    if (e.detail === 0) $("launchGame")?.focus({ preventScroll: true });
  });
  const trackCard = e => {
    const card = e.target.closest(".cart-ui-card[data-game]");
    if (!drawerOpen || !card) return;
    const idx = GAMES.findIndex(g => g.id === card.dataset.game);
    if (idx < 0 || idx === drawerCursor) return;
    drawerCursor = idx;
    syncDrawerCards();
    if (e.type === "pointermove") {
      card.focus({ preventScroll: true });
      flagshipSfx.playHoverCard();
    }
  };
  $("cartCards")?.addEventListener("pointermove", trackCard);
  $("cartCards")?.addEventListener("focusin", trackCard);

}

async function bootstrap() {
  const canvas = $("consoleCanvas");
  const hoverTag = $("hoverTag");
  try {
    await loadThree();
    const { FlagshipConsole3D } = await import("./console-3d.js?v=deck14a");
    oled = new FlagshipOLEDDisplay(INITIAL_GAME_ID);
    oled.setSfxEnabled(flagshipSfx.isEnabled());
    console3d = new FlagshipConsole3D(canvas, oled, {
      initialGameId: INITIAL_GAME_ID,
      onHoverChange: (label, x, y) => {
        if (!hoverTag) return;
        if (label) {
          hoverTag.textContent = label;
          hoverTag.style.left = x + "px";
          hoverTag.style.top = y + "px";
        }
        hoverTag.classList.toggle("is-show", Boolean(label));
      },
      onHardwareAction: handleHardwareAction,
      onCartridgeEjectStart: () => flagshipSfx.playCartridgeEject(),
      onCartridgeSlide: () => flagshipSfx.playCartridgeSlide(),
      onCartridgeInserted: (gameId) => {
        if (console3d?.insertedGameId !== gameId) return;
        flagshipSfx.playCartridgeInsert();
        syncControls();
      },
      onCartridgeEjected: syncControls
    });
    canvas.addEventListener("webglcontextlost", () => {
      hoverTag?.classList.remove("is-show");
      console3d = createImageDeck(console3d.insertedGameId, oled?.slideIndex);
      syncControls();
      showToast("已切换至图片预览");
    }, { once: true });
  } catch (error) {
    console.warn("掌机进入图片预览模式", error?.message);
    console3d = createImageDeck(INITIAL_GAME_ID);
  }
  bindDomEvents();
  syncControls();
  syncFinishSwatches(console3d.shellFinish || "titanium-carbon");
  $("stageLoading")?.classList.add("is-hidden");

  fetchLiveRoomsBadge();
}

bootstrap();


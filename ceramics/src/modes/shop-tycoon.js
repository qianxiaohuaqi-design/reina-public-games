import { scopedStorageKey } from "../core/local-save.js";
import { icon } from "../ui/atelier-icons.js";
import { portrait } from "../ui/regular-portraits.js";
import { escapeText as escHtml, guideLine, orderView, suggestedGlazes } from "./order-desk.js";
import { ROOM_BOUNDS } from "../core/cottage-layout.js";
import { canShowLetter, deliveryAvailability } from "./pottery-shop-feedback.js";
import { createNpcVisitorManager } from "../core/npc-visitor-manager.js";
import {
  renderOrderReferenceSvg
} from "./order-reference-svg.js";
import {
  SHOP_CATALOG,
  SHOP_LEVELS,
  STORY_CHAPTERS,
  STORY_NPCS,
} from "./story-catalog.js";
import {
  abandonActiveOrder,
  acceptOrder,
  assignPedestalPiece,
  assignRoom3CabinetPiece,
  inspectDelivery,
  computeCurrentChapter,
  computeShopLevel,
  createInitialTycoonState,
  deliverOrderPiece,
  getUnreadLetterCount,
  isUnlockableItemOwned,
  markLetterRead,
  normalizeTycoonState,
  purchaseShopItem,
  showcaseSource
} from "./tycoon-engine.js";

const LS_KEY = "xiaotaowu_tycoon_v1";
const OFFER_HISTORY_KEY = "xiaotaowu_tycoon_offer_history_v1";
const SHOW_EXTRA_NPC_3D_MODELS = false;

function renderStars(n, max = 5) {
  const filled = Math.max(0, Math.min(max, Number(n) || 0));
  return "★".repeat(filled) + "☆".repeat(max - filled);
}

export function initShopTycoon({ engine } = {}) {
  if (!engine || typeof document === "undefined") return null;

  let state = loadLocalState();
  let activeTab = "orders"; // orders | letters | shop | guests
  let drawerOpen = false;
  let opener = null;
  let syncStatus = "本地存档";
  let npcManager = null;

  function loadLocalState() {
    try {
      const scoped = localStorage.getItem(scopedStorageKey(LS_KEY));
      if (scoped) return normalizeTycoonState(JSON.parse(scoped));
    } catch {
      // ignore corrupted local storage
    }
    return createInitialTycoonState(1);
  }

  function saveLocalState() {
    try {
      localStorage.setItem(scopedStorageKey(LS_KEY), JSON.stringify(state));
      syncStatus = "本地存档";
    } catch {
      syncStatus = "仅本次有效，存储空间不足";
    }
  }

  // ===== 创建 DOM：迷你委托条 + 右侧抽屉 + 结算模态框 =====
  const leftHudHost = document.getElementById("leftHudStack") || document.body;
  const miniHud = document.createElement("button");
  miniHud.type = "button";
  miniHud.id = "tycoonMiniHud";
  miniHud.className = "tycoon-mini-hud hidden";
  miniHud.title = "打开我的委托";
  leftHudHost.appendChild(miniHud);

  // 点击参考图放大灯箱
  const refLightbox = document.createElement("div");
  refLightbox.id = "tycoonRefLightbox";
  refLightbox.className = "tycoon-result-modal";
  refLightbox.setAttribute("role","dialog");
  refLightbox.setAttribute("aria-label","委托参考图");
  refLightbox.setAttribute("aria-modal","true");
  refLightbox.innerHTML = `<div class="tycoon-result-box" id="tycoonRefLightboxBox" style="max-width:380px"></div>`;
  refLightbox.addEventListener("click", (e) => {
    if (e.target === refLightbox) closeReference();
  });
  document.body.appendChild(refLightbox);

  // 只提示一次，保留工作台焦点和陶坯操作，不阻挡自由创作。
  function loadPromptedOrders() {
    try {
      const ids = JSON.parse(localStorage.getItem(scopedStorageKey(OFFER_HISTORY_KEY)) || "[]");
      return new Set(Array.isArray(ids) ? ids : []);
    } catch {
      return new Set();
    }
  }
  let promptedOrderIds = loadPromptedOrders();
  const letter = document.createElement("div");
  letter.id = "tycoonOfferLetter";
  letter.className = "kiln-letter";
  letter.hidden = true;
  letter.innerHTML = `
    <button type="button" class="kiln-read">
      <svg width="30" height="25" viewBox="0 0 32 26" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <rect x="1.5" y="3" width="29" height="20" rx="3" fill="#ffedc7"/>
        <path d="m2 5 14 10L30 5M2 21l10-9m18 9-10-9"/>
        <circle cx="16" cy="14" r="3.5" fill="#bc5532"/>
      </svg>
      <span><b></b><small></small></span>
    </button>
    <button type="button" class="kiln-dismiss" aria-label="收起委托信">×</button>
  `;
  leftHudHost.appendChild(letter);
  let letterTimer;
  function closeOffer() {
    clearTimeout(letterTimer);
    letter.hidden = true;
  }
  function scheduleClose() {
    clearTimeout(letterTimer);
    letterTimer = setTimeout(() => {
      if (!letter.contains(document.activeElement) && !letter.matches(":hover")) closeOffer();
    }, 9500);
  }
  letter.addEventListener("focusout", scheduleClose);
  letter.addEventListener("mouseleave", scheduleClose);
  letter.querySelector(".kiln-dismiss").onclick = closeOffer;
  letter.querySelector(".kiln-read").onclick = () => setDrawerOpen(true, "orders");
  function maybeShowOneTimeOrderOffer() {
    const canCraft = !drawerOpen && !document.body.matches(".at-title, .exploring")
      && !document.querySelector("#resultCard.show, #showcaseCard.show, #tycoonResultModal.show, #piecePortrait[open]");
    if (!canCraft || state.activeOrder || !state.waitingOrder) {
      closeOffer();
      return;
    }
    if (!canShowLetter({ ...state, canCraft, shown: promptedOrderIds })) return;
    const order = state.waitingOrder;
    const npc = STORY_NPCS[order.npcId];
    letter.querySelector("b").textContent = (npc?.name || "客人") + "的委托";
    letter.querySelector("small").textContent = order.title || "打开信笺看看";
    letter.hidden = false;
    promptedOrderIds.add(String(order.id));
    try {
      const key = scopedStorageKey(OFFER_HISTORY_KEY);
      localStorage.setItem(key, JSON.stringify([...new Set([...loadPromptedOrders(), ...promptedOrderIds])]));
    } catch {
      // Keep in-memory suppression if the browser cannot write to storage.
    }
    scheduleClose();
  }

  function openRefLightbox(order) {
    const svg = renderOrderReferenceSvg({...order,id:"large_" + order.id});
    if (!svg) return;
    const box = document.getElementById("tycoonRefLightboxBox");
    if (!box) return;
    const npc = STORY_NPCS[order.npcId] || { name: "客人" };
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <b>${escHtml(npc.name)}的委托参考图</b>
        <button type="button" class="tycoon-close" id="tycoonRefLbClose" aria-label="关闭参考图">✕</button>
      </div>
      <div class="tycoon-ref-wrap">${svg}</div>
      <p style="margin:10px 0 0;font-size:12px;color:#6e5b47;text-align:center">可边拉坯上釉边对照器型、釉色与纹样草图创作</p>
    `;
    refLightbox.classList.add("show");
    const cb = document.getElementById("tycoonRefLbClose");
    cb.onclick = closeReference;
    cb.focus();
  }

  function closeReference() {
    refLightbox.classList.remove("show");
    document.getElementById("tycoonDrawerRefCard")?.focus({preventScroll:true});
  }

  const backdrop = document.createElement("div");
  backdrop.id = "tycoonBackdrop";
  backdrop.className = "tycoon-backdrop";
  document.body.appendChild(backdrop);

  const drawer = document.createElement("aside");
  drawer.id = "tycoonDrawer";
  drawer.className = "tycoon-drawer";
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", "小陶屋经营面板");
  drawer.innerHTML = `
    <div class="tycoon-head">
      <div class="tycoon-head-row">
        <h2>${icon("book")}经营簿</h2><span class="tycoon-sync-tag" id="tycoonSyncTag"></span>
        <button type="button" class="tycoon-close" id="tycoonCloseBtn" aria-label="关闭经营面板">✕</button>
      </div>
      <div class="tycoon-stats-bar" id="tycoonStatsBar"></div>
    </div>
    <div class="tycoon-tabs" role="tablist">
      <button type="button" class="tycoon-tab on" role="tab" aria-selected="true" data-ttab="orders">${icon("pen")}委托</button>
      <button type="button" class="tycoon-tab" role="tab" aria-selected="false" data-ttab="letters">${icon("mail")}来信<span class="tycoon-tab-dot" id="tycoonLetterDot" style="display:none"></span></button>
      <button type="button" class="tycoon-tab" role="tab" aria-selected="false" data-ttab="shop">${icon("home")}升级</button>
      <button type="button" class="tycoon-tab" role="tab" aria-selected="false" data-ttab="guests">${icon("shelf")}图鉴</button>
    </div>
    <div class="tycoon-body" id="tycoonBody"></div>
    <footer id="commissionBar" hidden></footer>
  `;
  document.body.appendChild(drawer);

  const resultModal = document.createElement("div");
  resultModal.id = "tycoonResultModal";
  resultModal.className = "tycoon-result-modal";
  resultModal.setAttribute("role", "dialog");
  resultModal.setAttribute("aria-modal", "true");
  resultModal.setAttribute("aria-label", "委托回执");
  resultModal.innerHTML = `<div class="tycoon-result-box" id="tycoonResultBox"></div>`;
  document.body.appendChild(resultModal);

  function setDrawerOpen(open, tab = null) {
    if (open && !drawerOpen) opener = document.activeElement;
    drawerOpen = !!open;
    if (tab) activeTab = tab;
    drawer.inert = !drawerOpen;
    drawer.classList.toggle("open", drawerOpen);
    backdrop.classList.toggle("open", drawerOpen);
    if (drawerOpen) {
      render();
      drawer.querySelector(".tycoon-body").scrollTop = 0;
      drawer.querySelector(".tycoon-tab.on")?.focus({preventScroll:true});
    } else {
      opener?.focus({preventScroll:true});
      opener = null;
    }
  }

  document.addEventListener("keydown", event => {
    const overlay = [refLightbox, resultModal].find(el=>el.classList.contains("show"));
    if (event.key==="Escape" && (overlay || drawerOpen)) {
      event.preventDefault();
      event.stopPropagation();
      if (overlay===refLightbox) closeReference();
      else if (overlay) overlay.querySelector("#tycoonCloseResultBtn")?.click();
      else setDrawerOpen(false);
    } else if (event.key==="Tab" && overlay) {
      event.stopPropagation();
      const actions = Array.from(overlay.querySelectorAll("button"));
      if (actions.length && (actions.length===1 || document.activeElement===actions[event.shiftKey?0:actions.length-1])) {
        event.preventDefault();
        actions[event.shiftKey?actions.length-1:0].focus();
      }
    }
  }, true);

  // ===== 同步 3D 场景、解锁门控与 3D 访客 =====
  function syncUnlockableButtons() {
    document.querySelectorAll("[data-unlock-glaze]").forEach((btn) => {
      const id = btn.getAttribute("data-unlock-glaze");
      const unlocked = isUnlockableItemOwned(state, "glaze", id);
      btn.classList.toggle("is-locked", !unlocked);
      btn.title = unlocked ? (btn.textContent || id) : `${btn.textContent || id}（前往「📖 经营 → 升级」解锁）`;
    });
    document.querySelectorAll("[data-unlock-stamp]").forEach((btn) => {
      const id = btn.getAttribute("data-unlock-stamp");
      const unlocked = isUnlockableItemOwned(state, "stamp", id);
      btn.classList.toggle("is-locked", !unlocked);
    });
  }

  function syncPedestalsAndGallery() {
    const arch = window.__cottageArch;
    if (!arch) return;
    const collection = engine.getCollection?.() || [];
    const galleryOpen = state.unlockedItems.includes("room3_gallery");
    if (galleryOpen && arch.level < 3 && typeof arch.unlockRoom3Gallery === "function") {
      arch.unlockRoom3Gallery();
    }
    if (typeof arch.setPedestalPiece === "function" && typeof engine.createShowcasePotMesh === "function") {
      state.pedestalPieces.forEach((pieceData, idx) => {
        arch.setPedestalPiece(idx, showcaseSource(pieceData, collection), engine.createShowcasePotMesh);
      });
    }
    if (typeof arch.setRoom3CabinetPiece === "function") {
      state.room3CabinetPieces.forEach((pieceData, idx) => {
        arch.setRoom3CabinetPiece(idx, galleryOpen ? showcaseSource(pieceData, collection) : null, engine.createShowcasePotMesh);
      });
    }
  }

  function syncCounterAndVisitors(instantSpawn = false) {
    const currentOrder = state.activeOrder || state.waitingOrder;
    const npcDef = currentOrder ? STORY_NPCS[currentOrder.npcId] : null;
    const carry = typeof engine.getCarryInfo === "function" ? engine.getCarryInfo() : { carrying: false };
    const canDeliverNow = deliveryAvailability(state.activeOrder, carry, carry.currentPiece).takeFromTray
      && inspectDelivery(state,carry.currentPiece).allowed;

    // 同步前台互动的 carryLabel / canDeliverCarry
    const ctx = typeof engine.getThreeContext === "function" ? engine.getThreeContext() : null;
    const interactives = ctx?.archAnchors?.interactives;
    if (Array.isArray(interactives)) {
      const counterIt = interactives.find((it) => it && it.kind === "counter");
      if (counterIt) {
        counterIt.canDeliverCarry = canDeliverNow;
        counterIt.label = "前台 · 查看委托";
        counterIt.carryLabel = npcDef ? `🎁 把成品交付给${npcDef.name}` : "🎁 前台交付成品";
      }
    }

    // 同步 3D 主客与可选第二位赏瓷常客
    if (npcManager && currentOrder && npcDef) {
      let badgeText = `${npcDef.avatar} ${npcDef.name} · 新委托`;
      if (state.activeOrder) {
        badgeText = canDeliverNow
          ? `🎁 ${npcDef.name} · 按 E 交付`
          : `⏳ ${npcDef.name} · 等候成品`;
      }
      npcManager.spawnVisitor("primary", currentOrder.npcId, {
        instant: instantSpawn,
        target: ROOM_BOUNDS.counter.npcSpot,
        badgeText,
        canDeliverCarry: canDeliverNow,
        carryLabel: `🎁 把成品交付给${npcDef.name}`
      });

      // 当店铺已交付 ≥ 1 单时，额外邀请一位已解锁的其他常客在茶歇角/展台赏瓷
      const curChapter = computeCurrentChapter(state.completedMainlineIds).chapter;
      const browserCandidate = Object.values(STORY_NPCS).find(
        (n) => n.id !== currentOrder.npcId && n.unlockChapter <= curChapter
      );
      if (state.deliveriesCount >= 1 && browserCandidate) {
        npcManager.spawnVisitor("browser", browserCandidate.id, {
          instant: true,
          target: ROOM_BOUNDS.teaCorner.npcWaitSpot,
          badgeText: `${browserCandidate.avatar} ${browserCandidate.name} · 赏瓷中`,
          canDeliverCarry: false
        });
      }
    }

    // 同步出窑结算卡的「快捷交单」按钮
    const quickBtn = document.getElementById("quickDeliverBtn");
    if (quickBtn) {
      const hasPiece = deliveryAvailability(state.activeOrder, carry, engine.getCurrentPiece?.()).allowed;
      if (state.activeOrder && hasPiece && npcDef && inspectDelivery(state,engine.getCurrentPiece()).allowed) {
        quickBtn.style.display = "";
        quickBtn.textContent = `交付给${npcDef.name}（${state.activeOrder.requirements.shapeLabel}）`;
      } else {
        quickBtn.style.display = "none";
      }
    }
  }

  function syncWorldAndUnlocks(instantSpawn = false) {
    syncUnlockableButtons();
    const target = state.activeOrder?.requirements?.targetShape;
    const picks = new Set(target ? suggestedGlazes(state,engine.getGlazeCatalog?.() || {})
      .filter(g=>!g.locked).map(g=>g.id) : []);
    engine.setOrderTarget?.(target || null);
    for (const btn of document.querySelectorAll("[data-preset], [data-gbase], .sw[data-glaze]")) {
      const preferred = btn.dataset.preset ? btn.dataset.preset === target : picks.has(btn.dataset.gbase || btn.dataset.glaze);
      btn.classList.toggle("order-choice",preferred);
      if (preferred) btn.setAttribute("aria-description","当前委托偏好");
      else btn.removeAttribute("aria-description");
    }
    const delivered = new Set(state.deliveredPieceIds);
    for(const badge of document.querySelectorAll("[data-piece-delivered]")) {
      badge.hidden = !delivered.has(badge.dataset.pieceDelivered);
    }
    syncPedestalsAndGallery();
    syncCounterAndVisitors(instantSpawn);
  }

  // ===== 交单执行（支持前台按 E 抱陶交付 + 委托面板/结算卡一键快捷交付） =====
  function handleDeliverPiece(pieceToDeliver, fromCarry = false) {
    if (!state.activeOrder || !pieceToDeliver) return;
    if (!engine.getCollection?.().includes(pieceToDeliver)) return;

    const availability = deliveryAvailability(state.activeOrder, engine.getCarryInfo?.(), pieceToDeliver);
    if (!availability.allowed || (fromCarry && !availability.takeFromTray)) return;

    const glazeCatalog = typeof engine.getGlazeCatalog === "function" ? engine.getGlazeCatalog() : {};
    const outcome = deliverOrderPiece(state, pieceToDeliver, glazeCatalog);
    if (!outcome.ok) { setDrawerOpen(true,"orders"); return; }
    if (availability.takeFromTray && !engine.consumeCarryForDelivery?.()) return;

    if (drawerOpen) setDrawerOpen(false);
    state = outcome.state;
    saveLocalState();

    const r = outcome.result;
    engine.playShopChime?.();
    const npcDef = STORY_NPCS[r.order.npcId] || { name: "客人", avatar: "🏺" };

    // Clear only the just-delivered work, never another piece on the wheel.
    engine.finishDeliveredPiece?.(pieceToDeliver);

    // 播放顾客离店演出，离店后再迎来下一位客人
    if (npcManager) {
      npcManager.sendVisitorOut("primary", () => {
        syncCounterAndVisitors(false);
      });
    }

    showDeliveryResultModal(r, npcDef);
    syncWorldAndUnlocks(false);
    render();
  }

  function resultTip(result) {
    const req = result.order.requirements;
    if (req.requireDecor && !result.hasDecor) return "下次可以画一笔或盖一枚印章，给这位客人添点纹样。";
    if (result.stability < result.minStability) return "这次稳定度 " + result.stability + "。想拿 S，可以试着把稳定度保持在 " + result.minStability + " 以上。";
    if (result.grade !== "S" && result.breakdown.glaze<90) return "下次上釉时，可以试试带星标的釉色。";
    return "作品已收入收藏。离开前记得存档，下次还能拍照、展出。";
  }

  function showDeliveryResultModal(res, npcDef) {
    const box = document.getElementById("tycoonResultBox");
    if (!box) return;
    const b = res.breakdown;
    const bonuses = [];
    if (res.leveledUp) bonuses.push(`${icon("star")} 店铺声望晋升为 <b>Lv.${res.leveledUp.level} · ${escHtml(res.leveledUp.title)}</b>！`);
    if (res.chapterAdvanced) bonuses.push(`${icon("book")} 主线推进至 <b>${escHtml(res.chapterAdvanced.title)}</b>！`);
    if (res.newLetter) bonuses.push(`${icon("mail")} ${escHtml(npcDef.name)}的来信《${escHtml(res.newLetter.title)}》`);

    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
        <div class="tycoon-grade-badge grade-${escHtml(res.grade)}">${escHtml(res.grade)}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:16px;font-weight:900">交付完成 · ${escHtml(res.pieceName)}</div>
          <div style="font-size:12.5px;color:#786450;margin-top:2px">总评 <b>${res.totalScore} 分</b> · ${escHtml(npcDef.name)}</div>
        </div>
        ${portrait(npcDef)}
      </div>
      <div class="tycoon-quote">「${escHtml(res.reaction)}」</div>
      <div class="order-coach">${resultTip(res)}</div>
      <div class="tycoon-bars">
        <div class="tycoon-bar-item">器型契合 <b>${b.shape}</b><div class="tycoon-bar-track"><div class="tycoon-bar-fill" style="width:${b.shape}%"></div></div></div>
        <div class="tycoon-bar-item">釉色风韵 <b>${b.glaze}</b><div class="tycoon-bar-track"><div class="tycoon-bar-fill" style="width:${b.glaze}%"></div></div></div>
        <div class="tycoon-bar-item">纹样装饰 <b>${b.decor}</b><div class="tycoon-bar-track"><div class="tycoon-bar-fill" style="width:${b.decor}%"></div></div></div>
        <div class="tycoon-bar-item">手艺稳定 <b>${b.craft}</b><div class="tycoon-bar-track"><div class="tycoon-bar-fill" style="width:${b.craft}%"></div></div></div>
      </div>
      <div class="tycoon-stats-bar" style="margin:10px 0">
        <span class="tycoon-stat-chip">${icon("medal")} 陶币 <b>+${res.coinsEarned}</b></span>
        <span class="tycoon-stat-chip">${icon("star")} 声望 <b>+${res.repEarned}</b></span>
        ${res.affinityGain ? `<span class="tycoon-stat-chip">${icon("heart")} 好感 <b>+${res.affinityGain}</b></span>` : ""}
      </div>
      ${bonuses.length ? `<div class="tycoon-chapter-bar" style="margin-bottom:12px">${bonuses.join("<br/>")}</div>` : ""}
      <div class="tycoon-btn-row">
        ${res.newLetter ? `<button type="button" class="tycoon-btn" id="tycoonOpenLetterBtn">去读来信</button>` : ""}
        <button type="button" class="tycoon-btn primary" id="tycoonCloseResultBtn">收好回执</button>
      </div>
    `;
    resultModal.classList.add("show");
    const closeBtn = document.getElementById("tycoonCloseResultBtn");
    closeBtn?.focus({ preventScroll:true });
    if (closeBtn) closeBtn.onclick = () => resultModal.classList.remove("show");
    const openLetterBtn = document.getElementById("tycoonOpenLetterBtn");
    if (openLetterBtn) {
      openLetterBtn.onclick = () => {
        resultModal.classList.remove("show");
        setDrawerOpen(true, "letters");
      };
    }
  }

  // ===== 渲染 UI =====
  function renderTopBadgeAndMiniHud() {
    const unread = getUnreadLetterCount(state);
    const badge = document.getElementById("tycoonBadge");
    if (badge) {
      if (unread > 0) {
        badge.style.display = "";
        badge.textContent = String(unread);
      } else if (!state.activeOrder && state.waitingOrder) {
        badge.style.display = "";
        badge.textContent = "!";
      } else {
        badge.style.display = "none";
      }
    }
    const letterDot = document.getElementById("tycoonLetterDot");
    if (letterDot) letterDot.style.display = unread > 0 ? "inline-block" : "none";

    refreshGuide();
    maybeShowOneTimeOrderOffer();
  }

  function refreshGuide(snapshot) {
    const order = state.activeOrder;
    if (!order || document.body.matches(".at-title,.exploring")) {
      miniHud.classList.add("hidden");
      return;
    }
    const current = snapshot || engine.getStateSnapshot();
    const {kind,glaze,glazeName} = current.piece;
    const req = order.requirements;
    const line = guideLine(order,kind,current.phase,
      glaze ? {name:glazeName,preferred:req.preferredGlazes?.includes(glaze)} : null);
    const label = (STORY_NPCS[order.npcId]?.name || "委托") + " · " + req.shapeLabel;
    const signature = label + line;
    if (miniHud.dataset.line !== signature) {
      miniHud.dataset.line = signature;
      miniHud.innerHTML = `${icon(["bowl","cup","vase"].includes(req.targetShape) ? req.targetShape : "pot")}
        <span><b>${escHtml(label)}</b><small>${escHtml(line)}</small></span>`;
    }
    miniHud.classList.toggle("hidden", current.phase==="fired" || current.firing>=0);
    miniHud.classList.toggle("matches", kind===req.shapeLabel);
  }

  function renderStatsHeader() {
    const level = computeShopLevel(state.reputation);
    document.getElementById("tycoonSyncTag").textContent = syncStatus;
    document.getElementById("tycoonStatsBar").innerHTML = `
      <span>${icon("medal")} ${state.coins} 陶币</span>
      <span>${icon("star")} ${state.reputation} 声望</span>
      <span>Lv.${level.level} · ${escHtml(level.title)}</span>`;
  }

  function renderLettersTab() {
    if (!state.letters.length) {
      return `<div class="tycoon-card" style="text-align:center;color:#7b6854;padding:28px 16px">还没有收到顾客来信。<br/>完成第一位常客的定制委托后，他们会把器物融入生活的故事寄回小陶屋 💌</div>`;
    }
    return state.letters.map((l) => {
      const npc = STORY_NPCS[l.npcId] || { avatar: "💌", name: "常客" };
      return `
        <div class="tycoon-letter ${l.read ? "" : "unread"}" data-letter-id="${escHtml(l.id)}">
          <h4>${icon("mail")} ${escHtml(l.title)} ${l.read ? "" : `<span class="tycoon-mini-pill waiting" style="margin-left:6px">未读</span>`}</h4>
          <p>${escHtml(l.body)}</p>
          <div class="tycoon-letter-sign">—— ${escHtml(l.signOff || npc.name)}</div>
        </div>
      `;
    }).join("");
  }

  function renderShopTab() {
    const lv = computeShopLevel(state.reputation);
    const pieces = typeof engine.getCollection === "function" ? engine.getCollection() : [];
    const hasRoom3 = state.unlockedItems.includes("room3_gallery");

    const catalogHtml = SHOP_CATALOG.map((item) => {
      const owned = state.unlockedItems.includes(item.id);
      const levelOk = lv.level >= item.minLevel;
      const canBuy = !owned && levelOk && state.coins >= item.price;
      const iconStyle = item.swatch ? `background:${escHtml(item.swatch)}` : `background:#f2e5cd`;
      return `
        <div class="tycoon-shop-item">
          <div class="tycoon-shop-icon" style="${iconStyle}">${item.swatch ? "" : escHtml(item.icon || "✨")}</div>
          <div class="tycoon-shop-meta">
            <h4>${escHtml(item.name)}</h4>
            <p>${escHtml(item.desc)}</p>
          </div>
          <button type="button" class="tycoon-btn ${owned ? "" : "primary"}" style="flex:none;min-width:86px;padding:7px 10px;font-size:12px"
            data-buy-item="${escHtml(item.id)}" ${owned || !canBuy ? "disabled" : ""}>
            ${owned ? "✓ 已解锁" : (!levelOk ? `需 Lv.${item.minLevel}` : `🪙 ${item.price}`)}
          </button>
        </div>
      `;
    }).join("");

    const pedestalHtml = [0, 1, 2].map((idx) => {
      const unlocked = idx < lv.pedestalSlotsUnlocked;
      const cur = state.pedestalPieces[idx];
      const opts = [`<option value="">镇馆示范瓷（默认）</option>`]
        .concat(pieces.map((p) => `<option value="${escHtml(p.id)}" ${cur && String(cur.id) === String(p.id) ? "selected" : ""}>${escHtml(p.name)}</option>`))
        .join("");
      return `
        <div class="tycoon-piece-row">
          <span><b>东墙展位 ${idx + 1}</b> ${unlocked ? "" : "<small>(Lv.2 开放)</small>"}</span>
          <select data-pedestal-slot="${idx}" ${unlocked ? "" : "disabled"} style="max-width:190px;padding:4px 8px;border-radius:8px;border:1px solid #cbb99e;background:#fffdf8;font:inherit;font-size:12px">${opts}</select>
        </div>
      `;
    }).join("");

    const r3Html = hasRoom3 ? `
      <div class="tycoon-card">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:6px">🍵 三期「雅藏阁」典藏展柜策展</div>
        <div class="tycoon-piece-list">
          ${[0, 1, 2, 3].map((idx) => {
            const cur = state.room3CabinetPieces[idx];
            const opts = [`<option value="">雅藏特选瓷（默认）</option>`]
              .concat(pieces.map((p) => `<option value="${escHtml(p.id)}" ${cur && String(cur.id) === String(p.id) ? "selected" : ""}>${escHtml(p.name)}</option>`))
              .join("");
            return `
              <div class="tycoon-piece-row">
                <span><b>雅藏展柜 ${idx + 1}</b></span>
                <select data-r3-slot="${idx}" style="max-width:190px;padding:4px 8px;border-radius:8px;border:1px solid #cbb99e;background:#fffdf8;font:inherit;font-size:12px">${opts}</select>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    ` : "";

    return `
      <div class="tycoon-card">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:8px">🏺 大师釉色 · 典藏印章 · 空间扩建</div>
        <div class="tycoon-shop-grid">${catalogHtml}</div>
      </div>
      <div class="tycoon-card">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:6px">✨ 二期展厅精品展台策展（3D 实时展示）</div>
        <div style="font-size:12px;color:#73604c;margin-bottom:8px">把你烧成的满意作品摆上二期展厅 3 尊博物馆展台，逛小屋时就能亲眼欣赏！</div>
        <div class="tycoon-piece-list">${pedestalHtml}</div>
      </div>
      ${r3Html}
    `;
  }

  function renderGuestsTab() {
    const curChapter = computeCurrentChapter(state.completedMainlineIds).chapter;
    return Object.values(STORY_NPCS).map((npc) => {
      const unlocked = npc.unlockChapter <= curChapter || (state.npcAffinity[npc.id] || 0) > 0;
      return `
        <div class="tycoon-card" style="${unlocked ? "" : "opacity:.62"}">
          <div class="tycoon-card-head" style="margin-bottom:6px">
            <div class="tycoon-npc-ava">${unlocked ? portrait(npc) : icon("help")}</div>
            <div>
              <div class="tycoon-npc-name">${unlocked ? escHtml(npc.name) : "未结识的旅人"}</div>
              <div class="tycoon-npc-role">${unlocked ? escHtml(npc.role) : `推进至第 ${npc.unlockChapter} 章解锁`} · 好感 ${renderStars(state.npcAffinity[npc.id] || 0)}</div>
            </div>
          </div>
          <div style="font-size:12.5px;color:#5a4938;line-height:1.55">${unlocked ? escHtml(npc.bio) : "多完成街坊定制单提升店铺声望，就会迎来新的客人推门造访。"}</div>
        </div>
      `;
    }).join("");
  }

  function render() {
    renderTopBadgeAndMiniHud();
    if (!drawerOpen) return;

    renderStatsHeader();
    drawer.querySelectorAll(".tycoon-tab").forEach((btn) => {
      const isActive = btn.getAttribute("data-ttab") === activeTab;
      btn.classList.toggle("on", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    const body = document.getElementById("tycoonBody");
    if (!body) return;
    const footer = document.getElementById("commissionBar");
    footer.hidden = activeTab !== "orders";
    body.dataset.page = activeTab;
    if (activeTab === "orders") {
      const content = orderView(state,engine.getCollection?.() || [],engine.getCarryInfo?.(),engine.getGlazeCatalog?.() || {});
      body.innerHTML = content.body;
      footer.innerHTML = content.footer;
    }
    else if (activeTab === "letters") body.innerHTML = renderLettersTab();
    else if (activeTab === "shop") body.innerHTML = renderShopTab();
    else body.innerHTML = renderGuestsTab();

    bindBodyEvents(drawer);
  }

  function bindBodyEvents(body) {
    const drawerRef = body.querySelector("#tycoonDrawerRefCard");
    if (drawerRef) {
      drawerRef.onclick = () => {
        const ord = state.activeOrder || state.waitingOrder;
        if (ord) openRefLightbox(ord);
      };
    }

    const acceptBtn = body.querySelector("#tycoonAcceptBtn");
    if (acceptBtn) {
      acceptBtn.onclick = () => {
        state = acceptOrder(state);
        saveLocalState();
        syncWorldAndUnlocks(true);
        setDrawerOpen(false);
        const carry = engine.getCarryInfo?.();
        if (!carry?.carrying && !carry?.animating && !["toPickup","firing"].includes(carry?.carryState)) engine.exitExplore?.();
        render();
      };
    }

    const viewPieces = body.querySelector("#tycoonViewPieces");
    if (viewPieces) {
      viewPieces.onclick = () => {
        body.querySelector("#orderCandidates")?.scrollIntoView({block:"start"});
        body.querySelector("[data-deliver-piece]")?.focus({preventScroll:true});
      };
    }

    const goWheelBtn = body.querySelector("#tycoonGoWheelBtn");
    if (goWheelBtn) {
      goWheelBtn.onclick = () => {
        setDrawerOpen(false);
        const carry = engine.getCarryInfo?.();
        if (!carry?.carrying && !carry?.animating && !["toPickup","firing"].includes(carry?.carryState)) engine.exitExplore?.();
      };
    }

    const abandonBtn = body.querySelector("#tycoonAbandonBtn");
    if (abandonBtn) {
      abandonBtn.onclick = () => {
        state = abandonActiveOrder(state);
        saveLocalState();
        syncWorldAndUnlocks(true);
        render();
      };
    }

    body.querySelectorAll("[data-deliver-piece]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.getAttribute("data-deliver-piece");
        const pieces = typeof engine.getCollection === "function" ? engine.getCollection() : [];
        const target = pieces.find((p) => String(p.id) === String(pid));
        if (target) {
          handleDeliverPiece(target, false);
        }
      };
    });

    body.querySelectorAll("[data-letter-id]").forEach((card) => {
      card.onclick = () => {
        const lid = card.getAttribute("data-letter-id");
        state = markLetterRead(state, lid);
        saveLocalState();
        render();
      };
    });

    body.querySelectorAll("[data-buy-item]").forEach((btn) => {
      btn.onclick = () => {
        const itemId = btn.getAttribute("data-buy-item");
        const res = purchaseShopItem(state, itemId);
        if (!res.ok) return;
        state = res.state;
        saveLocalState();
        syncWorldAndUnlocks(true);
        if (typeof engine.playShopChime === "function") engine.playShopChime();
        render();
      };
    });

    body.querySelectorAll("[data-pedestal-slot]").forEach((sel) => {
      sel.onchange = () => {
        const idx = Number(sel.getAttribute("data-pedestal-slot"));
        const pid = sel.value;
        const pieces = typeof engine.getCollection === "function" ? engine.getCollection() : [];
        const piece = pid ? pieces.find((p) => String(p.id) === String(pid)) : null;
        const res = assignPedestalPiece(state, idx, piece);
        if (res.ok) {
          state = res.state;
          saveLocalState();
          if (window.__cottageArch && typeof window.__cottageArch.setPedestalPiece === "function") {
            window.__cottageArch.setPedestalPiece(idx, piece, engine.createShowcasePotMesh);
          }
        }
      };
    });

    body.querySelectorAll("[data-r3-slot]").forEach((sel) => {
      sel.onchange = () => {
        const idx = Number(sel.getAttribute("data-r3-slot"));
        const pid = sel.value;
        const pieces = typeof engine.getCollection === "function" ? engine.getCollection() : [];
        const piece = pid ? pieces.find((p) => String(p.id) === String(pid)) : null;
        const res = assignRoom3CabinetPiece(state, idx, piece);
        if (res.ok) {
          state = res.state;
          saveLocalState();
          if (window.__cottageArch && typeof window.__cottageArch.setRoom3CabinetPiece === "function") {
            window.__cottageArch.setRoom3CabinetPiece(idx, piece, engine.createShowcasePotMesh);
          }
        }
      };
    });
  }

  // ===== 绑定全局按钮、前台交互、3D 访客与烧成监听 =====
  const topBtn = document.getElementById("shopTycoonBtn");
  if (topBtn) topBtn.addEventListener("click", () => setDrawerOpen(!drawerOpen));
  miniHud.addEventListener("click", () => setDrawerOpen(true, "orders"));
  backdrop.addEventListener("click", () => setDrawerOpen(false));
  const closeBtn = document.getElementById("tycoonCloseBtn");
  if (closeBtn) closeBtn.addEventListener("click", () => setDrawerOpen(false));
  drawer.querySelectorAll(".tycoon-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-ttab") || "orders";
      render();
      drawer.querySelector(".tycoon-body").scrollTop = 0;
    });
  });

  const quickDeliverBtn = document.getElementById("quickDeliverBtn");
  if (quickDeliverBtn) {
    quickDeliverBtn.addEventListener("click", () => {
      const piece = typeof engine.getCurrentPiece === "function" ? engine.getCurrentPiece() : null;
      if (piece && state.activeOrder) handleDeliverPiece(piece, false);
    });
  }

  // 釉色/印章解锁门控注册到核心引擎
  if (typeof engine.setShopUnlockChecker === "function") {
    engine.setShopUnlockChecker((kind, id) => isUnlockableItemOwned(state, kind, id));
  }

  // 出窑完成后刷新快捷交付按钮与 3D 访客状态
  if (typeof engine.onFiredPiece === "function") {
    engine.onFiredPiece(() => {
      syncCounterAndVisitors(true);
      renderTopBadgeAndMiniHud();
    });
  }

  // 出窑、端稳和上架是三个时刻。端稳后才允许 E 键与经营簿交付。
  engine.onEvent?.((kind,detail) => {
    if (kind === "craftGuide") { refreshGuide(detail); return; }
    if (kind !== "carry" && kind !== "collection") return;
    if (kind === "collection") syncPedestalsAndGallery();
    syncCounterAndVisitors(true);
    if (drawerOpen) render();
    else refreshGuide();
  });

  // 挂载二期前台互动钩子：抱着成品按 E 直接交付，空手按 E 打开经营簿
  if (window.__cottageArch && typeof window.__cottageArch.setCounterInteractHandler === "function") {
    window.__cottageArch.setCounterInteractHandler(() => {
      const carry = typeof engine.getCarryInfo === "function" ? engine.getCarryInfo() : null;
      if (state.activeOrder && carry?.carryState === "toShelf" && carry.currentPiece && inspectDelivery(state,carry.currentPiece).allowed) {
        handleDeliverPiece(carry.currentPiece, true);
        return true;
      }
      setDrawerOpen(true, "orders");
      return true;
    });
  }

  npcManager = SHOW_EXTRA_NPC_3D_MODELS
    ? createNpcVisitorManager({
      engine,
      onInteractNpc(_npcId, slotKey) {
        const carry = typeof engine.getCarryInfo === "function" ? engine.getCarryInfo() : null;
        if (slotKey === "primary" && state.activeOrder && carry && carry.carryState === "toShelf" && carry.currentPiece) {
          handleDeliverPiece(carry.currentPiece, true);
          return;
        }
        setDrawerOpen(true, slotKey === "primary" ? "orders" : "guests");
      }
    })
    : null;

  // 监听标题页与探索态切换，让迷你委托条与参考图小窗自动显示/隐藏
  const titleScreen = document.getElementById("titleScreen");
  if (typeof MutationObserver !== "undefined") {
    const mo = new MutationObserver(() => renderTopBadgeAndMiniHud());
    if (titleScreen) mo.observe(titleScreen, { attributes: true, attributeFilter: ["class", "style"] });
    mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    mo.observe(resultModal, { attributes: true, attributeFilter: ["class"] });
  }

  syncWorldAndUnlocks(true);
  renderTopBadgeAndMiniHud();

  const api = {
    getState: () => state,
    inspect: piece => inspectDelivery(state,piece,engine.getGlazeCatalog?.()),
    openDrawer: (tab = "orders") => setDrawerOpen(true, tab),
    closeDrawer: () => setDrawerOpen(false),
    deliverPiece: handleDeliverPiece,
    npcManager
  };
  window.__shopTycoon = api;
  return api;
}

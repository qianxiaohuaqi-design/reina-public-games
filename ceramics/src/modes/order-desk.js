import { icon } from "../ui/atelier-icons.js";
import { portrait } from "../ui/regular-portraits.js";
import { STORY_NPCS, STORY_ORDERS } from "./story-catalog.js";
import { computeCurrentChapter, inspectDelivery, isUnlockableItemOwned } from "./tycoon-engine.js";
import { getOrderDispatchMode, renderOrderReferenceSvg } from "./order-reference-svg.js";
import { deliveryAvailability } from "./pottery-shop-feedback.js";

const entities = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
export const escapeText = value => String(value ?? "").replace(/[&<>"']/g, char=>entities[char]);
const e = escapeText;
const vessel = shape => icon(["cup","bowl","vase"].includes(shape) ? shape : "pot");

export function suggestedGlazes(state, catalog) {
  const order = state.activeOrder || state.waitingOrder;
  return (order?.requirements?.preferredGlazes || []).filter(id=>Object.hasOwn(catalog,id)).map(id=>{
    const glaze = catalog[id];
    const colour = glaze.wet ?? glaze.fired;
    return {id, name:glaze.name, colour:/^#[0-9a-f]{6}$/i.test(colour) ? colour : "#c9c3a8",
      locked:!isUnlockableItemOwned(state,"glaze",id)};
  }).sort((a,b)=>Number(a.locked)-Number(b.locked));
}

export function deliveryOptions(state, pieces, carry, catalog) {
  if (!state.activeOrder) return [];
  return pieces.slice().reverse().map(piece=>{
    const quote = inspectDelivery(state,piece,catalog);
    const transport = deliveryAvailability(state.activeOrder,carry,piece);
    const reason = quote.delivered ? "已交付 · 可留影和展出" :
      !transport.allowed ? (carry?.animating ? "请等托盘端稳" : "请先取出成品") :
      !quote.matched ? "需要" + quote.shapeLabel : quote.reason;
    return {...quote, piece, held:transport.takeFromTray, allowed:quote.allowed && transport.allowed, reason};
  }).sort((a,b)=>Number(b.allowed)-Number(a.allowed) || Number(a.delivered)-Number(b.delivered)
      || Number(b.held)-Number(a.held) || (a.allowed ? b.totalScore-a.totalScore : 0));
}

export function guideLine(order, kind, phase, glaze) {
  const req=order.requirements;
  if (kind!==req.shapeLabel) return kind && kind!=="泥团" ? "当前是"+kind+" · 需要"+req.shapeLabel : "从坯体里选"+req.shapeLabel+"或自己捏";
  if (phase==="shape") return "器型相符 · 去装饰";
  if (glaze) return glaze.name+(glaze.preferred ? " · 合心意" : " · 也可以交付");
  return "器型相符 · 选一款釉色";
}

function pieceRow(item) {
  const {piece:p, grade, coinsEarned, repEarned, allowed, reason, pieceShapeLabel} = item;
  const place = item.held ? "手上" : p.onShelf ? "展架" : p.collected ? "收藏" : "本次烧制";
  const size = p.top ? " · 口径 "+e(p.top) : "";
  return `<li class="offer-piece${allowed?" ready":""}"><span>
    <b>${e(p.name || "未命名作品")}</b><small>${place}${size}</small>
    <small>${e(pieceShapeLabel)} · ${allowed ? "预计 "+grade+" 级 · "+coinsEarned+" 陶币 · "+repEarned+" 声望" : e(reason)}</small></span>
    ${allowed?`<button class="tycoon-btn warm" type="button" data-deliver-piece="${e(p.id)}">交付这只</button>`:""}</li>`;
}

function handover(items) {
  const ready=items.filter(p=>p.allowed), rest=items.filter(p=>!p.allowed);
  return `<section class="suitable" id="orderCandidates">
    <h4>可以交付的作品 <span>${ready.length} 件</span></h4>
    ${ready.length ? `<ul>${ready.map(pieceRow).join("")}</ul><small>交付后保留作品，可留影和展出，每件只能交一次。</small>`
      : '<p>还没有合适的成品。烧好取出后，端到前台按 E，或回这里交付。</p>'}
    ${rest.length ? `<details${ready.length?"":" open"}><summary>其他作品 · ${rest.length}</summary><ul>${rest.map(pieceRow).join("")}</ul></details>` : ""}
  </section>`;
}

export function orderView(state, pieces, carry, catalog) {
  const order=state.activeOrder || state.waitingOrder;
  if (!order) return {body:"<p>暂时没有新的委托。</p>",footer:""};
  const working=!!state.activeOrder, req=order.requirements;
  const customer=STORY_NPCS[order.npcId] || {name:"街坊"};
  const chapter=computeCurrentChapter(state.completedMainlineIds);
  const chapterOrders=STORY_ORDERS.filter(o=>o.chapter===chapter.chapter);
  const done=chapterOrders.filter(o=>state.completedMainlineIds.includes(o.id)).length;
  const affinity=state.npcAffinity[order.npcId]||0;
  const glazes=suggestedGlazes(state,catalog);
  const free=glazes.filter(g=>!g.locked);
  const choices=(free.length? free : glazes).map(g=>`<span><i style="background:${g.colour}"></i>${e(g.name)}</span>`).join("");
  const illustration=renderOrderReferenceSvg(order);
  const letter=getOrderDispatchMode(order)==="image" ? order.greeting : [order.greeting,order.requestText].filter(Boolean).join(" ");
  const items=deliveryOptions(state,pieces,carry,catalog);
  const ready=items.some(q=>q.allowed);
  const back=carry?.carryState==="toPickup" ? "继续取件" : carry?.carryState==="firing" ? "等候出窑" :
    carry?.carryState==="toKiln" ? "继续送窑" : carry?.carrying || carry?.animating ? "继续端盘" : "回拉坯台";
  const chapterLine=order.isMainline ? `${e(chapter.title)} <span>${done} / ${chapterOrders.length} 件</span>` : "常客回访";
  const body=`<article class="client-note">
    <div class="chapter-line">${chapterLine}<b>${working?"制作中":"待接单"}</b></div>
    <header class="client-title">
      ${portrait(customer)}
      <div><div class="client-by"><b>${e(customer.name)}</b><span class="client-role">${e(customer.role)}</span>
        <span class="fondness" aria-label="好感 ${affinity} / 5">${[1,2,3,4,5].map(i=>`<svg viewBox="0 0 16 15" width="13" height="13" aria-hidden="true"><path d="M8 14C6 12 1 9 1 5A3.7 3.7 0 0 1 8 3A3.7 3.7 0 0 1 15 5Q15 8 8 14Z" stroke="#ba684a" fill="${i<=affinity?"#d87350":"#fff1d6"}"/></svg>`).join("")}</span></div>
      <h3>${e(order.title)}</h3></div>
    </header>
    <div class="brief${illustration?"":" spoken"}">
      ${illustration ? `<button type="button" id="tycoonDrawerRefCard" aria-label="放大委托参考图">${illustration}<span>${icon("magnify")}放大草图</span></button>`:""}
      <div class="brief-notes">
        <div class="brief-shape">${vessel(req.targetShape)}<div><small>交付器型</small><b>${e(req.shapeLabel)}</b></div></div>
        <div class="glaze-notes"><small>偏爱釉色 · 任选加分</small><div>${choices||e(req.preferredGlazeNames?.join("、"))}</div></div>
        <p><b>${req.requireDecor?"喜欢彩绘":"装饰建议"}</b> · ${e(req.decorHint)}</p>
      </div>
    </div>
    <p class="order-rule">${icon("ribbon")}<span>烧成<b>${e(req.shapeLabel)}</b>就能交付。釉色、装饰和手艺影响评价与报酬。${req.minStability ? "冲 S 级需稳定度达到 "+e(req.minStability)+"。" : ""}</span></p>
    ${working?handover(items):""}
    <details class="customer-letter"${!working?" open":""}>
      <summary>${icon("mail")}${e(customer.name)}的原话</summary><p>${e(letter)}</p>
    </details>
  </article>`;
  const footer=`<div class="commission-pay"><span>基础报酬</span><strong>${order.rewardCoins} 陶币</strong><span>＋${order.rewardRep} 声望</span></div>
    <div class="commission-actions">${working?
      `<button type="button" id="tycoonAbandonBtn">暂放回</button>
       <button type="button" class="tycoon-btn primary" id="${ready?"tycoonViewPieces":"tycoonGoWheelBtn"}">${ready?"查看成品":back}${icon("arrow")}</button>`
      : `<button type="button" class="tycoon-btn primary" id="tycoonAcceptBtn">接下委托${icon("arrow")}</button>`}</div>`;
  return {body,footer};
}

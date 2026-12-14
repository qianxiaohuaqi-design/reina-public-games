import test from "node:test";
import assert from "node:assert/strict";
import { createInitialTycoonState, acceptOrder } from "../src/modes/tycoon-engine.js";
import { STORY_ORDERS } from "../src/modes/story-catalog.js";
import { orderView, deliveryOptions, suggestedGlazes, guideLine } from "../src/modes/order-desk.js";

const blue = {celadon:{name:"青瓷",fired:"#64907a"},ruyao:{name:"汝窑",fired:"#aacccc",unlockable:true}};
const first = createInitialTycoonState();
const working = acceptOrder(first);
const bowl = {id:1,kind:"碗",name:"晚风",glaze:"celadon",stability:82};
test("all story orders show the actual target and a single clear action, with the correct reference mode", () => {
  for(const order of STORY_ORDERS) {
    const page = orderView({...first,waitingOrder:order},[],{},blue);
    assert.ok(page.body.includes(order.requirements.shapeLabel));
    assert.ok(page.footer.includes(String(order.rewardCoins)));
    assert.match(page.footer,/tycoonAcceptBtn/);
    assert.equal(page.body.includes("tycoonDrawerRefCard"),!!order.referenceImage);
    assert.ok(!page.body.includes("undefined"));
  }
  assert.deepEqual(suggestedGlazes(working,blue).map(g=>[g.name,g.locked]),[["青瓷",false],["汝窑",true]]);
});
test("the desk ranks ready originals first and gives the player a reason for other pieces", () => {
  const active = {...working,deliveredPieceIds:["2"]};
  const other = {...bowl,id:5,kind:"花瓶",name:"<b>雪</b>"};
  const used = {...bowl,id:2};
  const tray = {...bowl,id:4};
  const carry={carryState:"toPickup",currentPiece:tray};
  const pieces=[other,used,tray,bowl];
  const list=deliveryOptions(active,pieces,carry,blue);
  assert.deepEqual(list.filter(p=>p.allowed).map(x=>x.piece.id),[1]);
  assert.equal(list[0].piece,bowl);
  assert.ok(list.slice(1).every(x=>x.reason));
  const page=orderView(active,pieces,carry,blue);
  assert.equal((page.body.match(/data-deliver-piece=/g)||[]).length,1);
  assert.ok(page.body.includes("已交付") && page.body.includes("花瓶"));
  assert.ok(page.body.includes("&lt;b&gt;雪") && !page.body.includes("<b>雪"));
  assert.match(page.body,/预计/);
  assert.ok(!page.footer.includes("tycoonAcceptBtn"));
});
test("a kiln-trip and a wrong shape never masquerade as a ready commission",()=>{
  const order=working.activeOrder;
  assert.match(guideLine(order,"花瓶","shape",null),/花瓶/);
  assert.match(guideLine(order,"碗","shape",null),/器型相符/);
  assert.match(guideLine(order,"碗","decorate",blue.celadon),/青瓷/);
  assert.match(guideLine(order,"杯子","decorate",blue.celadon),/杯子/);
});

test("similar pieces show their source and size, with the held piece first",()=>{
  const tray={...bowl,top:"12 cm",stability:41};
  const shelf={...bowl,id:2,onShelf:true};
  const carry={carryState:"toShelf",currentPiece:tray,carrying:true};
  const page=orderView(working,[tray,shelf],carry,blue);
  assert.ok(page.body.indexOf("手上")>=0 && page.body.indexOf("手上")<page.body.indexOf("展架"));
  assert.ok(page.body.includes("12 cm"));
  assert.match(page.footer,/查看成品/);
  const firing=orderView(working,[tray],{...carry,carrying:false,carryState:"toPickup"},blue);
  assert.doesNotMatch(firing.footer,/回拉坯台/);
  assert.match(firing.footer,/继续取件/);
  assert.match(firing.body,/稳定度.*60/);
});

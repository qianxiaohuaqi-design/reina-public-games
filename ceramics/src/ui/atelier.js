import { initGardenGuide } from "./garden-guide.js";
import { icon } from './atelier-icons.js';
import { watchWheel } from './workspace.js';

const byId = id => document.getElementById(id);

export function decorateMenu() {
  for (const el of document.querySelectorAll('[data-mini]')) el.innerHTML=icon(el.dataset.mini);
}

export function initAtelier(engine) {
  watchWheel(engine);
  initGardenGuide(engine);
  const shape=byId('shapePanel');
  const closeShape=()=>{
    if(shape.classList.contains('show')) byId('shapePanelBtn').click();
  };
  shape.querySelector('.panel-close').onclick=closeShape;
  shape.addEventListener('click',event=>{
    if(event.target.closest('[data-preset]') && matchMedia('(max-width:900px),(max-height:495px)').matches)closeShape();
  });
  for(const id of ['metaHomeBtn','settingsBtn','confirmShapeBtn','exploreBtn','shelfBtn','shopTycoonBtn','casualModeBtn']){
    byId(id).addEventListener('click',closeShape,true);
  }
  for(const shortcut of document.querySelectorAll('[data-workshop]')){
    shortcut.onclick=()=>byId(shortcut.dataset.workshop).click();
  }
  function showTime() {
    const night = !!window.__cottageYard?.getState()?.night;
    for (const id of ['porchTime','exTimeBtn']) {
      const el = byId(id);
      el.innerHTML = icon(night?'moon':'sun');
      el.title = night ? '换到白天' : '点亮夜灯';
      el.setAttribute('aria-label',el.title);
    }
  }
  showTime();
  window.addEventListener('cottage:time',showTime);
  for (const id of ['porchTime','exTimeBtn']) {
    byId(id).onclick = () => {
      window.__cottageYard?.toggleTime();
      showTime();
    };
  }
  const sound = byId('soundBtn');
  const syncSound = () => {
    const off = sound.getAttribute('aria-pressed') === 'false';
    byId('porchSound').setAttribute('aria-pressed',String(!off));
    byId('porchSound').title=off?'打开声音':'关闭声音';
    byId('porchSound').setAttribute('aria-label',byId('porchSound').title);
  };
  syncSound();
  new MutationObserver(syncSound).observe(sound,{attributes:true,attributeFilter:['aria-pressed']});
  byId('porchSound').onclick = ()=>sound.click();

  const route = byId('exYardBtn');
  const inYard = ()=>document.body.dataset.exRoom==='yard';
  const showRoute = ()=> {
    route.innerHTML = inYard()? icon('walk')+'回工坊': icon('yard')+'去小院';
    route.title = inYard()?'走回拉坯台旁':'沿石板路走出门';
  };
  new MutationObserver(showRoute).observe(document.body,{attributes:true,attributeFilter:['data-ex-room']});
  showRoute();
  route.onclick = () => {
    const arch = window.__cottageArch;
    if(inYard()) arch.walkToBench();
    else arch.walkToYard();
  };

  for(const id of ['soundBtn','setSoundBtn','wheelBtn','camViewBtn','fsBtn']){
    const target=byId(id);
    const key={soundBtn:'note',setSoundBtn:'note',wheelBtn:'pause',camViewBtn:'camera',fsBtn:'full'}[id];
    const update=()=>{
      if(target.querySelector('svg'))return;
      const label=target.textContent.replace(/^[^\u3400-\u9fff]+/u,'');
      target.innerHTML=icon(id==='wheelBtn'&&label.startsWith('继续')?'reset':key);
      target.append(document.createTextNode(label));
    };
    update();
    new MutationObserver(update).observe(target,{childList:true});
  }
  // Restore focus to the original control when a journal closes; keep unseen
  // translated drawer buttons out of the tab order while the book is closed.
  const journal=byId('tycoonDrawer');
  if (journal) {
    const update=()=>{journal.inert=!journal.classList.contains('open');};
    new MutationObserver(update).observe(journal,{attributes:true,attributeFilter:['class']});
    update();
  }
  for(const pane of document.querySelectorAll('.metaModal')){
    let before;
    new MutationObserver(()=>{
      if(pane.classList.contains('show')){
        before=document.activeElement;
        pane.querySelector('.metaCard').scrollTop=0;
        pane.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
      } else if(!document.querySelector('.metaModal.show,.guidecard.show')){
        before?.focus({preventScroll:true});
      }
    }).observe(pane,{attributes:true,attributeFilter:['class']});
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(byId('drawer').classList.contains('open'))byId('drawerClose').click();
      else if(byId('shapePanel').classList.contains('show'))byId('shapePanelBtn').click();
      return;
    }
    if(e.key!=='Tab')return;
    const pane=document.querySelector('.metaModal.show,.casual-modal.show,.tycoon-drawer.open,.drawer.open');
    if(!pane)return;
    const items=Array.from(pane.querySelectorAll('button,input,textarea,select,a[href],summary')).filter(el=>el.offsetWidth && el.tabIndex>=0 && !el.disabled);
    if(!items.length)return;
    if(!items.includes(document.activeElement)||document.activeElement===items[e.shiftKey?0:items.length-1]){
      e.preventDefault();
      items[e.shiftKey?items.length-1:0].focus();
    }
  });
}

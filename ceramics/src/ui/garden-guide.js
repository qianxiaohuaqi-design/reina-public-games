import { getExploreInteraction } from '../core/cottage-interactions.js';
import { icon } from './atelier-icons.js';

// The two rows follow the garden from west to east, porch then fence.
export const GARDEN_STOPS = [
  ['Postbox','信箱','收委托','mail'],
  ['Garden cat','门口的猫','摸摸猫','paw'],
  ['Courtyard exhibition','今日一器','换展品','shelf'],
  ['Potted flowers','花盆','播种浇水','flower'],
  ['Garden wheel','露天陶台','做花盆','pot'],
  ['Drying rack','晾坯架','晾小花盆','clay'],
  ['Cherry swing','秋千','推一推','swing'],
  ['Garden gate','院门','开合木门','walk'],
  ['Dusk lantern','石灯','换天色','moon'],
  ['Riverside bench','长椅','一起喝茶','bench'],
  ['Afternoon tea','茶桌','倒杯茶','cup'],
  ['Spring fountain','喷泉','开关水流','water']
].map(([key,title,task,art])=>({key,title,task,art}));

export function findGardenStop(item,items,arch) {
  if (!item) return null;
  // Approach from the centre path first. Keep a margin for the final step.
  const angle=item.z>22 ? Math.PI : 0;
  for(const distance of [2.12,1.85,2.45,1.45,2.8,3.3,1.12]){
    if(distance>=item.radius-.14)continue;
    for(let i=0;i<24;i++){
      const a=angle+Math.ceil(i/2)*(i%2?-1:1)*Math.PI/12;
      const x=item.x+Math.sin(a)*distance, z=item.z+Math.cos(a)*distance;
      if(z<16 || !arch.isPointWalkable(x,z,.72))continue;
      if(getExploreInteraction(items,{x,z},'')?.target===item) return {x,z,face:a+Math.PI};
    }
  }
  return null;
}

export function initGardenGuide(engine) {
  const guide=document.createElement('dialog');
  guide.className='friend-card trail-guide';
  guide.id='yardGuide';
  guide.setAttribute('aria-labelledby','trailTitle');
  const rows=[['屋檐下',0],['篱笆边',6]].map(([caption,start])=>{
    const buttons=GARDEN_STOPS.slice(start,start+6).map(({key,title,task,art}) =>
      '<button class="trail-stop" type="button" data-trail="'+key+'">'+icon(art)+'<b>'+title+'</b><span>'+task+'</span></button>'
    ).join('');
    return '<section><h3>'+caption+'</h3><div class="trail-row">'+buttons+'</div></section>';
  }).join('');
  guide.innerHTML='<header>'+icon('map')+'<h2 id="trailTitle">小院导览</h2>'+
    '<button class="panel-close" aria-label="合上导览">'+icon('close')+'</button></header>'+
    rows+'<p role="status"></p><button type="button" class="friend-settings trail-reset">让小陶匠回到工坊</button>';
  document.body.appendChild(guide);
  const info=guide.querySelector('[role=status]');
  document.getElementById('trailBtn').onclick=()=>{
    info.textContent='选一处走过去。靠近后，点互动按钮或按 E。';
    guide.showModal();
    guide.scrollTop=0;
  };
  guide.querySelector('.panel-close').onclick=()=>guide.close();
  guide.querySelector('.trail-reset').onclick=()=>{guide.close();document.getElementById('exResetBtn').click()};
  guide.addEventListener('click',event=>{
    const btn=event.target.closest('[data-trail]');
    if (!btn) return;
    const arch=window.__cottageArch;
    const items=engine.getThreeContext().archAnchors.interactives;
    const item=items.find(it=>it.yardOnly && it.obj?.name===btn.dataset.trail);
    const stop=findGardenStop(item,items,arch);
    if (stop && arch.walkPlayerTo(stop.x,stop.z,stop.face)){
      guide.close();
    } else {
      info.textContent='暂时走不到这里，请稍后再试。';
    }
  });
}

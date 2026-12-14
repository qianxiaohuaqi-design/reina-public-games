import { addGardenFurniture } from "./cottage-garden-furniture.js";

// The workshop owns masterpieces and saves. The garden keeps a reference to one
// work, and owns its own small wheel → drying rack → planter activity.
export function buildYardProps(k, interactions) {
  const { obstacle, action, journal, show, offer } = interactions;
  const { T, parent:g, group, box, ball, hoop, stamp, disc, label, vessel, planter, flowers,
    dark, wood, honey, cream, teal, clay, leaf, timber, paint } = k;
  const garden = addGardenFurniture(k,interactions);
  let engine, displayMesh;
  const includeSaved={includeSaved:true};
  const collection=()=>engine?.getCollectionArtwork?.(includeSaved) ?? [];
  const display=group(g,2.71,0,17.53,"Courtyard exhibition");
  obstacle(2.71,17.53,4.33,1.32,"Outdoor exhibition",display);
  // The display shares the workbench's pale oak, milk glaze and striped linen.
  for(const x of [-1.87,1.87]) for(const z of [-.47,.47]) {
    box(display,0xb98756,x,.75,z,.159,1.5,.159);
    box(display,dark,x,.096,z,.168,.175,.168);
  }
  for(const y of [.31,1.51]) {
    box(display,wood,0,y,0,4.29,.173,1.46);
    box(display,honey,0,y+.097,0,4.35,.065,1.5);
    box(display,0xb8875e,0,y-.103,.623,4.16,.097,.079);
  }
  for(let i=0;i<4;i++) vessel(display,i%3,[cream,0x789da9,0xcf8867,0x89ad9b][i],-1.345+i*.895,.442,0,.697);
  box(display,cream,0,1.644,.009,2.08,.01,1.407,0,0,0,paint,false);
  for(const side of [-1,1]) {
    box(display,teal,.942*side,1.65,.009,.061,.004,1.406,0,0,0,paint,false);
    box(display,teal,.865*side,1.65,.009,.016,.004,1.406,0,0,0,paint,false);
  }
  box(display,0xd8b077,0,1.18,.717,1.8,.581,.094);
  label(display,"今日一器",0,1.18,.769,1.72,.511,"#497e72","#fff4d9");
  const sample=group(display);
  vessel(sample,0,0x77a99a,0,1.65,0,1.86);
  for (const x of [-1.51,1.51]) {
    vessel(display,2,x<0?0xcf9272:0xe3b576,x,1.643,0,1.04);
    flowers(display,x,2.408,0,.97,8,[0xfff3d5,0xf8c7a9,0xefadb0]);
  }
  function refreshDisplay() {
    const entry=journal.matchExhibit(collection());
    if (displayMesh) {
      display.remove(displayMesh);
      const materials = new Set(), geometries = new Set();
      displayMesh.traverse(o=>{
        if(o.geometry) geometries.add(o.geometry);
        for(const mat of [o.material].flat()) if(mat) materials.add(mat);
      });
      for (const m of materials) { m.map?.dispose(); m.dispose(); }
      for (const geo of geometries) geo.dispose();
      displayMesh=null;
    }
    sample.visible=true;
    if (!entry) return;
    const piece=engine.makeDisplayMesh(entry.id,includeSaved);
    if (!piece) return;
    const bounds=new T.Box3().setFromObject(piece);
    const size=bounds.getSize(new T.Vector3());
    const factor=Math.min(1.99/Math.max(.01,size.y),1.91/Math.max(.01,size.x,size.z));
    piece.scale.multiplyScalar(factor);
    bounds.setFromObject(piece);
    const mid=bounds.getCenter(new T.Vector3());
    piece.position.x-=mid.x;piece.position.z-=mid.z;piece.position.y+=1.65-bounds.min.y;
    piece.traverse(node => { node.layers.mask=display.layers.mask; });
    display.add(piece);
    displayMesh=piece;
    sample.visible=false;
  }
  function changeDisplay(pieceId) {
    if (!journal.exhibit(pieceId,collection())) return false;
    refreshDisplay();
    return true;
  }
  function connect(api) {
    engine=api;
    refreshDisplay();
    engine.onEvent((type)=>{
      if(type!=="collection") return;
      refreshDisplay();
    });
  }
  action(display,2.71,17.53,3.1,"展架 · 换一件封面作品",()=>{
    const pieces=collection();
    if(!pieces.length) {
      offer("今日一器","烧好第一件陶器，再来这里把它摆到开始画面。","去拉坯台",()=>window.__cottageArch.walkToBench());
      return;
    }
    const next=(pieces.findIndex(p=>p.id===journal.read().pieceId)+1)%pieces.length;
    changeDisplay(pieces[next].id);
    offer("展出 · "+pieces[next].name,"第 "+(next+1)+" / "+pieces.length+" 件。再碰一下展架可换一件，开始画面也会同步。","收回展品",()=>{
      changeDisplay(null);
      show("展架已还原","作品还在你的收藏里。");
    });
  });

  // Miniature clay wheel and a visible rack stage, independent of active workshop clay.
  const wheel=group(g,22.43,0,17.96,"Garden wheel");
  obstacle(22.43,17.96,2.17,2.06,"Garden wheel",wheel);
  const wheelForm=new T.CylinderGeometry(1,1,1,36);
  const wheelDisc=(owner,c,y,r,h)=>stamp(owner,wheelForm,c,0,y,0,r,h,r,0,0,0,timber);
  wheelDisc(wheel,wood,.526,.757,.98);
  wheelDisc(wheel,0xae7c52,.114,.957,.185);
  wheelDisc(wheel,teal,.836,.802,.123);
  wheelDisc(wheel,honey,1.03,1.106,.19);
  wheelDisc(wheel,0xb48059,1.117,1.101,.048);
  const turntable=group(wheel,0,1.28,0);
  wheelDisc(turntable,0xbd8652,-.012,.886,.22);
  wheelDisc(turntable,honey,.086,.875,.067);
  wheelDisc(turntable,0xd9a971,.119,.724,.009);
  wheelDisc(turntable,0xe1bb88,.125,.659,.005);
  box(turntable,cream,0,.119,.797,.053,.011,.096);
  const claySteps=[0,1,2,3].map(()=>group(turntable));
  const mud=0xd09a76;
  ball(claySteps[0],mud,0,.33,0,.39,.26,.39);
  disc(claySteps[1],mud,0,.36,0,.52,.48);
  hoop(claySteps[1],mud,0,.58,0,.48);
  disc(claySteps[2],mud,0,.61,0,.4,.9);
  hoop(claySteps[2],mud,0,1.06,0,.39);
  planter(claySteps[3],mud,0,.11,0,1.18);
  action(wheel,22.43,17.96,2.78,"露天陶艺台 · 做小花盆",()=>{
    const phase=journal.throwClay();
    syncGarden();
    if(phase==="center") show("揉泥定心","泥团站稳了。再转一次，把坯身往上提。");
    if(phase==="raise") show("提起坯壁","让轮盘再转一圈，把口沿向外打开。");
    if(phase==="shape"||phase==="occupied") offer(phase==="shape"?"花盆成形了":"花盆还在架上",phase==="shape"?"到旁边的晾坯架，放下这只新花盆。":"先把晾好的花盆取下来，再做下一只。","到晾坯架",()=>window.__cottageArch.walkPlayerTo(26.32,19.27,Math.PI));
  });
  const rack=group(g,26.32,0,16.61,"Drying rack");
  obstacle(26.32,16.61,4.14,1.27,"Drying rack",rack);
  for (const x of [-1.88,1.88]) for(const z of [-.48,.48]) box(rack,0xaf7d55,x,1.5,z,.14,3.0,.14);
  for (const y of [.3,1.54,2.93]) {
    box(rack,honey,0,y,0,4.13,.168,1.3);
    box(rack,wood,0,y-.108,.52,3.94,.1,.072);
    box(rack,wood,0,y+.161,-.527,3.75,.168,.1);
  }
  for (let i=0;i<4;i++) vessel(rack,i%3,[mud,0xd9b599,0xe2c4a1,0xbc866b][i],-1.35+i*.9,.388,0,.699);
  label(rack,"晾坯",0,2.94,.67,1.39,.39,"#916044","#fff1d9");
  const drying=group(rack);
  planter(drying,mud,0,1.63,0,1.33);
  const ready=group(rack);
  planter(ready,0xe4be94,0,1.63,0,1.33);
  action(rack,26.32,16.61,3.08,"晾坯架 · 放下或取回小花盆",()=>{
    const phase=journal.dry();
    syncGarden();
    if(phase==="empty") offer("架上还有空位","在旁边的露天陶艺台做一只新花盆。","去做花盆",()=>window.__cottageArch.walkPlayerTo(22.43,20.15,Math.PI));
    if(phase==="drying") show("放上晾坯架","等 12 秒，泥色变浅就可以取下。");
    if(phase==="wait") show("再晒一会儿","大约还要 "+Math.ceil((journal.read().dryAt-Date.now())/1000)+" 秒。");
    if(phase==="planter") offer("换上新花盆","工坊窗下的花盆已换好，原来的花苗还在。","去看花",()=>window.__cottageArch.walkPlayerTo(6.13,20.48,Math.PI));
  });

  const flower=group(g,6.13,0,18.36,"Potted flowers");
  obstacle(6.13,18.36,1.62,1.6,"Flowerpot",flower);
  disc(flower,0xb6845c,0,.026,0,.763,.048,timber);
  const pots=[0x77a59a,0xca8666,0xe2b773,0x809fb4].map(c=>{
    const p=group(flower); planter(p,c,0,.049,0,1.573);return p;
  });
  const sprout=group(flower,0,1.27,0);
  for(let i=0;i<9;i++) stamp(sprout,leaf,i%2?0xa6bd7f:0x618f70,Math.cos(i*2.4)*.37,.43,Math.sin(i*2.4)*.37,.17,.665,.169,.083,i*2.4,-.54);
  const blooms=[0xf3a8a5,0xf1bc78,0xb8a5d2].map(c=>{
    const o=group(flower,0,2,0);
    for(let i=0;i<7;i++) k.bloom(o,c,Math.cos(i*2.4)*.52,.31*Math.sin(i),Math.sin(i*2.4)*.48,1.34);
    return o;
  });
  action(flower,6.13,18.36,2.53,"花盆 · 播种与浇水",()=>{
    const stage=journal.water();
    syncGarden();
    if(stage==="rest") show("土还是湿的","再等 "+Math.ceil((journal.read().waterAt-Date.now())/1000)+" 秒，让根吸饱水。");
    if(stage==="sprout") show("长出嫩芽","过 8 秒再来浇水，看看会长出什么花。");
    if(stage==="bud") show("有花苞了","再过 8 秒浇一次水，花就开了。");
    if(stage==="bloom") show("窗下花开了","花朵会留在开始画面。下次再来播种，就会换一种颜色。");
  });
  let dryAt=0;
  function syncGarden() {
    const {growth,variety,planter,wheel,dryAt:at}=journal.read();
    sprout.visible=growth>0;
    sprout.scale.setScalar(growth===1?.48:1);
    blooms.forEach((o,i)=>{o.visible=growth>=2 && i===variety;o.scale.setScalar(growth===2?.56:1);});
    pots.forEach((o,i)=>{o.visible=i===planter;});
    claySteps.forEach((o,i)=>{o.visible=i===wheel;});
    dryAt=wheel===4?at:0;
    drying.visible=wheel===4 && Date.now()<at;
    ready.visible=wheel===4 && !drying.visible;
  }
  syncGarden();
  function animate(t,quiet,night) {
    if (dryAt && drying.visible && Date.now()>=dryAt) syncGarden();
    turntable.rotation.y=t*2;
    if(displayMesh) displayMesh.rotation.y=.25*Math.sin(t*.48);
    garden.animate(t,quiet,night);
  }
  return {connect,animate,changeDisplay};
}

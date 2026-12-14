export function addGardenFurniture(k,{obstacle,action,show,offer,petCat,toggleTime}) {
  const {T, parent:g, group, box, ball, stamp, disc, hoop, stem, label, vessel,
    honey, wood, cream, dark, clay, lamp, glass, flowers, timber, paint, cloth } = k;
  const shop=()=>window.__shopTycoon;
  const cocoa=0x785039, ginger=0xe6a36a, white=0xffefdd;
  // A small calico keeps watch at the door.
  const cat=group(g,-.54,0,18.39,"Garden cat");
  cat.rotation.y=.43;
  obstacle(-.54,18.39,.96,.88,"Calico");
  ball(cat,ginger,0,.47,0,.53,.56,.48);
  ball(cat,white,0,.43,.22,.39,.45,.37);
  const head=group(cat,0,1.07,.15);
  ball(head,white,0,0,0,.59,.5,.53);
  const eyes=group(head,0,.013,.49);
  for(const side of [-1,1]) {
    ball(cat,white,side*.23,.104,.41,.16,.115,.225);
    ball(head,side<0?ginger:cocoa,side*.27,.214,0,.29,.28,.373);
    stamp(head,k.leaf,side<0?ginger:cocoa,.362*side,.41,0,.22,.36,.21,0,0,-.32*side);
    stamp(head,k.leaf,0xff9d88,.362*side,.46,.1,.104,.2,.12,0,0,-.29*side);
    ball(eyes,0x371e20,.212*side,0,0,.054,.078,.041);
    ball(eyes,white,.21*side,.03,.029,.018,.019,.014,0,0,0,lamp);
    ball(head,0xf59d7c,.33*side,-.117,.423,.081,.045,.034);
    for(let i=0;i<2;i++) stem(head,cocoa,[.32*side,-.141-i*.067,.403],[.63*side,-.071-i*.143,.426],.01);
  }
  ball(head,0xb65441,0,-.066,.543,.066,.042,.034);
  hoop(cat,0xb65f46,0,.756,.13,.416);
  ball(cat,0xf5c068,0,.68,.59,.091,.091,.088);
  const tail=group(cat,.37,.22,-.17);
  for(let i=0;i<8;i++) ball(tail,[ginger,ginger,cocoa,white][Math.floor(i/2)],.73*Math.sin(i*.28),i*i*.014,0,.132,.133,.122);
  let petted=0;
  action(cat,-.54,18.39,2.46,"门口的小猫 · 摸一摸",()=>{
    petted=performance.now();petCat();
    show("小猫贴过来了","尾巴翘了起来，铃铛在门前轻轻一响。");
  });
  const post=group(g,-7.27,0,18.83,"Postbox");
  obstacle(-7.27,18.83,1.34,1.1,"Postbox");
  const ember=0xbf7253, brass=0xe7b556;
  box(post,wood,0,.89,0,.31,1.77,.31);
  box(post,dark,0,.14,0,.45,.26,.45);
  box(post,honey,0,1.38,0,1.44,.12,1.13);
  box(post,ember,0,1.98,0,1.29,1.13,1.01);
  for(const s of [-1,1]) {
    box(post,0x9e5743,.38*s,2.63,0,.84,.12,1.26,0,0,-s*.26);
    box(post,0xe0a278,s*.582,1.97,.513,.067,1.13,.042);
  }
  box(post,ember,0,2.56,0,.77,.21,.98);
  box(post,0x593729,0,2.26,.523,.88,.094,.046);
  box(post,brass,0,2.345,.58,.98,.06,.16,.13);
  box(post,cream,0,1.835,.53,.94,.46,.043);
  label(post,"来 信",0,1.84,.56,.91,.417,"#fff1d4","#8b4f39");
  const flag=group(post,.71,2.23,.24);
  box(flag,brass,0,.33,0,.073,.67,.075);
  box(flag,brass,.19,.57,0,.39,.25,.08);
  action(post,-7.27,18.83,2.47,"信箱 · 查收来信与委托",()=>{
    if (shop()?.getState()?.letters?.some(l=>!l.read)) shop().openDrawer("letters");
    else if (!window.__ceramicsEngine.openYardMail()) show("信箱","经营簿还在准备中，稍后再来看看。");
  });
  const swing=group(g,-7.81,4.93,25,"Cherry swing");
  obstacle(-7.81,25,2.59,1.42,"Swing",swing);
  stem(g,dark,[-10.59,4.55,25],[-6.41,5.12,25],.192,true);
  for(const x of [-.96,.96]){
    stem(swing,0xd8bd8b,[x,.12,0],[x,-4.01,.26],.046);
    stem(swing,0xd8bd8b,[x,.12,0],[x,-4.01,-.26],.046);
    ball(swing,wood,x,-3.96,.29,.123,.107,.116);
  }
  for(const i of [-1,0,1]) box(swing,honey,0,-4.07,i*.307,2.34,.148,.29);
  for(const x of [-.96,.96]) {
    box(swing,wood,x,-4.17,0,.16,.092,.91);
    ball(swing,wood,x,-3.96,-.29,.117,.107,.116);
  }
  box(swing,0x99b098,0,-4.049,.455,2.32,.087,.045);
  let sway=0;
  action(swing,-7.81,25,2.77,"树下秋千 · 推一下",()=>{
    sway=performance.now();
    show("摇起秋千","树梢落下一阵花瓣。");
  });
  const tea=group(g,11.82,0,25.01,"Afternoon tea");
  const steam=group(tea);
  const bench=group(g,8.22,0,26.76,"Riverside bench");
  obstacle(11.82,25.01,2.46,2.35,"Tea table",tea);
  obstacle(8.22,26.76,4.16,1.02,"Bench",bench);
  // Turned oak base, pale saucers and a woven runner from the workshop.
  const turned = new T.CylinderGeometry(1,1,1,32);
  function platter(owner,c,x,y,z,r,h,mat=timber) {
    stamp(owner,turned,c,x,y,z,r,h,r,0,0,0,mat);
  }
  platter(tea,wood,0,.112,0,.67,.18);
  platter(tea,honey,0,.246,0,.49,.093);
  platter(tea,wood,0,.745,0,.27,1.03);
  platter(tea,wood,0,1.204,0,.84,.14);
  platter(tea,honey,0,1.336,0,1.27,.16);
  platter(tea,0xebc793,0,1.421,0,1.24,.038);
  box(tea,0xfff9e8,0,1.447,-.12,1.99,.016,.84,0,0,0,cloth,false);
  const celadon=0x76a691;
  vessel(tea,2,celadon,0,1.46,-.18,.86);
  platter(tea,celadon,0,2.123,-.18,.303,.066,clay);
  ball(tea,celadon,0,2.213,-.18,.085,.09,.085,0,0,0,clay);
  stamp(tea,k.ring,celadon,-.42,1.82,-.18,.183,.197,.36,0,0,0,clay);
  stem(tea,celadon,[.24,1.69,-.18],[.54,1.83,-.18],.105,true);
  stem(tea,celadon,[.52,1.82,-.18],[.67,2.064,-.18],.081,true);
  const steamMat=new T.MeshBasicMaterial({color:0xfff8e7,transparent:true,opacity:.28,depthWrite:false});
  for(const s of [-1,1]){
    const x=s*.662;
    platter(tea,celadon,x,1.466,.475,.329,.044,clay);
    vessel(tea,1,cream,x,1.492,.475,.42);
    platter(tea,0xae6736,x,1.719,.475,.206,.013,clay);
    for(let i=0;i<3;i++) ball(steam,0xfff8e8,x+.048*Math.sin(i*4),1.93+i*.19,.475,.037,.122,.036,0,0,.16*Math.cos(i*4),steamMat,false);
    for(const z of [-.35,.35]) box(bench,0xb18258,s*1.69,.46,z,.18,.88,.16);
    box(bench,wood,s*1.69,1.12,.47,.185,1.97,.18);
    box(bench,wood,s*1.69,1.14,-.37,.128,.54,.14);
    box(bench,honey,s*1.69,1.45,.02,.29,.123,1.12);
    box(bench,wood,s*1.69,.81,0,.21,.178,1.08);
  }
  box(bench,0xb6865d,0,.4,.325,3.42,.16,.16);
  for(let i=0;i<3;i++) {
    box(bench,honey,0,.93,(i-1)*.35,4.13,.155,.325);
    box(bench,i===2?honey:wood,0,1.313+i*.328,.49,4.13,.276,.128);
  }
  // A folded striped cloth on one end, clear of the seat and armrest.
  box(bench,0xfff8e9,-1.005,1.042,-.036,.827,.074,.896,0,.071,0,cloth,false);
  let served=0;
  function pourTea() {
    served=performance.now();
    show("庭院茶歇","热茶倒好了。坐下来歇会儿，听听院里的风吧。");
  }
  action(tea,11.82,25.01,2.99,"茶桌 · 倒杯热茶",pourTea);
  action(bench,8.22,26.76,2.81,"长椅 · 一起喝茶",pourTea);

  const basin=group(g,22.8,0,25.66,"Spring fountain");
  obstacle(22.8,25.66,3.9,3.9,"Fountain",basin);
  platter(basin,0xb8ac94,0,.116,0,1.92,.218,paint);
  platter(basin,0xd8c8ac,0,.42,0,1.865,.455,paint);
  platter(basin,0xb3c7b3,0,.599,0,1.893,.097,clay);
  platter(basin,0xeee0c8,0,.694,0,1.965,.132,paint);
  hoop(basin,0xf3e6d2,0,.739,0,1.823);
  platter(basin,0x79bac0,0,.788,0,1.684,.045,clay);
  vessel(basin,0,0x72a493,0,.794,0,1.38);
  const water=group(basin,0,0,0,"Fountain streams");
  // Nine copies of the same falling jet. Water does not cast opaque shadows.
  const curve = new T.QuadraticBezierCurve3(new T.Vector3(0,2.149,0),
    new T.Vector3(.7,3.474,0),new T.Vector3(1.4,.819,0));
  const jet = new T.TubeGeometry(curve,12,.028,5,false);
  for(let j=0;j<9;j++){
    const a=j*2*Math.PI/9;
    stamp(water,jet,0xb4e2e0,0,0,0,1,1,1,0,-a,0,paint,false);
    ball(water,0xdeefe7,Math.cos(a)*1.4,.821,Math.sin(a)*1.4,.19,.05,.19,0,0,0,paint,false);
  }
  let flowing=true;
  action(basin,22.8,25.66,3.87,"小喷泉 · 开关水流",()=>{
    flowing=!flowing;water.visible=flowing;
    show(flowing?"泉水重新涌出":"水面静了下来",flowing?"水珠从瓶口散开。":"再碰一下陶瓶，泉水就会流出来。");
  });
  const timeLamp=group(g,4.31,0,25.22,"Dusk lantern");
  obstacle(4.31,25.22,.81,.84,"Dusk lantern");
  disc(timeLamp,0xb1a58f,0,.13,0,.395,.21);
  disc(timeLamp,0xd6caba,0,.92,0,.197,1.52);
  disc(timeLamp,0xd1bd99,0,1.63,0,.338,.117);
  box(timeLamp,0xffdaa0,0,2.23,0,.64,1.07,.64,0,0,0,glass);
  for(const y of [1.69,2.79]) box(timeLamp,dark,0,y,0,.82,.13,.82);
  stamp(timeLamp,k.pot,0x7b9e89,0,2.98,0,.66,.3,.66,Math.PI,0,0,clay);
  for(const x of [-.29,.29]) box(timeLamp,dark,x,2.23,.33,.061,1.08,.06);
  action(timeLamp,4.31,25.22,2.64,"石灯 · 昼夜交替",toggleTime);
  for(const s of [-1,1]){
    const x=s<0?-12.45:29.84;
    for(let i=0;i<7;i++){
      const z=16.6+i*2.1;
      box(g,wood,x,.85,z,.2,1.76,.2);
      box(g,honey,x,1.76,z,.254,.112,.254);
      for(const y of [.58,1.32]) box(g,honey,x,y,z,.13,.14,2.2);
      flowers(g,x,.1,z+.19,1.21,8);
    }
  }
  for(const [x0,x1] of [[-12.46,-5.36],[-1.44,29.86]]) {
    for(let i=0;i<2;i++) box(g,wood,(x0+x1)/2,.49+i*.72,29.36,x1-x0,.16,.18);
    for(let x=x0;x<=x1;x+=.62) box(g,0xe2c79b,x,.84,29.39,.38,1.61,.22);
    obstacle((x0+x1)/2,29.44,x1-x0,.17,"Fence");
  }
  const gate=group(g,-5.36,0,29.35,"Garden gate");
  for(let i=0;i<7;i++) box(gate,0x82a395,.31+i*.55,.92,0,.42,1.83,.19);
  for(const y of [.54,1.42]) box(gate,honey,1.94,y,0,3.92,.19,.24);
  for(const x of [-5.36,-1.44]){
    box(g,dark,x,1.18,29.36,.32,2.35,.31);
    ball(g,0xffdaa5,x,2.48,29.36,.23,.24,.23,0,0,0,glass);
  }
  let opened=false;
  action(gate,-3.4,28.66,3.11,"院门 · 开门或合上",()=>{
    opened=!opened;
    if(opened) offer("院门开了","小路通向游戏大厅，离开前记得保存当前进度。","回到大厅",()=>document.getElementById("hubHomeBtn")?.click());
    else show("合上院门","今天的作品留在院子里，明天再见。");
  });
  const petals=group(g,-7.81,0,25);
  for(let i=0;i<22;i++) stamp(petals,k.leaf,0xffd3c9,Math.sin(i)*1.9,5+Math.sin(i*.81)*1.4,Math.cos(i)*1.42,.117,.052,.174,i,i,0,k.paint,false);
  function animate(t,quiet) {
    const now=performance.now();
    const affection=petted?Math.max(0,1-(now-petted)/2600):0;
    const power=sway?Math.max(0,1-(now-sway)/6800):0;
    tail.rotation.z=.2 + Math.sin(t*2.1)*.17 + affection*.68;
    head.rotation.z=Math.sin(t*1.6)*.045+affection*.32;
    head.rotation.x=affection*-.37;
    eyes.scale.y=(affection>.27 || (!quiet && t%4.1<.16))?.15:1;
    swing.rotation.x=quiet?0:Math.sin(t*1.96)*(.035+power*.4);
    petals.visible=!quiet && power>0;
    if(petals.visible) { petals.position.y=5.9*(power-1); petals.rotation.y=t*.8; }
    steam.visible=served>0 && now-served<16000;
    if(steam.visible) steam.position.y=.17*Math.sin(t*3.6);
    water.rotation.y=t*.61;
    flag.rotation.z=shop()?.getState()?.letters?.some(l=>!l.read) ? 0 : -1.49;
    gate.rotation.y += ((opened?-1.58:0)-gate.rotation.y)*(quiet?1:.16);
  }
  return {animate};
}

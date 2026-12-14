import { machining } from "./precision.js?v=deck13b";

const palettes = {
  "titanium-carbon": {
    label:"TITANIUM UNIBODY",cnLabel:"钛银与碳黑",shell:0xc1c6cd, grip:0x2d3037,trim:0xa9b1bc,
    key:0x30343b, action:0xff581a, band:0xff6226, dock:0x646a71
  },
  "braun-ceramic": {
    label:"CERAMIC WHITE",cnLabel:"暖陶白与深棕",shell:0xffefda,grip:0x3b302b,trim:0xbda48c,
    key:0x4a3a31,action:0xff6324,band:0xfa6621,dock:0x907967
  },
  "smoke-cyber": {
    label:"MIDNIGHT ICE",cnLabel:"烟蓝与冰银",shell:0x34485e,grip:0x101b29,trim:0x7495ad,
    key:0x222e40,action:0x008acf,band:0x25beff,dock:0x324758
  }
};
export const SHELL_ORDER=Object.keys(palettes);

export function buildDeck(T,scene,display,accent,webgl2) {
  const {group,mesh,finish,basic,canvas,decal,print,label,loft,slab,screen,turn,ring,shadow}=machining(T,webgl2);
  const deck=group(scene), dock=group(scene), hits=[], push=new Map();
  const paint={
    shell:finish(0xc1c6cd,.46,.023,1),grip:finish(0x2d3037,.22,.04,0,true),
    trim:finish(0xa9b1bc,.93,.015,.4),key:finish(0x30343b,.46,.018),
    action:finish(0xff581a,.54,.014),band:finish(0xff6226,.46,.01),dock:finish(0x646a71,.65,.021,.8)
  };
  const black=finish(0x090b10,.21,.01), rubber=finish(0x292d35,.21,.05),
    chrome=finish(0x767c86,1,.015,.3),glass=finish(0x090b11,.32,0),
    cavity=basic(0x06080b), graphite=finish(0x222731,.33,.025),reflector=finish(0x494d54,.76,.019);
  const emission=basic(accent);
  function hit(obj,type,label,dir){
    obj.userData.action={type,label,dir};
    hits.push(obj);
    return obj;
  }
  function key(key,g,axis='z',amount=.048) {
    push.set(key,{g,axis,amount,rest:g.position[axis],time:0});
  }
  // Two clamshells, a graphite gasket and a lightly rolled, brushed front.
  slab(deck,0,0,-.06,10.68,4.4,1.12,.63,.28,graphite,22);
  slab(deck,0,0,.045,10.72,4.42,1.13,.18,.034,black,22);
  slab(deck,0,0,.15,10.77,4.45,1.12,.12,.032,paint.trim,22);
  slab(deck,0,0,.48,10.8,4.48,1.14,.35,.112,paint.shell,24);
  slab(deck,0,0,.513,6.81,4.125,.293,.086,.042,paint.trim);
  slab(deck,0,0,.542,6.757,4.074,.266,.088,.039,black);
  slab(deck,0,0,.556,6.665,3.997,.219,.068,.028,glass);
  const panel = screen(deck,6.354,3.574,.115,.561,new T.MeshBasicMaterial({map:display}));
  hit(panel,'screen','进入游戏');
  const glint=canvas(512,256,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w*.86,h);
    [[0,.14],[.278,.018],[.28,0],[.83,0],[1,.028]].forEach(([x,a])=>g.addColorStop(x,'rgba(255,255,255,'+a+')'));
    c.fillStyle=g;c.fillRect(0,0,w,h);
  });
  screen(deck,6.618,3.955,.195,.566,decal(glint));
  label(deck,'R E I N A',0,-1.89,.568,.54,.107,'#b6bcc5');
  // Backplate visible at the ends of the orbit.
  const rear=group(deck,0,.15,-.695);
  rear.rotation.y=Math.PI;
  label(rear,'REINA   //   DECK 01',0,0,.01,2.8,.36,'#878e99');

  function handle(side) {
    // Tapered palm pads sweep out from the lower corners and wrap the sidewall.
    // Each row defines a height and the inner and outer edges of the grip.
    // A section through the upper grip is much thinner than the heel.
    const guide=new T.CatmullRomCurve3([
      [-2.30,4.21,4.29],[-2.26,3.91,4.63],[-2.18,3.69,4.82],[-2.095,3.73,4.98],
      [-1.88,4.06,5.207],[-1.64,4.37,5.344],[-1.33,4.593,5.412],
      [-1.03,4.714,5.451],[-.66,4.795,5.468],[-.1,4.844,5.46],
      [.57,4.87,5.407],[1.03,4.91,5.312],[1.32,4.98,5.224],[1.44,5.075,5.119]
    ].map(row=>new T.Vector3(...row)));
    const layers=guide.getPoints(88).map(({x:y,y:left,z:right})=>{
      const w=right-left, mid=left+w/2;
      const bulge=Math.min(1,w*2.65);
      return Array.from({length:36},(_,j)=>{
        const angle=j*Math.PI/18;
        const dx=Math.cos(angle),dz=-Math.sin(angle);
        const z=dz<0 ? -.485*Math.pow(-dz,.58) :
          .395+bulge*(.3*Math.pow(dz,.8)-.064*dx);
        return [mid+.5*w*dx,y,z];
      });
    });
    // Bring the side of the pad into the edge of the aluminium fascia.
    mesh(deck,loft(layers),paint.grip).scale.x=side;
  }
  for(const s of [-1,1]) {
    handle(s);
    const shoulder=group(deck,4.06*s,2.15,-.17);
    slab(shoulder,0,0,0,1.54,.45,.19,.42,.072,rubber);
    slab(shoulder,0,.014,.05,1.46,.37,.16,.15,.058,paint.key);
    label(shoulder,s<0?'L':'R',0,.135,.056,.15,.116,'#c1c6ce');
    hit(shoulder,s<0?'shoulder_l':'shoulder_r',s<0?'上一个游戏':'下一个游戏');
    key(s<0?'btn_l':'btn_r',shoulder,'y',.085);
  }

  // Knurled thumb pads, metal retention collars and a concave rubber top.
  function stick(x,y,left){
    const base=group(deck,x,y,.485);
    shadow(base,.035,-.064,0,1.49,1.42,.62);
    turn(base,0,0,0,[[0,0],[.522,0],[.51,.037],[.49,.05],[.445,.05],[.438,.01],[0,.01]],paint.trim);
    turn(base,0,0,.02,[[0,0],[.461,0],[.452,.025],[.412,.035],[.345,.005],[.19,.01],[0,.02]],black);
    ring(base,0,0,.051,.444,.011,paint.band);
    const cap=group(base,0,0,.035);
    turn(cap,0,0,0,[[0,0],[.22,0],[.20,.10],[.21,.175],[.32,.195],[.368,.23],[.369,.27],[0,.271]],graphite);
    turn(cap,0,0,0,[[0,.216],[.36,.216],[.389,.24],[.397,.29],[.391,.33],[.374,.366],[.336,.386],[.316,.388],[.285,.37],[.268,.343],[.235,.331],[.159,.321],[.08,.315],[0,.314]],rubber,96);
    ring(cap,0,0,.368,.282,.008,black);
    ring(cap,0,0,.374,.289,.006,reflector);
    ring(cap,0,0,.299,.394,.006,black);
    // Speckled contact face and perimeter notches.
    const tread=decal(canvas(384,384,(c,w)=>{
      c.translate(w/2,w/2);
      for(let i=0;i<96;i++){
        c.rotate(Math.PI/48);c.fillStyle='#ffffff28';c.fillRect(-1,-180,2,15);
        c.fillStyle='#010305ac';c.fillRect(1,-180,3,15);
      }
      for(let j=-16;j<=16;j++)for(let i=-16;i<=16;i++){
        if(i*i+j*j>236)continue;
        const X=i*7+(j%2)*3.5,Y=j*7;
        c.fillStyle='#ffffff21';c.fillRect(X,Y,3,3);
        c.fillStyle='#00000089';c.fillRect(X,Y-1,3,3);
      }
    }));
    print(cap,0,0,.391,.8,.8,tread);
    hit(base,left?'stick_l':'stick_r','调整视角');
    key(left?'stick_l':'stick_r',cap,'x',left ? .095 : -.095);
  }
  stick(-4.153,.735,true);
  stick(4.142,-.801,false);

  // Concave directional rocker with four independent hit zones.
  const pad=group(deck,-4.076,-.732,.483);
  shadow(pad,.025,-.072,.001,1.49,1.45,.5);
  const shape=new T.Shape();
  const vertices=[[-1,-3],[1,-3],[1,-1],[3,-1],[3,1],[1,1],[1,3],[-1,3],[-1,1],[-3,1],[-3,-1],[-1,-1]].map(([x,y])=>new T.Vector2(x*.153,y*.153));
  vertices.forEach((v,i)=>{
    const prev=vertices[(i+11)%12],next=vertices[(i+1)%12];
    const p=v.clone().lerp(prev,.163),q=v.clone().lerp(next,.163);
    if(!i)shape.moveTo(p.x,p.y);else shape.lineTo(p.x,p.y);
    shape.quadraticCurveTo(v.x,v.y,q.x,q.y);
  });
  shape.closePath();
  function cross(sz,z,d,b,m){
    const geo=new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:5,curveSegments:7});
    const node=mesh(pad,geo,m,0,0,z);node.scale.set(sz,sz,1);
  }
  cross(1.11,0,.015,.045,paint.trim);cross(1.065,.02,.032,.038,cavity);
  cross(1,.055,.119,.033,black);cross(.974,.174,.023,.024,paint.key);
  turn(pad,0,0,.221,[[0,0],[.115,0],[.106,.008],[.095,.009],[.06,.003],[0,.001]],graphite);
  const arrows=decal(canvas(128,128,c=>{
    c.fillStyle='#b9c0c9';c.beginPath();c.moveTo(64,17);c.lineTo(117,99);c.lineTo(11,99);c.closePath();c.fill();
  }));
  const invis=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
  for(const [i,dir] of ['up','right','down','left'].entries()){
    const a=i*Math.PI/2,dx=Math.sin(a),dy=Math.cos(a);
    print(pad,.33*dx,.33*dy,.223,.118,.118,arrows).rotation.z=-a;
    const zone=mesh(pad,new T.PlaneGeometry(.445,.472),invis,.318*dx,.318*dy,.235);
    zone.rotation.z=-a;
    hit(zone,'dpad',['上一个游戏','下一张画面','下一个游戏','上一张画面'][i],dir);
  }
  key('dpad',pad,'z',.04);

  for(const [i,letter] of ['X','A','B','Y'].entries()){
    const a=i*Math.PI/2;
    const base=group(deck,4.121+.47*Math.sin(a),.745+.47*Math.cos(a),.483);
    shadow(base,.022,-.041,0,.64,.64,.78);
    turn(base,0,0,0,[[0,0],[.231,0],[.219,.026],[.199,.027],[.18,.006],[0,.006]],paint.trim,56);
    turn(base,0,0,.02,[[0,0],[.204,0],[.196,.022],[0,.021]],black,56);
    const button=group(base,0,0,.022);
    const mat=letter==='A'?paint.action:paint.key;
    turn(button,0,0,0,[[0,0],[.178,0],[.18,.082],[.177,.119],[.167,.145],[.148,.16],[.116,.167],[.057,.173],[0,.174]],mat);
    label(button,letter,0,0,.176,.175,.217);
    const id='btn_'+letter.toLowerCase();
    hit(base,id,['游戏卡带','进入游戏','退出卡带','放大实机预览'][i]);
    key(id,button);
  }
  const home=group(deck,3.667,-1.628,.485);
  shadow(home,0,-.026,.001,.485,.49);
  turn(home,0,0,0,[[0,0],[.177,0],[.171,.028],[.153,.039],[0,.039]],black);
  ring(home,0,0,.041,.145,.013,paint.band);
  turn(home,0,0,.038,[[0,0],[.128,0],[.122,.032],[.101,.041],[0,.046]],paint.key);
  print(home,0,0,.086,.15,.15,decal(canvas(128,128,c=>{
    c.lineWidth=11;c.lineCap='round';c.lineJoin='round';c.strokeStyle='#f3f5fc';
    c.beginPath();c.moveTo(12,62);c.lineTo(64,14);c.lineTo(116,62);c.moveTo(25,53);c.lineTo(25,108);c.lineTo(53,108);
    c.lineTo(53,78);c.lineTo(75,78);c.lineTo(75,108);c.lineTo(103,108);c.lineTo(103,53);c.stroke();
  })));
  hit(home,'btn_home','回正视角');key('btn_home',home,'z',.018);
  return completeDeck();

  function completeDeck(){

    const holes=decal(canvas(320,160,c=>{
      for(let j=0;j<3;j++)for(let i=0;i<7-j;i++){
        const x=26+i*42+21*j,y=27+j*42;
        for(const [r,dy,fill] of [[15,3,'#ffffff9c'],[14,0,'#5f646e'],[11,-1,'#090b0f']]){
          c.fillStyle=fill;c.beginPath();c.arc(x,y+dy,r,0,Math.PI*2);c.fill();
        }
      }
    }));
    for(const s of [-1,1]) {
      print(deck,s*4.039,-1.586,.49,.404,.191,holes);
      const toggle=group(deck,s*3.8,1.647,.483);
      slab(toggle,0,0,.026,.4,.17,.085,.04,.016,paint.trim);
      slab(toggle,0,0,.043,.366,.152,.075,.046,.015,black);
      slab(toggle,0,0,.088,.337,.131,.066,.06,.021,paint.key);
      const graphic=canvas(200,96,c=>{
        c.strokeStyle='#eef2f7';c.lineWidth=8;c.lineCap='round';c.beginPath();
        if(s===1) {
          c.arc(100,49,28,-1,Math.PI+1);c.moveTo(100,14);c.lineTo(100,44);
        }else{
          c.moveTo(72,38);c.lineTo(85,38);c.lineTo(99,26);c.lineTo(99,70);c.lineTo(85,58);c.lineTo(72,58);c.closePath();
          c.moveTo(112,35);c.quadraticCurveTo(128,48,112,61);
        }
        c.stroke();
      });
      print(toggle,0,0,.09,.31,.14,decal(graphic));
      hit(toggle,s<0?'volume':'power',s<0?'切换音效':'休眠 / 唤醒');
      key(s<0?'btn_vol':'btn_pwr',toggle,'z',.025);
    }
    const railLeds=[];
    for(let i=0;i<4;i++){
      slab(deck,3.527,.116-i*.098,.487,.045,.069,.022,.012,.005,black,5);
      const led=basic(0x101215);
      railLeds.push(led);
      slab(deck,3.527,.116-i*.098,.491,.029,.056,.013,.01,.006,led,5);
    }
    label(deck,'DECK   /   01',-3.788,-1.9,.487,.59,.088,'#727880');
    const cart=group(deck,2.185,1.65,-.045);
    slab(cart,0,0,0,1.404,1.57,.1,.19,.032,graphite);
    slab(cart,0,0,.018,1.29,1.447,.06,.03,.015,black);
    const marker=basic(0xcdf45b);
    slab(cart,0,.664,.04,.49,.03,.014,.022,.006,marker);
    const sticker=canvas(512,512,()=>{});
    print(cart,0,.033,.038,1.19,1.10,decal(sticker));
    // A contact strip and separate label stay full size as the cartridge leaves.
    const pins=decal(canvas(512,64,c=>{
      c.fillStyle='#bf9551';
      for(let i=0;i<14;i++)c.fillRect(i*37+4,0,24,64);
    }));
    print(cart,0,-.618,.035,.995,.125,pins);
    function setLabel(game, image) {
      marker.color.set(game.accent).convertSRGBToLinear();
      const ctx=sticker.image.getContext('2d');
      ctx.fillStyle='#181c23';
      ctx.fillRect(0,0,512,512);
      if(image?.naturalWidth) ctx.drawImage(image,0,0,512,288);
      ctx.fillStyle=game.accent;
      ctx.fillRect(0,288,512,9);
      ctx.font='bold 34px monospace';
      ctx.fillText('REINA   //   '+game.num,31,363);
      ctx.fillStyle='white';
      ctx.font='bold 66px "Microsoft YaHei", sans-serif';
      ctx.fillText(game.title,26,458,460);
      sticker.needsUpdate=true;
    }
    hit(cart,'cart_eject_tap','弹出卡带');
    // A low two-part plinth and a fine etched dial. The contact is baked into
    // the turntable rather than rendered with a full-resolution shadow map.
    const dial=group(dock,0,-2.455,0);
    dial.rotation.x=-Math.PI/2;
    turn(dial,0,0,0,[[0,-.169],[4.38,-.169],[4.463,-.145],[4.469,-.04],[4.42,0],[0,0]],black,160);
    turn(dial,0,0,0,[[4.47,-.093],[4.47,-.056],[4.442,-.015],[4.395,.01],[4.34,0]],reflector,160);
    const face=canvas(1536,1536,(c,w,h)=>{
      const gradient=c.createLinearGradient(0,0,0,h);
      gradient.addColorStop(0,'#64707f');gradient.addColorStop(.36,'#3a404b');gradient.addColorStop(.77,'#191d24');gradient.addColorStop(1,'#313741');
      c.fillStyle=gradient;c.fillRect(0,0,w,h);
      c.translate(w/2,h/2);
      for(let i=0;i<240;i++){
        c.fillStyle=i%10?'#c2d2e970':'#e9f3ffee';
        c.fillRect(-1,710,i%10?2:4,i%10?16:36);
        c.rotate(Math.PI/120);
      }
      for(const r of [610,629,685,756]){
        c.strokeStyle='#cedaff40';c.lineWidth=2;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
      }
    });
    mesh(dial,new T.CircleGeometry(4.401,160),new T.MeshBasicMaterial({map:face}),0,0,.013);
    ring(dial,0,0,.016,3.93,.011,emission);
    shadow(dial,0,-.2,.02,9.32,4.79,.92);
    shadow(dial,0,-.25,.021,6.84,2.43,1);
    shadow(dial,0,.25,-.177,14.7,12.1,.98);
    const ledHalo=canvas(256,128,(c,w,h)=>{
      c.translate(w/2,h/2);c.scale(2,1);
      const g=c.createRadialGradient(0,0,0,0,0,64);
      g.addColorStop(0,"#fff9");g.addColorStop(.48,"#fff3");g.addColorStop(1,"#fff0");
      c.fillStyle=g;c.fillRect(-64,-64,128,128);
    });
    const sheen=decal(ledHalo,.51);
    sheen.blending=T.AdditiveBlending;
    sheen.color=emission.color;
    const stand=group(dock,0,-2.276,.245);
    slab(stand,0,0,.548,4.96,.34,.116,1.32,.067,graphite);
    slab(stand,0,.035,.587,4.92,.33,.108,1.27,.048,paint.dock);
    slab(stand,0,0,.6,4.65,.214,.076,.04,.013,black);
    label(stand,'P L A Y R O O M    /    D O C K',0,.001,.606,1.47,.129,'#ced3db');
    for(const s of [-1,1]) {
      slab(stand,1.766*s,0,.61,.55,.032,.016,.023,.006,emission);
      print(stand,1.766*s,0,.629,.91,.14,sheen);
      print(dial,1.766*s,-1.08,.037,1.36,1.02,sheen);
      for(let i=0;i<3;i++)slab(stand,(.91+i*.117)*s,.003,.61,.058,.032,.015,.021,.004,reflector,5);
    }
    function apply(id) {
      if(!palettes[id])return;
      const cfg=palettes[id];
      Object.keys(paint).forEach(k=>paint[k].uniforms.ink.value.setHex(cfg[k]));
      return cfg;
    }
    return {deck,dock,cart,panel,push,hits,emission,railLeds,apply,setLabel};
  }
}


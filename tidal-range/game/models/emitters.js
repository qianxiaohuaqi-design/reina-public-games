import * as T from 'three';
import { kit, PI, glow, ink, carbon, steel, pearl, alloy, gold, neon } from './kit.js';
import {nameplate} from './readout.js';

const half=PI/2;
export const hues=[neon,0xffb029,0xb2ff58];
export const ends=[-.556,-.711,-.327];
const shell=[pearl,carbon,0xffb91b];
const trim=[gold,0xffb640,pearl];
const faces=[[-.077,-.041],[-.051,-.073],[.05,-.073],[.077,-.041],[.077,.028],[.05,.064],[-.05,.064],[-.077,.028]];

function frame(b, slot) {
  const color=shell[slot], accent=trim[slot], signal=hues[slot];
  const {panel,box,drum,hoop}=b;
  const rear=[[-.091,-.034],[-.056,-.080],[.052,-.080],[.091,-.034],[.091,.028],[.06,.069],[-.06,.069],[-.091,.028]];
  panel(ink,0,0,.074,rear,.16,.005);
  panel(color,0,0,.064,rear,.132,.006);
  panel(steel,0,0,.143,faces,.009,.003,0,0,0,1);
  panel(ink,0,0,.155,faces,.009,.003);
  const bevel=[[-.064,.03],[-.055,.037],[.055,.037],[.064,.03],[.064,-.025],[.048,-.038],[-.049,-.038],[-.064,-.025]];
  panel(carbon,0,.022,.164,bevel,.021,.004,0,0,-.28);
  box(0x0c1821,0,.0254,.178,.108,.058,.006,.003,-.28);
  // Recessed comb along the top housing.
  box(ink,0,.072,.064,.087,.009,.108,.003);
  box(carbon,0,.076,.051,.081,.007,.075,.002);
  for(let i=0;i<5;i++){
    box(i===4?accent:steel,0,.080,.025+.013*i,.072,.004,.006,.001,0,0,0,1);
  }
  for(const s of [-1,1]){
    for(const d of [-1,1]){
      drum(steel,.058*s,.021+d*.02,.181-d*.005,.0036,.003,1,8,half-.28);
      drum(ink,.058*s,.021+d*.02,.183-d*.005,.0019,.001,0,6,half-.28);
    }
    box(accent,.079*s,.009,.156,.011,.049,.009,.003);
    box(signal,.076*s,-.009,.162,.008,.015,.003,.001,0,0,0,2);
    box(ink,.056*s,.064,.066,.013,.009,.112,.003);
    box(accent,.056*s,.07,.067,.009,.006,.062,.002);
    panel(color,s*.098,0,0,[[-.044,.026],[-.02,.047],[.108,.047],[.143,.014],[.143,-.019],[.088,-.061],[-.011,-.061],[-.044,-.028]],.012,.004,-half);
    box(ink,.106*s,.012,.047,.006,.032,.114,.003);
    for(let i=0;i<5;i++){
      box(i===4?accent:ink,.108*s,-.027,.007+i*.017,.003,.024,.009,.001,.37);
    }
    for(const z of [-.029,.123]){
      drum(ink,.109*s,.009,z,.006,.004,0,8,0,0,half);
      drum(alloy,.112*s,.009,z,.003,.002,1,6,0,0,half);
    }
    box(steel,.072*s,-.055,-.1,.02,.027,.223,.004,0,0,0,1);
    box(ink,.066*s,-.038,-.114,.02,.017,.158,.003);
    box(signal,.071*s,-.029,-.114,.009,.004,.14,0,0,0,0,2);
  }
  // An articulated gauntlet supporting the device.
  drum(carbon,.015,-.107,.21,.082,.24,0,12,half+.18,-.15,0,.071);
  for(let i=0;i<4;i++){
    drum(i===1?accent:ink,.012+i*.004,-.104-i*.006,.178+i*.027,.089,.021,0,12,half+.18,-.15);
  }
  panel(steel,0,-.037,.156,[[-.051,.016],[.05,.016],[.037,-.013],[-.04,-.013]],.026,.003,0,0,0,1);
  for(let i=-2;i<=2;i++) box(i===0?signal:ink,.013*i,-.034,.172,.007,.009,.002,0,0,0,0,i===0?2:0);
  if(slot!==2){
    panel(carbon,-.091,0,0,[[-.31,-.046],[-.23,-.049],[-.146,-.065],[-.085,-.203],[-.27,-.215]],.091,.011,-half);
    // Carry the wrist past the near edge even at maximum roll during a swap.
    // Each cuff follows the same local axis as the tapered articulated sleeve.
    const wrist=(t,radius,length,tone,finish=0,r2=radius)=>{
      drum(tone,-.089-.17*t,-.182-.841*t,-.195+.513*t,radius,length,finish,14,-.548,0,-.171,r2);
    };
    wrist(.335,.055,.706,ink,0,.103);
    wrist(.061,.082,.052,carbon);
    wrist(.092,.088,.008,steel,1);
    wrist(.108,.086,.014,accent);
    wrist(.127,.087,.016,carbon);
    wrist(.158,.093,.041,color);
    wrist(.176,.094,.007,steel,1);
    wrist(.227,.092,.085,carbon,0,.096);
    for(let i=0;i<3;i++) wrist(.198+i*.019,.096,.005,ink);
    for(let i=0;i<4;i++){
      const z=-.28+i*.038;
      box(ink,-.124,-.077,z,.058,.096,.036,.011,-.11,0,.12);
      box(i===3?accent:steel,-.149,-.066,z,.019,.054,.03,.007,-.11,0,.12);
      box(carbon,-.153,-.048,z,.016,.009,.026,.002,-.11,0,.12);
    }
    panel(color,-.156,0,0,[[-.279,-.097],[-.162,-.106],[-.104,-.17],[-.271,-.176]],.018,.006,-half);
    box(ink,-.17,-.132,-.212,.004,.009,.081,.002,.09);
  }
  // Split bearing that holds the interchangeable light cell.
  for(const z of [-.013,-.18]){
    drum(ink,0,0,z,.083,.037,0,12);
    drum(steel,0,0,z-.003,.085,.014,1,12);
    hoop(accent,0,0,z+.009,.081,.004,0,0,0,0,2*PI,16);
  }
}

function lightCell(slot){
  const b=kit('Suspended cell');
  const color=hues[slot];
  b.drum(ink,0,0,0,.048,.129,1);
  b.drum(color,0,0,0,.05,.121,2);
  for(let i=-2;i<=2;i++){
    const z=i*.023;
    b.drum(i===0?trim[slot]:carbon,0,0,z,.059,.014,0,12);
    b.drum(alloy,0,0,z,.06,.005,1,12);
  }
  for(let i=0;i<6;i++){
    const a=i*PI/3;
    b.box(ink,Math.cos(a)*.055,Math.sin(a)*.055,0,.008,.021,.127,.002,0,0,a);
    b.box(color,Math.cos(a)*.06,Math.sin(a)*.06,0,.002,.005,.114,0,0,0,a,2);
  }
  return b.group();
}

function flux(b) {
  const {panel,box,drum,hoop}=b;
  // Split fins with staggered seam lines and recessed light channels.
  panel(carbon,0,0,-.255,faces,.097,.006);
  drum(steel,0,0,-.311,.059,.037,1,12);
  drum(ink,0,0,-.346,.044,.062,0,12);
  hoop(neon,0,0,-.369,.043,.003,2);
  for(const s of [-1,1]){
    panel(ink,.065*s,0,0,[[-.523,.031],[-.255,.071],[-.199,.036],[-.202,-.045],[-.41,-.055],[-.513,-.025]],.05,.005,-half);
    panel(pearl,.08*s,0,0,[[-.471,.028],[-.4,.052],[-.25,.065],[-.217,.024],[-.289,-.024],[-.457,-.012]],.049,.005,-half);
    panel(gold,.076*s,0,0,[[-.538,.032],[-.48,.047],[-.469,-.017],[-.509,-.031]],.048,.004,-half);
    box(ink,.086*s,.057,-.323,.022,.009,.143,.003,.086);
    box(neon,.083*s,.062,-.33,.008,.005,.122,.001,.086,0,0,2);
    box(neon,.038*s,.017,-.402,.004,.009,.202,.001,0,0,0,2);
    for(let i=0;i<6;i++){
      box(ink,.111*s,.017,-.41+i*.02,.003,.029,.009,.001,.45);
    }
    for(let i=0;i<2;i++){
      drum(ink,.111*s,.018,-.251-i*.194,.007,.004,0,10,0,0,half);
      drum(steel,.114*s,.018,-.251-i*.194,.004,.002,1,6,0,0,half);
    }
  }
  box(ink,0,.06,-.233,.073,.021,.056,.004);
  box(gold,0,.072,-.233,.061,.006,.042,.002);
  box(ink,0,.076,-.229,.031,.002,.009,.001);
}

function prism(b){
  const {panel,drum,box,hoop}=b;
  drum(carbon,0,0,-.265,.081,.128,0,10);
  for(let i=0;i<6;i++){
    const z=-.218-i*.019;
    drum(i===1?gold:steel,0,0,z,.091,.011,1,10);
    hoop(i===4?0xffd97d:ink,0,0,z-.005,.082,.004,i===4?2:0);
  }
  for(const s of [-1,1]){
    panel(ink,.063*s,0,0,[[-.664,-.037],[-.532,.013],[-.228,.015],[-.202,-.064],[-.512,-.068]],.048,.005,-half);
    panel(pearl,.086*s,0,0,[[-.621,-.029],[-.392,.034],[-.226,.047],[-.252,-.021],[-.526,-.059]],.026,.004,-half);
    box(gold,.1*s,.008,-.361,.009,.008,.184,.003,.1);
    panel(gold,.067*s,0,0,[[-.695,-.011],[-.616,.008],[-.633,-.043],[-.686,-.038]],.045,.003,-half);
    for(let i=0;i<3;i++){
      box(ink,s*.104,.007,-.289-i*.017,.003,.031,.01,0,.36);
    }
  }
  for(const z of [-.389,-.57]){
    hoop(ink,0,0,z,.105,.016,0,0,0,PI/8,2*PI,8);
    hoop(gold,0,0,z+.011,.104,.008,0,0,0,PI/8,2*PI,8);
    hoop(0xffdd82,0,0,z,.089,.004,2,0,0,PI/8,2*PI,8);
  }
  b.add(new T.OctahedronGeometry(.043),0xffb536,0,0,-.474,0,0,0,2,1,1,2.61);
}

function arc(b){
  const {panel,drum,box,hoop}=b;
  drum(ink,0,0,-.221,.087,.07,0,10);
  hoop(pearl,0,0,-.224,.08,.019,0);
  drum(steel,0,0,-.272,.068,.06,1,18,half,0,0,.04);
  hoop(ink,0,0,-.277,.057,.009,0);
  hoop(hues[2],0,0,-.285,.048,.005,2);
  for(const s of [-1,1]){
    panel(gold,.084*s,0,0,[[-.264,.026],[-.143,.061],[-.062,.059],[-.082,.003],[-.197,-.061],[-.266,-.031]],.043,.007,-half);
    panel(carbon,.108*s,0,0,[[-.22,-.009],[-.105,.032],[-.147,-.017],[-.205,-.036]],.006,.003,-half);
    box(hues[2],.114*s,-.003,-.166,.002,.007,.049,0,.37,0,0,2);
    box(ink,.088*s,.054,-.128,.017,.011,.082,.003,.051);
    for(let i=0;i<3;i++)box(pearl,.089*s,.061,-.152+i*.023,.016,.005,.01,0,.051);
  }
}

export function buildEmitter(slot) {
  const b=kit(['Flux','Prism','Arc'][slot]);
  frame(b,slot);
  [flux,prism,arc][slot](b);
  const root=b.group();
  const id=nameplate(slot);
  id.position.set(-.1096,.012,.047);
  root.add(id);
  const cell=lightCell(slot);
  cell.position.z=-.096;
  const rings=kit('Field lines');
  const r=[.032,.075,.112][slot];
  for(let i=0;i<3;i++){
    rings.hoop(hues[slot],0,0,0,r,.003,2,0,0,i*PI*2/3,PI*.41,12);
    rings.hoop(trim[slot],0,0,-.014,r+.008,.005,0,0,0,i*PI*2/3,PI*.46,12);
  }
  const orbit=rings.group();
  orbit.position.z=[-.443,-.473,-.144][slot];
  const shimmer=glow(hues[slot],.197,.23);
  shimmer.position.set(-.043,.047,-.097);
  root.add(cell,orbit,shimmer);
  return {root,cell,orbit,shimmer};
}

import { icon as atelierIcon } from "../ui/atelier-icons.js";
import { installPotterySounds } from "../ui/earthen-sounds.js";
import { getExploreInteraction, isExploreItemAccessible, KILN_STATION, RIGHT_WALL_PLANT } from "./cottage-interactions.js";
import { buildCourtyard } from "./cottage-exterior.js";
import { buildStudioDetails } from "./studio-details.js";
import {
  chooseShelfSlot, describeArtwork, firedProfile, kilnProgress, persistSlots, pieceSurfaceV,
  readArtwork, restoreArtworkSet, selectDisplayedArt, shouldReturnToWheel, writeArtwork
} from "./pottery-artwork.js";
import { ROOM_BOUNDS as ARTWORK_ROOMS, yardCameraFrame } from "./cottage-layout.js";
import { createCottageLighting } from "./cottage-lighting.js";
import { dateOfPiece, releasePieceMesh, showPiecePortrait, showShelfChooser } from "./piece-portrait.js";
import {
  createFpsWatchdog, measureFrame, createFramePacer, scenePixelRatio, createShadowPacer,
  detectGpuRenderer,
  QUALITY_PRESETS,
  readSavedQualityPreference,
  resolveActivePreset,
  writeSavedQualityPreference
} from "./perf-quality.js";
import { scopedStorageKey } from "./local-save.js";

export function initPotteryCore(){
"use strict";
/* ================= 陶坯轮廓模型 ================= */
var SEG = 22;              // 轮廓采样点数（自下而上）
var H = 3;                 // 坯体基准高度（场景单位）
var R_MIN = 0.30, R_MAX = 2.15;
var SLOPE_MAX = 0.24;      // 相邻两圈半径差上限（圈高约 0.143）：超过它就是近乎水平的台阶/盘面，真实泥壁撑不住
var BASE_MAX = 1.55;       // 器底半径上限：转盘盘面半径是 1.95，底圈放到 1.9 就是一整张贴盘的饼；真实器底是「脚」，远小于盘面
var FOOT_FLARE = 0.06;     // 底圈最多比正上方一圈宽出的量：脚只能微微外撇，宽过这个数轮廓就成了摊开的裙边
var CM = 7.8;              // 读数换算：坯体本地 1 单位 = POT_SCALE 个世界单位，1 世界单位 = 30 cm，所以本地 1 单位 ≈ 7.8 cm
/* ===== 全场统一比例（这次重排的总纲）：1 世界单位 = 30 cm =====
   人 165 cm = 5.5 · 门高 210 cm = 7.0 · 层高 288 cm = 9.6 · 工作台高 75 cm、转盘面高约 100 cm
   陶（成品）高 20–30 cm、转盘头直径约 35 cm · 猫身长约 45 cm。
   坯体塑形仍在本地坐标里算（H=3、半径 0.3–2.15），渲染时整体乘 POT_SCALE 落到真实大小：
   坯高 3 × 0.26 = 0.78 世界单位 ≈ 23 cm，最大腹径 2.15 × 2 × 0.26 ≈ 1.12 ≈ 34 cm（拉到极限的大盘/大碗） */
var POT_SCALE = 0.26;      // 坯体本地单位 → 世界单位
var WHEEL_TOP_Y = 0.40;    // 转盘盘面（陶底所在）的世界高度：台面 -0.10 + 转盘座 0.50
var MAX_RATE = 1.15;       // 阻尼上限：半径每秒最多变化（场景单位），杜绝单帧突变（宽容模式：比 v2 快一点，捏起来更跟手）

function interpKeys(keys){
  var out = [];
  for (var i=0;i<SEG;i++){
    var t = i/(SEG-1);
    var a = keys[0], b = keys[keys.length-1];
    for (var k=0;k<keys.length-1;k++){
      if (t>=keys[k][0] && t<=keys[k+1][0]){ a=keys[k]; b=keys[k+1]; break; }
    }
    var span = (b[0]-a[0]) || 1;
    var u = Math.min(1, Math.max(0,(t-a[0])/span));
    u = u*u*(3-2*u);
    out.push(a[1] + (b[1]-a[1])*u);
  }
  return out;
}
var TEMPLATES = {
  lump: interpKeys([[0,1.34],[0.5,1.30],[0.85,1.18],[1,1.00]]),
  bowl: interpKeys([[0,0.55],[0.15,0.78],[0.4,1.22],[0.7,1.66],[1,1.98]]),
  cup:  interpKeys([[0,0.80],[0.2,0.92],[0.5,1.03],[0.8,1.11],[1,1.18]]),
  vase: interpKeys([[0,0.80],[0.12,0.97],[0.3,1.36],[0.48,1.60],[0.62,1.24],[0.78,0.62],[0.9,0.60],[1,0.88]])
};
var KIND_NAME = { lump:"泥团", bowl:"碗", cup:"杯子", vase:"花瓶" };
/* 釉色 = 底色，同一张表：前四色是原釉色，后五色是原底色，选一次管到底——
   wet 是装饰阶段画下面的底色，fired 是同一个颜色烧成后的样子 */
var GLAZES = {
  celadon:{ name:"青瓷",   wet:0x7fa08b, fired:0x64907a, rough:0.32 },
  moon:   { name:"月白",   wet:0xdfe3dd, fired:0xcfd4c8, rough:0.38 },
  tenmoku:{ name:"天目黑", wet:0x38302a, fired:0x241c16, rough:0.22 },
  coral:  { name:"珊瑚红", wet:0xb5502f, fired:0x9c3d20, rough:0.30 },
  paleqing:{ name:"浅青",  wet:0xbcd6c8, fired:0x9dc3ad, rough:0.35 },
  douqing:{ name:"豆青",   wet:0xa9bf9d, fired:0x8cab7c, rough:0.35 },
  sky:    { name:"天蓝",   wet:0xa9c8e0, fired:0x84abd0, rough:0.35 },
  peacock:{ name:"孔雀蓝", wet:0x2e6f8e, fired:0x1f5878, rough:0.30 },
  cream:  { name:"米黄",   wet:0xe6c9a8, fired:0xd7af83, rough:0.38 },
  pink:   { name:"淡陶粉", wet:0xe3b7a7, fired:0xd29884, rough:0.38 },
  ginger: { name:"姜黄",   wet:0xd9a441, fired:0xbd8627, rough:0.36 },
  grey:   { name:"青灰",   wet:0x8a97a5, fired:0x6d7d8c, rough:0.34 },
  fenqing:{ name:"粉青",   wet:0xa8c8bc, fired:0x8fb5a3, rough:0.34 },
  jilan:  { name:"深海蓝",   wet:0x2c4a7c, fired:0x203863, rough:0.30 },
  tianbai:{ name:"甜白",   wet:0xf2efe6, fired:0xe9e4d4, rough:0.36 },
  langyao:{ name:"郎窑红", wet:0x9e2b25, fired:0x841d16, rough:0.28 },
  qiepi:  { name:"茄皮紫", wet:0x5d4a72, fired:0x483a5c, rough:0.30 },
  chayemo:{ name:"茶叶末", wet:0x5f6638, fired:0x4c5429, rough:0.40 },
  /* Phase 3 经营解锁大师釉：静态注册保证跨存档读档永不丢作品，解锁门控在选釉 UI 层处理 */
  ruyao:  { name:"天青汝窑", wet:0x93b8ba, fired:0x769fa3, rough:0.26, unlockable: true },
  yaobian:{ name:"曜变星夜", wet:0x2b3658, fired:0x1b2442, rough:0.18, unlockable: true },
  junhong:{ name:"钧窑玫瑰", wet:0x9a4c6e, fired:0x7d3657, rough:0.25, unlockable: true },
  jinshan:{ name:"金缮碎玉", wet:0xd8c8a2, fired:0xc4af82, rough:0.24, unlockable: true }
};
var CLAY = 0xa9714b;

/* 五种手形 = 五种工具：sigma 影响高度范围，rate 塑形强度，curl 是影子手的指弯目标 */
var TOOLS = {
  flat: { name:"平掌",   sigma:0.17, rate:0.55, curl:[0.06,0.06,0.06,0.06], thumb:0.10 },
  cup:  { name:"杯掌",   sigma:0.115, rate:0.85, curl:[0.45,0.45,0.45,0.45], thumb:0.35 },
  pinch:{ name:"捏壁",   sigma:0.06, rate:1.20, curl:[0.78,0.30,0.30,0.35], thumb:0.82 },
  tips: { name:"指尖团", sigma:0.055, rate:0.95, curl:[0.90,0.90,0.90,0.90], thumb:0.60 },
  hook: { name:"钩指",   sigma:0.055, rate:1.00, curl:[0.95,0.25,0.25,0.30], thumb:0.30 }
};
var STAGE_TOOL = ["flat", "tips", "pinch", "cup"];   // 各工序默认手形
var STAGE_NAME = ["定中心", "开洞", "提拉", "成型"];

var state = {
  profile: TEMPLATES.lump.slice(),
  mode: "mouse",               // mouse(虚拟双手) | hand(摄像头双手)
  wheelOn: true, speed: 55, force: 55,   // force 不再是独立设置：它就是转速（见 setWheelSpeed）——转得越快塑形改动越大
  glaze: null, phase: "shape", // shape -> glaze -> fired
  firing: -1,
  target: "none",
  anim: null,
  stageIdx: 0, stageProg: 0,   // 工序：0 定中心 1 开洞 2 提拉 3 成型
  centerOff: 1,                // 泥团偏心程度 1→0：刚放上转盘时是偏的，定中心把它扶回正中
  openDepth: 0,                // 开洞深度 0..1
  openActive: false,           // 这一帧「开洞手势」是否做对了（读数面板据此提示）
  heightFactor: 1,             // 提拉长高 1..1.32
  pullPasses: 0, riseAccum: 0,
  stability: 100,
  toolOverride: null,          // null=自动
  drawerOpen: false,
  viewing: false,              // 正在把收藏作品拿在转盘上 360° 查看
  camView: true,               // 是否显示摄像头画面（右上角小窗 + 设置里的预览）；关掉不影响识别
  camPipW: 216,                // 摄像头画面小窗宽度（px）
  shapeLocked: false,          // 点了右下角画板进入装饰后置 true：塑形锁定，不能再捏（换新泥才解锁）
  shapeConfirmed: false,       // 是否已点右下角「捏好了」确认：未确认时画板隐藏、点不到，也进不了装饰（换新泥重置为 false）
  decorLayers: [],             // 旧版整层纹样（仅一键搭配/收藏兼容用）
  paintStrokes: [],            // 釉下彩笔触 [{type:'brush',color,size,pts:[{u,v}]} | {type:'stamp',pattern,color,size,u,v}]
  handGesture: "operate"       // 摄像头模式固定手势：operate=虚拢捧陶 / stopped=五指张开手心朝镜头
};
var decorSel = { pattern:"wave", color:"#2f5d8a", zone:"middle", finish:"paint" };
var brushSel = { mode:"brush", size:14, stampSize:18, eraserSize:30, style:"solid" };
var currentBaseHex = 0xa9714b; // 当前坯体底色（陶土/釉色），装饰贴图以它为底

/* 视角（完整 3D 场景）：球面机位，平滑跟随目标值。
   改 azT / elT 的只有三条路：鼠标拖动坯体以外的画面 / 右键拖动、
   顶部「视角归位」、以及固定的视角手势（单手握拳保持 0.8 秒，azT 步进 45°）。
   手势塑形本身永远不改视角——旧版「双手握拳拖动转视角」已删：
   捏坯时双手攥紧很容易被读成握拳，视角会突然跟着手走（用户反馈） */
var orbit = { az: 0, azT: 0, el: 31, elT: 31, dist: 3.4, distT: 3.4 };
/* 探索模式（退出工作模式）：小陶匠在小屋里走，相机第三人称跟随。
   exYaw/exPitch/exDist 是探索自己的机位，和 orbit 互不干扰，进出模式不丢工作视角 */
var exploreOn = false;
var exYaw = 0, exPitch = 0.33, exDist = 10.5;
var roomLabels = { room1: "拉坯工坊", room2: "迎宾展厅", room3: "雅藏阁", yard: "小院" };
function roomLabelFor(pos){
  return roomLabels[window.__cottageArch?.getRoomZone(pos.x, pos.z)] || roomLabels.room1;
}
function applyCameraLens(){
  if (!camera) return;
  var fov = exploreOn ? (camera.aspect < 1 ? 59 : 47) : (camera.aspect < 1 ? 54 : camera.aspect < 1.45 ? 44 : 38);
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}
var exPos = { x: 0, z: 5.8 };            // 小陶匠脚下位置（y 恒为地板 -2.6）
var exVel = { x: 0, z: 0 };
var exFace = Math.PI;                     // 朝向（弧度，0 = 朝 +z）
var exWalkPhase = 0, exMoveK = 0;         // 走动动画相位 / 移动混合量
var exCamPos = null;                      // 探索相机平滑位置（进模式时重置为瞬时贴合）
var exKeys = {};                          // WASD / 方向键按下状态
var joyVec = { x: 0, y: 0 };              // 触屏摇杆向量（x 右、y 下，-1..1）
var exploreDrag = null;                   // 探索模式下拖动转视角
var tapInfo = null;                       // 轻点判定：按下位置/时间，抬起时没怎么动 = 点了某个物件
var currentInteract = null;               // 当前走近的可交互物件（提示按钮指向它）
var fxList = [];                          // 通用小动画 {t, dur, step(k), done}
function addFx(dur, step, done){ fxList.push({ t: 0, dur: dur, step: step, done: done }); }
/* 陶（转盘中心）在场景中的 z=+1.2。这次按用户要求把房间放大：后墙退到 -7.8（相距 9.0）、
   左右墙 ±10.8、前墙 13.5、天花板抬到 11，制作台离四周都远了。
   不穿模靠 tick 里的相机活动盒：盒子随房间同步放大，相机永远在盒内、墙和贴墙家具在盒外 */
var POT_Z = 1.2;
/* 统一的双手输入：形状公式只准读这里的三个量——
   spacing（两手间距→半径）、tool（手形弯曲→工具）、相对运动（midVel / spacingVel / handDiff）。
   单只手的绝对位置不出现在任何字段里；both=false 时塑形整体暂停。 */
var raw = {   // 适配器（鼠标/触屏/摄像头）写入的原始量
  present:false, both:false, engaged:false, fist:false,
  openPose:false,              // 开洞手势：双手拇指朝下（其余四指蜷紧、拇指伸直朝下，摄像头适配器写入，见 onHandResults）
  pressDepth:0,                // 开洞下压深度 0..1：由双手中点高度 bandT 换算，抬手在上 = 0、压到低位 = 1
  spacing:1.25, bandT:0.45, mid:0.55, midX:0.5,
  toolClass:"cup", toolL:"", toolR:"", curlAvg:0.45,
  handDiff:0, lastUpdate:0
};
var sm = { spacing:1.25, bandT:0.45, mid:0.55, midVel:0, spacingVel:0, handDiff:0, curl:0.45 };
var prevRaw = null;

function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }

/* ================= 声音：背景音乐（WebAudio 合成）+ 摸猫音效（真实录音） =================
   背景音乐是一段五声音阶拨弦 + 垫音循环；
   浏览器不允许没点过页面就出声，所以第一次 pointerdown 才建 AudioContext 并开播。
   摸猫音效是真实录音文件（见下方 playCatSound 处的来源说明），不是合成声。
   顶部「🔊 声音」一个开关管全部；关掉后定时器停、增益归零、录音也不播 */
var audioCtx = null, bgmGain = null, sfxGain = null, bgmTimer = null, bgmStep = 0, bgmStarted = false;
var soundOn = true;
try { soundOn = localStorage.getItem("ceramics.solo.sound") !== "off"; } catch {}
installPotterySounds(() => soundOn && audioCtx ? { ctx: audioCtx, output: sfxGain } : null);
function ensureAudio(){
  if (!audioCtx){
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audioCtx = new AC();
      bgmGain = audioCtx.createGain(); bgmGain.gain.value = soundOn ? 0.34 : 0;
      bgmGain.connect(audioCtx.destination);
      sfxGain = audioCtx.createGain(); sfxGain.gain.value = soundOn ? 0.7 : 0;
      sfxGain.connect(audioCtx.destination);
    } catch (e) { return false; }
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return true;
}
var BGM_SCALE = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];   // C 大调五声
var BGM_MELODY = [0, 2, 4, 3, 5, 4, 2, 1, 0, 2, 3, 4, 6, 5, 4, 2];
function bgmPluck(freq, t, vol, dur){
  var o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = "triangle"; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bgmGain);
  o.start(t); o.stop(t + dur + 0.05);
}
function bgmPad(freqs, t, dur){
  freqs.forEach(function(f){
    var o = audioCtx.createOscillator(), g = audioCtx.createGain(), fl = audioCtx.createBiquadFilter();
    o.type = "sine"; o.frequency.value = f;
    fl.type = "lowpass"; fl.frequency.value = 700;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(fl); fl.connect(g); g.connect(bgmGain);
    o.start(t); o.stop(t + dur + 0.05);
  });
}
function startBgm(){
  if (bgmStarted || !soundOn) return;
  if (!ensureAudio()) return;
  bgmStarted = true;
  /* 音乐真的开始播了，按钮文字跟着变，让人一眼确认「有音乐、在放」；
     上一版音量压到 0.14 又没有任何播放提示，用户根本听不见也看不出来 */
  var sb = $("soundBtn"); if (sb) sb.title = "音乐播放中";
  bgmTimer = setInterval(function(){
    if (!audioCtx || !soundOn) return;
    var t = audioCtx.currentTime + 0.05;
    var step = bgmStep++;
    var mi = BGM_MELODY[step % BGM_MELODY.length];
    bgmPluck(BGM_SCALE[mi], t, 0.30, 1.6);
    if (step % 2 === 0) bgmPluck(BGM_SCALE[(mi + 2) % BGM_SCALE.length] / 2, t + 0.24, 0.13, 1.8);
    if (step % 16 === 0) bgmPad([130.81, 196.00, 261.63], t, 7.2);
    if (step % 16 === 8) bgmPad([110.00, 164.81, 220.00], t, 7.2);
  }, 450);
}
/* 摸猫音效 = 真实录音（按用户要求，不再用任何合成声冒充猫叫）：
   · data:application/octet-stream;base64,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I0+epNKCi0bDWwrXrQ6SJFnS8EBJEAmHsXKYLCiJAFiQsiLSGNSUhjE0sAwQqBXJEhTWggDAwzEctkMyK4Trztlh40I2ndlLq8CpWLpYifYEaMGmgyoJ0A0LSxGKV4wdQVPwQIjTAuxKLx9E0zE5Ii1C8zCXyaszg3E8nErIQil0NBIyvE6zGTUfJNzWptIZbBPMQz0rF6DfiZrZKwqp7mN7B6SSq9ddVErCoEajaTR5ZZYuIiVVSbSqTz8U0S4VQMtr9pJMhxFGDZ17aKSbaUpgfkSBqCjpJpEkRCFZqDgGQcUNki2GBGQW05krJlUBKEmThcl2aJcXqdfML6ZCob85VDCsuTJi4esLymXz2z3/+5Bk4QD2DGjQeyxMWAAADSAAAAEXKaM3rTEvIAAANIAAAATatisPVuZttZ0vtxXvgnTZO1vh8hzk9cHJ6xXzCvEh6bojt47evWGCy5gWlbHa6Y4jF4z6DqI7t22sWLmK+xTdKxtW1mDFiwo0Le67y9gWjxW6W8V82zQZp9arnGa6vCpGYcPo1YrFI+lkt3zl8+uY2o0keDiLmLWF65gpMxERDszw8Oz7ZtsAAAAAGtQAqA8aEjCQJMbkomGYQLnzShTULIoCVGWEKpw6xVnSDKhVwiRE2AzHWdz7S7LaXUxTYVKijxX+HFXKZbUMKFGWsvL2hxG2Z8xT1pXOK6+f7Vzq2N1g5i7J/5UC/////srqTEFNRTMuMTAwqqqqqqqqqqqqqqqqqqpAAAVQESVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+4Bk4gAGE2jNbWXgCAAADSCgAAEOPKcn+ceAAAAANIMAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EGTgj/AvAsOvDAAMAAANIOAAAQAAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV — 真猫叫录音（Wikimedia Commons「Meow.ogg」，Dan Crosby 录制，CC BY-SA 3.0）
   · data:application/octet-stream;base64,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zFDZxqCjlSpXwW/LoZUvaw9qZS1FHW0h+BnhcxK2JOrSODA6QFdrbNJlpLxP9D0atUkzJINkPI9T1a8qv9l/McJVjjVtbz3+sv+au/j//+9ZZf+////X/z8+Vu/z//vcPqVP//5v/338v/H89frf5//42M88sL+QLmFlhFiKRt//jweDR1N0BkRkRZKkwCAAAABJlgcIRwwOPfYQMxmABMfpdycKhLaynnmIhIGCyycwoULmyDGLGtMiQAiAP2ifWfWgbGpoBIhExcgyiZxIoHEjdJzQR+YIikwy2lRUyGgnURMT//uQxPYAFFDDN/m8AAOeLaW/O5AAuRYoFcx//0zM3UX30H7nrnutsssaIAAAAAOKWCI51ybqnrIp9mqMkiRfIcKLUDSYHLk0QYEfkIChwt0lTZzBfty1nCEAOdJWksvl7ovmom3aRRqX2bFeMyfK/LnKZ1m6GeFiYoJ+/yUSF5kTnei2oavyW323rW7WtY2vytAZiPZ//////i8DZld4eFn+/AATEgst0OpG0pEqCIPEwiywy8uo09rBdJ0UwS+wtpKA5lUaM6VRaKan+rNs1YVqOcKDK4vnrdR9Di5pa2d4tivziltb1Hp4X9vbH/rrdceegZBOOhAjM0Q7u24wWkmEXaauACq0NaWMwlvmUoqvo052QwCBQMgHRJETj0XyW3NInGJo0+en//Q1QEB6TEFNRTMuMTAwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqoAABQFN1UxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//tgxPcADcDFL/m5gAHnlKY3NYAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//swxPsAS5SxQ/2HgCjdD6Y9gwmtVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxNkDwKQHGqGEACgAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU= — 真猫呼噜录音（Wikimedia Commons「Whiskers' purr」，Adam Cuerden 录制，
     公共领域；原录音 10.7 秒，截取开头 3.2 秒并做了淡入淡出）
   两个文件随页面一起发布在本 artifact 的 assets/ 里，摸猫时直接播放录音 */
var catMeowAudio = new Audio("data:application/octet-stream;base64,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I0+epNKCi0bDWwrXrQ6SJFnS8EBJEAmHsXKYLCiJAFiQsiLSGNSUhjE0sAwQqBXJEhTWggDAwzEctkMyK4Trztlh40I2ndlLq8CpWLpYifYEaMGmgyoJ0A0LSxGKV4wdQVPwQIjTAuxKLx9E0zE5Ii1C8zCXyaszg3E8nErIQil0NBIyvE6zGTUfJNzWptIZbBPMQz0rF6DfiZrZKwqp7mN7B6SSq9ddVErCoEajaTR5ZZYuIiVVSbSqTz8U0S4VQMtr9pJMhxFGDZ17aKSbaUpgfkSBqCjpJpEkRCFZqDgGQcUNki2GBGQW05krJlUBKEmThcl2aJcXqdfML6ZCob85VDCsuTJi4esLymXz2z3/+5Bk4QD2DGjQeyxMWAAADSAAAAEXKaM3rTEvIAAANIAAAATatisPVuZttZ0vtxXvgnTZO1vh8hzk9cHJ6xXzCvEh6bojt47evWGCy5gWlbHa6Y4jF4z6DqI7t22sWLmK+xTdKxtW1mDFiwo0Le67y9gWjxW6W8V82zQZp9arnGa6vCpGYcPo1YrFI+lkt3zl8+uY2o0keDiLmLWF65gpMxERDszw8Oz7ZtsAAAAAGtQAqA8aEjCQJMbkomGYQLnzShTULIoCVGWEKpw6xVnSDKhVwiRE2AzHWdz7S7LaXUxTYVKijxX+HFXKZbUMKFGWsvL2hxG2Z8xT1pXOK6+f7Vzq2N1g5i7J/5UC/////srqTEFNRTMuMTAwqqqqqqqqqqqqqqqqqqpAAAVQESVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+4Bk4gAGE2jNbWXgCAAADSCgAAEOPKcn+ceAAAAANIMAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EGTgj/AvAsOvDAAMAAANIOAAAQAAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV");
catMeowAudio.preload = "auto"; catMeowAudio.volume = 0.9;
var catPurrAudio = new Audio("data:application/octet-stream;base64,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zFDZxqCjlSpXwW/LoZUvaw9qZS1FHW0h+BnhcxK2JOrSODA6QFdrbNJlpLxP9D0atUkzJINkPI9T1a8qv9l/McJVjjVtbz3+sv+au/j//+9ZZf+////X/z8+Vu/z//vcPqVP//5v/338v/H89frf5//42M88sL+QLmFlhFiKRt//jweDR1N0BkRkRZKkwCAAAABJlgcIRwwOPfYQMxmABMfpdycKhLaynnmIhIGCyycwoULmyDGLGtMiQAiAP2ifWfWgbGpoBIhExcgyiZxIoHEjdJzQR+YIikwy2lRUyGgnURMT//uQxPYAFFDDN/m8AAOeLaW/O5AAuRYoFcx//0zM3UX30H7nrnutsssaIAAAAAOKWCI51ybqnrIp9mqMkiRfIcKLUDSYHLk0QYEfkIChwt0lTZzBfty1nCEAOdJWksvl7ovmom3aRRqX2bFeMyfK/LnKZ1m6GeFiYoJ+/yUSF5kTnei2oavyW323rW7WtY2vytAZiPZ//////i8DZld4eFn+/AATEgst0OpG0pEqCIPEwiywy8uo09rBdJ0UwS+wtpKA5lUaM6VRaKan+rNs1YVqOcKDK4vnrdR9Di5pa2d4tivziltb1Hp4X9vbH/rrdceegZBOOhAjM0Q7u24wWkmEXaauACq0NaWMwlvmUoqvo052QwCBQMgHRJETj0XyW3NInGJo0+en//Q1QEB6TEFNRTMuMTAwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqoAABQFN1UxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//tgxPcADcDFL/m5gAHnlKY3NYAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//swxPsAS5SxQ/2HgCjdD6Y9gwmtVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxNkDwKQHGqGEACgAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=");
catPurrAudio.preload = "auto"; catPurrAudio.volume = 0.55;
function playCatSound(){
  if (!soundOn) return;
  try {
    catMeowAudio.currentTime = 0;
    var p = catMeowAudio.play(); if (p && p.catch) p.catch(function(){});
    setTimeout(function(){
      if (!soundOn) return;
      try {
        catPurrAudio.currentTime = 0;
        var p2 = catPurrAudio.play(); if (p2 && p2.catch) p2.catch(function(){});
      } catch (e2) {}
    }, 380);
  } catch (e) {}
}
document.addEventListener("pointerdown", startBgm);
document.addEventListener("keydown", startBgm);
/* 摄像头双手横向间距映射：
   · 以镜头内最舒适的自然行程 [HAND_SPAN_MIN=0.17, HAND_SPAN_MAX=0.50]（画面横向比例）
     完整映射到 [R_MIN, R_MAX]：
     - 两手靠拢到约 17% 画面宽度（无需贴紧遮挡）即可顺滑收至最细 R_MIN (0.30)；
     - 两手张开到约 50% 画面宽度（仍稳稳留在画面内不丢追踪）即可顺滑拉至最宽 R_MAX (2.15)；
   · 中段线性顺滑，两端自然饱和，不会拉不到头也不会卡在半途。 */
var HAND_SPAN_MIN = 0.17, HAND_SPAN_MAX = 0.50;
function remapSpacing(v){
  var t = clamp((v - R_MIN) / (R_MAX - R_MIN), 0, 1);
  return R_MIN + t * (R_MAX - R_MIN);
}
function mapHandSpanToSpacing(spanX){
  var t = clamp((spanX - HAND_SPAN_MIN) / (HAND_SPAN_MAX - HAND_SPAN_MIN), 0, 1);
  return R_MIN + t * (R_MAX - R_MIN);
}
function rmsDiff(a, b){ var s=0; for (var i=0;i<SEG;i++){ var d=a[i]-b[i]; s+=d*d; } return Math.sqrt(s/SEG); }
function classify(){
  var best="lump", bd=1e9;
  for (var k in TEMPLATES){ var d=rmsDiff(state.profile, TEMPLATES[k]); if (d<bd){ bd=d; best=k; } }
  return best;
}
function similarity(){
  if (state.target==="none") return null;
  var d = rmsDiff(state.profile, TEMPLATES[state.target]);
  return clamp(Math.round(100 - d*72), 0, 100);
}
function effTool(){
  if (state.toolOverride) return state.toolOverride;
  if (state.mode === "hand" && raw.both) return raw.toolClass;
  return STAGE_TOOL[state.stageIdx] || "cup";
}

/* ================= Three.js 场景（机位固定） ================= */
function $(id){ return document.getElementById(id); }
var stageEl = $("stage");
var potMesh=null, rimDisc=null, innerDisc=null, innerWall=null, innerWallMat=null, bandRing=null, mat=null, spinning=null, potGroup=null;
var shelfGroup=null, shelfSlots=[];   // 后墙正中的固定展示架（摆上去的成品会出现在这里）
/* 小屋精修二期登记表：场景块里建好的物件把自己登记到这里，
   探索模式（走动 / 碰撞 / 互动 / 逐帧动画）只读这些表，不回头翻场景代码 */
var lampParts=[];        // 吊灯 {bulbMat, light}
var stringBulbs=[];      // 串灯 + 展示架灯串的灯泡材质（一起开关）
var plantGroups=[];      // 绿植组（互动时摇一摇）
var paneMats=[];         // 窗玻璃材质 {mat, day}（白天 / 黄昏切换）
var interactives=[];     // 可交互物件 {obj, x, z, radius, label, action, exploreOnly}
var exColliders=[];      // 探索走动的圆形障碍 {x, z, r}
var exBoxes=[];          // 探索走动的矩形障碍 {minX, maxX, minZ, maxZ}
var explorerRig=null;    // 小陶匠 {group, bodyG, legL, legR, armL, armR, headG}
var potterAutoTickFn=null; // 小陶匠自动引导走位逐帧钩子（去窑炉 / 去展示架）
var potterAutoTarget=null;
var autoStudioDoor=false;
var storyDoorSet=null;   // 店门铰链动画接口（标题镜头穿门进出复用）
var catRig=null;         // 地毯上的猫 {group, body, headG, tail}
var cottageTickFn=null;  // 场景块赋值的逐帧钩子（探索走动/相机/猫呼吸），tick 里调用
var titleCamFn=null;     // 场景块赋值的标题镜头钩子（门外待机 / 推进穿门进店 / 倒着出门回菜单）
var regInteractive=null; // 场景块赋值的可交互物件登记函数（函数顶层声明，避免严格 ES 模块块级作用域报错）
var titleCam={ mode:"title", startedAt:0, doorStartAngle:0, onDone:null };
var handL=null, handR=null;      // 半透明影子手已按需求整体删除：鼠标模式只留指尖小点 + 细圈，不再建任何假手模型
var cursorDotL=null, cursorDotR=null;  // 鼠标模式的两个指尖小点光标
var paintGhost=null, paintGhostDisc=null;  // 绘画虚影：贴在陶面上的半透明圈，落笔前先预览落点和大小
var updatePotGeometry=null;      // 提升到外层作用域，tick() 在初始化块外调用
var glazeMat=null;               // 同上：釉面材质工厂在三维初始化块里赋值，块外的 makeShelfMesh 要用
var resizeStage, reducedPixels = false;
var threeOK = typeof THREE !== "undefined";
if (!threeOK){
  $("fallback").style.display = "grid";
} else {
  var renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, powerPreference:"high-performance" });
  var detectedGpuRenderer = detectGpuRenderer(renderer.getContext());
  var perfEnv = {
    gpuRenderer: detectedGpuRenderer,
    deviceMemory: typeof navigator !== "undefined" ? (navigator.deviceMemory || 0) : 0,
    hardwareConcurrency: typeof navigator !== "undefined" ? (navigator.hardwareConcurrency || 0) : 0,
    isMobile: typeof window !== "undefined" && !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
  };
  var perfState = resolveActivePreset(readSavedQualityPreference(), perfEnv);
  /* 曝光压低 + 按显卡画质档位自动限像素比与阴影分辨率，避免核显/高分屏笔记本卡顿 */
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = !!perfState.preset.shadows;
  renderer.shadowMap.type = perfState.effectiveId === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.domElement.className = "gl";
  stageEl.insertBefore(renderer.domElement, stageEl.firstChild);

  var scene = new THREE.Scene();
  /* 背景用饱和一点的暖鼠尾草绿：上一版近白的浅绿被 ACES 再去饱和，整个画面发雾、没层次 */
  scene.background = new THREE.Color(0xc4d8ba);
  /* 机位：球面轨道，默认微微俯视（约 17°），能看到口沿与内壁；
     az/el 由 orbit 目标值驱动：鼠标拖动画面、或单手握拳保持 0.8 秒步进切换，即可转着看整个 3D 场景 */
  var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 2.0, 4.8);
  camera.lookAt(0, 0.85, 1.2);

  var ambLight = new THREE.AmbientLight(0xfff2df, 0.42 + (perfState.preset.ambientBoost || 0));
  scene.add(ambLight);
  var key = new THREE.DirectionalLight(0xfff1da, 0.8);
  key.position.set(4, 9, 5); key.castShadow = !!perfState.preset.shadows;
  key.target.position.set(0, 0, POT_Z); scene.add(key.target);
  /* 阴影相机框住主活动区，贴图分辨率随画质档位自适应（512 / 1024） */
  key.shadow.mapSize.set(perfState.preset.shadowMapSize, perfState.preset.shadowMapSize);
  key.shadow.camera.left = -14; key.shadow.camera.right = 14;
  key.shadow.camera.top = 16; key.shadow.camera.bottom = -12;
  key.shadow.camera.near = 1; key.shadow.camera.far = 36;
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 2;
  scene.add(key);
  var fill = new THREE.PointLight(0xcfe4ff, 0.16, 30);
  fill.position.set(-6, 3, -3); fill.visible = !!perfState.preset.roomLights; scene.add(fill);

  /* ---- 程序纹理（建模大修）：木纹 / 地板拼板 / 墙面肌理 / 砖缝 / 织物 / 陶面颗粒
     全部用 Canvas 现画，不引外部图片；同一种颜色不再是一块死色平面 ---- */
  function makeCanvasTex(w, h, draw, rx, ry){
    var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    draw(cv.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1);
    t.anisotropy = 4;
    return t;
  }
  function grainDraw(base, streak, n, alpha){
    return function(c, w, h){
      c.fillStyle = base; c.fillRect(0, 0, w, h);
      for (var i = 0; i < n; i++){
        var y = Math.random() * h, len = w * (0.35 + Math.random() * 0.65), x = Math.random() * w * 0.4;
        c.strokeStyle = streak; c.globalAlpha = alpha * (0.4 + Math.random() * 0.6);
        c.lineWidth = 0.6 + Math.random() * 1.8; c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + len * 0.3, y + (Math.random() - 0.5) * 5, x + len * 0.7, y + (Math.random() - 0.5) * 5, x + len, y);
        c.stroke();
      }
      c.globalAlpha = 1;
      for (var k = 0; k < 3; k++){ /* 木节 */
        var kx = Math.random() * w, ky = Math.random() * h;
        c.strokeStyle = streak; c.globalAlpha = alpha + 0.05;
        for (var r = 2; r < 9; r += 2){ c.beginPath(); c.ellipse(kx, ky, r * 1.5, r, 0.3, 0, Math.PI * 2); c.stroke(); }
      }
      c.globalAlpha = 1;
    };
  }
  var texWoodLight = makeCanvasTex(512, 512, grainDraw("#e9d9b8", "#b98a56", 90, 0.16), 1, 1);
  var texWoodGreen = makeCanvasTex(512, 512, grainDraw("#63917a", "#3f6d58", 70, 0.14), 1, 1);
  var texFloor = makeCanvasTex(512, 512, function(c, w, h){
    c.fillStyle = "#cf9f68"; c.fillRect(0, 0, w, h);
    var rows = 4, rh = h / rows;
    for (var r2 = 0; r2 < rows; r2++){
      c.fillStyle = ["#d3a76e", "#c99a5f", "#d8ae74", "#c7955c"][r2]; c.fillRect(0, r2 * rh, w, rh);
      for (var i = 0; i < 26; i++){
        var y = r2 * rh + Math.random() * rh;
        c.strokeStyle = "#a87c46"; c.globalAlpha = 0.10 + Math.random() * 0.12; c.lineWidth = 0.7 + Math.random() * 1.4;
        c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 3, w * 0.7, y - 3, w, y); c.stroke();
      }
      c.globalAlpha = 1; c.fillStyle = "rgba(90,55,20,0.55)"; c.fillRect(0, r2 * rh, w, 2.5);
      c.fillRect(((r2 * 197) % w), r2 * rh, 2.5, rh);
    }
  }, 5, 5);
  var texWall = makeCanvasTex(512, 512, function(c, w, h){
    c.fillStyle = "#f6efe0"; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 5200; i++){
      c.fillStyle = Math.random() > 0.5 ? "rgba(190,170,140,0.07)" : "rgba(255,255,255,0.10)";
      c.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
    for (var s = 0; s < 7; s++){
      c.fillStyle = "rgba(180,160,130,0.05)";
      c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 30 + Math.random() * 60, 18 + Math.random() * 36, Math.random(), 0, Math.PI * 2); c.fill();
    }
  }, 4, 2);
  var texBrick = makeCanvasTex(512, 512, function(c, w, h){
    c.fillStyle = "#8a6248"; c.fillRect(0, 0, w, h);
    var bh = 42, bw = 104;
    for (var row = 0; row * bh < h; row++){
      var off = (row % 2) * bw / 2;
      for (var col = -1; col * bw < w + bw; col++){
        var bx = col * bw + off, by = row * bh;
        c.fillStyle = ["#b0704f", "#a56645", "#b87855", "#9c5f3e"][(row * 7 + col + 9) % 4];
        c.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
        c.fillStyle = "rgba(255,220,190,0.10)"; c.fillRect(bx + 3, by + 3, bw - 6, 5);
        c.fillStyle = "rgba(40,15,5,0.16)"; c.fillRect(bx + 3, by + bh - 9, bw - 6, 6);
        for (var n2 = 0; n2 < 14; n2++){ c.fillStyle = "rgba(60,25,10,0.10)"; c.fillRect(bx + 4 + Math.random() * (bw - 10), by + 4 + Math.random() * (bh - 10), 2, 2); }
      }
    }
  }, 2, 2);
  var texFabric = makeCanvasTex(256, 256, function(c, w, h){
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, w, h);
    for (var y = 0; y < h; y += 3){ c.fillStyle = "rgba(90,80,70,0.10)"; c.fillRect(0, y, w, 1); }
    for (var x = 0; x < w; x += 3){ c.fillStyle = "rgba(90,80,70,0.07)"; c.fillRect(x, 0, 1, h); }
  }, 3, 3);
  /* 陶面凹凸（材质纠正）：旧版除了颗粒还每 7px 画一道硬横纹，重复 3 次贴到小陶上
     就是一圈圈粗棱，再加上过大的 bumpScale，釉面看着像粗布 / 亚麻——用户报的
     「陶瓷制品被做成亚麻制」主要就是它。上一版只留细颗粒（3200 个 1px 点、灰度差 ±10），
     但这批点就是用户这次报的「坑坑洼洼的斑点」：凹凸贴图里的每个灰点都会被光照
     算成一个小坑/小包，3200 个点重复贴满陶面、再被展示特写放大，就是满身麻点。
     现在点数压到 700、灰度差压到 ±4，且上釉分支的 bumpScale 再降到 0.02——
     釉面基本回归光滑，只在掠射光下留一丝若有若无的橘皮感，不再有麻点 */
  var texCeramicBump = makeCanvasTex(256, 256, function(c, w, h){
    c.fillStyle = "#808080"; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 700; i++){
      var g = 124 + Math.floor(Math.random() * 9);
      c.fillStyle = "rgb(" + g + "," + g + "," + g + ")";
      c.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    }
  }, 2, 1);
  var texMetalBrush = makeCanvasTex(256, 256, function(c, w, h){
    c.fillStyle = "#8a8178"; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 300; i++){
      var y2 = Math.random() * h;
      c.strokeStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.10)" : "rgba(30,25,20,0.10)";
      c.lineWidth = 0.7; c.beginPath(); c.moveTo(0, y2); c.lineTo(w, y2 + (Math.random() - 0.5) * 3); c.stroke();
    }
  }, 2, 2);
  function fabricMat(hex, rough){
    /* 织物凹凸只许用在真布料上（衬衫 / 围裙 / 裤子 / 领口袖口 / 叠布 / 布面书封），
       bumpScale 从 0.6 压到 0.22：织纹是隐隐的，不再是一张罩住全身的格网。
       皮肤、头发、鞋、猫毛、书页、树叶以前全误用了这张亚麻格纹，一并在各处摘掉 */
    return new THREE.MeshStandardMaterial({ color: hex, roughness: rough || 0.85, bumpMap: texFabric, bumpScale: 0.22 });
  }
  /* 釉面陶瓷材质（全屋陶器统一走这里）：上过釉的陶是硬、滑、反光的——
     MeshPhysicalMaterial 带清漆层（clearcoat），粗糙度压低，凹凸只用细颗粒图、强度 0.08；
     没上釉的生坯（rough > 0.7）走哑光分支：粗糙度照旧、无清漆，同样只有细颗粒 */
  glazeMat = function(color, rough, opts){
    opts = opts || {};
    if (rough > 0.7){
      return new THREE.MeshStandardMaterial({ color: color, roughness: rough, side: opts.side || THREE.FrontSide, bumpMap: texCeramicBump, bumpScale: 0.05 });
    }
    return new THREE.MeshPhysicalMaterial({
      color: color, roughness: Math.min(rough, 0.38), side: opts.side || THREE.FrontSide,
      clearcoat: 0.65, clearcoatRoughness: 0.28,
      bumpMap: texCeramicBump, bumpScale: 0.02,
      map: opts.map || null
    });
  };

  /* ---- 陶艺工作室环境：木桌、墙面地板、置物架上的成品陶、亮窗、地面大罐 ---- */
  var woodMat = new THREE.MeshStandardMaterial({ map: texWoodLight, roughness: 0.65, bumpMap: texWoodLight, bumpScale: 0.25 });
  var woodDark = new THREE.MeshStandardMaterial({ map: texWoodGreen, roughness: 0.7, bumpMap: texWoodGreen, bumpScale: 0.2 });
  var wallMat = new THREE.MeshStandardMaterial({ map: texWall, roughness: 0.95, bumpMap: texWall, bumpScale: 0.3 });
  var floorMat = new THREE.MeshStandardMaterial({ map: texFloor, roughness: 0.85, bumpMap: texFloor, bumpScale: 0.3 });
  var mintMat = new THREE.MeshStandardMaterial({ color:0xa9cbb0, roughness:0.9, bumpMap: texWall, bumpScale: 0.25 });
  var skyMat = new THREE.MeshStandardMaterial({ color:0xa8c8e2, roughness:0.9, bumpMap: texWall, bumpScale: 0.25 });

  wallMat.transparent = true; mintMat.transparent = true; skyMat.transparent = true;
  var backWall = new THREE.Mesh(new THREE.PlaneGeometry(23.4, 9.6), wallMat);
  /* 后墙退到 -7.8：陶（z=+1.2）到墙 9.0，台离墙远了；贴墙的架子、窗、装饰板、踢脚线
     和串灯这次全部跟着墙一起移到新位置（见各处坐标），不会留在半空 */
  backWall.position.set(-0.9, 2.2, -7.8); backWall.receiveShadow = true; scene.add(backWall);
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(23.4, 22.8), floorMat);
  floor.rotation.x = -Math.PI/2; floor.position.set(-0.9, -2.6, 3.6); floor.receiveShadow = true; scene.add(floor);
  var rug = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshStandardMaterial({ color:0x8fb996, roughness:1 }));
  /* 白墙上的浅绿 / 浅蓝装饰板：小店的清新感主要靠这几块 */
  var archOldParts = [];
  var decorPots = { backL1: [], backL2: [], backR1: [], backR2: [], left1: [], left2: [], right1: [], right2: [], front1: [] };
  var artFrames = [];
  var panelC = new THREE.Mesh(new THREE.BoxGeometry(6.4, 5.2, 0.08), mintMat);
  panelC.position.set(0, 1.9, -7.76); scene.add(panelC); archOldParts.push(panelC);
  var panelL = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.4, 0.08), skyMat);
  panelL.position.set(-6.4, 1.7, -7.76); scene.add(panelL); archOldParts.push(panelL);
  var panelR = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.4, 0.08), skyMat);
  panelR.position.set(6.4, 1.7, -7.76); scene.add(panelR); archOldParts.push(panelR);
  /* 两盏吊灯改成暖光灯管：横置的发光管 + 一圈光晕（径向渐变贴图精灵）+ 落在地板上的
     暖光池（同款渐变圆片），不再是旧的锥形灯罩 + 灯泡球。点光源是真的，光会落在屋里。
     登记进 lampParts，探索模式里点它循环切换：暖光 → 白光 → 关（见 toggleLamps） */
  function makeGlowTexture(){
    var cv = document.createElement("canvas"); cv.width = 128; cv.height = 128;
    var c = cv.getContext("2d");
    var grd = c.createRadialGradient(64, 64, 2, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,0.9)");
    grd.addColorStop(0.35, "rgba(255,255,255,0.35)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = grd; c.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }
  var glowTex = makeGlowTexture();
  [-2.6, 2.6].forEach(function(lx){
    var lg = new THREE.Group(); lg.position.set(lx, 0, -1.2);
    var oldL = [];
    var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.02,2.0,6), woodDark);
    cord.position.set(0, 6.0, 0); lg.add(cord); oldL.push(cord);
    var canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.42, 0.14, 20), new THREE.MeshStandardMaterial({ color:0x63917a, roughness:0.5 }));
    canopy.position.set(0, 4.98, 0); lg.add(canopy); oldL.push(canopy);
    var tubeMat = new THREE.MeshBasicMaterial({ color:0xffe9bb });
    var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.55, 14), tubeMat);
    tube.rotation.z = Math.PI / 2; tube.position.set(0, 4.82, 0); lg.add(tube); oldL.push(tube);
    [-0.82, 0.82].forEach(function(cx){
      var cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), new THREE.MeshStandardMaterial({ color:0x54826a, roughness:0.5 }));
      cap.position.set(cx, 4.82, 0); lg.add(cap); oldL.push(cap);
    });
    var haloMat = new THREE.SpriteMaterial({ map: glowTex, color:0xffd9a0, transparent:true, opacity:0.55, depthWrite:false, blending:THREE.AdditiveBlending });
    var halo = new THREE.Sprite(haloMat);
    halo.scale.set(3.1, 3.1, 1); halo.position.set(0, 4.82, 0); lg.add(halo);
    var poolMat = new THREE.MeshBasicMaterial({ map: glowTex, color:0xffc98a, transparent:true, opacity:0.34, depthWrite:false });
    var pool = new THREE.Mesh(new THREE.CircleGeometry(2.3, 28), poolMat);
    pool.rotation.x = -Math.PI / 2; pool.position.set(lx, -2.565, -1.2); scene.add(pool);
    var pl = new THREE.PointLight(0xffd9a0, 0.55, 12, 2);
    pl.visible = !!perfState.preset.roomLights;
    pl.position.set(0, 4.55, 0); lg.add(pl);
    scene.add(lg);
    lampParts.push({ group: lg, bulbMat: tubeMat, light: pl, haloMat: haloMat, poolMat: poolMat, oldParts: oldL });
  });
  /* 叶片簇（建模大修）：不再是几团圆球——每片叶子是压扁拉长的叶形，
     带叶柄、朝向和大小各不相同，深浅两层绿色错开 */
  function makeLeafCluster(seed){
    var g = new THREE.Group();
    var lm1 = new THREE.MeshStandardMaterial({ color:0x5c9673, roughness:0.75 });
    var lm2 = new THREE.MeshStandardMaterial({ color:0x74ad83, roughness:0.75 });
    var stemMat = new THREE.MeshStandardMaterial({ color:0x4a7a58, roughness:0.85 });
    var rnd = seed || 1;
    function rndf(){ rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; }
    for (var li2 = 0; li2 < 11; li2++){
      var ang = rndf() * Math.PI * 2, tilt = 0.35 + rndf() * 0.75, ll = 0.34 + rndf() * 0.3;
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.34, 6), stemMat);
      stem.position.set(Math.cos(ang) * 0.07, 0.16, Math.sin(ang) * 0.07);
      stem.rotation.set(Math.sin(ang) * tilt * 0.5, 0, Math.cos(ang) * tilt * 0.5);
      g.add(stem);
      var leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), li2 % 2 ? lm1 : lm2);
      leaf.scale.set(0.10 + rndf() * 0.05, ll, 0.028);
      leaf.position.set(Math.cos(ang) * (0.13 + rndf() * 0.12), 0.36 + rndf() * 0.3, Math.sin(ang) * (0.13 + rndf() * 0.12));
      leaf.rotation.set(Math.sin(ang) * tilt, ang, Math.cos(ang) * tilt * 0.4);
      leaf.castShadow = true;
      g.add(leaf);
    }
    return g;
  }
  function makeFlowerPot(hex){
    var g = new THREE.Group();
    var pts = [[0.01,0],[0.30,0],[0.36,0.05],[0.40,0.34],[0.44,0.52],[0.46,0.58],[0.40,0.58],[0.37,0.36],[0.33,0.08],[0.01,0.05]].map(function(p){ return new THREE.Vector2(p[0], p[1]); });
    var pot = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), glazeMat(hex, 0.34));
    pot.castShadow = true; g.add(pot);
    var soil = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), new THREE.MeshStandardMaterial({ color:0x5d4630, roughness:1 }));
    soil.rotation.x = -Math.PI / 2; soil.position.y = 0.53; g.add(soil);
    return g;
  }
  /* 角落绿植：统一纳入 plantGroups，自动升级为精制陶盆绿植 GLB 且支持摇一摇 */
  [[-8.4, -3.2], [RIGHT_WALL_PLANT.x, RIGHT_WALL_PLANT.z]].forEach(function(gp, gi){
    var cg = new THREE.Group();
    cg.position.set(gp[0], -2.6, gp[1]);
    cg.scale.setScalar(1.12);
    var potG = makeFlowerPot(gi ? 0xd9c6a5 : 0xffffff);
    cg.add(potG);
    var cl = makeLeafCluster(11 + gi * 37); cl.position.y = 0.55; cl.scale.setScalar(1.25); cg.add(cl);
    plantGroups.push(cg);
    scene.add(cg);
  });
  rug.rotation.x = -Math.PI/2; rug.position.set(0, -2.58, 1.6); rug.receiveShadow = true; scene.add(rug);

  /* 工作台按真实尺寸：150 × 80 cm（5.0 × 2.7 单位），台面高 75 cm（顶面 y=-0.10）；
     桌子和转盘整体在 z=+1.2（POT_Z），离后墙更远，转到后面也撞不上墙 */
  var workbenchOldParts = [];
  var workbenchSlotGroup = new THREE.Group();
  workbenchSlotGroup.position.set(0, -2.6, 1.2);
  scene.add(workbenchSlotGroup);
  var table = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.3, 2.7), woodMat);
  table.position.set(0, -0.25, 1.2); table.castShadow = true; table.receiveShadow = true; scene.add(table); workbenchOldParts.push(table);
  [[-2.2,0.15],[2.2,0.15],[-2.2,2.25],[2.2,2.25]].forEach(function(p){
    var leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 0.3), woodDark);
    leg.position.set(p[0], -1.5, p[1]); leg.castShadow = true; scene.add(leg); workbenchOldParts.push(leg);
    var foot = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.09, 0.4), woodDark);
    foot.position.set(p[0], -2.55, p[1]); scene.add(foot); workbenchOldParts.push(foot);
  });
  /* 工作台结构（建模大修）：台面下围板 + 抽屉（屉面/屉缝/拉手）+ 桌腿横撑 + 下层搁板，
     桌子不再是四条腿顶一块板 */
  [-1, 1].forEach(function(sd){
    var apronB = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.34, 0.07), woodDark);
    apronB.position.set(0, -0.58, 1.2 + sd * 1.18); scene.add(apronB); workbenchOldParts.push(apronB);
    var stretcher = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 1.9), woodDark);
    stretcher.position.set(sd * 2.2, -2.05, 1.2); scene.add(stretcher); workbenchOldParts.push(stretcher);
  });
  var lowShelf = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.09, 2.2), woodMat);
  lowShelf.position.set(0, -1.95, 1.2); lowShelf.receiveShadow = true; scene.add(lowShelf); workbenchOldParts.push(lowShelf);
  var drawer = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.30, 0.05), woodMat);
  drawer.position.set(-1.35, -0.58, 2.40); scene.add(drawer); workbenchOldParts.push(drawer);
  var drawerInset = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.20, 0.02), woodDark);
  drawerInset.position.set(-1.35, -0.58, 2.43); scene.add(drawerInset); workbenchOldParts.push(drawerInset);
  var drawerPull = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ color:0x8a6a34, roughness:0.35, metalness:0.65, map: texMetalBrush }));
  drawerPull.position.set(-1.35, -0.54, 2.46); drawerPull.rotation.z = Math.PI; scene.add(drawerPull); workbenchOldParts.push(drawerPull);
  /* 下层搁板上码着备好的泥饼和一块叠好的擦手布 */
  [-0.5, 0.35].forEach(function(mx){
    var mud = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.33, 0.17, 20), new THREE.MeshStandardMaterial({ color:0xc9a582, roughness:0.95, bumpMap: texCeramicBump, bumpScale: 0.06 }));
    mud.position.set(mx, -1.82, 0.8); mud.castShadow = true; scene.add(mud); workbenchOldParts.push(mud);
  });
  var clothFold = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.10, 0.4), fabricMat(0xe8e2d2, 0.95));
  clothFold.position.set(1.3, -1.85, 1.6); clothFold.rotation.y = 0.3; scene.add(clothFold); workbenchOldParts.push(clothFold);

  function lathePot(pts, color, rough, kind){
    var v = pts.map(function(p){ return new THREE.Vector2(p[0], p[1]); });
    var gMat = glazeMat(color, rough, { side: THREE.DoubleSide });
    var m = new THREE.Mesh(new THREE.LatheGeometry(v, 64), gMat);
    m.castShadow = true;
    /* 口沿补一圈圆润的沿：取轮廓里最高的外侧点（半径 > 0.1 的点中 y 最大者）压一枚同色圆环，
       陶的嘴边不再是 Lathe 切出来的薄边 */
    var topPt = null, footPt = null, maxY = 0;
    pts.forEach(function(p){ if (p[0] > 0.1 && (!topPt || p[1] > topPt[1])) topPt = p; if (p[1] > maxY) maxY = p[1]; });
    for (var fi = 0; fi < pts.length; fi++){ if (pts[fi][0] > 0.1){ footPt = pts[fi]; break; } }
    if (topPt){
      var rim = new THREE.Mesh(new THREE.TorusGeometry(topPt[0], 0.024, 10, 40), gMat);
      rim.rotation.x = Math.PI / 2; rim.position.y = topPt[1];
      m.add(rim);
    }
    /* 底足圈：真实陶器底部有一圈修出来的足，落地不再是一刀切的平底 */
    if (footPt && kind !== "plate"){
      var foot = new THREE.Mesh(new THREE.TorusGeometry(footPt[0] * 0.92, 0.02, 8, 36), gMat);
      foot.rotation.x = Math.PI / 2; foot.position.y = 0.018; m.add(foot);
    }
    /* 器型附件：杯/马克杯加耳把，罐加盖和盖钮，盘加高足——造型差异不只靠轮廓 */
    if (kind === "cup" || kind === "mug"){
      var handle = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.038, 10, 24, Math.PI), gMat);
      handle.position.set(topPt ? topPt[0] + 0.02 : 0.42, maxY * 0.52, 0); handle.rotation.z = -Math.PI / 2;
      handle.castShadow = true; m.add(handle);
    }
    if (kind === "jar"){
      var lid = new THREE.Mesh(new THREE.SphereGeometry(topPt ? topPt[0] * 1.04 : 0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), gMat);
      lid.scale.y = 0.45; lid.position.y = maxY - 0.02; m.add(lid);
      var knob2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), gMat);
      knob2.position.y = maxY + (topPt ? topPt[0] * 0.42 : 0.1); m.add(knob2);
    }
    if (kind === "plate"){
      var pfoot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.09, 24), gMat);
      pfoot.position.y = -0.045; m.add(pfoot);
    }
    return m;
  }
  /* 器型库（建模大修）：十种轮廓各不相同——高颈瓶、圆腹瓶、敞口碗、直筒杯、
     矮胖罐（带盖）、细长瓶、宽口钵、平盘、收腰壶、双耳小坛，不再一个模子改大小 */
  var DECOR = {
    vase: [[0,0],[0.28,0],[0.34,0.03],[0.46,0.14],[0.53,0.36],[0.50,0.55],[0.36,0.72],[0.21,0.84],[0.20,0.94],[0.26,1.02],[0.29,1.06],[0.25,0.96],[0.28,0.78],[0.38,0.55],[0.40,0.34],[0.34,0.16],[0,0.12]],
    vaseTall: [[0,0],[0.24,0],[0.30,0.04],[0.36,0.22],[0.38,0.48],[0.30,0.78],[0.17,1.02],[0.15,1.22],[0.20,1.34],[0.23,1.38],[0.19,1.24],[0.22,1.0],[0.28,0.7],[0.30,0.4],[0.26,0.16],[0,0.12]],
    vaseRound: [[0,0],[0.26,0],[0.42,0.06],[0.56,0.24],[0.58,0.44],[0.46,0.62],[0.28,0.72],[0.24,0.80],[0.30,0.86],[0.27,0.78],[0.32,0.6],[0.40,0.36],[0.32,0.14],[0,0.1]],
    bowl: [[0,0],[0.26,0],[0.30,0.03],[0.44,0.10],[0.58,0.30],[0.66,0.55],[0.68,0.76],[0.70,0.82],[0.64,0.8],[0.56,0.48],[0.42,0.22],[0,0.18]],
    bo: [[0,0],[0.30,0],[0.36,0.04],[0.52,0.16],[0.62,0.42],[0.64,0.66],[0.60,0.66],[0.52,0.36],[0.38,0.16],[0,0.12]],
    cup:  [[0,0],[0.27,0],[0.32,0.04],[0.35,0.10],[0.37,0.5],[0.40,0.92],[0.42,1.0],[0.37,0.98],[0.34,0.5],[0.30,0.14],[0,0.1]],
    mug:  [[0,0],[0.30,0],[0.36,0.04],[0.39,0.12],[0.40,0.55],[0.41,0.88],[0.38,0.88],[0.36,0.5],[0.33,0.16],[0,0.12]],
    jar:  [[0,0],[0.30,0],[0.48,0.08],[0.60,0.28],[0.62,0.48],[0.52,0.64],[0.36,0.72],[0.33,0.76],[0.36,0.72],[0.44,0.56],[0.46,0.34],[0.36,0.14],[0,0.1]],
    bottle: [[0,0],[0.26,0],[0.40,0.08],[0.47,0.30],[0.44,0.52],[0.24,0.68],[0.16,0.82],[0.15,1.06],[0.19,1.14],[0.16,1.04],[0.19,0.8],[0.30,0.55],[0.32,0.3],[0.26,0.12],[0,0.08]],
    plate: [[0,0.06],[0.24,0.06],[0.52,0.10],[0.78,0.20],[0.86,0.30],[0.82,0.30],[0.62,0.18],[0.34,0.12],[0,0.1]],
    urn:  [[0,0],[0.30,0],[0.36,0.04],[0.50,0.18],[0.55,0.42],[0.44,0.66],[0.26,0.78],[0.30,0.86],[0.36,0.90],[0.31,0.82],[0.36,0.64],[0.40,0.4],[0.34,0.16],[0,0.12]]
  };
  var DECOR_SETS = [
    { shelf:[-4.7, 1.5],  pots:[["vaseTall",0x7fb894,0.9,-1.55],["mug",0xffffff,0.85,-0.55],["bowl",0xd97f52,0.95,0.5],["jar",0x84b4d6,0.8,1.5]] },
    { shelf:[-4.7, 2.95], pots:[["bowl",0x74a985,1.0,-1.45],["bottle",0x5f97cc,0.9,-0.4],["cup",0xe9bd5f,0.9,0.65],["plate",0xffffff,0.78,1.55]] },
    { shelf:[4.7, 1.5],   pots:[["cup",0x7fb894,0.9,-1.5],["vaseRound",0xd97f52,0.95,-0.45],["urn",0x84b4d6,0.85,0.6],["mug",0xffffff,0.85,1.5]] },
    { shelf:[4.7, 2.95],  pots:[["vase",0xffffff,0.9,-1.45],["jar",0x7fb894,0.8,-0.35],["bowl",0xd97f52,0.9,0.6],["vaseTall",0x74a985,0.85,1.5]] }
  ];
  var decorKeys = ["backL1", "backL2", "backR1", "backR2"];
  DECOR_SETS.forEach(function(set, setIdx){
    var board = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 0.85), woodMat);
    board.position.set(set.shelf[0], set.shelf[1], -7.35); board.castShadow = true; board.receiveShadow = true; scene.add(board); archOldParts.push(board);
    var boardEdge = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.05, 0.06), woodDark);
    boardEdge.position.set(set.shelf[0], set.shelf[1] - 0.02, -6.94); scene.add(boardEdge); archOldParts.push(boardEdge);
    [-1.9, 0, 1.9].forEach(function(bx2){
      var brk = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.4, 0.55), woodDark);
      brk.position.set(set.shelf[0] + bx2, set.shelf[1] - 0.27, -7.42); scene.add(brk); archOldParts.push(brk);
    });
    set.pots.forEach(function(cfg){
      var pot = lathePot(DECOR[cfg[0]], cfg[1], 0.38, cfg[0]);
      pot.scale.setScalar(cfg[2] * 0.84);
      pot.position.set(set.shelf[0] + cfg[3], set.shelf[1] + 0.07, -7.35);
      scene.add(pot);
      decorPots[decorKeys[setIdx]].push(pot);
    });
  });
  /* 后墙正中：固定的成品展示架，6 个位置。出窑的作品摆上来会真的出现在这里 */
  shelfGroup = new THREE.Group();
  /* 展示架随墙一起后退：组偏移 -2.2，子物件本地 z（约 -5）落到约 -7.2，贴在后墙（-7.8）前；
     架子前面约 -6.76，相机真转到那一带时架子会变淡（见 tick 的 camBehind），不会钻进架子里 */
  shelfGroup.position.z = -2.2;
  /* 展示架重做：浅绿拱形背板 + 两层白色浮板 + 一串小圆灯，像小店正墙的陈列角 */
  var shelfOldParts = [];
  var niche = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.3, 0.1), new THREE.MeshStandardMaterial({ color:0xcfe3d2, roughness:0.9 }));
  niche.position.set(0, 2.0, -5.48); shelfGroup.add(niche); shelfOldParts.push(niche);
  var nicheArch = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40, 0, Math.PI), new THREE.MeshStandardMaterial({ color:0xcfe3d2, roughness:0.9 }));
  nicheArch.position.set(0, 4.15, -5.48); shelfGroup.add(nicheArch); shelfOldParts.push(nicheArch);
  [1.28, 2.72].forEach(function(by){
    var board2 = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.13, 0.95), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.5 }));
    board2.position.set(0, by, -5.02); board2.castShadow = true; board2.receiveShadow = true; shelfGroup.add(board2); shelfOldParts.push(board2);
    var edge = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.05, 0.06), woodDark);
    edge.position.set(0, by - 0.02, -4.56); shelfGroup.add(edge); shelfOldParts.push(edge);
    [-2.0, 2.0].forEach(function(bx){
      var bracket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.6), woodDark);
      bracket.position.set(bx, by - 0.28, -5.1); shelfGroup.add(bracket); shelfOldParts.push(bracket);
    });
  });
  for (var li = 0; li < 9; li++){
    var lampDot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color:0xffdf9e }));
    lampDot.position.set(-2.2 + li * 0.55, 4.02, -5.3); shelfGroup.add(lampDot);
    stringBulbs.push(lampDot.material);
  }
  var plaque = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.05), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.5 }));
  plaque.position.set(0, 3.62, -5.4); shelfGroup.add(plaque); shelfOldParts.push(plaque);
  /* 展示架结构补齐：两侧立柱 + 顶板 + 每层板下两道托臂，架子是一个完整的家具而不是两块浮板 */
  [-2.42, 2.42].forEach(function(ux){
    var upright = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.7), woodMat);
    upright.position.set(ux, 2.35, -5.05); upright.castShadow = true; shelfGroup.add(upright); shelfOldParts.push(upright);
  });
  var shelfTop = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.12, 0.8), woodMat);
  shelfTop.position.set(0, 4.18, -5.05); shelfGroup.add(shelfTop); shelfOldParts.push(shelfTop);
  var shelfBase = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.14, 0.85), woodMat);
  shelfBase.position.set(0, 0.62, -5.02); shelfBase.receiveShadow = true; shelfGroup.add(shelfBase); shelfOldParts.push(shelfBase);
  shelfSlots = [
    { x:-1.55, y:1.35 }, { x:0, y:1.35 }, { x:1.55, y:1.35 },
    { x:-1.55, y:2.79 }, { x:0, y:2.79 }, { x:1.55, y:2.79 }
  ];
  scene.add(shelfGroup);
  /* 墙面左侧一扇亮窗，带木格 */
  var winGroup = new THREE.Group();
  winGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.1), new THREE.MeshStandardMaterial({ color:0x8fb8d8, roughness:0.9 })));
  [[0,1.62,2.5,0.14],[0,-1.62,2.5,0.14],[-1.22,0,0.14,3.4],[1.22,0,0.14,3.4],[0,0,2.3,0.09],[0,0,0.09,3.1]].forEach(function(b){
    var bar = new THREE.Mesh(new THREE.BoxGeometry(b[2], b[3], 0.08), woodDark);
    bar.position.set(b[0], b[1], 0.03); winGroup.add(bar);
  });
  winGroup.position.set(-7.8, 2.9, -7.62);
  scene.add(winGroup);
  /* 地面上的大罐与大碗。原来 floorVase2(8.2,-5.2) 和 floorBowl(6.8,-3.8) 正堵在窑炉
     （8.85,-6.55）门口，抱着陶去入窑、摆陶时全被它们挡住——已按用户要求收拾到左墙墙边，
     窑前整片空出来（晾坯架已放回后墙边、沿墙往西挪远，贴墙不挡道，互动不再串台） */
  var floorVase1 = lathePot(DECOR.vaseTall, 0x7fb894, 0.4, "vaseTall"); floorVase1.scale.setScalar(2.1); floorVase1.position.set(-7.8, -2.6, -4.6); scene.add(floorVase1);
  var floorVase2 = lathePot(DECOR.jar, 0xdd9a68, 0.55, "jar"); floorVase2.scale.setScalar(1.7); floorVase2.position.set(-11.3, -2.6, 0.6); scene.add(floorVase2);
  var floorBowl = lathePot(DECOR.bo, 0x5f97cc, 0.35, "bo"); floorBowl.scale.setScalar(1.5); floorBowl.position.set(-11.4, -2.6, -6.7); scene.add(floorBowl);

  /* ===== 陶瓷小屋：左、右、前三面也建成店内环境，360° 转到哪一面都不空白 =====
     左墙 x=-10.8、右墙 x=+10.8、前墙 z=+13.5（默认机位的身后）。每面墙都有自己的
     架子 + 成品陶、窗或门、装饰板和绿植，延续暖白 + 浅绿 / 浅蓝。
     所有家具贴墙、伸进房间不超过约 0.9，都在相机活动盒之外（见 tick），不會挡镜头 */
  var plantSeed = 100;
  function makePlant(px, pz, s){
    var g = new THREE.Group();
    var potG = makeFlowerPot(0xffffff); potG.scale.setScalar(1.15); g.add(potG);
    var cl = makeLeafCluster(plantSeed += 53); cl.position.y = 0.55; cl.scale.setScalar(1.3); g.add(cl);
    g.scale.setScalar(s || 1);
    g.position.set(px, -2.6, pz);
    plantGroups.push(g);
    scene.add(g);
  }
  function sideShelf(sideX, sy, sz, kinds, bucketKey){
    var board = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 4.2), woodMat);
    board.position.set(sideX, sy, sz); board.castShadow = true; board.receiveShadow = true; scene.add(board); archOldParts.push(board);
    kinds.forEach(function(cfg, ci){
      var pot = lathePot(DECOR[cfg[0]], cfg[1], 0.32 + (ci % 3) * 0.14, cfg[0]);
      pot.scale.setScalar(0.70 + (ci % 3) * 0.12);
      pot.position.set(sideX, sy + 0.07, sz - 1.5 + ci * 1.0);
      scene.add(pot);
      if (bucketKey && decorPots[bucketKey]) decorPots[bucketKey].push(pot);
    });
  }
  function frontShelf(fy, kinds){
    var board = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.85), woodMat);
    board.position.set(0.8, fy, 14.52); board.castShadow = true; board.receiveShadow = true; scene.add(board); archOldParts.push(board);
    kinds.forEach(function(cfg, ci){
      var pot = lathePot(DECOR[cfg[0]], cfg[1], 0.32 + (ci % 3) * 0.14, cfg[0]);
      pot.scale.setScalar(0.70 + (ci % 3) * 0.12);
      pot.position.set(0.8 - 1.5 + ci * 1.0, fy + 0.07, 14.52);
      scene.add(pot);
      decorPots.front1.push(pot);
    });
  }
  /* 左墙（方案 A 外扩至 x = -12.6）：浅绿装饰板 + 两层侧架 + 一扇天蓝窗 + 绿植 */
  var leftWall = new THREE.Mesh(new THREE.PlaneGeometry(22.8, 9.6), new THREE.MeshStandardMaterial({ color:0xf1f4e8, roughness:0.95 }));
  leftWall.rotation.y = Math.PI / 2; leftWall.position.set(-12.6, 2.2, 3.6); leftWall.receiveShadow = true; scene.add(leftWall);
  var panelLW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.4, 4.6), mintMat);
  panelLW.position.set(-12.55, 1.7, 3.6); scene.add(panelLW); archOldParts.push(panelLW);
  sideShelf(-12.12, 1.5, 1.8, [["vaseTall",0x7fb894],["bo",0xffffff],["mug",0xd97f52],["jar",0x84b4d6]], "left1");
  sideShelf(-12.12, 2.95, 1.8, [["plate",0x84b4d6],["bottle",0xffffff],["cup",0xe9bd5f],["bowl",0x7fb894]], "left2");
  var winL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.8, 2.2), new THREE.MeshStandardMaterial({ color:0x8fb8d8, roughness:0.9 }));
  winL.position.set(-12.56, 2.7, -1.9); scene.add(winL); archOldParts.push(winL);
  [[-1.16,0],[1.16,0]].forEach(function(off){
    var bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 2.36), woodDark);
    bar.position.set(-12.54, 2.7 + off[0], -1.9); scene.add(bar); archOldParts.push(bar);
    var bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.96, 0.12), woodDark);
    bar2.position.set(-12.54, 2.7, -1.9 + off[0]); scene.add(bar2); archOldParts.push(bar2);
  });
  makePlant(-11.8, -5.0, 1.15);
  /* 右墙：浅蓝装饰板 + 两层侧架 + 窗 + 挂着的吊灯和绿植 */
  var rightWall = new THREE.Mesh(new THREE.PlaneGeometry(30, 26), new THREE.MeshStandardMaterial({ color:0xeef2ec, roughness:0.95 }));
  rightWall.rotation.y = -Math.PI / 2; rightWall.position.set(10.8, 3.2, 2.0); rightWall.receiveShadow = true; scene.add(rightWall);
  var panelRW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.4, 4.6), skyMat);
  panelRW.position.set(10.75, 1.7, -0.6); scene.add(panelRW); archOldParts.push(panelRW);
  sideShelf(10.32, 1.5, 1.6, [["mug",0xffffff],["vaseRound",0xd97f52],["bowl",0x7fb894],["cup",0x84b4d6]], "right1");
  sideShelf(10.32, 2.95, 1.6, [["urn",0x84b4d6],["bo",0xe9bd5f],["vase",0x7fb894],["plate",0xffffff]], "right2");
  var winR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.4, 2.0), new THREE.MeshStandardMaterial({ color:0xa8c8e2, roughness:0.9 }));
  winR.position.set(10.76, 2.8, 4.6); scene.add(winR); archOldParts.push(winR);
  var winRBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.56, 0.12), woodDark);
  winRBar.position.set(10.74, 2.8, 4.6); scene.add(winRBar); archOldParts.push(winRBar);
  var winRBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 2.16), woodDark);
  winRBar2.position.set(10.74, 2.8, 4.6); scene.add(winRBar2); archOldParts.push(winRBar2);
  /* 右墙预留二期精品展厅双开木拱门锚点（z=8.2，避开侧架/右窗/窑炉；原 (10.0,9.2) 绿植顺移至 11.2 紧邻门侧） */
  var expansionSlot = new THREE.Group();
  expansionSlot.position.set(10.74, -2.6, 8.2);
  expansionSlot.rotation.y = -Math.PI / 2;
  scene.add(expansionSlot);
  makePlant(10.0, 11.2, 1.0);
  /* 这盆原来在 (10.0,-5.2)，和两个大陶一起堵在窑门口——挪到右墙窗下 (10.0, 3.4)，窑前清空 */
  makePlant(10.0, 3.4, 0.9);
  /* 前墙（方案 A 南扩至 z = +15.0）：薄荷绿店门 + 窗 + 一层架子 + 时钟 + 绿植 */
  var frontWall = new THREE.Mesh(new THREE.PlaneGeometry(23.4, 9.6), new THREE.MeshStandardMaterial({ color:0xf6efe0, roughness:0.95 }));
  frontWall.rotation.y = Math.PI; frontWall.position.set(-0.9, 2.2, 15.0); frontWall.receiveShadow = true; scene.add(frontWall);
  var panelFW = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.4, 0.08), mintMat);
  panelFW.position.set(3.4, 1.7, 14.95); scene.add(panelFW); archOldParts.push(panelFW);
  /* 店门按真实尺寸：90 cm 宽 × 210 cm 高（3.0 × 7.0 单位），底边正落地板（y=-2.6）、
     顶到 4.4，人（5.5 单位）从门下走过头顶还留 1.5 单位，不再是人比门还高的旧比例；
     白色门框、门楣上斜撑的小雨棚、门牌、门阶和大块玻璃都补齐，像一间小店的正门 */
  var oldFrontDoorParts = [];
  var doorFrameMat = new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.55 });
  [[-4.95, 1.0, 0.24, 7.2],[-1.85, 1.0, 0.24, 7.2],[-3.4, 4.42, 3.34, 0.24]].forEach(function(fb){
    var fr = new THREE.Mesh(new THREE.BoxGeometry(fb[2], fb[3], 0.14), doorFrameMat);
    fr.position.set(fb[0], fb[1], 13.43); fr.castShadow = true; scene.add(fr); oldFrontDoorParts.push(fr);
  });
  var door = new THREE.Mesh(new THREE.BoxGeometry(3.0, 7.0, 0.1), new THREE.MeshStandardMaterial({ color:0x63917a, roughness:0.55 }));
  door.position.set(-3.4, 0.9, 13.44); door.castShadow = true; scene.add(door); oldFrontDoorParts.push(door);
  /* 门上的横档把门面分成上下两段，下段再加一块内嵌板，门不再是一块平板 */
  var doorRail = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.18, 0.05), new THREE.MeshStandardMaterial({ color:0x54826a, roughness:0.55 }));
  doorRail.position.set(-3.4, -0.55, 13.38); scene.add(doorRail); oldFrontDoorParts.push(doorRail);
  var doorPanel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.7, 0.04), new THREE.MeshStandardMaterial({ color:0x54826a, roughness:0.6 }));
  doorPanel.position.set(-3.4, -1.55, 13.38); scene.add(doorPanel); oldFrontDoorParts.push(doorPanel);
  /* 门板竖向凹槽 + 上下两道横档线：门面有木板拼接感，不再是一整块平板 */
  [-0.75, 0, 0.75].forEach(function(gx2){
    var groove = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.6, 0.02), new THREE.MeshStandardMaterial({ color:0x3f6d58, roughness:0.65 }));
    groove.position.set(-3.4 + gx2, -1.55, 13.355); scene.add(groove); oldFrontDoorParts.push(groove);
  });
  var doorWin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.5, 0.06), new THREE.MeshStandardMaterial({ color:0xa8c8e2, roughness:0.35, metalness:0.1 }));
  doorWin.position.set(-3.4, 2.45, 13.38); scene.add(doorWin); oldFrontDoorParts.push(doorWin);
  var doorWinBarV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.5, 0.05), doorFrameMat);
  doorWinBarV.position.set(-3.4, 2.45, 13.36); scene.add(doorWinBarV); oldFrontDoorParts.push(doorWinBarV);
  var doorWinBarH = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.05), doorFrameMat);
  doorWinBarH.position.set(-3.4, 2.45, 13.36); scene.add(doorWinBarH); oldFrontDoorParts.push(doorWinBarH);
  var knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), new THREE.MeshStandardMaterial({ color:0xc9a227, roughness:0.3, metalness:0.6 }));
  knob.position.set(-1.98, 0.72, 13.34); scene.add(knob); oldFrontDoorParts.push(knob);
  var knobPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.04), new THREE.MeshStandardMaterial({ color:0xc9a227, roughness:0.35, metalness:0.5 }));
  knobPlate.position.set(-1.98, 0.72, 13.38); scene.add(knobPlate); oldFrontDoorParts.push(knobPlate);
  /* 门楣雨棚：两根斜撑 + 一块浅蓝斜板；门牌挂在雨棚下 */
  var awning = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.07, 1.0), new THREE.MeshStandardMaterial({ color:0x84b4d6, roughness:0.6 }));
  awning.position.set(-3.4, 4.95, 13.02); awning.rotation.x = 0.38; scene.add(awning); oldFrontDoorParts.push(awning);
  [-4.85, -1.95].forEach(function(ax){
    var brace = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.9, 0.09), woodDark);
    brace.position.set(ax, 4.55, 13.22); brace.rotation.x = -0.7; scene.add(brace); oldFrontDoorParts.push(brace);
  });
  var doorSign = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.05), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.5 }));
  doorSign.position.set(-3.4, 4.0, 13.36); scene.add(doorSign); oldFrontDoorParts.push(doorSign);
  var doorStep = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 0.9), new THREE.MeshStandardMaterial({ color:0xd8cfbc, roughness:0.8 }));
  doorStep.position.set(-3.4, -2.51, 12.9); doorStep.receiveShadow = true; scene.add(doorStep); oldFrontDoorParts.push(doorStep);
  var winF = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 0.07), new THREE.MeshStandardMaterial({ color:0x8fb8d8, roughness:0.9 }));
  winF.position.set(3.4, 2.5, 13.46); scene.add(winF); archOldParts.push(winF);
  var winFBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.56, 0.09), woodDark);
  winFBar.position.set(3.4, 2.5, 13.42); scene.add(winFBar); archOldParts.push(winFBar);
  var winFBar2 = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.12, 0.09), woodDark);
  winFBar2.position.set(3.4, 2.5, 13.42); scene.add(winFBar2); archOldParts.push(winFBar2);
  frontShelf(1.35, [["bottle",0xffffff],["bowl",0x7fb894],["mug",0xd97f52],["jar",0x84b4d6]]);
  var clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.07, 28), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.5 }));
  clockFace.rotation.x = Math.PI / 2; clockFace.position.set(-0.9, 3.7, 14.94); scene.add(clockFace);
  var clockHand1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.03), woodDark);
  clockHand1.position.set(-0.9, 3.82, 14.89); scene.add(clockHand1);
  var clockHand2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.03), woodDark);
  clockHand2.position.set(-0.79, 3.62, 14.89); scene.add(clockHand2);
  makePlant(-11.4, 14.1, 1.1);
  makePlant(9.6, 14.1, 0.95);
  /* 天花板 + 两根浅木梁，抬头时也不是空白 */
  var ceil = new THREE.Mesh(new THREE.PlaneGeometry(23.4, 22.8), new THREE.MeshStandardMaterial({ color:0xfaf6ea, roughness:1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(-0.9, 7.0, 3.6); scene.add(ceil);
  [-2.5, 3.5].forEach(function(bz){
    var beam = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 0.3), woodMat);
    beam.position.set(0, 6.82, bz); scene.add(beam); archOldParts.push(beam);
  });

  /* ===== 小屋精修补件：地板木板缝、后墙踢脚线与串灯、桌边工具与水桶 =====
     都是贴着现有家具放的小件，不进相机活动盒，不挡镜头 */
  var seamMat = new THREE.MeshStandardMaterial({ color:0xb98a56, roughness:0.95 });
  for (var fp = -3; fp <= 3; fp++){
    var seam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 22.8), seamMat);
    seam.position.set(fp * 2.2, -2.59, 3.6); scene.add(seam);
  }
  var baseboard = new THREE.Mesh(new THREE.BoxGeometry(21.6, 0.34, 0.06), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.7 }));
  baseboard.position.set(0, -2.42, -7.75); scene.add(baseboard); archOldParts.push(baseboard);
  /* 后墙上方一串小灯：带一点下垂弧度，和展示架上的灯串呼应 */
  for (var sl = 0; sl <= 16; sl++){
    var slx = -6.4 + sl * 0.8;
    var sly = 5.55 - Math.sin(sl / 16 * Math.PI) * 0.35;
    var bulb2 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color:0xffdf9e }));
    bulb2.position.set(slx, sly, -7.65); scene.add(bulb2);
    stringBulbs.push(bulb2.material);
    var drop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), woodDark);
    drop.position.set(slx, sly + 0.1, -7.65); scene.add(drop);
  }
  /* 桌上的工具筒（建模大修）：陶筒带口沿，里面插的是真工具——
     两把刷子（木柄+金属箍+刷毛）、一把木刮片、一根修坯针，不再是三根光木棍 */
  var toolJarG = new THREE.Group(); toolJarG.position.set(2.05, -0.10, 0.35); scene.add(toolJarG); workbenchOldParts.push(toolJarG);
  var toolJar = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.44, 20), glazeMat(0x7fa08b, 0.3));
  toolJar.position.y = 0.22; toolJar.castShadow = true; toolJarG.add(toolJar);
  var toolJarRim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 24), glazeMat(0x6d8f79, 0.3));
  toolJarRim.rotation.x = Math.PI / 2; toolJarRim.position.y = 0.44; toolJarG.add(toolJarRim);
  function makeBrush(lean, bristleCol){
    var bg = new THREE.Group();
    var handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.42, 8), new THREE.MeshStandardMaterial({ map: texWoodLight, roughness:0.6 }));
    handle.position.y = 0.21; bg.add(handle);
    var ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.09, 10), new THREE.MeshStandardMaterial({ color:0xb9bdc2, roughness:0.3, metalness:0.7, map: texMetalBrush }));
    ferrule.position.y = 0.46; bg.add(ferrule);
    var bristle = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.14, 10), new THREE.MeshStandardMaterial({ color: bristleCol, roughness:0.95 }));
    bristle.position.y = 0.57; bg.add(bristle);
    bg.rotation.z = lean; bg.rotation.x = lean * 0.4;
    return bg;
  }
  var br1 = makeBrush(0.32, 0x6b4a2f); br1.position.set(-0.06, 0.3, 0.02); toolJarG.add(br1);
  var br2 = makeBrush(-0.22, 0x8a97a5); br2.position.set(0.07, 0.3, -0.04); toolJarG.add(br2);
  var ribTool = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.16), new THREE.MeshStandardMaterial({ map: texWoodLight, roughness:0.65 }));
  ribTool.position.set(0.02, 0.52, 0.08); ribTool.rotation.z = -0.42; toolJarG.add(ribTool);
  var needleTool = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.002, 0.5, 6), new THREE.MeshStandardMaterial({ color:0xb9bdc2, roughness:0.3, metalness:0.7 }));
  needleTool.position.set(-0.1, 0.55, -0.06); needleTool.rotation.z = 0.5; toolJarG.add(needleTool);
  /* 桌上散件：摊开的木质修坯片、一把卡尺、一块带孔洞质感的海绵 */
  var ribFlat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.2), new THREE.MeshStandardMaterial({ map: texWoodLight, roughness:0.65 }));
  ribFlat.position.set(-1.55, -0.085, 0.45); ribFlat.rotation.y = 0.7; ribFlat.castShadow = true; scene.add(ribFlat); workbenchOldParts.push(ribFlat);
  var caliperMat = new THREE.MeshStandardMaterial({ color:0xb9bdc2, roughness:0.3, metalness:0.7, map: texMetalBrush });
  [-1, 1].forEach(function(cs){
    var cleg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.006, 0.42, 6), caliperMat);
    cleg.position.set(1.62 + cs * 0.09, 0.02, 2.2); cleg.rotation.z = cs * 0.38; scene.add(cleg); workbenchOldParts.push(cleg);
  });
  var sponge = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.24), new THREE.MeshStandardMaterial({ color:0xe9bd5f, roughness:1 }));
  sponge.position.set(-2.05, -0.05, 2.15); sponge.rotation.y = 0.5; scene.add(sponge); workbenchOldParts.push(sponge);
  /* 地面：一只水桶和一张小木凳，拉坯时手边就该有这些 */
  var bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.55, 20, 1, true), new THREE.MeshStandardMaterial({ color:0x84b4d6, roughness:0.5, side:THREE.DoubleSide }));
  bucket.position.set(-3.9, -2.32, 3.1); bucket.castShadow = true; scene.add(bucket);
  var bucketWater = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), new THREE.MeshStandardMaterial({ color:0xa8c8e2, roughness:0.15 }));
  bucketWater.rotation.x = -Math.PI / 2; bucketWater.position.set(-3.9, -2.12, 3.1); scene.add(bucketWater);
  var stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.09, 20), woodMat);
  stoolSeat.position.set(4.1, -1.18, 3.2); stoolSeat.castShadow = true; scene.add(stoolSeat);
  [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(function(sp){
    var sleg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.36, 8), woodDark);
    sleg.position.set(4.1 + sp[0], -1.92, 3.2 + sp[1]); scene.add(sleg);
  });

  /* 旧的整场 ShadowMaterial 阴影面已删除：它悬在桌面上方 0.025 处（桌面顶面 -0.53、
     它在 -0.505），陶的影子落在半空这张隐形面上，看着就是浮在地板/桌面上的一大团灰影。
     现在影子只落在真实表面上：桌面和地板本身都 receiveShadow */

  /* 转盘保留原直径和承托高度，陶坯与接触影一起随盘转动。 */
  spinning = new THREE.Group();
  spinning.position.z = POT_Z;
  scene.add(spinning);

  potGroup = new THREE.Group();
  potGroup.position.y = WHEEL_TOP_Y;
  potGroup.scale.set(POT_SCALE, POT_SCALE, POT_SCALE);
  var studioDetails = buildStudioDetails(THREE, scene, spinning, potGroup, WHEEL_TOP_Y);
  var wheelHead = studioDetails.head;
  spinning.add(potGroup);

  /* 陶坯：手工维护的旋转体网格，一张网格走完「外壁 → 口沿 → 内壁 → 腔底」：
     前 SEG 圈是外壁（自下而上），后 SEG 圈是内壁（从口沿沿轮廓内侧折回、向下到腔底），
     最后两个中心点分别封住器底和腔底。内壁不再是独立网格（旧 bug 的根源见 updatePotGeometry） */
  var RAD = 56;
  /* 接缝列（「画到中间边界就自动画一圈」的真正根源，这次从几何层根治）：
     以前每圈只有 RAD 个顶点、索引用 (j+1)%RAD 把最后一列连回第一列——那一格四边形的
     UV 从 u=0.982 直接插值到 u=0，射线打在这一格上会返回 u≈0.5 这种根本不存在的中间值，
     笔一碰到这条缝，落点就跳进贴图中间、连线横跨整张贴图，看上去就是自动画了一整圈；
     同一格的贴图还被整张压进一条细缝里，就是陶中间那条很明显的边界线。
     现在每圈多出一列「接缝重复顶点」：位置和第一列完全重合、u=1，
     索引只往前连不回绕，整圈 UV 从 0 连续走到 1，缝上落点和贴图都连续 */
  var COLS = RAD + 1;
  var RINGS = SEG * 2;
  var geo = new THREE.BufferGeometry();
  var vcount = RINGS*COLS + 2;
  var positions = new Float32Array(vcount*3);
  var indices = [];
  for (var i=0;i<RINGS-1;i++) for (var j=0;j<RAD;j++){
    var a=i*COLS+j, b=a+1, c=(i+1)*COLS+j, d=c+1;
    indices.push(a,c,b, b,c,d);
  }
  var centerIdx = RINGS*COLS;
  var cavCenterIdx = RINGS*COLS + 1;
  for (var j2=0;j2<RAD;j2++) indices.push(centerIdx, j2+1, j2);
  var lastRingStart = (RINGS-1)*COLS;
  for (var j3=0;j3<RAD;j3++) indices.push(cavCenterIdx, lastRingStart + j3, lastRingStart + j3 + 1);
  geo.setIndex(indices);
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  var uvs = new Float32Array(vcount*2);
  for (var ui=0; ui<RINGS; ui++) for (var uj=0; uj<COLS; uj++){
    var uidx = (ui*COLS+uj)*2;
    uvs[uidx] = uj/RAD; uvs[uidx+1] = 1;
  }
  uvs[centerIdx*2] = 0.5; uvs[centerIdx*2+1] = 1;
  uvs[cavCenterIdx*2] = 0.5; uvs[cavCenterIdx*2+1] = 0;
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  /* 材质分组（内壁串色根治）：以前整张网格只有一个材质、一张彩绘贴图，而内壁的 UV
     公式和外壁同高同值（v = 1 − 高度比、u 绕圈），外壁画什么，内壁就原样映出什么——
     截图里陶里面那圈彩色线条就是这么来的。现在按索引顺序把网格切成五组：
     外壁 + 器底用外壁材质（带彩绘贴图），口沿过渡圈 + 内壁 + 腔底用内壁材质
     （只有干净的坯面/釉面贴图，永远不画笔触和纹样层，见 buildInnerTexture）。
     索引是按「外壁圈间四边形 → 口沿圈 → 内壁圈间四边形 → 底扇 → 腔底扇」顺序推入的，
     每行四边形 RAD*6 个索引、每个扇 RAD*3 个，分组边界与之一一对应 */
  var quadIdxCount = RAD * 6, fanIdxCount = RAD * 3;
  geo.addGroup(0, (SEG - 1) * quadIdxCount, 0);                                   // 外壁
  geo.addGroup((SEG - 1) * quadIdxCount, quadIdxCount, 1);                        // 口沿过渡圈 → 归内壁，彩绘不过口沿
  geo.addGroup(SEG * quadIdxCount, (SEG - 1) * quadIdxCount, 1);                  // 内壁
  geo.addGroup((RINGS - 1) * quadIdxCount, fanIdxCount, 0);                       // 器底外扇
  geo.addGroup((RINGS - 1) * quadIdxCount + fanIdxCount, fanIdxCount, 1);         // 腔底扇
  /* DoubleSide：转到侧面/下面看时底面和内壁不再因为背面剔除而发黑 */
  mat = new THREE.MeshPhysicalMaterial({
    color: CLAY, roughness: 0.49, side: THREE.DoubleSide, clearcoat: 0.16,
    clearcoatRoughness: 0.41, bumpMap: texCeramicBump, bumpScale: 0.012
  });
  innerWallMat = mat.clone();
  potMesh = new THREE.Mesh(geo, [mat, innerWallMat]);
  potMesh.castShadow = true;
  potGroup.add(potMesh);

  /* 顶部开口重做：以前是两张近黑色的平圆片贴在口上，看着像个假洞。
     现在口沿是一圈和坯体同材质的圆环（有厚度），里面是真正凹下去的内腔：
     斜壁 + 腔底，颜色只比坯体略深，有受光层次，不再是一块死黑的椭圆。 */
  /* 口沿圆环用内壁干净材质：它原来共用外壁彩绘材质，Torus 的 UV 会把彩绘贴图
     绕着口沿抹一圈，颜色看着像从口沿漏进内壁——口沿只留干净釉色/坯色 */
  rimDisc = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 10, 48), innerWallMat);
  rimDisc.rotation.x = Math.PI/2;
  rimDisc.castShadow = true;
  potGroup.add(rimDisc);
  /* 内腔锥体和腔底圆片已删除：它们是独立缩放的另一套网格，腰一捏细就穿出陶身（见 updatePotGeometry 的说明）。
     现在内壁是 potMesh 同一张网格的后半段，和外壁同材质、同轮廓，不存在第二套几何会跑出来 */

  bandRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.016, 8, 64),
    new THREE.MeshBasicMaterial({ color:0xffb066, transparent:true, opacity:0.0 })
  );
  bandRing.rotation.x = Math.PI/2;
  scene.add(bandRing);

  var lastPotGeoSig = "";
  updatePotGeometry = function(wobbleAmp, now){
    /* 静止优化：无晃动且轮廓/深度/高度均未变时跳过 2,500+ 顶点重算与法线计算 */
    if (!wobbleAmp){
      var sig = state.openDepth.toFixed(4) + "|" + state.heightFactor.toFixed(4) + "|" + state.profile.map(function(v){ return v.toFixed(4); }).join(",");
      if (sig === lastPotGeoSig) return;
      lastPotGeoSig = sig;
    } else {
      lastPotGeoSig = "";
    }
    var pos = geo.attributes.position.array;
    var uvArr = geo.attributes.uv.array;
    var depth = 0.10 + state.openDepth * (H * 0.62);
    var WALL_T = 0.15;   // 壁厚：内壁半径 = 同高度外壁半径 − 壁厚
    function writeRing(ring, r, y, vCoord){
      var rr0 = Math.max(0.02, r);
      for (var j=0;j<COLS;j++){
        var th = (j/RAD)*Math.PI*2, idx = (ring*COLS+j)*3;
        var wob = wobbleAmp ? Math.sin(th*3 + now*0.012) * wobbleAmp * (y/H) : 0;
        var rr = Math.max(0.02, rr0 + wob);
        pos[idx] = Math.sin(th)*rr; pos[idx+1] = y; pos[idx+2] = Math.cos(th)*rr;
        var uidx = (ring*COLS+j)*2;
        uvArr[uidx] = j/RAD; uvArr[uidx+1] = vCoord;
      }
    }
    /* 外壁：自下而上 */
    for (var i=0;i<SEG;i++){
      writeRing(i, state.profile[i], (i/(SEG-1))*H, i/(SEG-1));
    }
    /* 内壁：从口沿沿同一条轮廓的内侧折回、向下到腔底。
       【飞碟 + 中间尖锥的真正成因】旧内腔是一只独立的锥体网格，半径公式是
       min(口径×0.92, 腔底轮廓×1.45)——它只在口和腔底两处和轮廓挂钩，中间完全不看轮廓：
       器型一旦是细腰、喇叭口或浅碟，锥体在腰部先穿出陶身（看着像陶突然变色），
       碟形时整只锥体站在碟面中央的空处，就是截图里那根尖锥；口沿那圈被推到最大时就是飞碟盘面。
       现在内壁每一圈的半径由公式 内半径(h) = 外半径(h) − 壁厚 直接从轮廓算出，
       对任何轮廓都严格小于同高度的外半径：穿不出来，也不可能独立站成一根锥 */
    for (var k2=0;k2<SEG;k2++){
      var hf = 1 - (k2/(SEG-1)) * (depth/H);
      writeRing(SEG + k2, profileAt(hf) - WALL_T, hf * H, 1 - hf);
    }
    var ci = centerIdx*3;
    pos[ci]=0; pos[ci+1]=0; pos[ci+2]=0;
    var cc = cavCenterIdx*3;
    pos[cc]=0; pos[cc+1]=H - depth; pos[cc+2]=0;
    uvArr[cavCenterIdx*2] = 0.5; uvArr[cavCenterIdx*2+1] = depth / H;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.computeVertexNormals();
    /* 包围球钉死成足够大的固定值：Three 的射线检测先用包围球粗筛，包围球若按最初的
       泥团轮廓算出后不再更新，陶捏宽、拉高之后粗筛会把点在陶身上的射线整条拒掉——
       画笔「点在陶上没反应」的一个真实成因就在这里。每帧把球校正回覆盖整个坯体的范围 */
    if (!geo.boundingSphere) geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), 3.4);
    else { geo.boundingSphere.center.set(0, H / 2, 0); geo.boundingSphere.radius = 3.4; }
    potGroup.scale.set(POT_SCALE, state.heightFactor * POT_SCALE, POT_SCALE);
    studioDetails.footShadow.scale.setScalar(Math.min(1.76, state.profile[0] + .21));
    var topR = state.profile[SEG-1];
    /* 口沿圆环贴住顶圈：圆心半径取外半径 − 半个壁厚，正好压在新口沿的厚度中间 */
    rimDisc.scale.set(Math.max(0.05, topR - WALL_T/2), Math.max(0.05, topR - WALL_T/2), 1);
    rimDisc.position.y = H - 0.01;
    /* scale 已在函数上方统一设置（POT_SCALE × heightFactor），这里不再单独写 scale.y */
  };
  updatePotGeometry(0, 0);
  /* 阴影只留主角：陶、口沿、转盘和桌子投阴影，其余家具/装饰一律不投——
     它们原来的影子被裁断后落在地板和墙上，就是用户看到的那些奇怪浮影。
     地板、桌面、墙面照常 receiveShadow，陶的影子稳稳落在桌面上 */
  scene.traverse(function(o){
    if (o.isMesh) o.castShadow = (o === potMesh || o === rimDisc || o === wheelHead || o === table);
  });

  /* ===== 小屋精修二期：窑炉、晾坯架、书柜、挂画、黑板、花箱、泥料箱、吊挂绿植、
     其它三面墙的踢脚线、地毯描边——再加一只睡在地毯上的猫和探索模式的小陶匠。
     这一段在上面那次 traverse 之后建，castShadow 按需要逐个开，不受「只留主角」那条影响。
     能点的物件都登记进 interactives（探索模式走近按 E / 轻点触发，工作模式轻点也行） ===== */
  regInteractive = function(obj, x, z, radius, label, action, exploreOnly){
    var interaction = { obj: obj || null, x: x, z: z, radius: radius, label: label, action: action, exploreOnly: !!exploreOnly };
    interactives.push(interaction);
    return interaction;
  };
  /* 其它三面墙补踢脚线（后墙已有），地毯补一圈描边 */
  [[-10.76, 2.0, 0], [10.76, 2.0, 0]].forEach(function(bp){
    var bb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 30), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.7 }));
    bb.position.set(bp[0], -2.42, bp[1]); scene.add(bb); archOldParts.push(bb);
  });
  var baseF = new THREE.Mesh(new THREE.BoxGeometry(30, 0.34, 0.06), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.7 }));
  baseF.position.set(0, -2.42, 13.45); scene.add(baseF); archOldParts.push(baseF);
  var rugTrim = new THREE.Mesh(new THREE.RingGeometry(2.92, 3.2, 48), new THREE.MeshStandardMaterial({ color:0x74a985, roughness:1 }));
  rugTrim.rotation.x = -Math.PI / 2; rugTrim.position.set(0, -2.565, 1.6); rugTrim.receiveShadow = true; scene.add(rugTrim);

  /* 窑炉：砖砌的，带烟囱和铁门，门后藏着一层窑火光（互动时亮起来） */
  var kilnGroup = new THREE.Group(); kilnGroup.position.set(8.85, -2.6, -6.55); kilnGroup.rotation.y = -0.62;
  var brickMat = new THREE.MeshStandardMaterial({ map: texBrick, roughness:0.88, bumpMap: texBrick, bumpScale: 0.5 });
  var brickDark = new THREE.MeshStandardMaterial({ color:0x96593c, roughness:0.85 });
  /* 窑体不再是一整块实心盒子（实心盒的正面是一整面墙，托盘怎么送都会穿过这面墙 = 穿模）：
     改成左右砖柱 + 上横梁 + 后部砖体围出一个真的窑膛——开口宽 1.34（托盘直径约 1.12，
     两边各留 0.11 余量）、高到 1.95、深 1.2，内壁衬深色耐火层，托盘能实实在在滑进去 */
  var kilnCavityMat = new THREE.MeshStandardMaterial({ color:0x2e1c11, roughness:0.95 });
  [[-0.91], [0.91]].forEach(function(px){
    var pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.5, 1.9), brickMat);
    pillar.position.set(px[0], 1.43, 0); pillar.castShadow = true; kilnGroup.add(pillar);
  });
  var kilnLintel = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.73, 1.9), brickMat);
  kilnLintel.position.set(0, 2.315, 0); kilnGroup.add(kilnLintel);
  var kilnBack = new THREE.Mesh(new THREE.BoxGeometry(1.34, 2.5, 0.7), brickMat);
  kilnBack.position.set(0, 1.43, -0.6); kilnGroup.add(kilnBack);
  var kilnSill = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.10, 1.9), brickDark);
  kilnSill.position.set(0, 0.23, 0); kilnGroup.add(kilnSill);
  /* 窑膛内衬：底、背、顶三面深色耐火层，开门后看进去是黑洞洞的膛，不是砖墙面 */
  var cavFloor = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.2), kilnCavityMat);
  cavFloor.rotation.x = -Math.PI / 2; cavFloor.position.set(0, 0.285, 0.35); kilnGroup.add(cavFloor);
  var cavBack = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.67), kilnCavityMat);
  cavBack.position.set(0, 1.115, -0.24); kilnGroup.add(cavBack);
  var cavTop = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.2), kilnCavityMat);
  cavTop.rotation.x = Math.PI / 2; cavTop.position.set(0, 1.945, 0.35); kilnGroup.add(cavTop);
  /* 砖带只贴在左右砖柱上：以前是整块穿过窑身的板，正好横在窑膛和托盘的必经之路上 */
  [0.75, 1.55, 2.35].forEach(function(by){
    [-0.91, 0.91].forEach(function(bx){
      var kband = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 1.94), brickDark);
      kband.position.set(bx, by, 0); kilnGroup.add(kband);
    });
  });
  var kilnTop = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.45, 1.55), brickMat);
  kilnTop.position.y = 2.9; kilnGroup.add(kilnTop);
  var chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 1.5, 14), brickDark);
  chimney.position.set(0.45, 3.8, -0.25); chimney.castShadow = true; kilnGroup.add(chimney);
  var kilnPlinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 2.2), new THREE.MeshStandardMaterial({ color:0x9a958c, roughness:0.9 }));
  kilnPlinth.position.y = 0.09; kilnGroup.add(kilnPlinth);
  /* 窑门：加宽到 1.34（和开口一样宽，托盘进出不蹭边），整扇门挂在一个铰链转轴组上——
     转轴在门左边缘，入窑 / 出窑过场里先把门绕轴打开、托盘才动，门关上才开始烧，
     托盘全程不碰门、不穿墙（过场时序见 manualKilnAction） */
  var kilnDoorMat = new THREE.MeshStandardMaterial({ color:0x4a3a30, roughness:0.6, metalness:0.3 });
  var kilnDoorPivot = new THREE.Group();
  kilnDoorPivot.position.set(-0.67, 0, 0.97);
  kilnGroup.add(kilnDoorPivot);
  var kilnDoor = new THREE.Mesh(new THREE.BoxGeometry(1.34, 1.3, 0.09), kilnDoorMat);
  kilnDoor.position.set(0.67, 0.95, 0); kilnDoor.castShadow = true; kilnDoorPivot.add(kilnDoor);
  var kilnArch = new THREE.Mesh(new THREE.CircleGeometry(0.67, 24, 0, Math.PI), kilnDoorMat);
  kilnArch.position.set(0.67, 1.6, 0); kilnDoorPivot.add(kilnArch);
  var kilnGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff8d38, map: glowTex, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  var kilnGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.0), kilnGlowMat);
  kilnGlow.position.set(0, 1.05, 1.16); kilnGroup.add(kilnGlow);
  var kilnKnob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshStandardMaterial({ color:0xc9a227, roughness:0.35, metalness:0.6 }));
  kilnKnob.position.set(1.08, 0.95, 0.08); kilnDoorPivot.add(kilnKnob);
  /* 窑门细节：左侧两片合页（钉在转轴边上，不随门动）+ 一根横把手（随门动） */
  [0.55, 1.35].forEach(function(hy){
    var hinge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.05), new THREE.MeshStandardMaterial({ color:0x2e211a, roughness:0.5, metalness:0.4 }));
    hinge.position.set(-0.70, hy, 1.03); kilnGroup.add(hinge);
  });
  var kilnHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.7, 10), new THREE.MeshStandardMaterial({ color:0x2e211a, roughness:0.5, metalness:0.4 }));
  kilnHandle.rotation.z = Math.PI / 2; kilnHandle.position.set(0.67, 0.95, 0.13); kilnDoorPivot.add(kilnHandle);
  var kilnBodyOld = kilnGroup.children.filter(function(ch){ return ch !== kilnDoorPivot && ch !== kilnGlow; });
  var kilnDoorOld = kilnDoorPivot.children.slice();
  // The pool of light stays on the floor as the door swings outwards.
  var kilnPool = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 3.4), kilnGlowMat);
  kilnPool.rotation.x = -Math.PI / 2;
  kilnPool.position.set(0, 0.025, 1.55);
  kilnGroup.add(kilnPool);
  scene.add(kilnGroup);

  /* 晾坯架：位置几经调整，最终按用户的意思定在这里——
     最早紧贴窑炉（架心 6.55,-7.0 离窑心 8.85,-6.55 只有约 2.3），两边的互动半径
     大面积重叠，站在窑前按钮会显示错；上一版为躲窑搬去工作台东侧空地（6.9, 0.9），
     结果正落在工作台去窑炉的过道中间，挡人走路，用户明确否了。
     现在放回原来的后墙一带：沿后墙往西挪到 (4.2, -7.32)，摆正贴墙（rotation.y = 0，
     架背离后墙 z=-7.8 只留 0.08），架心离窑心约 4.71——窑互动半径 2.8 + 架 1.9 = 4.7，
     两区刚好不再重叠，按钮不会再串；人去窑的路（沿 z≈-4~-5 往东）完全让开，不挡道 */
  var rackGroup = new THREE.Group(); rackGroup.position.set(4.2, -2.6, -7.32); rackGroup.rotation.y = 0;
  [-0.85, 0.85].forEach(function(rx){
    var rside = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.5, 0.8), woodDark);
    rside.position.set(rx, 0.75, 0); rackGroup.add(rside);
  });
  [0.55, 1.25].forEach(function(ry){
    var rboard = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.8), woodMat);
    rboard.position.set(0, ry, 0); rboard.castShadow = true; rackGroup.add(rboard);
  });
  [["jar", -0.5, 0.58], ["mug", 0.15, 0.58], ["bo", 0.55, 1.28], ["bottle", -0.35, 1.28]].forEach(function(rp){
    var rp2 = lathePot(DECOR[rp[0]], CLAY, 0.95, rp[0]);
    rp2.scale.setScalar(0.72); rp2.position.set(rp[1], rp[2], 0);
    rackGroup.add(rp2);
  });
  scene.add(rackGroup);

  /* 书柜：贴左墙（方案 A 外扩至 x = -12.6），三层书 + 顶上一排小陶 */
  var shelfBookGroup = new THREE.Group(); shelfBookGroup.position.set(-12.12, -2.6, 6.2);
  shelfBookGroup.scale.setScalar(1.4);   // 书柜按真实高度放大：原高 3.3 单位只有约 1 m，放大后约 4.6 单位 ≈ 140 cm，书脊也回到真实书的大小
  var bookFrameMat = new THREE.MeshStandardMaterial({ color:0xe9d9b8, roughness:0.65 });
  [-1.28, 1.28].forEach(function(bz){
    var bside = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.3, 0.07), bookFrameMat);
    bside.position.set(0, 1.65, bz); shelfBookGroup.add(bside);
  });
  var bookBack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 3.3, 2.63), bookFrameMat);
  bookBack.position.set(-0.24, 1.65, 0); shelfBookGroup.add(bookBack);
  [0.05, 1.15, 2.25, 3.32].forEach(function(by){
    var bboard = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 2.63), bookFrameMat);
    bboard.position.set(0, by, 0); shelfBookGroup.add(bboard);
  });
  var bookCols = [0xc2613d, 0x7fa08b, 0x84b4d6, 0xe9bd5f, 0xa78bb5, 0x5f9273, 0xd97f52, 0x8a97a5];
  var bookPopMesh = null;
  /* 书（建模大修）：每本 = 书脊 + 白页块 + 书脊上的一道烫金线，厚薄/高矮/深浅各不同，
     个别微微前倾；每层末尾留一小摞横放的书，不再是一排等高的色块 */
  function makeBook(bw, bh, col){
    var bg2 = new THREE.Group();
    var cover = new THREE.Mesh(new THREE.BoxGeometry(0.34, bh, bw), fabricMat(col, 0.8));
    cover.castShadow = true; bg2.add(cover);
    var pages = new THREE.Mesh(new THREE.BoxGeometry(0.30, bh * 0.92, bw * 0.86), new THREE.MeshStandardMaterial({ color:0xf3ecd9, roughness:0.95 }));
    pages.position.x = 0.025; bg2.add(pages);
    var gilt = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.018, bw * 0.7), new THREE.MeshStandardMaterial({ color:0xc9a227, roughness:0.35, metalness:0.6 }));
    gilt.position.y = bh * 0.28; bg2.add(gilt);
    return bg2;
  }
  [0.085, 1.185, 2.285].forEach(function(sy, si){
    var bz2 = -1.14;
    while (bz2 < 0.78){
      var bw = 0.09 + Math.random() * 0.08, bh = 0.42 + Math.random() * 0.3;
      var bk = makeBook(bw, bh, bookCols[Math.floor(Math.random() * bookCols.length)]);
      bk.position.set(0, sy + bh / 2, bz2 + bw / 2);
      if (Math.random() < 0.14) bk.rotation.x = 0.06;
      shelfBookGroup.add(bk);
      if (si === 1 && !bookPopMesh && bz2 > -0.2){ bookPopMesh = bk; }
      bz2 += bw + 0.02;
    }
    /* 横放的一摞书 */
    var stackN = 2 + si;
    for (var st2 = 0; st2 < stackN; st2++){
      var sb = makeBook(0.30, 0.07, bookCols[(si * 3 + st2 * 2) % bookCols.length]);
      sb.rotation.z = Math.PI / 2; sb.rotation.y = (st2 % 2) * 0.12;
      sb.position.set(0, sy + 0.045 + st2 * 0.075, 1.02);
      shelfBookGroup.add(sb);
    }
  });
  [["mug", -0.7], ["urn", 0.55]].forEach(function(tp){
    var tp2 = lathePot(DECOR[tp[0]], tp[0] === "cup" ? 0xffffff : 0x7fb894, 0.4, tp[0]);
    tp2.scale.setScalar(0.55); tp2.position.set(0, 3.36, tp[1]);
    shelfBookGroup.add(tp2);
  });
  scene.add(shelfBookGroup);

  /* 挂画：两幅手绘感的小画（Canvas 现画：青瓷瓶插花 / 叠碗），白框挂在后墙装饰板上 */
  function makeArtTexture(kind){
    var cv = document.createElement("canvas"); cv.width = 256; cv.height = 320;
    var c = cv.getContext("2d");
    c.fillStyle = "#f7efdd"; c.fillRect(0, 0, 256, 320);
    c.strokeStyle = "rgba(99,145,122,0.45)"; c.lineWidth = 3; c.strokeRect(14, 14, 228, 292);
    if (kind === 0){
      c.strokeStyle = "#5c9673"; c.lineWidth = 4; c.lineCap = "round";
      c.beginPath(); c.moveTo(128, 150); c.quadraticCurveTo(112, 112, 92, 92); c.stroke();
      c.beginPath(); c.moveTo(128, 150); c.quadraticCurveTo(140, 108, 162, 88); c.stroke();
      c.fillStyle = "#e8a0b4"; c.beginPath(); c.arc(90, 86, 15, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#e9bd5f"; c.beginPath(); c.arc(164, 82, 13, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#7fa08b";
      c.beginPath(); c.ellipse(128, 218, 54, 58, 0, 0, Math.PI * 2); c.fill();
      c.fillRect(113, 128, 30, 34);
      c.fillStyle = "rgba(255,255,255,0.35)"; c.beginPath(); c.ellipse(108, 196, 12, 24, 0.3, 0, Math.PI * 2); c.fill();
    } else {
      var bowlCols = ["#84b4d6", "#e9bd5f", "#7fa08b"];
      [0, 1, 2].forEach(function(bi){
        c.fillStyle = bowlCols[bi];
        c.beginPath(); c.ellipse(128, 128 + bi * 56, 62 - bi * 8, 27, 0, 0, Math.PI); c.fill();
        c.fillRect(112 + bi * 4, 122 + bi * 56, 32 - bi * 8, 7);
      });
    }
    return new THREE.CanvasTexture(cv);
  }
  [[-5.2, 3.35, 0], [5.35, 3.2, 1]].forEach(function(fr){
    var fg = new THREE.Group(); fg.position.set(fr[0], fr[1], -7.72);
    var frBox = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.65, 0.06), new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.5 }));
    fg.add(frBox);
    var art = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.49),
      new THREE.MeshStandardMaterial({ map: makeArtTexture(fr[2]), roughness:0.9 }));
    art.position.z = 0.036; fg.add(art);
    scene.add(fg);
    artFrames.push(fg);
  });

  /* 小黑板（今日菜单）：原来挂在前墙架子正后方，又小又被成品陶和人物挡住。
     现在挪到前墙右侧的空墙面（x=6.6，窗户和绿植之间）、降到视线高度、整体放大，
     粉笔字加大加粗；架子留在原处，两者不再重叠。走近按 E 直接弹完整菜单卡读 */
  function makeChalkTexture(){
    var cv = document.createElement("canvas"); cv.width = 640; cv.height = 440;
    var c = cv.getContext("2d");
    c.fillStyle = "#33523f"; c.fillRect(0, 0, 640, 440);
    c.strokeStyle = "rgba(255,255,255,0.45)"; c.lineWidth = 4; c.strokeRect(22, 22, 596, 396);
    c.fillStyle = "rgba(255,252,240,0.95)"; c.textAlign = "center";
    c.font = "900 72px 'Noto Sans SC', sans-serif"; c.fillText("今日小陶", 320, 118);
    c.font = "700 40px 'Noto Sans SC', sans-serif";
    c.fillText("拉坯 · 上釉 · 烧制", 320, 205);
    c.font = "700 38px 'Noto Sans SC', sans-serif";
    c.fillText("新作上架，欢迎看看", 320, 278);
    c.strokeStyle = "rgba(255,252,240,0.8)"; c.lineWidth = 5; c.lineCap = "round";
    c.beginPath(); c.ellipse(320, 352, 26, 20, 0, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(310, 332); c.lineTo(310, 316); c.moveTo(330, 332); c.lineTo(330, 316); c.stroke();
    return new THREE.CanvasTexture(cv);
  }
  var chalkGroup = new THREE.Group(); chalkGroup.position.set(6.6, 1.35, 14.90); chalkGroup.rotation.y = Math.PI;
  chalkGroup.scale.setScalar(1.3);
  var chalkFrame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.65, 0.09), woodDark);
  chalkFrame.castShadow = true; chalkGroup.add(chalkFrame);
  var chalkFace = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 1.45),
    new THREE.MeshStandardMaterial({ map: makeChalkTexture(), roughness:0.95 }));
  chalkFace.position.z = 0.055; chalkGroup.add(chalkFace);
  var chalkTray = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 0.16), woodMat);
  chalkTray.position.set(0, -0.88, 0.08); chalkGroup.add(chalkTray);
  [[-0.5, 0xffffff], [0.35, 0xe8a0b4]].forEach(function(ck){
    var chalkStick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: ck[1], roughness: 0.9 }));
    chalkStick.rotation.z = Math.PI / 2; chalkStick.position.set(ck[0], -0.83, 0.10); chalkGroup.add(chalkStick);
  });
  var chalkOldParts = chalkGroup.children.filter(function(ch){ return ch !== chalkFace; });
  scene.add(chalkGroup);

  /* 后墙窗台花箱：五朵小花探出窗台 */
  var flowerGroup = new THREE.Group(); flowerGroup.position.set(-7.8, 1.16, -7.40);
  var fbox = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.26, 0.32), woodDark);
  flowerGroup.add(fbox);
  var fsoil = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.05, 0.26), new THREE.MeshStandardMaterial({ color:0x5d4630, roughness:1 }));
  fsoil.position.y = 0.15; flowerGroup.add(fsoil);
  [0xe8a0b4, 0xe9bd5f, 0xffffff, 0xc97f6a, 0xa78bb5].forEach(function(fc, fi){
    var fx = -0.84 + fi * 0.42;
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 6), new THREE.MeshStandardMaterial({ color:0x5c9673, roughness:0.8 }));
    stem.position.set(fx, 0.3, 0); flowerGroup.add(stem);
    /* 花头改成五瓣花瓣围着花心，不再是一颗圆球顶在茎上 */
    for (var pt = 0; pt < 5; pt++){
      var petal = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshStandardMaterial({ color:fc, roughness:0.7 }));
      petal.scale.set(1, 0.45, 1);
      petal.position.set(fx + Math.cos(pt / 5 * Math.PI * 2) * 0.055, 0.47, Math.sin(pt / 5 * Math.PI * 2) * 0.055);
      flowerGroup.add(petal);
    }
    var fdot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), new THREE.MeshBasicMaterial({ color:0xe9bd5f }));
    fdot.position.set(fx, 0.50, 0); flowerGroup.add(fdot);
    var fleaf = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color:0x5c9673, roughness:0.8 }));
    fleaf.scale.set(0.05, 0.16, 0.02); fleaf.position.set(fx + 0.06, 0.28, 0.03); fleaf.rotation.z = -0.6; flowerGroup.add(fleaf);
  });
  scene.add(flowerGroup);

  /* 泥料箱：拉坯台边上一箱备好的泥团 */
  var crateGroup = new THREE.Group(); crateGroup.position.set(-2.95, -2.6, 4.55); crateGroup.rotation.y = 0.3;
  var crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.95), woodDark);
  crate.position.y = 0.24; crate.castShadow = true; crateGroup.add(crate);
  var crateRim = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.07, 1.02), woodMat);
  crateRim.position.y = 0.5; crateGroup.add(crateRim);
  [[-0.22, -0.15], [0.2, 0.05], [0.0, -0.28]].forEach(function(lp){
    var lump = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), new THREE.MeshStandardMaterial({ color:CLAY, roughness:0.95 }));
    lump.scale.y = 0.72; lump.position.set(lp[0], 0.55, lp[1]); crateGroup.add(lump);
  });
  crateGroup.visible = false; // 按用户反馈移除地上的泥料箱
  scene.add(crateGroup);

  /* 天花板吊挂绿植 */
  var hangCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.3, 6), woodDark);
  hangCord.position.set(5.6, 6.35, 3.2); scene.add(hangCord);
  var hangPotG = makeFlowerPot(0xc2613d); hangPotG.position.set(5.6, 5.32, 3.2); scene.add(hangPotG);
  var hangCluster = makeLeafCluster(777); hangCluster.position.set(5.6, 5.82, 3.2); hangCluster.scale.set(1.0, -0.85, 1.0); scene.add(hangCluster);

  /* 地毯上的猫：蜷着睡，呼吸时肚子轻轻起伏；点它会抬头 */
  var catGroup = new THREE.Group(); catGroup.position.set(1.9, -2.6, 3.9); catGroup.rotation.y = -0.7;
  /* 猫按真实大小：整组放大 2.2 倍，蜷着身长约 1.5 单位 ≈ 45 cm、高约 0.8 ≈ 24 cm，
     就是一只真猫蜷在地毯上的大小（地毯已按直径约 190 cm 重定，猫在毯内）；
     呼吸动画改的是 body 的本地 scale，不受整组缩放影响 */
  catGroup.scale.setScalar(2.2);
  var catMat = new THREE.MeshStandardMaterial({ color:0xd9c6a5, roughness:0.98 });
  var catMat2 = new THREE.MeshStandardMaterial({ color:0xb98a56, roughness:0.98 });
  var catBody = new THREE.Mesh(new THREE.SphereGeometry(0.30, 18, 14), catMat);
  catBody.scale.set(1.15, 0.62, 0.92); catBody.position.y = 0.17; catBody.castShadow = true; catGroup.add(catBody);
  var catHeadG = new THREE.Group(); catHeadG.position.set(0.30, 0.24, 0.08); catGroup.add(catHeadG);
  var catHead = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 14), catMat);
  catHead.castShadow = true; catHeadG.add(catHead);
  /* 猫身上原来套着三道虎斑圆环（TorusGeometry），看着像套了三个圈，用户明确要求去掉——
     已整体删除，猫身恢复干净的单色团，只留胸前一小片白毛做层次 */
  var chestPatch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshStandardMaterial({ color:0xf5eee0, roughness:0.95 }));
  chestPatch.scale.set(0.7, 0.8, 0.6); chestPatch.position.set(0.24, 0.10, 0.05); catGroup.add(chestPatch);
  [-1, 1].forEach(function(sg){
    var ear = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.12, 10), catMat2);
    ear.position.set(0.088 * sg, 0.15, 0); ear.rotation.z = -0.15 * sg; catHeadG.add(ear);
    var earIn = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.07, 8), new THREE.MeshStandardMaterial({ color:0xe8a0a0, roughness:0.8 }));
    earIn.position.set(0.088 * sg, 0.145, 0.028); earIn.rotation.z = -0.15 * sg; catHeadG.add(earIn);
    var eyeC = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.012), new THREE.MeshBasicMaterial({ color:0x4a3a30 }));
    eyeC.position.set(0.062 * sg, 0.01, 0.158); catHeadG.add(eyeC);
  });
  var catNose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color:0xc97f6a }));
  catNose.position.set(0, -0.03, 0.16); catHeadG.add(catNose);
  /* 猫的细节（建模大修）：胡须、嘴线、额头三道短纹（贴在头上，不是套在身上的圈）、爪尖 */
  [-1, 1].forEach(function(wsg){
    for (var wi = 0; wi < 3; wi++){
      var whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.15, 4), new THREE.MeshBasicMaterial({ color:0xf5eee0 }));
      whisker.rotation.z = Math.PI / 2 + wsg * (wi - 1) * 0.16;
      whisker.rotation.y = wsg * 0.25;
      whisker.position.set(0.085 * wsg, -0.035 + (wi - 1) * 0.018, 0.155);
      catHeadG.add(whisker);
    }
    var forehead = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 0.006), catMat2);
    forehead.position.set(0.035 * wsg, 0.125, 0.148); forehead.rotation.z = -0.2 * wsg; catHeadG.add(forehead);
  });
  var mouthLine = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.005, 0.005), new THREE.MeshBasicMaterial({ color:0x8a6a4a }));
  mouthLine.position.set(0, -0.055, 0.158); catHeadG.add(mouthLine);
  var catTail = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.034, 8, 20, 2.1), catMat2);
  catTail.position.set(-0.30, 0.05, -0.05); catTail.rotation.set(Math.PI / 2 - 0.25, 0, 0.6); catGroup.add(catTail);
  [-1, 1].forEach(function(sg){
    var paw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), catMat);
    paw.scale.set(1, 0.55, 1.35); paw.position.set(0.26, 0.035, 0.11 * sg); catGroup.add(paw);
  });
  scene.add(catGroup);
  catRig = { group: catGroup, body: catBody, headG: catHeadG, tail: catTail };

  /* ===== 小陶匠（建模大修）：比例、五官、发型、服装全部重做 =====
     旧版的问题：头是一颗正圆球罩一块半球「假发」、躯干是一根直圆柱、
     四肢是等粗圆管、脸只有两个黑点。现在：头改成略窄的椭圆 + 下颌收分，
     躯干用旋转体轮廓做出肩—腰—下摆，胳膊分袖筒/前臂/手，腿分大腿/小腿/袜口/鞋，
     头发分发盖、刘海、脑后长发、两侧垂发和发髻五层，脸补齐眉、鼻、耳 */
  /* 皮肤和头发绝不能用亚麻格纹当凹凸：照片里小陶匠满脸满头都是织物格子就是它。
     皮肤光滑微润、头发顺滑带一点光泽，都不再挂任何 bumpMap */
  var skinMat = new THREE.MeshStandardMaterial({ color:0xf2c49b, roughness:0.58 });
  var hairMat = new THREE.MeshStandardMaterial({ color:0x6b4a2f, roughness:0.48 });
  var hairLightMat = new THREE.MeshStandardMaterial({ color:0x8a6238, roughness:0.5 });
  var shirtMat = fabricMat(0xfdfaf2, 0.85);
  var apronMat = fabricMat(0xc2613d, 0.8);
  var pantsMat = fabricMat(0x54826a, 0.85);
  var shoeMat = new THREE.MeshStandardMaterial({ color:0x8a5a34, roughness:0.45 });
  var exGroup = new THREE.Group();
  function makeLeg(sg){
    var pivot = new THREE.Group(); pivot.position.set(0.105 * sg, 0.54, 0);
    var thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.062, 0.26, 14), pantsMat);
    thigh.position.y = -0.13; thigh.castShadow = true; pivot.add(thigh);
    var knee = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), pantsMat);
    knee.position.y = -0.26; pivot.add(knee);
    var shin = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.045, 0.17, 12), pantsMat);
    shin.position.y = -0.345; shin.castShadow = true; pivot.add(shin);
    var sock = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.05, 12), shirtMat);
    sock.position.y = -0.445; pivot.add(sock);
    var shoe = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), shoeMat);
    shoe.scale.set(0.95, 0.55, 1.75); shoe.position.set(0, -0.485, 0.05); shoe.castShadow = true; pivot.add(shoe);
    var shoeSole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.022, 0.27), new THREE.MeshStandardMaterial({ color:0x5d4630, roughness:0.8 }));
    shoeSole.position.set(0, -0.515, 0.055); pivot.add(shoeSole);
    var shoeStrap = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.018, 0.03), new THREE.MeshStandardMaterial({ color:0x5d4630, roughness:0.7 }));
    shoeStrap.position.set(0, -0.452, 0.03); pivot.add(shoeStrap);
    exGroup.add(pivot); return pivot;
  }
  var exLegL = makeLeg(-1), exLegR = makeLeg(1);
  var exBodyG = new THREE.Group(); exBodyG.position.y = 0.54; exGroup.add(exBodyG);
  /* 躯干：旋转体轮廓——下摆微张、腰收进去、胸口饱满、肩线圆润，不再是直圆柱 */
  var torsoPts = [[0.01,0],[0.20,0],[0.245,0.03],[0.25,0.10],[0.225,0.22],[0.205,0.32],[0.215,0.42],[0.20,0.50],[0.13,0.545],[0.01,0.55]].map(function(p){ return new THREE.Vector2(p[0], p[1]); });
  var torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 28), shirtMat);
  torso.castShadow = true; exBodyG.add(torso);
  /* 脖子 + 领口：头不再直接坐在圆柱上 */
  var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.09, 12), skinMat);
  neck.position.y = 0.545; exBodyG.add(neck);
  var collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 20), fabricMat(0xe8e2d2, 0.85));
  collar.rotation.x = Math.PI / 2 - 0.25; collar.position.y = 0.565; exBodyG.add(collar);
  [-1, 1].forEach(function(sg){
    var shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), shirtMat);
    shoulder.scale.set(1, 0.8, 1); shoulder.position.set(0.225 * sg, 0.475, 0); exBodyG.add(shoulder);
  });
  /* 围裙（人物纠正）：旧版正面是一块平板挤出件，平直地挂在躯干前面，下摆和身体
     之间空着、看着像一块牌子；两根前肩带又太长，顶端戳到下巴两边像两块木板。
     现在裙身改成贴着躯干弧度的圆柱面片（前 ±57°、上窄下宽），胸兜贴胸口微倾，
     肩带压短压低、顺着胸口爬上肩线就收住，不再戳到脸旁 */
  apronMat.side = THREE.DoubleSide;
  var apron = new THREE.Mesh(new THREE.CylinderGeometry(0.240, 0.272, 0.42, 20, 1, true, -1.0, 2.0), apronMat);
  apron.position.set(0, 0.19, 0); apron.castShadow = true; exBodyG.add(apron);
  var apronBib = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.16, 0.02), apronMat);
  apronBib.position.set(0, 0.465, 0.198); apronBib.rotation.x = -0.08; exBodyG.add(apronBib);
  var pocket = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.014), apronMat);
  pocket.position.set(0, 0.15, 0.258); pocket.rotation.x = 0.06; exBodyG.add(pocket);
  var stitchMat = new THREE.MeshBasicMaterial({ color:0xf3e2c7 });
  [[-0.09, 0.15, 0.12, 0.008], [0.09, 0.15, 0.12, 0.008], [0, 0.095, 0.008, 0.18]].forEach(function(stp){
    var stitch = new THREE.Mesh(new THREE.BoxGeometry(stp[3] > 0.05 ? stp[3] : 0.008, stp[2] > 0.05 ? 0.008 : stp[2], 0.004), stitchMat);
    stitch.position.set(stp[0], stp[1], 0.268); exBodyG.add(stitch);
  });
  [-1, 1].forEach(function(sg){
    var strapF = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.018), apronMat);
    strapF.position.set(0.085 * sg, 0.525, 0.158); strapF.rotation.x = 0.55; exBodyG.add(strapF);
    var strapB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.02), apronMat);
    strapB.position.set(0.05 * sg, 0.42, -0.228); strapB.rotation.z = -0.5 * sg; exBodyG.add(strapB);
  });
  var waistTie = new THREE.Mesh(new THREE.TorusGeometry(0.252, 0.018, 8, 24), apronMat);
  waistTie.rotation.x = Math.PI / 2; waistTie.position.set(0, 0.30, 0); exBodyG.add(waistTie);
  var tieKnot = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), apronMat);
  tieKnot.scale.set(1.2, 0.8, 0.8); tieKnot.position.set(0, 0.30, -0.255); exBodyG.add(tieKnot);
  [-1, 1].forEach(function(sg){
    var tieEnd = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.15, 0.018), apronMat);
    tieEnd.position.set(0.055 * sg, 0.20, -0.255); tieEnd.rotation.z = 0.28 * sg; exBodyG.add(tieEnd);
    /* 袖口挽起的一道边 + 裤脚挽边：衣服有了穿着感 */
    var cuff = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 8, 16), fabricMat(0xe8e2d2, 0.85));
    cuff.position.set(0.27 * sg, 0.285, 0); cuff.rotation.x = Math.PI / 2; cuff.rotation.z = 0.12 * sg; exBodyG.add(cuff);
  });
  function makeArm(sg){
    var pivot = new THREE.Group(); pivot.position.set(0.27 * sg, 0.46, 0);
    var sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.20, 12), shirtMat);
    sleeve.position.y = -0.09; sleeve.castShadow = true; pivot.add(sleeve);
    var elbow = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), skinMat);
    elbow.position.y = -0.20; pivot.add(elbow);
    var forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.17, 12), skinMat);
    forearm.position.y = -0.285; forearm.castShadow = true; pivot.add(forearm);
    var hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), skinMat);
    /* 手掌摊平（宽、薄、前后长）：端托盘时是掌心朝上托着盘沿的样子，不是一颗垂着的圆球 */
    hand.scale.set(0.95, 0.55, 1.3); hand.position.set(0, -0.40, 0.015); hand.castShadow = true; pivot.add(hand);
    var thumb = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), skinMat);
    thumb.position.set(-0.045 * sg, -0.385, 0.03); pivot.add(thumb);
    exBodyG.add(pivot); return pivot;
  }
  var exArmL = makeArm(-1), exArmR = makeArm(1);
  var exHeadG = new THREE.Group(); exHeadG.position.y = 0.56; exBodyG.add(exHeadG);
  /* 头：椭圆 + 下颌略收（下半压扁前收），比例比旧版小一圈，不再头重脚轻 */
  var exHead = new THREE.Mesh(new THREE.SphereGeometry(0.19, 26, 20), skinMat);
  exHead.scale.set(0.92, 1.04, 0.96); exHead.position.y = 0.155; exHead.castShadow = true; exHeadG.add(exHead);
  var jaw = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), skinMat);
  jaw.scale.set(0.9, 0.75, 0.9); jaw.position.set(0, 0.045, 0.025); exHeadG.add(jaw);
  [-1, 1].forEach(function(sg){
    var ear = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), skinMat);
    ear.scale.set(0.5, 1, 0.75); ear.position.set(0.178 * sg, 0.145, 0); exHeadG.add(ear);
  });
  /* 头发五层：发盖（只盖上后半）/ 刘海（额前一排弧面）/ 脑后长发（垂到肩）/ 两侧垂发（收尖的锥筒）/ 发髻 */
  var exHair = new THREE.Mesh(new THREE.SphereGeometry(0.20, 26, 20, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat);
  exHair.scale.set(0.96, 1.06, 1.0); exHair.position.set(0, 0.165, -0.02); exHeadG.add(exHair);
  /* 刘海（人物纠正）：旧版是一根粗圆环（管径 0.052）斜挂在额前，位置一偏就横过整张脸，
     照片里脸中间那道棕色横带就是它。换成贴着头颅弧面的球面片：和发盖同心、半径略大，
     只覆盖额头前上方，边缘顺着头形收下去，不会再横到眼睛鼻子前面 */
  var fringe = new THREE.Mesh(new THREE.SphereGeometry(0.203, 26, 10, Math.PI / 2 - 0.98, 1.96, 0.42, 0.62), hairMat);
  fringe.scale.set(0.96, 1.06, 1.0); fringe.position.set(0, 0.165, -0.012); exHeadG.add(fringe);
  var backHair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 16), hairMat);
  backHair.scale.set(0.95, 1.35, 0.55); backHair.position.set(0, -0.02, -0.105); exHeadG.add(backHair);
  [-1, 1].forEach(function(sg){
    var sideLock = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.008, 0.30, 10), hairMat);
    sideLock.position.set(0.168 * sg, 0.0, 0.055); sideLock.rotation.z = 0.05 * sg; exHeadG.add(sideLock);
    var strand = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.004, 0.20, 6), hairLightMat);
    strand.position.set(0.155 * sg, 0.05, 0.075); exHeadG.add(strand);
  });
  var exBun = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 12), hairMat);
  exBun.scale.set(1, 0.85, 1); exBun.position.set(0, 0.385, -0.055); exHeadG.add(exBun);
  var bunWrap = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.016, 8, 20), hairLightMat);
  bunWrap.rotation.x = Math.PI / 2 - 0.3; bunWrap.position.set(0, 0.345, -0.05); exHeadG.add(bunWrap);
  var bunPin = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.34, 8), new THREE.MeshStandardMaterial({ map: texWoodLight, roughness:0.55 }));
  bunPin.rotation.z = 1.1; bunPin.rotation.x = 0.25; bunPin.position.set(0.02, 0.40, -0.055); exHeadG.add(bunPin);
  [-1, 1].forEach(function(sg){
    var pinBead = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), new THREE.MeshStandardMaterial({ color:0xc2613d, roughness:0.45 }));
    pinBead.position.set(0.02 + 0.15 * sg, 0.40 + 0.085 * sg, -0.095); exHeadG.add(pinBead);
  });
  /* 五官（人物纠正）：旧版眉毛是两段圆环弧，左右旋转公式还不对称，位置又飘在脸表面
     前方 0.017 处，照片里就是两道悬空的粗弧；眼睛是凸出脸面的珠子、腮红整片悬空。
     现在全部按头颅椭球表面重新落位：眉 = 贴脸的细扁条（左右对称、顺脸转过去），
     眼 = 半嵌进脸面的扁椭圆珠 + 内上高光，腮红压回脸颊表面，鼻和嘴各回收一点 */
  [-1, 1].forEach(function(sg){
    var brow = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.011, 0.010), new THREE.MeshBasicMaterial({ color:0x4a3423 }));
    brow.position.set(0.068 * sg, 0.222, 0.157); brow.rotation.set(0, 0.32 * sg, -0.07 * sg); exHeadG.add(brow);
    var eye = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), new THREE.MeshBasicMaterial({ color:0x2e2a26 }));
    eye.scale.set(0.9, 1.3, 0.5); eye.position.set(0.068 * sg, 0.163, 0.163); exHeadG.add(eye);
    var eyeHi = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 6, 6), new THREE.MeshBasicMaterial({ color:0xffffff }));
    eyeHi.position.set(0.063 * sg, 0.176, 0.174); exHeadG.add(eyeHi);
    var blush = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 8), new THREE.MeshBasicMaterial({ color:0xf0a58e }));
    blush.scale.set(1.2, 0.55, 0.3); blush.position.set(0.115 * sg, 0.098, 0.128); exHeadG.add(blush);
  });
  var nose = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 8, 8), skinMat);
  nose.scale.set(0.8, 1, 1); nose.position.set(0, 0.122, 0.182); exHeadG.add(nose);
  var smile = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.0075, 8, 18, Math.PI), new THREE.MeshBasicMaterial({ color:0x8a5a34 }));
  smile.position.set(0, 0.080, 0.172); smile.rotation.z = Math.PI; exHeadG.add(smile);
  /* 小陶匠按真实身高：原模型总高约 1.58 单位，整组放大 3.5 倍 → 约 5.53 单位 ≈ 166 cm。
     对照同场尺寸：工作台面 75 cm 落在身高约 45% 处（站着做陶正合适）、
     店门 210 cm 从头顶上方留出约 44 cm、层高 288 cm 不压头。
     走动动画改的都是子物件的本地旋转/位移，整组缩放不影响 */
  exGroup.scale.setScalar(3.5);
  exGroup.position.set(exPos.x, -2.6, exPos.z);
  exGroup.rotation.y = exFace;
  exGroup.visible = false;
  /* 默认隐藏旧积木小人几何体，避免 potter.glb 下载期间闪现旧模型；仅当 GLB 全部重试失败时再回退显示 */
  exGroup.userData.proceduralParts = exGroup.children.slice();
  exGroup.userData.proceduralParts.forEach(function(ch){ ch.visible = false; });
  scene.add(exGroup);
  explorerRig = { group: exGroup, bodyG: exBodyG, legL: exLegL, legR: exLegR, armL: exArmL, armR: exArmR, headG: exHeadG };

  /* ===== 互动动作 ===== */
  var lampMode = 0;   // 0 暖光 · 1 白光 · 2 关，点吊灯循环切换
  var LAMP_MODES = [
    { name: "暖光", light: 0xffd9a0, tube: 0xffe9bb, halo: 0xffd9a0, pool: 0xffc98a, inten: 0.55, haloOp: 0.55, poolOp: 0.34 },
    { name: "白光", light: 0xeef3ff, tube: 0xffffff, halo: 0xdfe9ff, pool: 0xdfe9ff, inten: 0.62, haloOp: 0.42, poolOp: 0.26 },
    { name: "关灯", light: 0xffd9a0, tube: 0xc9cdc2, halo: 0xffd9a0, pool: 0xffc98a, inten: 0, haloOp: 0, poolOp: 0 }
  ];
  function toggleLamps(){
    lampMode = (lampMode + 1) % 3;
    var m = LAMP_MODES[lampMode];
    lampParts.forEach(function(lp){
      lp.light.visible = !!perfState.preset.roomLights && lampMode !== 2;
      lp.light.color.setHex(m.light); lp.light.intensity = m.inten;
      lp.bulbMat.color.setHex(m.tube);
      if (lp.bulbMat.emissive){ lp.bulbMat.emissive.setHex(m.tube); lp.bulbMat.emissiveIntensity = lampMode === 2 ? 0 : 1.0; }
      if (lp.haloMat){ lp.haloMat.color.setHex(m.halo); lp.haloMat.opacity = m.haloOp; }
      if (lp.poolMat){ lp.poolMat.color.setHex(m.pool); lp.poolMat.opacity = m.poolOp; }
    });
    showStagePop("吊灯 · " + m.name,
      lampMode === 0 ? "暖光灯管亮起来，地板上落了一圈暖光池，做陶正合适。再点一次换白光。"
      : lampMode === 1 ? "换成清亮的白光，釉色看得更准。再点一次关灯。"
      : "灯管熄了，光晕和光池一起收掉，屋里只剩窗户透进来的天光。再点一次回到暖光。");
  }
  var stringOn = true;
  function toggleString(){
    stringOn = !stringOn;
    stringBulbs.forEach(function(m){ m.color.setHex(stringOn ? 0xffdf9e : 0xd9d2c0); });
    showStagePop(stringOn ? "串灯亮了" : "串灯关了", stringOn ? "墙上和展示架的小灯一颗颗亮起来。" : "小灯熄了，屋里安静了一点。");
  }
  paneMats.push({ mat: winGroup.children[0].material, day: 0x8fb8d8 });
  paneMats.push({ mat: winL.material, day: 0x8fb8d8 });
  paneMats.push({ mat: winR.material, day: 0xa8c8e2 });
  paneMats.push({ mat: winF.material, day: 0x8fb8d8 });
  paneMats.push({ mat: doorWin.material, day: 0xa8c8e2 });
  var duskOn = false;
  function toggleDusk(){
    duskOn = !duskOn;
    var fromBg = scene.background.clone(), toBg = new THREE.Color(duskOn ? 0x8795a8 : 0xc4d8ba);
    var fromKey = key.intensity, toKey = duskOn ? 0.45 : 0.8;
    var fromAmb = ambLight.intensity, toAmb = duskOn ? 0.30 : 0.42;
    var paneFrom = paneMats.map(function(p){ return p.mat.color.clone(); });
    var paneTo = paneMats.map(function(p){ return new THREE.Color(duskOn ? 0xe9a05f : p.day); });
    addFx(0.9, function(k){
      scene.background.lerpColors(fromBg, toBg, k);
      key.intensity = fromKey + (toKey - fromKey) * k;
      ambLight.intensity = fromAmb + (toAmb - fromAmb) * k;
      paneMats.forEach(function(p, i){ p.mat.color.lerpColors(paneFrom[i], paneTo[i], k); });
    });
    showStagePop(duskOn ? "天色暗下来了" : "又是大白天", duskOn ? "窗外染上橘色，该点灯做晚活了。" : "阳光重新铺满小屋。");
  }
  var doorPivot = { x: -4.9, z: 14.94 };
  var doorParts = [door, doorRail, doorPanel, doorWin, doorWinBarV, doorWinBarH, knob, knobPlate].map(function(m){
    return { m: m, p: m.position.clone() };
  });
  var doorOpen = false, doorAngle = 0, doorBusy = false, doorTurn = 0;
  function applyDoorAngle(a){
    doorAngle = a;
    var co = Math.cos(a), si = Math.sin(a);
    doorParts.forEach(function(dp){
      var rx = dp.p.x - doorPivot.x, rz = dp.p.z - doorPivot.z;
      dp.m.position.x = doorPivot.x + rx * co + rz * si;
      dp.m.position.z = doorPivot.z - rx * si + rz * co;
      dp.m.rotation.y = a;
    });
  }
  function toggleDoor(){
    if (doorBusy) return;
    storyDoorSet(!doorOpen);
    showStagePop(doorOpen ? "店门开了" : "店门关上了", doorOpen ? "风带着外面的味道溜进来。" : "屋里又安静下来。");
  }
  var clockParts = [clockHand1, clockHand2].map(function(m){ return { m: m, p: m.position.clone() }; });
  var clockAngle = 0;
  function applyClockAngle(a){
    clockAngle = a;
    var co = Math.cos(a), si = Math.sin(a);
    clockParts.forEach(function(cp){
      var rx = cp.p.x - (-0.9), ry = cp.p.y - 3.7;
      cp.m.position.x = -0.9 + rx * co - ry * si;
      cp.m.position.y = 3.7 + rx * si + ry * co;
      cp.m.rotation.z = a;
    });
  }
  function spinClock(){
    var from = clockAngle, to = clockAngle + Math.PI * 4;
    addFx(1.5, function(k){ var e = 1 - Math.pow(1 - k, 3); applyClockAngle(from + (to - from) * e); });
    showStagePop("时钟", "指针被拨得团团转——小屋里的时间，还是慢慢过比较好。");
  }
  function wigglePlant(g){
    if (g.userData.wig) return;
    g.userData.wig = true;
    addFx(0.9, function(k){
      var s = Math.sin(k * Math.PI * 3) * (1 - k) * 0.07;
      g.rotation.z = s; g.rotation.x = s * 0.6;
    }, function(){ g.rotation.z = 0; g.rotation.x = 0; g.userData.wig = false; });
  }
  function kilnPeek(){
    /* 抱陶流程优先：抱着陶来 = 入窑，烧好后来 = 取陶，都由 manualKilnAction 接管 */
    if (typeof manualKilnAction === "function" && manualKilnAction()) return;
    glowKiln();
  }
  function glowKiln(){
    addFx(2.4, function(k){ kilnGlowMat.opacity = Math.sin(k * Math.PI) * 0.85; });
    showStagePop("窑炉", "窑门缝里透着橘红的火——里面正烧着一窑，温度还高，别靠太近。");
  }
  function petCat(){
    playCatSound();   // 摸猫音效：一声轻喵 + 一段呼噜（顶部声音开关关掉时不出声）
    if (typeof metaOnCatPet === "function") metaOnCatPet();   // 成就计数：「猫的认可」摸猫 10 次
    var hg = catRig.headG, tl = catRig.tail, baseY = hg.position.y;
    var isGlbCat = !!catRig.isGlb;
    addFx(1.4, function(k){
      var s = Math.sin(k * Math.PI);
      hg.position.y = baseY + s * (isGlbCat ? 0.06 : 0.07);
      if (isGlbCat){
        hg.rotation.z = s * 0.28;
        tl.rotation.y = Math.sin(k * Math.PI * 6) * 0.30 * s;
      } else {
        hg.rotation.x = -s * 0.35;
        tl.rotation.y = Math.sin(k * Math.PI * 6) * 0.5 * s;
      }
    }, function(){ hg.position.y = baseY; hg.rotation.x = 0; hg.rotation.z = 0; tl.rotation.y = 0; });
    showStagePop("呼噜呼噜……", "猫抬了下头，尾巴尖晃了晃，又眯着眼睡回去了。它很喜欢你。");
  }
  function bucketRipple(){
    addFx(1.0, function(k){
      var s = 1 + Math.sin(k * Math.PI * 2.5) * 0.07 * (1 - k);
      bucketWater.scale.set(s, s, 1);
      bucketWater.position.y = -2.12 + Math.sin(k * Math.PI) * 0.02;
    });
    showStagePop("水桶", "指尖一涮，水面晃起一圈圈细纹。拉坯前先湿手，是老规矩。");
  }
  function bookPeek(){
    if (bookPopMesh){
      var bx = bookPopMesh.position.x;
      addFx(1.1, function(k){ bookPopMesh.position.x = bx + Math.sin(k * Math.PI) * 0.17; });
    }
    showStagePop("书架", "抽出一本《陶艺入门》翻了翻——第三章正讲到你卡住的那步提拉。");
  }
  function shelfPeek(){
    /* 抱着烧好的陶来 = 摆上架，由 manualShelfAction 接管 */
    if (typeof manualShelfAction === "function" && manualShelfAction()) return;
    var n = shelfPlacedPieces().length;
    showStagePop("展示架", n ? ("架子上摆着你的 " + n + " 件作品，灯串一照，釉色都透亮。")
                              : "架子还空着。回拉坯台做一只，烧好摆上来吧。");
  }

  /* ===== 互动登记（x/z 是小陶匠脚下的判定点，radius 是走近多少算「到了」） ===== */
  regInteractive(lampParts[0].group, -2.6, -1.2, 2.6, "吊灯 · 暖光 / 白光 / 关", toggleLamps);
  regInteractive(lampParts[1].group, 2.6, -1.2, 2.6, "吊灯 · 暖光 / 白光 / 关", toggleLamps);
  regInteractive(null, 0, -7.3, 3.2, "串灯 · 开 / 关", toggleString);
  regInteractive(clockFace, -0.9, 14.7, 2.6, "时钟 · 拨一下指针", spinClock);
  regInteractive(winGroup, -7.8, -7.4, 3.0, "窗户 · 换个天色", toggleDusk);
  regInteractive(kilnGroup, KILN_STATION.x, KILN_STATION.z, KILN_STATION.radius, "窑炉 · 看看火", kilnPeek).kind = "kiln";
  regInteractive(catGroup, 1.9, 3.9, 2.8, "摸摸猫", petCat);
  regInteractive(bucket, -3.9, 3.1, 2.1, "水桶 · 涮涮水", bucketRipple);
  regInteractive(shelfBookGroup, -11.7, 6.2, 2.7, "书架 · 抽本书", bookPeek);
  /* 判定点随南墙后移至 z=13.5：人物站在离墙约 1.4 单位处就能触发 */
  regInteractive(chalkGroup, 6.6, 13.5, 3.0, "小黑板 · 今日菜单", function(){
    $("menuCard").classList.toggle("show");
  });
  regInteractive(rackGroup, 4.2, -7.32, 1.9, "晾坯架 · 看看生坯", function(){
    showStagePop("晾坯架", "刚做好的生坯在架子上晾着，等水分再走一点，才好入窑。");
  });
  regInteractive(shelfGroup, 0, -7.1, 3.0, "展示架 · 看看作品", shelfPeek).kind = "shelf";
  regInteractive(floorVase1, -7.8, -4.6, 2.4, "大罐 · 看看", function(){
    showStagePop("店里的大罐", "青瓷大罐，镇店的那一只，釉面开着细细的片纹。");
  });
  regInteractive(workbenchSlotGroup, 0, 1.2, 3.6, "回到拉坯台", function(){ exitExplore(); }, true);
  plantGroups.forEach(function(g){
    regInteractive(g, g.position.x, g.position.z, RIGHT_WALL_PLANT.radius, "绿植 · 摇一摇", function(){ wigglePlant(g); });
  });

  /* 店门铰链动画接口（标题镜头穿门进出复用日常开关门的同一套铰链） */
  storyDoorSet = function(open, instant){
    if (!instant && doorOpen === open) return;
    var turn = ++doorTurn;
    var to = open ? 1.85 : 0;
    if (instant){ applyDoorAngle(to); doorOpen = open; doorBusy = false; return; }
    doorBusy = true; doorOpen = open;
    var from = doorAngle;
    addFx(0.38, function(k){
      if (turn !== doorTurn || titleCam.mode !== "off") return;
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      applyDoorAngle(from + (to - from) * e);
    }, function(){ if (turn === doorTurn) doorBusy = false; });
  };
  /* 门外的实景也用于封面。门扇单独挂载，共用进出工坊的铰链。 */
  var yardScene = buildCourtyard({
    T: THREE, scene, camera, brickMat, ambLight, key, toggleDusk,
    isDusk: function(){ return duskOn; },
    show: showStagePop, offer: showStagePopAction, petCat
  });
  window.__cottageYard = yardScene;
  var frontDoor = yardScene.frontDoor;
  doorParts.push({ m: frontDoor, p: frontDoor.position.clone() });

  /* ===== 标题镜头：开始界面 = 门外镜头；点进入 = 推进穿门进屋；回主菜单 = 倒着出门 =====
     路径用 CatmullRom 曲线，位置和注视点各一条；开/关门复用剧情那套 storyDoorSet */
  var titlePosCurve = null, titleLookCurve = null, exitPosCurve = null, exitLookCurve = null;
  function titleIdlePose(now){ return yardScene.idlePose(now); }
  function buildEnterCurves(){
    var idle = titleIdlePose(performance.now());
    titlePosCurve = new THREE.CatmullRomCurve3([
      camera.position.clone(),
      new THREE.Vector3(-3.0, 1.7, 22.0),
      new THREE.Vector3(-3.4, 1.15, 17.9),
      new THREE.Vector3(-3.4, 1.0, 14.5),
      new THREE.Vector3(-2.4, 1.5, 9.5),
      new THREE.Vector3(0, 2.0, 4.8)
    ]);
    titleLookCurve = new THREE.CatmullRomCurve3([
      idle.look.clone(),
      new THREE.Vector3(-3.4, 1.1, 15.1),
      new THREE.Vector3(-3.4, 0.95, 13.9),
      new THREE.Vector3(-2.2, 1.0, 7.8),
      new THREE.Vector3(0, 0.95, POT_Z)
    ]);
  }
  function buildExitCurves(){
    var idle = titleIdlePose(performance.now());
    exitPosCurve = new THREE.CatmullRomCurve3([
      camera.position.clone(),
      new THREE.Vector3(-2.2, 1.8, 9.5),
      new THREE.Vector3(-3.4, 1.0, 14.5),
      new THREE.Vector3(-3.4, 1.3, 18.5),
      idle.pos.clone()
    ]);
    exitLookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.95, POT_Z),
      new THREE.Vector3(-3.4, 1.0, 14.6),
      new THREE.Vector3(-3.0, 1.2, 16.0),
      idle.look.clone()
    ]);
  }
  function easeTitle(t){ return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  var titleLiveMarked = false, warmDeadline = 0;
  function animateTitleDoor(progress, openingAt, openBy, closingAt, closedBy){
    var opening = easeTitle(clamp((progress - openingAt) / (openBy - openingAt), 0, 1));
    var closing = easeTitle(clamp((progress - closingAt) / (closedBy - closingAt), 0, 1));
    var angle = titleCam.doorStartAngle + (1.85 - titleCam.doorStartAngle) * opening;
    applyDoorAngle(angle * (1 - closing));
  }
  var titleVeilEl = null;
  function setTitleVeil(alpha){
    if (!titleVeilEl){
      titleVeilEl = document.createElement("div");
      titleVeilEl.id = "titleWarmVeil";
      titleVeilEl.style.cssText = "position:fixed;inset:0;z-index:115;pointer-events:none;background:radial-gradient(circle at 50% 48%, #fff6e4 0%, #f3e4c8 68%, #2e3b30 100%);opacity:0;transition:none;";
      document.body.appendChild(titleVeilEl);
    }
    titleVeilEl.style.opacity = alpha > 0.005 ? String(Math.min(1, Math.max(0, alpha))) : "0";
  }
  titleCamFn = function(now){
    yardScene.tick(now, titleCam.mode, exploreOn, exPos.z, perfState.preset,
      [explorerRig?.group, carryMesh]);
    if (titleCam.mode === "off"){
      if (titleVeilEl && titleVeilEl.style.opacity !== "0") setTitleVeil(0);
      return;
    }
    if (titleCam.mode === "title"){
      setTitleVeil(0);
      var idle = titleIdlePose(now);
      camera.position.copy(idle.pos);
      camera.lookAt(idle.look);
      return;
    }
    if (titleCam.mode === "enter"){
      if (!titlePosCurve) buildEnterCurves();
      var t = clamp((now - titleCam.startedAt) / 1350, 0, 1), e = easeTitle(t);
      animateTitleDoor(t, 0.18, 0.47, 0.72, 0.97);
      /* 穿墙瞬间（t 0.36..0.76）叠加柔和暖光渐入渐出，彻底避免穿模看到封死的前墙海报 */
      var veilA = 0;
      if (t > 0.36 && t < 0.76){
        veilA = Math.sin(((t - 0.36) / 0.40) * Math.PI);
        veilA = Math.pow(Math.max(0, veilA), 0.75) * 0.94;
      }
      setTitleVeil(veilA);
      camera.position.copy(titlePosCurve.getPoint(e));
      camera.lookAt(titleLookCurve.getPoint(e));
      if (t >= 1){
        storyDoorSet(false, true);
        setTitleVeil(0);
        titlePosCurve = null; titleLookCurve = null; titleCam.mode = "off";
        var cb = titleCam.onDone; titleCam.onDone = null;
        if (cb) cb();
      }
      return;
    }
    if (titleCam.mode === "exit"){
      if (!exitPosCurve) buildExitCurves();
      var t2 = clamp((now - titleCam.startedAt) / 1450, 0, 1), e2 = easeTitle(t2);
      animateTitleDoor(t2, 0.1, 0.35, 0.62, 0.89);
      var veilE = 0;
      if (t2 > 0.28 && t2 < 0.68){
        veilE = Math.sin(((t2 - 0.28) / 0.40) * Math.PI) * 0.92;
      }
      setTitleVeil(veilE);
      camera.position.copy(exitPosCurve.getPoint(e2));
      camera.lookAt(exitLookCurve.getPoint(e2));
      if (t2 >= 1){
        storyDoorSet(false, true);
        setTitleVeil(0);
        exitPosCurve = null; exitLookCurve = null; titleCam.mode = "title";
        var cb2 = titleCam.onDone; titleCam.onDone = null;
        if (cb2) cb2();
      }
      return;
    }
  };
  window.__npcApi = {
    replaceWithGLB: function(obj, slot, meta){
      var isPotter = (slot === "potter" && explorerRig);
      if (!isPotter) return;
      var target = explorerRig.group;
      while (target.children.length) target.remove(target.children[0]);
      target.add(obj);
      if (isPotter){
        target.scale.set(1, 1, 1); // 清除旧积木小人的 3.5x 缩放，避免与 GLB 真实米制比例叠加
        explorerRig.glbRoot = obj;
        explorerRig.glbBaseY = obj.position.y;
        explorerRig.hasSkeletalAnim = !!(meta && meta.hasSkeletalAnim);
        target.visible = !!exploreOn;
      }
    }
  };
  potterAutoTickFn = function(dt, yardView){
    var target = potterAutoTarget;
    if (!target) return;
    var v = target.route.velocity(exPos, dt);
    exVel.x = v.x; exVel.z = v.z;
    if (v.done || v.blocked){
      potterAutoTarget = null;
      if (v.blocked) {
        showStagePop("前面有些挤", "可以自己走两步，或换个方向再试。");
        return;
      }
      if (Number.isFinite(target.face)) exFace = target.face;
    } else if (target.guideView && !exploreDrag) {
      var turn = (target.outbound ? yardView.yaw : Math.atan2(-v.x, -v.z)) - exYaw;
      exYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 4.8));
      if (target.outbound) exPitch += (0.37 - exPitch) * (1 - Math.exp(-dt * 2.7));
    }
  };

  /* ===== 探索走动的障碍：已升级为 cottage-architecture 统一矩形 AABB 碰撞，此处仅保留兜底 ===== */
  exBoxes.push({ minX: -2.75, maxX: 2.75, minZ: -0.45, maxZ: 2.85 });
  exColliders.push(
    { x: 4.1, z: 3.2, r: 0.55 }, { x: -3.9, z: 3.1, r: 0.5 },
    { x: -7.8, z: -4.6, r: 0.85 },
    { x: -9.5, z: 0.6, r: 0.75 }, { x: -9.6, z: -6.7, r: 0.85 },
    { x: 8.85, z: -6.55, r: 1.65 }, { x: 4.2, z: -7.32, r: 0.85 },
    { x: -10.0, z: 6.2, r: 1.45 }
  );
  plantGroups.forEach(function(g){ if (g.position.z < 13.4) exColliders.push({ x: g.position.x, z: g.position.z, r: 0.52 }); });

  cottageTickFn = function(dt, now){
    var arch = window.__cottageArch;
    var yardEdge = arch?.zones.yard.maxZ || 28.7;
    if (!isFinite(exPos.x) || !isFinite(exPos.z) || exPos.x < -14 || exPos.x > 32 || exPos.z < -9.5 || exPos.z > yardEdge + 1){
      exPos.x = 0; exPos.z = 5.8; exVel.x = 0; exVel.z = 0; exCamPos = null;
      potterAutoTarget = null;
    }
    var openDoors = arch?.updateDoors(now, exploreOn ? exPos : null);
    if (openDoors && titleCam.mode === "off" && (exploreOn || openDoors.studio || autoStudioDoor)) {
      autoStudioDoor = openDoors.studio;
      storyDoorSet(openDoors.studio);
    }
    window.__ceramicsPlayerPos = { x: exPos.x, z: exPos.z, active: !!exploreOn };
    if (catRig){
      var brk = 1 + Math.sin(now * 0.0021) * 0.045;
      if (catRig.isGlb) catRig.body.scale.set(1, brk, 1);
      else catRig.body.scale.set(1.15, 0.62 * brk, 0.92);
    }
    if (!exploreOn || !explorerRig) return;
    // The leaves need time to move out of the camera's path after an open request.
    if (openDoors) {
      openDoors.studio = Math.abs(doorAngle) > 1.18;
      openDoors.shop = arch.shopDoorClear();
    }
    var f = 0, r = 0;
    if (exKeys["w"] || exKeys["arrowup"]) f += 1;
    if (exKeys["s"] || exKeys["arrowdown"]) f -= 1;
    if (exKeys["d"] || exKeys["arrowright"]) r += 1;
    if (exKeys["a"] || exKeys["arrowleft"]) r -= 1;
    r += joyVec.x; f += -joyVec.y;
    if (carryAnim) {
      potterAutoTarget = null;
      f = r = exVel.x = exVel.z = 0;
    }
    if (Math.hypot(r, f) > 0.05) potterAutoTarget = null;   // 玩家手动走动时立即交还控制权
    var il = Math.hypot(r, f); if (il > 1){ r /= il; f /= il; }
    var SPEED = 4.6, kv = 1 - Math.exp(-dt * 9);   // 步速随身高放大上调（腿长了，步幅跟着长）
    var yardView = yardCameraFrame(exPos.x, exPos.z, camera.aspect);
    if (potterAutoTarget) potterAutoTickFn(dt, yardView);
    if (!exploreOn) return;
    var sinY = Math.sin(exYaw), cosY = Math.cos(exYaw);
    if (!potterAutoTarget) {
      var wx = -sinY * f + cosY * r, wz = -cosY * f - sinY * r;
      exVel.x += (wx * SPEED - exVel.x) * kv;
      exVel.z += (wz * SPEED - exVel.z) * kv;
    }
    var prevExX = exPos.x, prevExZ = exPos.z;
    exPos.x += exVel.x * dt; exPos.z += exVel.z * dt;
    var useUnifiedAabb = !!(window.__cottageArch && typeof window.__cottageArch.resolvePosition === "function");
    if (useUnifiedAabb){
      var cpPos = window.__cottageArch.resolvePosition(prevExX, exPos.x, exPos.z, 0.72, prevExZ);
      exPos.x = cpPos.x; exPos.z = cpPos.z;
    } else {
      exPos.x = clamp(exPos.x, -11.5, 9.7); exPos.z = clamp(exPos.z, -6.7, 14.0);
      for (var ci = 0; ci < exColliders.length; ci++){
        var c = exColliders[ci], dx = exPos.x - c.x, dz = exPos.z - c.z, rr = c.r + 0.78, dd2 = dx * dx + dz * dz;
        if (dd2 < rr * rr && dd2 > 1e-6){ var dd = Math.sqrt(dd2); exPos.x = c.x + dx / dd * rr; exPos.z = c.z + dz / dd * rr; }
      }
      for (var bi = 0; bi < exBoxes.length; bi++){
        var b = exBoxes[bi];
        var nx = clamp(exPos.x, b.minX, b.maxX), nz = clamp(exPos.z, b.minZ, b.maxZ);
        var bx = exPos.x - nx, bz = exPos.z - nz, bd2 = bx * bx + bz * bz;
        if (bd2 < 0.6084){
          if (bd2 > 1e-6){ var bd = Math.sqrt(bd2); exPos.x = nx + bx / bd * 0.78; exPos.z = nz + bz / bd * 0.78; }
          else exPos.z = b.maxZ + 0.78;
        }
      }
    }
    var roomZoneNow = (window.__cottageArch && typeof window.__cottageArch.getRoomZone === "function")
      ? window.__cottageArch.getRoomZone(exPos.x, exPos.z)
      : (exPos.x > 10.8 ? "room2" : "room1");
    if (document.body.dataset.exRoom !== roomZoneNow) document.body.dataset.exRoom = roomZoneNow;
    window.__ceramicsPlayerPos.x = exPos.x;
    window.__ceramicsPlayerPos.z = exPos.z;
    var positionText = exPos.x.toFixed(2) + "," + exPos.z.toFixed(2);
    if (document.body.dataset.exPos !== positionText) document.body.dataset.exPos = positionText;
    var rtEl = $("exRoomTag");
    if (rtEl){
      var rtLabel = roomLabels[roomZoneNow];
      if (rtEl.textContent !== rtLabel) rtEl.textContent = rtLabel;
    }
    var speed = Math.min(SPEED, Math.hypot(exPos.x - prevExX, exPos.z - prevExZ) / Math.max(dt, 0.001));
    exMoveK += (clamp(speed / SPEED, 0, 1) - exMoveK) * (1 - Math.exp(-dt * 8));
    if (speed > 0.15) exWalkPhase += dt * (2.6 + speed * 1.55);   // 迈步频率按新步幅调回原来的节奏感，腿长了不该蹬得更快
    if (speed > 0.3){
      var tf = Math.atan2(exVel.x, exVel.z), df = tf - exFace;
      while (df > Math.PI) df -= Math.PI * 2;
      while (df < -Math.PI) df += Math.PI * 2;
      exFace += df * (1 - Math.exp(-dt * 11));
    }
    var rig = explorerRig, sw = Math.sin(exWalkPhase), bob = Math.abs(Math.cos(exWalkPhase));
    rig.group.position.set(exPos.x, -2.6, exPos.z);
    rig.group.rotation.y = exFace;
    window.__potterAnimState = {
      moveK: exMoveK,
      speed: speed,
      face: exFace,
      carrying: !!(carryMesh && (carryState === "toKiln" || carryState === "toShelf")),
      carryAnim: !!carryAnim
    };
    if (rig.glbRoot){
      if (rig.hasSkeletalAnim){
        // 带真实人形骨骼动画的 GLB：动作由 AnimationMixer 驱动，不叠加生硬整身晃动
        rig.glbRoot.position.y = rig.glbBaseY || 0;
        rig.glbRoot.rotation.set(0, 0, 0);
      } else {
        // 无骨骼兜底：轻量弹跳与左右可爱摇摆
        rig.glbRoot.position.y = (rig.glbBaseY || 0) + bob * 0.14 * exMoveK;
        rig.glbRoot.rotation.z = sw * 0.055 * exMoveK;
        rig.glbRoot.rotation.x = 0.05 * exMoveK;
      }
    } else {
      rig.legL.rotation.x = sw * 0.62 * exMoveK;
      rig.legR.rotation.x = -sw * 0.62 * exMoveK;
      rig.armL.rotation.x = -sw * 0.48 * exMoveK;
      rig.armR.rotation.x = sw * 0.48 * exMoveK;
      rig.bodyG.position.y = 0.54 + bob * 0.05 * exMoveK + Math.sin(now * 0.0016) * 0.008;
      rig.bodyG.rotation.x = 0.07 * exMoveK;
      rig.headG.rotation.y = Math.sin(now * 0.0004) * 0.14 * (1 - exMoveK);
    }
    var tx = exPos.x, ty = -2.6 + (rig.glbRoot ? 2.3 : 3.05) + yardView.lift, tz = exPos.z;
    var cp = Math.cos(exPitch), sp = Math.sin(exPitch);
    var orbitDistance = exDist * yardView.range;
    var rawCamX = tx + sinY * cp * orbitDistance;
    var rawCamY = ty + sp * orbitDistance;
    var rawCamZ = tz + cosY * cp * orbitDistance;
    var desX, desY, desZ;
    if (window.__cottageArch && typeof window.__cottageArch.clampExploreCamera === "function"){
      var clampedCam = arch.clampExploreCamera(tx, ty, tz, rawCamX, rawCamY, rawCamZ, openDoors);
      desX = clampedCam.x; desY = clampedCam.y; desZ = clampedCam.z;
    } else {
      var camMaxX = (window.__cottageArch && window.__cottageArch.level >= 2) ? 25.8 : 10.3;
      var camMinZ = (tx > 10.8) ? -1.1 : -7.0;
      desX = clamp(rawCamX, -12.0, camMaxX);
      desY = clamp(rawCamY, -2.2, 6.4);
      desZ = clamp(rawCamZ, camMinZ, 14.4);
    }
    if (!exCamPos) exCamPos = { x: desX, y: desY, z: desZ };
    var crossingFacade = (tz < 15 && desZ > 15) || (tz > 15 && desZ < 15);
    var kc = 1 - Math.exp(-dt * (crossingFacade ? 3.7 : 9));
    exCamPos.x += (desX - exCamPos.x) * kc;
    exCamPos.y += (desY - exCamPos.y) * kc;
    exCamPos.z += (desZ - exCamPos.z) * kc;
    if (arch) {
      // Recheck the damped position when turning at a jamb or closing a door behind the player.
      var visibleCam = arch.clampExploreCamera(tx, ty, tz, exCamPos.x, exCamPos.y, exCamPos.z, openDoors);
      exCamPos.x = visibleCam.x; exCamPos.y = visibleCam.y; exCamPos.z = visibleCam.z;
    }
    camera.position.set(exCamPos.x, exCamPos.y, exCamPos.z);
    arch?.updateYardOcclusion(exPos, exCamPos);
    camera.lookAt(tx, ty, tz);
    if (paintGhost) paintGhost.visible = false;
    var interaction = getExploreInteraction(interactives, exPos, carryState);
    if (carryAnim || (interaction?.target.kind === "kiln" && (carryState === "firing" || carryState === "toShelf"))) interaction = null;
    if (interaction){
      var label = $("interactLabel");
      if (label.textContent !== interaction.label) label.textContent = interaction.label;
    }
    var target = interaction ? interaction.target : null;
    if (target !== currentInteract){
      currentInteract = target;
      $("interactBtn").classList.toggle("show", !!target);
    }
  };

  /* ---- 半透明影子手已删除：makeShadowHand 不再被调用（保留函数体仅作历史参考，
     场景里不会再出现那双假手；鼠标反馈只用指尖小点 + 细圈） ---- */
  function makeShadowHand(side){
    var hm = new THREE.MeshStandardMaterial({
      color:0xe2a878, roughness:0.55, metalness:0.0,
      transparent:true, opacity:0.0, depthWrite:false
    });
    var g = new THREE.Group();
    var palm = new THREE.Mesh(new THREE.SphereGeometry(0.30, 20, 16), hm);
    palm.scale.set(1.05, 1.32, 0.46);
    g.add(palm);
    var fingers = [];
    for (var f=0; f<4; f++){
      var base = new THREE.Group();
      base.position.set((f-1.5)*0.145, 0.34, 0);
      var s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.30, 10), hm);
      s1.position.y = 0.15; base.add(s1);
      var joint = new THREE.Group(); joint.position.y = 0.30; base.add(joint);
      var s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.26, 10), hm);
      s2.position.y = 0.13; joint.add(s2);
      var tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), hm);
      tip.position.y = 0.27; joint.add(tip);
      g.add(base);
      fingers.push({ base:base, joint:joint });
    }
    var thumbBase = new THREE.Group();
    thumbBase.position.set(-side*0.27, -0.06, 0.05);
    var ts1 = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.26, 10), hm);
    ts1.position.y = 0.13; thumbBase.add(ts1);
    var thumbJoint = new THREE.Group(); thumbJoint.position.y = 0.26; thumbBase.add(thumbJoint);
    var ts2 = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.22, 10), hm);
    ts2.position.y = 0.11; thumbJoint.add(ts2);
    g.add(thumbBase);
    g.rotation.y = -side*0.38;
    scene.add(g);
    return { group:g, mat:hm, fingers:fingers, thumbBase:thumbBase, thumbJoint:thumbJoint,
             side:side, curlCur:[0.4,0.4,0.4,0.4], thumbCur:0.3, opCur:0 };
  }
  /* 影子手不再创建（用户反馈那双半透明假手太难看）：handL / handR 保持 null，
     poseShadowHand 对 null 直接返回，tick 里的调用留着也无副作用。
     鼠标模式的操作反馈只靠下面的指尖小点 + 细圈和陶上的作用圈 */

  /* 鼠标模式光标：不再用整只假手，只留两个指尖小点 + 细圈，贴在坯体两侧，不遮陶 */
  function makeCursorDot(side){
    var g = new THREE.Group();
    var dot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10),
      new THREE.MeshBasicMaterial({ color:0xff8c4a, transparent:true, opacity:0.95 }));
    g.add(dot);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.014, 8, 28),
      new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0.85 }));
    g.add(ring);
    g.visible = false;
    scene.add(g);
    return { group:g, side:side };
  }
  cursorDotL = makeCursorDot(-1);
  cursorDotR = makeCursorDot(1);

  /* 绘画虚影：一个朝外贴在陶面上的半透明圈 + 淡色圆片，半径随当前工具大小变化。
     鼠标悬停和摄像头手指都先让它落到陶面上，用户落笔前就知道会画在哪里、多粗 */
  paintGhost = new THREE.Group();
  var ghostRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 8, 40),
    new THREE.MeshBasicMaterial({ color:0x2f5d8a, transparent:true, opacity:0.95, depthWrite:false }));
  paintGhost.add(ghostRing);
  paintGhostDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ color:0x2f5d8a, transparent:true, opacity:0.30, depthWrite:false, side:THREE.DoubleSide }));
  paintGhost.add(paintGhostDisc);
  /* 中心点：圈再淡，落点中心也有一个实心点钉住位置，手势预览时先找这个点 */
  var ghostDot = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8),
    new THREE.MeshBasicMaterial({ color:0x2f5d8a, transparent:true, opacity:0.9, depthWrite:false }));
  paintGhost.add(ghostDot);
  paintGhost.visible = false;
  paintGhost.renderOrder = 5;
  scene.add(paintGhost);

  resizeStage = function(){
    var w = stageEl.clientWidth, h = stageEl.clientHeight;
    if (!w || !h) return;
    var ratio = scenePixelRatio(w, h, window.devicePixelRatio, perfState, reducedPixels);
    if (renderer.getPixelRatio() !== ratio || renderer.domElement.width !== Math.floor(w*ratio)
        || renderer.domElement.height !== Math.floor(h*ratio)) {
      renderer.setDrawingBufferSize(w, h, ratio);
    }
    camera.aspect = w/h;
    /* 窄幅（手机竖屏）时放宽视野，坯体横向不被裁掉；宽屏保持 38° 让陶占满画面 */
    applyCameraLens();
    camera.updateProjectionMatrix();
  };
  resizeStage();
  window.addEventListener("resize", resizeStage);
  if (window.ResizeObserver) new ResizeObserver(resizeStage).observe(stageEl);
}

/* 影子手姿态：位置只由「当前圈半径 + 间距贴合」与工序高度决定；
   指弯向当前手形工具的 curl 目标阻尼趋近。 */
function poseShadowHand(hand, bandR, bandY, tool, opacityTarget, press, dt){
  if (!hand) return;
  var g = hand.group;
  var tx = hand.side * (bandR + 0.17 - press);
  var k = 1 - Math.exp(-dt*10);
  g.position.x += (tx - g.position.x) * k;
  g.position.y += ((bandY - 0.12) - g.position.y) * k;
  g.position.z += ((POT_Z + bandR * 0.35) - g.position.z) * k;
  hand.opCur += (opacityTarget - hand.opCur) * (1 - Math.exp(-dt*8));
  hand.mat.opacity = hand.opCur;
  g.visible = hand.opCur > 0.02;
  for (var f=0; f<4; f++){
    var target = tool.curl[f];
    hand.curlCur[f] += (target - hand.curlCur[f]) * (1 - Math.exp(-dt*9));
    var c = hand.curlCur[f];
    hand.fingers[f].base.rotation.z = hand.side * c * 0.85;
    hand.fingers[f].joint.rotation.z = hand.side * c * 1.05;
  }
  hand.thumbCur += (tool.thumb - hand.thumbCur) * (1 - Math.exp(-dt*9));
  hand.thumbBase.rotation.z = -hand.side * (0.5 + hand.thumbCur*0.35);
  hand.thumbJoint.rotation.z = -hand.side * hand.thumbCur * 0.8;
}

/* ================= 塑形：只读三个量，带阻尼 + 单帧上限 ================= */
function profileAt(t){
  var x = clamp(t, 0, 1) * (SEG-1);
  var i = Math.floor(x), f = x - i;
  var a = state.profile[i], b = state.profile[Math.min(SEG-1, i+1)];
  return a + (b - a) * f;
}
/* 轮廓斜率约束：相邻两圈半径差不超过 SLOPE_MAX。正反各扫一遍、只把高的一侧压回
   邻居 + SLOPE_MAX（只压不抬，所以它永远不会把半径放大）。tick 每帧都调用它，
   塑形、提拉收壁、模板动画——所有改轮廓的路径都被它兜住，不再有漏网的改法 */
function enforceSlope(){
  for (var pass = 0; pass < 3; pass++){
    for (var a = 1; a < SEG; a++){
      if (state.profile[a] - state.profile[a-1] > SLOPE_MAX) state.profile[a] = state.profile[a-1] + SLOPE_MAX;
    }
    for (var b = SEG - 2; b >= 0; b--){
      if (state.profile[b] - state.profile[b+1] > SLOPE_MAX) state.profile[b] = state.profile[b+1] + SLOPE_MAX;
    }
  }
  /* 器底按「脚」收尾（v27 的教训）：上一版把底圈放开到 1.92 自由塑形，
     结果底圈一马当先冲到接近盘沿，斜率链又逼着上面几圈逐圈跟宽——
     最下面一截被拉成又高又宽的一坨，摊平了贴在转盘上，不像陶器的脚。
     真实的脚：底圈跟着它上面那圈走，最多微微外撇（FOOT_FLARE），半径也封顶在
     BASE_MAX。想把底部做宽，推的是底部上方那几圈，脚自然跟着宽起来，
     器型是「壁从脚上长出来」，而不是「一坨泥摊在盘子上」 */
  if (state.profile[0] > state.profile[1] + FOOT_FLARE) state.profile[0] = state.profile[1] + FOOT_FLARE;
  if (state.profile[0] > BASE_MAX) state.profile[0] = BASE_MAX;
}
function shapeStep(dt){
  /* 塑形总闸：抽屉开着、已烧制、烧制中、或双手不齐（both=false）一律暂停 */
  if (state.drawerOpen || state.viewing || state.phase !== "shape" || state.firing >= 0 || state.anim){ state.openActive = false; return; }
  if (!raw.both || !raw.engaged){ state.openActive = false; return; }
  var tool = TOOLS[effTool()];
  var forceK = 0.45 + (state.force/100) * 0.9;
  /* 力度（= 转速，见 setWheelSpeed）：提拉 / 成型阶段的单帧上限放宽到 1.5 倍，同样的手势陶跟得更快；
     定中心 / 开洞仍用原来的上限，不会因为放宽而抖 */
  var st = state.stageIdx;
  var cap = MAX_RATE * (st >= 2 ? (state.mode === "hand" ? 1.85 : 1.5) : 1) * dt;   // 单帧变化上限

  if (st === 0){
    /* 定中心：双手扶稳，轮廓向泥团模板收拢去噪；间距晃动越小进度越快（在 tick 里判定） */
    for (var i=1;i<SEG;i++){
      var d0 = (TEMPLATES.lump[i] - state.profile[i]) * 0.55 * dt;
      state.profile[i] += clamp(d0, -cap, cap);
    }
  }
  if (st === 1){
    /* 开洞门控（按真实做法 + 用户录视频定的动作）：定完中心后先「开洞」，洞开好之前
       提拉 / 成型一步都进不去（stageIdx 不前进，后面的塑形公式根本到不了）。
       · 摄像头：必须做对开洞动作——双手握拳、只伸大拇指朝下（raw.openPose），
         再双手一起往下压：下压深度由平滑后的手位换算（pressDepthSm，抬着 = 0、压低 = 1），
         压过 0.30 才算真在压洞，压得越深洞长得越快。只摆姿势不压、光把手举高都不算，
         不会再出现「卡在开洞以为代码坏了」；
       · 虚拟双手：光标按住顶部正中即下压（鼠标没有手形，用位置+按住表达同一动作）。
       压下去的是洞，洞底要留一层当器底，所以深度封顶在 openDepth=1 对应的约六成高度；
       口沿不再被压窄（旧逻辑会把口越压越小，看着像把洞捏没了） */
    var pressDepthSm = clamp((0.74 - sm.bandT) / 0.20, 0, 1);
    var opening = state.mode === "hand" ? (raw.openPose && pressDepthSm > 0.30) : (sm.bandT > 0.68);
    state.openActive = opening;
    if (opening){
      state.openDepth = clamp(state.openDepth + (dt/1.1) * (state.mode === "hand" ? (0.45 + 0.55 * pressDepthSm) : 1), 0, 1);
      var wallD = (state.profile[SEG-1]*0.97 - state.profile[SEG-2]) * dt * 1.6;
      state.profile[SEG-2] += clamp(wallD, -cap, cap);
    }
  } else {
    state.openActive = false;
  }
  if (st === 2 || st === 3){
    /* 提拉 / 成型：间距→该圈目标半径，按工具的 sigma/rate 高斯作用，逐圈限幅 */
    var sigma = tool.sigma, rate = tool.rate * forceK;
    /* 第 0 圈（器底）参与塑形，但按「脚」的方式参与，和其它圈不一样：
       · 变化量打 45 折——脚是压在转盘上被带着走的那一圈，真实拉坯里它动得最慢、最少；
       · 它的最终宽度由 enforceSlope 的脚规则收尾：跟着上一圈走、最多外撇 0.06、封顶 1.55。
       两个极端都试过了：完全冻住（旧版）→ 底部拉不大；完全放开（v27）→ 底圈冲到盘沿、
       斜率链拖着上面几圈跟宽，摊成贴盘的一坨。现在推底部时宽的是脚上方那几圈、
       脚随之变宽，轮廓始终是「壁站在脚上」而不是「裙边摊在盘上」 */
    for (var j=0;j<SEG;j++){
      var t = j/(SEG-1);
      var w = Math.exp(-((t - sm.bandT)*(t - sm.bandT)) / (2*sigma*sigma));
      if (w < 0.01) continue;
      var target = clamp(sm.spacing, R_MIN, R_MAX);
      /* 目标在进公式之前先被相邻两圈夹住：这一圈能被推到的半径，最多比邻居大/小 SLOPE_MAX。
         台阶和盘面不是靠成形之后修剪掉的，而是塑形力本身就推不出来——
         旧公式只把目标夹在全局 [R_MIN, R_MAX] 里，口沿那圈可以径直冲到 2.15、
         和下面还停在 0.3 的细腰拉开近乎水平的盘面，就是飞碟的另一半成因 */
      var nA = state.profile[j === 0 ? 1 : j - 1];
      var nB = state.profile[Math.min(SEG-1, j + 1)];
      var nLo = Math.min(nA, nB);
      var nHi = Math.max(nA, nB);
      target = clamp(target, nLo - SLOPE_MAX, nHi + SLOPE_MAX);
      if (effTool() === "hook") target = Math.min(target, state.profile[j] - 0.02);
      var handBoost = state.mode === "hand" ? 4.2 : 3.2;
      var d = (target - state.profile[j]) * rate * w * dt * handBoost;
      if (j === 0) d *= 0.45;   // 脚动得慢：同一帧里底圈只走其它圈四成半的路
      state.profile[j] += clamp(d, -cap, cap);
    }
    if (effTool() === "flat"){
      /* 平掌附带抹平：相邻圈差被压小 */
      var p = state.profile;
      for (var j2=1;j2<SEG-1;j2++){
        var avg = (p[j2-1] + p[j2+1]) / 2;
        p[j2] += clamp((avg - p[j2]) * 0.25 * dt * 3, -cap, cap);
      }
    }
    /* 塑形后立刻过一遍斜率约束（tick 里还会再兜底一遍，覆盖提拉和动画路径） */
    enforceSlope();
  }
  /* 器底圈的硬夹：下限防塌底，上限 BASE_MAX（1.55）——底圈能跟着变宽，
     但它是一只脚的宽度，不是铺满盘面的一张饼（v27 的 1.92 就是这么摊开的） */
  state.profile[0] = clamp(state.profile[0], 0.5, BASE_MAX);
  refreshStats();
}

/* 工序进度与稳定度：相对运动的质量决定进度与是否偏心 */
function stageStep(dt){
  if (state.viewing || state.anim || state.phase !== "shape" || state.firing >= 0) return;
  var active = raw.both && raw.engaged && !state.drawerOpen;
  /* 宽容模式：平稳的门槛放宽约一倍，晃一点也算稳 */
  var steady = Math.abs(sm.spacingVel) < 1.15 && sm.handDiff < 0.30 && Math.abs(sm.midVel) < 2.8;

  if (active){
    /* 稳定度掉得慢得多：只有大幅乱晃才扣分 */
    var drain = Math.max(0, Math.abs(sm.spacingVel) - 1.15) * 3.5
              + Math.max(0, sm.handDiff - 0.30) * 22
              + Math.max(0, Math.abs(sm.midVel) - 3.0) * 2;
    state.stability = clamp(state.stability - drain * dt, 0, 100);
  } else {
    state.stability = clamp(state.stability + dt * 14, 0, 100);
  }
  if (state.stability < 12) return;   // 只有几乎失控时才暂停推进（原来是 30）

  if (state.stageIdx === 0 && active && steady){
    /* 定中心：不再卡手形（平掌/杯掌/自动都算），进度约快一倍。
       泥团刚放上转盘时是偏心的（centerOff=1，在 tick 里让它绕着转盘心打转），
       扶稳成圆的过程里偏心同步归零——这一步做的是「把泥按到正中、扶圆」，不是开洞 */
    state.stageProg = clamp(state.stageProg + dt/1.1, 0, 1);
    state.centerOff = 1 - state.stageProg;
  } else if (state.stageIdx === 1){
    state.stageProg = state.openDepth;
  } else if (state.stageIdx === 2){
    state.stageProg = state.pullPasses / 2;
  } else if (state.stageIdx === 3){
    state.stageProg = 1;
  }
  if (state.stageProg >= 1 && state.stageIdx < 3){
    var doneStage = state.stageIdx;
    state.stageIdx++; state.stageProg = 0;
    if (state.stageIdx === 1) state.centerOff = 0;
    if (state.stageIdx === 3) state.stageProg = 1;
    onStageChange();
    potterySound("clay");
    var next = doneStage === 0 && state.mode === "hand"
      ? "双手握拳，只伸出拇指朝下，慢慢压出器口。"
      : STAGE_DONE[doneStage][1];
    showStagePop(STAGE_DONE[doneStage][0], next);
  }
}
/* 提拉遍数：双手一起上升的相对运动累积成“一遍”，每遍长高并略收壁 */
function pullStep(dt){
  if (state.viewing || state.anim || state.stageIdx !== 2 || state.phase !== "shape" || state.pullPasses >= 2) return;
  if (!(raw.both && raw.engaged) || state.drawerOpen) { state.riseAccum = 0; return; }
  /* 宽容模式：升得很慢也算一遍，只需 2 遍（原来 3 遍），下降也不清零进度 */
  if (sm.midVel > 0.05) state.riseAccum += sm.midVel * dt + dt * 0.03;
  else if (sm.midVel < -0.3) state.riseAccum = Math.max(0, state.riseAccum + sm.midVel * dt * 0.25);
  if (state.riseAccum > 0.16){
    state.riseAccum = 0;
    state.pullPasses = Math.min(2, state.pullPasses + 1);
    if (state.pullPasses === 1){
      potterySound("clay");
      showStagePop("提拉 · 1 / 2", "回到器壁下方，再往上提一次。");
    }
    state.heightFactor = clamp(state.heightFactor + 0.13, 1, 1.32);
    for (var i=2;i<SEG;i++) state.profile[i] *= 0.992;
    refreshStats();
  }
}

/* ===== 阶段完成弹窗（替代顶部常驻步骤条）=====
   每完成一步弹一张小卡：标题是刚完成的事，正文写清下一步做什么；
   4.5 秒后自动收起，点卡片可提前关。顶部不再有进度条占地方 */
var STAGE_DONE = [
  ["定中心完成", "下一步 <b>开洞</b>：按住坯体顶部中央下压（留出器底）"],
  ["开洞完成", "从下往上慢慢提拉器壁，共 <b>2 次</b>。"],
  ["提拉 · 2 / 2", "左右调粗细，满意后点「捏好了」。"],
  ["成型完成", "下一步 <b>装饰上釉</b>：直接涂画或点右下角「画板」选釉色"]
];
var stagePopTimer = null;
function potterySound(name){
  window.dispatchEvent(new CustomEvent("pottery:sound", { detail: name }));
}
var stagePopActCb = null;
function showStagePop(title, nextHtml){
  var pop = $("stagePop"); if (!pop) return;
  $("stagePopTitle").textContent = title;
  $("stagePopNext").innerHTML = nextHtml;
  var ab = $("stagePopAct");
  if (ab){ ab.style.display = "none"; ab.textContent = ""; }
  stagePopActCb = null;
  var fc = $("fireChip");
  if (fc && fc.style.display !== "none" && fc.offsetHeight > 0){
    pop.style.top = Math.ceil(fc.offsetTop + fc.offsetHeight + 8) + "px";
  } else {
    pop.style.top = "";
  }
  pop.classList.add("show");
  if (stagePopTimer) clearTimeout(stagePopTimer);
  stagePopTimer = setTimeout(function(){ pop.classList.remove("show"); }, 2800);
}
/* 带一个明确去向按钮的弹窗：按钮点了就执行 cb（把人带去该去的地方），
   而不是只弹一句话把人卡在原地；带按钮时自动收起放宽到 14 秒，给足点击时间 */
function showStagePopAction(title, nextHtml, btnLabel, cb){
  showStagePop(title, nextHtml);
  var pop = $("stagePop"), ab = $("stagePopAct");
  if (!pop || !ab) return;
  ab.textContent = btnLabel;
  ab.style.display = "";
  stagePopActCb = cb;
  if (stagePopTimer) clearTimeout(stagePopTimer);
  stagePopTimer = setTimeout(function(){ pop.classList.remove("show"); }, 14000);
}
$("stagePop").addEventListener("click", function(){
  $("stagePop").classList.remove("show");
  if (stagePopTimer) clearTimeout(stagePopTimer);
});
$("stagePopAct").addEventListener("click", function(e){
  e.stopPropagation();
  var cb = stagePopActCb; stagePopActCb = null;
  $("stagePop").classList.remove("show");
  if (stagePopTimer) clearTimeout(stagePopTimer);
  if (cb) cb();
});
function onStageChange(){
  updateStepsUI();
  syncShapeGateUI();
  if (typeof syncCamGuideCard === "function") syncCamGuideCard();
}
/* ===== 塑形确认门（用户定的新流程）=====
   开局：画板隐藏，右下角只有「捏好了 · 去装饰」确认按钮，误点右下角也不会进绘画。
   点确认：确认按钮收起、画板展示出来，并进入装饰阶段（塑形锁定）。
   换新泥 / 模板重开：回到未确认状态，画板重新隐藏、确认按钮回来 */
function syncShapeGateUI(){
  var cf = $("confirmShapeBtn"), fab = $("brushFab");
  if (!cf || !fab) return;
  var inShape = state.phase === "shape" && state.firing < 0 && !state.viewing;
  cf.classList.toggle("show", inShape && !state.shapeConfirmed);
  if (!state.shapeConfirmed && state.phase === "shape"){
    fab.classList.remove("show", "on");
    var dock0 = $("brushDock"); if (dock0) dock0.classList.remove("show");
    var card0 = $("decorCard"); if (card0) card0.classList.remove("show");
  } else if (state.phase === "decorate"){
    fab.classList.add("show");
  }
}
function confirmShaping(){
  if (exploreOn) return;
  if (state.phase !== "shape" || state.firing >= 0 || state.shapeConfirmed) return;
  state.shapeConfirmed = true;
  state.phase = "decorate"; state.shapeLocked = true; updateStepsUI();
  var cf = $("confirmShapeBtn"); if (cf) cf.classList.remove("show");
  var fab = $("brushFab"); if (fab) fab.classList.add("show", "on");
  $("decorCard").classList.remove("show");
  initDecorTool();
  $("brushDock").classList.add("show");
  $("decorCard").classList.add("show");
  placeDecorCard();
  showStagePop("塑形完成 · 已进入装饰 ✓", "选一种釉色，再用画笔或印章装饰。");
}
// Only alert the commission UI when an observable choice changes. Sculpting
// can otherwise update the profile (and the HUD) on every animation frame.
var orderTarget = null, lastGuideState = "";
function publishCraftGuide(kind) {
  if (!orderTarget || !engineListeners) return;
  var shape = kind || KIND_NAME[classify()];
  var key = [shape,state.phase,state.glaze,state.firing >= 0].join("/");
  if (lastGuideState === key) return;
  lastGuideState = key;
  emitEngineEvent("craftGuide", { phase:state.phase, firing:state.firing, piece:{
    kind:shape, glaze:state.glaze, glazeName:GLAZES[state.glaze]?.name
  }});
}
function updateStepsUI(){
  publishCraftGuide();
  if (typeof updateGlazePop === "function") updateGlazePop();
  var cur = state.phase === "fired" ? 6 : state.phase === "glaze" ? 5 : state.phase === "decorate" ? 4 : state.stageIdx;
  document.querySelectorAll("#steps .step").forEach(function(el, i){
    el.classList.toggle("on", i === cur);
    el.classList.toggle("done", i < cur);
    el.querySelector("b").textContent = i < cur ? "✓" : String(i+1);
  });
}

/* ================= UI：读数 / 统计 / 轮廓图 ================= */
var statusChip = $("statusChip"), statusText = $("statusText"), warnChip = $("warnChip");
function refreshStats(){
  var classified = KIND_NAME[classify()];
  $("statKind").textContent = classified;
  publishCraftGuide(classified);
  $("statTop").textContent = (state.profile[SEG-1]*2*CM).toFixed(1) + " cm";
  var belly = 0; for (var i=0;i<SEG;i++) belly = Math.max(belly, state.profile[i]);
  $("statBelly").textContent = (belly*2*CM).toFixed(1) + " cm";
  var sim = similarity();
  if (sim === null){ $("simChip").style.display = "none"; }
  else { $("simChip").style.display = "flex"; $("simVal").textContent = sim + "%"; }
  drawProfile();
}
function drawProfile(){
  var c = $("profCanvas"); if (!c) return;
  var ctx = c.getContext("2d");
  var W = c.width, Hh = c.height;
  ctx.clearRect(0,0,W,Hh);
  var dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  var padX = 70, top = 18, bot = Hh - 18;
  function px(r){ return W/2 + (r/R_MAX)*(W/2 - padX); }
  function qx(r){ return W/2 - (r/R_MAX)*(W/2 - padX); }
  function py(t){ return bot - t*(bot-top); }
  ctx.strokeStyle = dark ? "rgba(238,225,205,.25)" : "rgba(60,40,20,.25)";
  ctx.lineWidth = 1.5; ctx.setLineDash([5,5]);
  ctx.beginPath(); ctx.moveTo(W/2, top-6); ctx.lineTo(W/2, bot+6); ctx.stroke();
  ctx.setLineDash([]);
  var guideTarget = state.target === "none" ? orderTarget : state.target;
  if (guideTarget && TEMPLATES[guideTarget]){
    var tp = TEMPLATES[guideTarget];
    ctx.strokeStyle = dark ? "#93b3a1" : "#5d7263"; ctx.lineWidth = 3;
    ctx.beginPath();
    for (var i=0;i<SEG;i++){ var t=i/(SEG-1); var X=px(tp[i]), Y=py(t); if (i===0) ctx.moveTo(X,Y); else ctx.lineTo(X,Y); }
    for (var i2=SEG-1;i2>=0;i2--){ var t2=i2/(SEG-1); ctx.lineTo(qx(tp[i2]), py(t2)); }
    ctx.closePath(); ctx.stroke();
  }
  ctx.strokeStyle = dark ? "#e8a06a" : "#b5502f"; ctx.lineWidth = 4; ctx.lineJoin = "round";
  ctx.beginPath();
  for (var j=0;j<SEG;j++){ var tj=j/(SEG-1); var Xj=px(state.profile[j]), Yj=py(tj); if (j===0) ctx.moveTo(Xj,Yj); else ctx.lineTo(Xj,Yj); }
  for (var j2=SEG-1;j2>=0;j2--){ var tj2=j2/(SEG-1); ctx.lineTo(qx(state.profile[j2]), py(tj2)); }
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = dark ? "rgba(232,160,106,.10)" : "rgba(181,80,47,.08)";
  ctx.fill();
}
var frameNo = 0;
function refreshReadout(){
  /* 左下角的深色读数面板（两手间距 / 手形工具 / 相对运动 / 稳定度 / 工序）已按需求删除，
     工序与门控状态改由顶部状态条 + 阶段完成弹窗说明；这里只更新设置抽屉里的手势读数 */
  if (state.mode === "hand"){
    $("toolOutL").textContent = raw.toolL ? TOOLS[raw.toolL].name : "未检测到";
    $("toolOutR").textContent = raw.toolR ? TOOLS[raw.toolR].name : "未检测到";
    $("spacingOut").textContent = raw.both ? (sm.spacing*2*CM).toFixed(1) + " cm" : "需要两只手";
    $("spacingFill").style.width = raw.both ? Math.round((sm.spacing - R_MIN)/(R_MAX - R_MIN)*100) + "%" : "0%";
    var gd = $("gestureDebugOut");
    if (gd && raw.debugText) gd.textContent = raw.debugText;
  }
}

/* ================= 摄像头画面开关（顶部工具栏） =================
   只控制「看不看得到自己的画面」，不控制摄像头本身：
   关掉后识别继续，只是右上角小窗隐藏。摄像头本身的开 / 关跟着左上角的操作方式走：
   点「摄像头双手」就开（直接弹权限），点「虚拟双手」就关，没有单独的开启按钮 */
function syncCamGuideCard(){
  var card = $("camGuideCard");
  if (!card) return;
  var visible = state.mode === "hand" && !exploreOn;
  card.classList.toggle("show", visible);
  if (!visible) return;
  var stageNames = ["定中心", "开洞", "提拉", "成型"];
  var stName = state.phase === "fired" ? "已完成烧制"
    : state.phase === "glaze" ? "选釉准备"
    : state.phase === "decorate" ? "彩绘与盖章"
    : (stageNames[state.stageIdx] || "塑形阶段");
  var stEl = $("camGuideStage");
  if (stEl) stEl.textContent = stName;
  var activeKey = state.phase === "decorate" ? "decor"
    : (state.phase === "shape" && state.stageIdx === 1) ? "open"
    : "shape";
  card.querySelectorAll("[data-cguide]").forEach(function(item){
    item.classList.toggle("is-active", item.getAttribute("data-cguide") === activeKey);
  });
}
function updateCamViewUI(){
  var on = state.camView;
  var btn = $("camViewBtn");
  btn.textContent = on ? "📷 摄像头画面：开" : "📷 摄像头画面：关";
  btn.classList.toggle("off", !on);
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  var btn2 = $("camViewToggle2");
  if (btn2) btn2.textContent = on ? "已开启 · 点此关闭" : "已关闭 · 点此开启";
  /* 小窗只在手势模式下出现；虚拟模式没有摄像头画面可显示 */
  $("camPip").classList.toggle("show", on && state.mode === "hand");
  syncCamGuideCard();
}
(function(){
  var tg = $("camGuideToggle");
  var card = $("camGuideCard");
  if (!tg || !card) return;
  tg.addEventListener("click", function(){
    var collapsed = card.classList.toggle("collapsed");
    tg.textContent = collapsed ? "展开" : "收起";
    tg.setAttribute("aria-expanded", collapsed ? "false" : "true");
  });
})();
function setCamView(on){
  state.camView = on;
  updateCamViewUI();
}
$("camViewBtn").addEventListener("click", function(){ setCamView(!state.camView); });
/* 摄像头开关只留左上角那一个，设置里不再重复（camViewToggle2 已删除） */

/* 摄像头画面大小：没有滑杆（滑杆会遮挡画面）。按住小窗左下角的斜纹把手拖动改大小：
   小窗锚在右上角，往左拖变宽、往下拖变高，两个方向合成一个宽度值 */
function setCamPipSize(w){
  state.camPipW = clamp(Math.round(w), 128, 420);
  $("camPip").style.setProperty("--camera-width", state.camPipW + "px");
}
(function(){
  var grip = $("camPipGrip");
  if (!grip) return;
  var drag = null;
  grip.addEventListener("pointerdown", function(e){
    e.preventDefault(); e.stopPropagation();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, w: state.camPipW };
    try { grip.setPointerCapture(e.pointerId); } catch (err) {}
  });
  grip.addEventListener("pointermove", function(e){
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    setCamPipSize(drag.w - dx * 0.7 + dy * 0.9);
  });
  function gEnd(e){ if (drag && e.pointerId === drag.id) drag = null; }
  grip.addEventListener("pointerup", gEnd);
  grip.addEventListener("pointercancel", gEnd);
})();

/* ================= 抽屉 ================= */
function setDrawer(open){
  state.drawerOpen = open;
  $("drawer").classList.toggle("open", open);
  $("drawer").inert = !open;
  $("settingsBtn").setAttribute("aria-expanded", String(open));
  $("backdrop").classList.toggle("open", open);
  if (open && typeof syncQualityUI === "function") syncQualityUI();
}
$("settingsBtn").addEventListener("click", function(){ setDrawer(true); });
$("drawerClose").addEventListener("click", function(){ setDrawer(false); });
$("backdrop").addEventListener("click", function(){ setDrawer(false); });
/* ===== 功能分散：右侧栏（设置抽屉）只留过程设置（转速 / 力度 / 间距 / 手形），
   流程步骤不再放设置里——釉色 + 入窑移进舞台中央的上釉弹窗，进入上釉阶段才出现；
   模板 + 轮廓移进「坯体」小面板，点顶部「🌀 坯体」才打开 ===== */
(function relocateStageSections(){
  var glazeSec = $("glazeSection"), glazePop = $("glazePop");
  if (glazeSec && glazePop) glazePop.appendChild(glazeSec);
  var shapePanel = $("shapePanel");
  ["presetSection", "statsSection"].forEach(function(id){
    var sec = $(id); if (sec && shapePanel) shapePanel.appendChild(sec);
  });
})();
function updateGlazePop(){
  var pop = $("glazePop"); if (!pop) return;
  pop.classList.toggle("show", state.phase === "glaze" && state.firing < 0 && !state.viewing && !carryState);
  var fb = $("fireBtn"); if (fb) fb.textContent = "🏺 抱起陶 · 去窑炉 →";
  /* 确认弹窗：釉色在装饰阶段选过（= 底色）→ 只显示已选颜色 + 入窑按钮，不再选第二遍；
     装饰时没选 → 才露出同一套釉色签，先选再烧 */
  var sw = $("swatches"), note = $("glazePresetNote");
  if (!sw) return;
  if (state.glaze && GLAZES[state.glaze]){
    sw.style.display = "none";
    if (note){ note.style.display = "block"; note.textContent = "釉色：" + GLAZES[state.glaze].name + "（装饰时选的）"; }
    $("fireBtn").disabled = state.firing >= 0;
    if (state.firing < 0) $("fireHint").textContent = "点按钮后会切换到小屋：抱着陶走到右边窑前，按 E 亲手放进窑里烧。";
  } else {
    sw.style.display = "";
    if (note) note.style.display = "none";
    $("fireBtn").disabled = true;
    if (state.firing < 0) $("fireHint").textContent = "先选釉色，再抱去窑炉。";
  }
}
$("shapePanelBtn").addEventListener("click", function(){
  var open = $("shapePanel").classList.toggle("show");
  $("shapePanelBtn").setAttribute("aria-expanded", String(open));
  if (open) $("shapePanel").scrollTop = 0;
});
/* 新手说明：进页面先显示（模态：暗色遮罩 + 限高滚动卡），开始后收起；顶部「？ 说明」随时重开。
   关闭方式有四种：底部「开始做陶」、右上角 ✕、点卡外遮罩、按 Esc——以前只有卡片末尾
   一个按钮，卡片比屏幕高时根本够不着，等于关不掉 */
function showGuidePanel(){
  $("guideCard").classList.add("show");
  $("guideBackdrop").classList.add("show");
  var sc = $("guideScroll"); if (sc) sc.scrollTop = 0;
  $("guideClose").focus({ preventScroll: true });
}
function hideGuide(){
  $("guideCard").classList.remove("show");
  $("guideBackdrop").classList.remove("show");
}
$("guideStart").addEventListener("click", hideGuide);
$("guideClose").addEventListener("click", hideGuide);
$("guideBackdrop").addEventListener("click", hideGuide);
$("guideBtn").addEventListener("click", showGuidePanel);
document.addEventListener("keydown", function(e){
  if (e.key === "Escape" && $("guideCard").classList.contains("show")) hideGuide();
});
/* 确认按钮：开局右下角只有它，画板藏着。点它才确认塑形、展示画板并进入装饰 */
$("confirmShapeBtn").addEventListener("click", confirmShaping);
/* 画板按钮：一开始隐藏，未点「确认」之前根本点不到（display:none）。
   就算被程序误触发，未确认时也直接拦下、不进装饰——双保险，防开局误点切进绘画。
   确认之后它只负责展开 / 收起工具栏；进入装饰的那一步已经由确认按钮完成 */
$("brushFab").addEventListener("click", function(){
  if (exploreOn) return;
  if (!state.shapeConfirmed) { syncShapeGateUI(); return; }
  if (state.phase === "shape"){
    /* 已确认但还在塑形阶段的兜底（正常流程确认时已进装饰，不会走到这里） */
    confirmShaping();
    return;
  }
  if (state.phase !== "decorate"){
    showStagePop("画板已收起", "这只陶已经进入烧制流程，画板不能再改了。想再画，烧完后再做一只新的。");
    return;
  }
  var open = $("brushDock").classList.toggle("show");
  $("brushFab").classList.toggle("on", open);
  if (open){
    $("decorCard").classList.add("show");
    placeDecorCard();
  } else {
    $("decorCard").classList.remove("show");
    $("palettePop").classList.remove("show");
  }
});
/* 选项面板永远出现在当前工具按钮的正上方：面板底边贴着工具条（CSS 的 bottom:100%+10px），
   水平方向以按钮中心对齐，并夹在舞台范围内不溢出屏幕 */
// The responsive tool rail stays clear of the clay (see ui/workspace.js).
function placeDecorCard(){
  var card = $("decorCard");
  if (card && card.classList.contains("show")) {
    card.scrollTop = 0;
    card.querySelector(".decorbody").scrollTop = 0;
  }
}
/* 工具栏里的工具：点工具 → 上方选项面板换成它的选项；再点一次当前工具 → 收起选项面板。
   画笔/橡皮擦/印章切换绘画模式；「底色」只开底色面板，不改当前绘画模式 */
var curTool = "base";
/* 面板头（概念图那张浮动卡的样子）：左侧图标座 + 标题、右侧「正在使用：X」状态签，
   切工具时三处一起换；图标和工具栏按钮用同一套画法，一眼能对上 */
var PANEL_META = {
  base:  { title:"釉色",     icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v3.2c-2 .9-3.2 2.4-3.2 4.5V18a3 3 0 0 0 3 3h4.4a3 3 0 0 0 3-3v-7.3c0-2.1-1.2-3.6-3.2-4.5V3"/><path d="M6.8 14h10.4" opacity=".65"/></svg>' },
  brush: { title:"画笔设置", icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20c2.6-.3 4.5-1 5.8-2.3L20.3 7a2.12 2.12 0 0 0-3-3L5.7 14.6C4.5 15.9 3.9 17.6 4 20Z"/><path d="M13.6 6.4l4 4"/></svg>' },
  erase: { title:"橡皮擦设置", icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>' },
  stamp: { title:"印章设置", icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a3.2 3.2 0 0 1 3.2 3.2c0 2.1-1.1 3.1-1.1 4.6H9.9C9.9 9.3 8.8 8.3 8.8 6.2A3.2 3.2 0 0 1 12 3Z"/><path d="M4.8 20.8v-2A2.8 2.8 0 0 1 7.6 16h8.8a2.8 2.8 0 0 1 2.8 2.8v2Z"/></svg>' }
};
function updateDecorPanelHead(t){
  var meta = PANEL_META[t]; if (!meta) return;
  $("decorPanelTitle").textContent = meta.title;
  $("decorPanelIcon").innerHTML = meta.icon;
  $("decorNowName").textContent = TOOL_CYCLE_NAME[t] || meta.title;
}
/* 进入装饰阶段的默认工具就是釉色：工具条上「釉色」亮着、选项面板停在釉色行，
   先把整只陶的釉色定下来再画。画笔的落笔模式（brushSel.mode）不受影响——
   切到画笔就能直接画，这和「釉色只开面板、不改绘画模式」是同一条规则 */
function initDecorTool(){
  curTool = "base";
  document.querySelectorAll("#brushBar [data-tool]").forEach(function(b){ b.classList.toggle("on", b.getAttribute("data-tool") === "base"); });
  $("optBrush").style.display = "none";
  $("optErase").style.display = "none";
  $("optStamp").style.display = "none";
  $("optBase").style.display = "block";
  brushSel.mode = "brush";
  updateDecorPanelHead("base");
}
function selectTool(t){
  var card = $("decorCard");
  $("palettePop").classList.remove("show");
  /* 再点一次当前工具 = 收起选项面板（用户反馈：面板开着遮住陶，想关只能点画板把整个
     工具栏收掉，太绕）。注意只是收面板：工具的选中状态保留，下次点它面板还会回来，
     不会因为关面板把选中弄丢——和上一条「点空白不取消选中」并不冲突 */
  if (t === curTool && card.classList.contains("show")){
    card.classList.remove("show");
    return;
  }
  curTool = t;
  document.querySelectorAll("#brushBar [data-tool]").forEach(function(b){ b.classList.toggle("on", b.getAttribute("data-tool") === t); });
  $("optBrush").style.display = t === "brush" ? "block" : "none";
  $("optErase").style.display = t === "erase" ? "block" : "none";
  $("optStamp").style.display = t === "stamp" ? "block" : "none";
  $("optBase").style.display = t === "base" ? "block" : "none";
  if (t === "brush" || t === "erase" || t === "stamp") brushSel.mode = t;
  updateDecorPanelHead(t);
  card.classList.add("show");
  placeDecorCard();
}
document.querySelectorAll("#brushBar [data-tool]").forEach(function(btn){
  btn.addEventListener("click", function(){ selectTool(btn.getAttribute("data-tool")); });
});
/* 点工具栏的空白处（按钮之间的缝、分隔线、工具条底板）= 收起选项面板：
   面板开着遮挡陶身时，点一下空白就能关掉它（用户反馈关不掉、造成遮挡）。
   只是收面板，工具的选中状态不取消——选中只由点别的工具改变 */
$("brushBar").addEventListener("click", function(e){
  if (e.target === $("brushBar") || e.target.classList.contains("sep")){
    $("decorCard").classList.remove("show");
    $("palettePop").classList.remove("show");
    e.stopPropagation();
  }
});
$("brushDock").addEventListener("click", function(e){
  if (e.target === $("brushDock")){
    $("decorCard").classList.remove("show");
    $("palettePop").classList.remove("show");
    e.stopPropagation();
  }
});
/* 工具栏固定在右下角、不可拖动：拖动曾把面板拖到奇怪的位置、遮住陶身，已按需求去掉 */

/* ===== 装饰贴图：以底色为布，把每一层纹样画进 CanvasTexture 绕坯一圈 ===== */
var potTexCanvas = null, potTex = null;
function hexCss(hex){ return "#" + hex.toString(16).padStart(6, "0"); }
var ZONE_Y = { rim:[6,64], upper:[64,180], middle:[180,330], lower:[330,462], all:[30,470] };
function drawDecorLayer(ctx, layer, W, Hh){
  var zone = ZONE_Y[layer.zone] || ZONE_Y.middle;
  var y0 = zone[0], y1 = zone[1], zh = y1 - y0;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y0, W, zh); ctx.clip();
  ctx.strokeStyle = layer.color; ctx.fillStyle = layer.color; ctx.lineWidth = 5; ctx.lineCap = "round";
  var dark = layer.finish === "incise";
  if (dark){ ctx.strokeStyle = "rgba(40,30,20,.55)"; ctx.fillStyle = "rgba(40,30,20,.55)"; }
  var pat = layer.pattern, x, y, i;
  if (pat === "wave"){
    for (var r = 0; r < 3; r++){
      ctx.beginPath();
      var wy = y0 + zh * (0.25 + r * 0.25);
      // An integer number of waves keeps the edge of the texture seamless.
      for (x = 0; x <= W; x += 8){ var yy = wy + Math.sin(x / W * Math.PI * 8 + r) * 9; if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy); }
      ctx.stroke();
    }
  } else if (pat === "dots"){
    for (var ry = 0; ry < 3; ry++) for (var cx2 = 0; cx2 < 14; cx2++){
      ctx.beginPath(); ctx.arc(cx2 * (W/13) + (ry % 2) * 26, y0 + zh * (0.25 + ry * 0.25), 8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pat === "stripes"){
    ctx.lineWidth = 9;
    for (x = W / 32; x < W; x += W / 16){ ctx.beginPath(); ctx.moveTo(x, y0 + 6); ctx.lineTo(x, y1 - 6); ctx.stroke(); }
  } else if (pat === "mountain"){
    ctx.lineWidth = 5; ctx.beginPath();
    for (x = 0; x <= W; x += 128){
      var base = y0 + zh * 0.78, peak = y0 + zh * 0.18;
      ctx.moveTo(x, base); ctx.lineTo(x + 64, peak); ctx.lineTo(x + 128, base);
    }
    ctx.stroke();
  } else if (pat === "flower"){
    ctx.lineWidth = 3; ctx.beginPath();
    for (x = 0; x <= W; x += 8){ var fy = y0 + zh * 0.55 + Math.sin(x / W * Math.PI * 6) * 12; if (x === 0) ctx.moveTo(x, fy); else ctx.lineTo(x, fy); }
    ctx.stroke();
    for (var fx = 40; fx < W; fx += 128){
      var fcy = y0 + zh * 0.55 + Math.sin(fx / W * Math.PI * 6) * 12;
      for (var pt = 0; pt < 5; pt++){
        var ang = pt / 5 * Math.PI * 2;
        ctx.beginPath(); ctx.arc(fx + Math.cos(ang) * 11, fcy + Math.sin(ang) * 11, 7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(fx, fcy, 5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pat === "diamond"){
    ctx.lineWidth = 4;
    for (var dx2 = 0; dx2 <= W; dx2 += W / 17) for (var dy2 = y0 + 10; dy2 < y1; dy2 += 44){
      ctx.beginPath(); ctx.moveTo(dx2, dy2 - 16); ctx.lineTo(dx2 + 20, dy2); ctx.lineTo(dx2, dy2 + 16); ctx.lineTo(dx2 - 20, dy2); ctx.closePath(); ctx.stroke();
    }
  } else if (pat === "spiral"){
    ctx.lineWidth = 4;
    for (var sx = W / 18; sx < W; sx += W / 9){
      ctx.beginPath();
      for (var a2 = 0; a2 < Math.PI * 5; a2 += 0.25){
        var rr = 3 + a2 * 2.4, px2 = sx + Math.cos(a2) * rr, py2 = y0 + zh / 2 + Math.sin(a2) * rr;
        if (a2 === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
      }
      ctx.stroke();
    }
  } else if (pat === "incise"){
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(40,30,20,.6)";
    for (var ly = y0 + zh * 0.3; ly < y1; ly += zh * 0.2){ ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke(); }
  }
  if (layer.finish === "speckle"){
    var seed = 7;
    for (i = 0; i < 130; i++){
      seed = (seed * 16807) % 2147483647;
      var rx = seed % W; seed = (seed * 16807) % 2147483647; var ry2 = y0 + (seed % Math.max(1, zh));
      ctx.beginPath(); ctx.arc(rx, ry2, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (layer.finish === "drip"){
    ctx.lineWidth = 10;
    for (x = 30; x < W; x += 86){
      var dl = zh * (0.35 + ((x * 37) % 40) / 100);
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + dl); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y0 + dl, 6, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
/* 印章纹样：在贴图的 (cx,cy) 处盖一个小纹样，s 是半宽（贴图 px） */
function drawStampMotif(ctx, pattern, color, cx, cy, s){
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = "round"; ctx.lineWidth = Math.max(2.5, s * 0.14);
  var i, a2;
  if (pattern === "dots"){
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.8, 0, Math.PI * 2); ctx.stroke();
  } else if (pattern === "wave"){
    for (var r = -1; r <= 1; r++){
      ctx.beginPath();
      for (var x = -s; x <= s; x += 6){ var yy = cy + r * s * 0.38 + Math.sin(x / s * Math.PI) * s * 0.22; if (x === -s) ctx.moveTo(cx + x, yy); else ctx.lineTo(cx + x, yy); }
      ctx.stroke();
    }
  } else if (pattern === "stripes"){
    for (var sx = -0.6; sx <= 0.6; sx += 0.4){ ctx.beginPath(); ctx.moveTo(cx + sx * s, cy - s * 0.8); ctx.lineTo(cx + sx * s, cy + s * 0.8); ctx.stroke(); }
  } else if (pattern === "mountain"){
    ctx.beginPath(); ctx.moveTo(cx - s, cy + s * 0.6); ctx.lineTo(cx - s * 0.3, cy - s * 0.55); ctx.lineTo(cx + s * 0.25, cy + s * 0.15); ctx.lineTo(cx + s * 0.55, cy - s * 0.4); ctx.lineTo(cx + s, cy + s * 0.6); ctx.stroke();
  } else if (pattern === "flower"){
    for (var pt = 0; pt < 5; pt++){ a2 = pt / 5 * Math.PI * 2; ctx.beginPath(); ctx.arc(cx + Math.cos(a2) * s * 0.48, cy + Math.sin(a2) * s * 0.48, s * 0.3, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(cx, cy, s * 0.2, 0, Math.PI * 2); ctx.fill();
  } else if (pattern === "diamond"){
    ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.8); ctx.lineTo(cx + s * 0.62, cy); ctx.lineTo(cx, cy + s * 0.8); ctx.lineTo(cx - s * 0.62, cy); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.14, 0, Math.PI * 2); ctx.fill();
  } else if (pattern === "spiral"){
    ctx.beginPath();
    for (a2 = 0; a2 < Math.PI * 5; a2 += 0.25){ var rr = s * 0.08 + a2 * s * 0.045, px2 = cx + Math.cos(a2) * rr, py2 = cy + Math.sin(a2) * rr; if (a2 === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2); }
    ctx.stroke();
  } else if (pattern === "incise"){
    ctx.strokeStyle = "rgba(40,30,20,.6)";
    for (var ly = -0.5; ly <= 0.5; ly += 0.34){ ctx.beginPath(); ctx.moveTo(cx - s, cy + ly * s); ctx.lineTo(cx + s, cy + ly * s); ctx.stroke(); }
  } else if (pattern === "crane"){
    // 飞鹤典藏印章：双翼展翅 + 细颈微昂
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.9, cy + s * 0.12);
    ctx.quadraticCurveTo(cx - s * 0.35, cy - s * 0.65, cx, cy - s * 0.05);
    ctx.quadraticCurveTo(cx + s * 0.35, cy - s * 0.65, cx + s * 0.9, cy + s * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.05);
    ctx.lineTo(cx + s * 0.25, cy - s * 0.55);
    ctx.lineTo(cx + s * 0.45, cy - s * 0.48);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.18, cy + s * 0.18);
    ctx.lineTo(cx - s * 0.48, cy + s * 0.62);
    ctx.moveTo(cx + s * 0.05, cy + s * 0.18);
    ctx.lineTo(cx - s * 0.22, cy + s * 0.68);
    ctx.stroke();
  } else if (pattern === "koi"){
    // 游鲤典藏印章：S 形鱼身 + 尾鳍 + 眼点
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.72, cy + s * 0.18);
    ctx.quadraticCurveTo(cx - s * 0.1, cy - s * 0.52, cx + s * 0.48, cy - s * 0.06);
    ctx.quadraticCurveTo(cx - s * 0.08, cy + s * 0.46, cx - s * 0.72, cy + s * 0.18);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.72, cy + s * 0.18);
    ctx.lineTo(cx - s * 0.96, cy - s * 0.12);
    ctx.moveTo(cx - s * 0.72, cy + s * 0.18);
    ctx.lineTo(cx - s * 0.94, cy + s * 0.48);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * 0.26, cy - s * 0.06, Math.max(1.8, s * 0.09), 0, Math.PI * 2); ctx.fill();
  } else if (pattern === "plum"){
    // 寒梅典藏印章：折枝 + 五瓣梅花 + 花蕊
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.88, cy + s * 0.62);
    ctx.quadraticCurveTo(cx - s * 0.18, cy + s * 0.18, cx + s * 0.82, cy - s * 0.45);
    ctx.stroke();
    for (var mp = 0; mp < 5; mp++){
      a2 = mp / 5 * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a2) * s * 0.34, cy - s * 0.08 + Math.sin(a2) * s * 0.34, s * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#fff7e2"; ctx.beginPath(); ctx.arc(cx, cy - s * 0.08, s * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (pattern === "whale_seal"){
    // 鲸纹小印：圆润小鲸 + 翘尾 + 小水花
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.05, cy + s * 0.16, s * 0.56, s * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.48, cy + s * 0.16);
    ctx.lineTo(cx + s * 0.85, cy - s * 0.12);
    ctx.moveTo(cx + s * 0.48, cy + s * 0.16);
    ctx.lineTo(cx + s * 0.86, cy + s * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.18, cy - s * 0.24);
    ctx.quadraticCurveTo(cx - s * 0.36, cy - s * 0.65, cx - s * 0.56, cy - s * 0.52);
    ctx.moveTo(cx - s * 0.18, cy - s * 0.24);
    ctx.quadraticCurveTo(cx - s * 0.02, cy - s * 0.68, cx + s * 0.18, cy - s * 0.52);
    ctx.stroke();
  }
  ctx.restore();
}
/* 笔触层：把所有自由笔触 + 印章画进贴图。u 是绕陶一圈的横坐标（可跨 0/1 接缝，所以 ±1024 各画一份） */
/* 画笔样式的小图元：爱心和四角星，画笔样式「爱心 / 星光」沿路径逐个盖 */
function drawHeartMotif(ctx, x, y, s, color){
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y + s * 0.85);
  ctx.bezierCurveTo(x - s * 1.25, y + s * 0.1, x - s * 0.72, y - s * 0.95, x, y - s * 0.32);
  ctx.bezierCurveTo(x + s * 0.72, y - s * 0.95, x + s * 1.25, y + s * 0.1, x, y + s * 0.85);
  ctx.fill(); ctx.restore();
}
function drawSparkleMotif(ctx, x, y, s, color){
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s);
  ctx.fill(); ctx.restore();
}
/* 沿笔触点列走一遍：把相邻点插值成等距小步，cb(x, y, 累计距离px, 序号)，
   虚线 / 爱心 / 星光靠累计距离决定在哪里落点，疏密只跟笔刷大小有关、不跟手速有关 */
function walkStrokePts(st, W, Hh, step, cb){
  var dist = 0, n = 0;
  for (var i = 0; i < st.pts.length; i++){
    var p = st.pts[i], x = p.u * W, y = (1 - p.v) * Hh;
    if (i === 0){ cb(x, y, 0, n++); continue; }
    var q = st.pts[i - 1];
    /* 接缝断笔：相邻两点 u 跳变超过半圈，说明笔刚跨过贴图左右分界（u 从 0.99 跳到 0.01）。
       以前这里把 du 按绕圈 unwrap 后照常连线，增量绘制和重绘两条路只要有一条没对齐，
       就会拉出一条横跨整张贴图、绕陶一整圈的线（用户报的 bug）。现在一律当作新起点，
       只落点、不连段——跨缝的那一小段宁可断开，也绝不画一圈 */
    if (Math.abs(p.u - q.u) > 0.5){ cb(x, y, dist, n++); continue; }
    var du = p.u - q.u;
    var x0 = x - du * W, y0 = (1 - q.v) * Hh;
    var seg = Math.hypot(x - x0, y - y0);
    var cnt = Math.max(1, Math.ceil(seg / step));
    for (var s2 = 1; s2 <= cnt; s2++){
      dist += seg / cnt;
      cb(x0 + (x - x0) * s2 / cnt, y0 + (y - y0) * s2 / cnt, dist, n++);
    }
  }
}
function drawBrushStrokeStyled(ctx, st, W, Hh){
  var style = st.style || "solid";
  ctx.save();
  ctx.strokeStyle = st.color; ctx.fillStyle = st.color; ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (style === "dry"){
    /* 干笔：主线略细、带断续，再撒一层错位的小点，像笔尖蘸色不足扫过去的质感 */
    ctx.globalAlpha = 0.92; ctx.lineWidth = st.size * 0.82;
    st.pts.forEach(function(p, idx){
      var x = p.u * W, y = (1 - p.v) * Hh;
      ctx.beginPath(); ctx.arc(x, y, st.size * 0.41, 0, Math.PI * 2); ctx.fill();
      if (idx > 0){
        var q = st.pts[idx - 1];
        if (Math.abs(p.u - q.u) <= 0.5){   // 跨贴图接缝就断笔，不连线（见 walkStrokePts 的说明）
          ctx.beginPath(); ctx.moveTo(q.u * W, (1 - q.v) * Hh); ctx.lineTo(x, y); ctx.stroke();
        }
      }
    });
    ctx.globalAlpha = 0.5;
    st.pts.forEach(function(p, idx){
      if (idx % 2) return;
      var hsh = Math.sin(idx * 127.1) * 43758.5453, fr = hsh - Math.floor(hsh);
      ctx.beginPath(); ctx.arc(p.u * W + (fr - 0.5) * st.size * 1.5, (1 - p.v) * Hh + (Math.sin(idx * 311.7) * 0.5) * st.size, st.size * 0.13, 0, Math.PI * 2); ctx.fill();
    });
  } else if (style === "dashed"){
    /* 虚线：等距圆点，点距和点径都随笔刷大小，圆点之间不连线 */
    var period = st.size * 2.3, onLen = st.size * 1.25;
    walkStrokePts(st, W, Hh, Math.max(2, st.size * 0.4), function(x, y, d){
      if (d % period < onLen){ ctx.beginPath(); ctx.arc(x, y, st.size / 2, 0, Math.PI * 2); ctx.fill(); }
    });
  } else if (style === "splash"){
    /* 晕染：一层层半透明的软点叠出洇开的色块，间或溅出小点 */
    walkStrokePts(st, W, Hh, Math.max(3, st.size * 0.55), function(x, y, d, n){
      ctx.globalAlpha = 0.16;
      ctx.beginPath(); ctx.arc(x, y, st.size * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.20;
      ctx.beginPath(); ctx.arc(x, y, st.size * 0.8, 0, Math.PI * 2); ctx.fill();
      if (n % 4 === 0){
        ctx.globalAlpha = 0.5;
        for (var k = 0; k < 3; k++){
          var hsh = Math.sin((n * 3 + k) * 91.7) * 24634.63, fr = hsh - Math.floor(hsh);
          ctx.beginPath(); ctx.arc(x + (fr - 0.5) * st.size * 3.4, y + (Math.sin((n + k) * 57.3) * 0.5) * st.size * 2.6, st.size * 0.16, 0, Math.PI * 2); ctx.fill();
        }
      }
    });
  } else if (style === "heart" || style === "sparkle"){
    /* 爱心 / 星光：沿路径等距盖小图元，大小随笔刷，朝向交替微微偏转更好看——
       贴图是平面画布，这里不旋转，只交替大小 */
    var gap = st.size * 2.1, last = -1e9, flip = false;
    walkStrokePts(st, W, Hh, Math.max(2, st.size * 0.4), function(x, y, d){
      if (d - last < gap) return;
      last = d; flip = !flip;
      var s = st.size * (flip ? 0.95 : 0.72);
      if (style === "heart") drawHeartMotif(ctx, x, y, s, st.color);
      else drawSparkleMotif(ctx, x, y, s * 1.15, st.color);
    });
  } else {
    ctx.lineWidth = st.size;
    st.pts.forEach(function(p, idx){
      var x = p.u * W, y = (1 - p.v) * Hh;
      ctx.beginPath(); ctx.arc(x, y, st.size / 2, 0, Math.PI * 2); ctx.fill();
      if (idx > 0){
        var q = st.pts[idx - 1];
        if (Math.abs(p.u - q.u) <= 0.5){   // 跨贴图接缝就断笔，不连线（见 walkStrokePts 的说明）
          ctx.beginPath(); ctx.moveTo(q.u * W, (1 - q.v) * Hh); ctx.lineTo(x, y); ctx.stroke();
        }
      }
    });
  }
  ctx.restore();
}
function drawPaintStrokes(ctx, strokes, W, Hh){
  if (!strokes) return;
  strokes.forEach(function(st){
    if (st.type === "stamp"){
      [-W, 0, W].forEach(function(off){ drawStampMotif(ctx, st.pattern, st.color, st.u * W + off, (1 - st.v) * Hh, st.size * 2.6); });
      return;
    }
    /* 笔触 u 是跨缝展开值：一笔可能从 0.9 一路展开到 1.1、甚至按住不动转好几圈到 3.0+。
       拷贝份数按这一笔实际跨过的圈数算（每份平移整整一张贴图宽），保证展开到第几圈，
       落回画布 [0,W] 的那一份都在——写死 ±W 两份的话，展开超过 2 圈笔触就会整段画到画布外 */
    var minU = Infinity, maxU = -Infinity;
    st.pts.forEach(function(p){ if (p.u < minU) minU = p.u; if (p.u > maxU) maxU = p.u; });
    if (!isFinite(minU)){ minU = 0; maxU = 0; }
    for (var m = Math.floor(minU) - 1; m <= Math.floor(maxU); m++){
      ctx.save(); ctx.translate(-m * W, 0);
      drawBrushStrokeStyled(ctx, st, W, Hh);
      ctx.restore();
    }
  });
}
/* 陶面质感：真实的湿泥面是不规则的——手指抹过的短痕、泥里的小砂粒和气孔、
   深浅不匀的水润斑驳，绝不是一圈圈整齐的同心环线（那种画法看着像木头年轮，用户明确否了）。
   所以这里不画任何整圈连续的线，只画三层不规则的东西：① 大块柔和的深浅斑驳（泥没完全匀）；
   ② 短促、断续、方向略有偏斜的浅痕（手指和海绵在泥面上抹过留下的，长短位置全随机）；
   ③ 细小砂粒斑点。它们绕陶分布不对称，陶一转就跟着走，旋转照样一眼能看出来——
   靠的是斑点在移动，不是靠年轮。用固定种子随机，重复重绘不闪烁 */
function drawClaySurface(ctx, W, Hh, baseHex){
  ctx.fillStyle = hexCss(baseHex); ctx.fillRect(0, 0, W, Hh);
  var seed = 1234567;
  function rnd(){ seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  /* 底色明度：斑驳的强度必须跟着底色走。以前浅斑的 alpha 写死 0.055——在浅色泥面上
     几乎看不见，可烧成后贴图直接画在深色釉面（如茄皮紫）上、又没了湿釉层遮盖，
     深斑沉进底色、浅斑全浮出来，就成了用户看到的「烧完之后奇怪的大片浅色斑点」。
     现在：底色越深，浅斑 alpha 压得越低、斑块也越小，只留若有若无的釉面不匀 */
  var lum = (0.299 * ((baseHex >> 16) & 255) + 0.587 * ((baseHex >> 8) & 255) + 0.114 * (baseHex & 255)) / 255;
  var lightK = Math.min(1, 0.22 + lum * 0.85);   // 浅斑 / 水光的可见系数：浅底≈1，深底≈0.4
  var sizeK = 0.55 + lum * 0.45;                 // 深底上斑块同步缩小
  /* 泥点系数：②短痕和③砂粒上一版漏了缩放，alpha 写死——浅泥面上看不出来，
     烧成深色釉（茄皮紫、天目黑）后，几百个浅色小点和短痕全浮在釉面上，
     就是用户截图里那层「不规则泥点」。浅色点/痕按 lightK 的平方压（比大斑更狠：
     点越小越像脏污，深底上必须近乎消失）；深色点/痕只轻压，留住泥面本身的颗粒感 */
  var dotK = lightK * lightK;                    // 浅点/浅痕：泥面≈0.41，茄皮紫≈0.19，天目黑≈0.10
  var darkK = 0.5 + lum * 0.5;                   // 深点/深痕：只随明度轻微变化
  /* ① 斑驳：柔和的深浅色块，边缘羽化，泥面水润不匀的感觉（数量和尺寸都比旧版收敛） */
  for (var b = 0; b < 30; b++){
    var bx = rnd() * W, by = rnd() * Hh, bw = (30 + rnd() * 80) * sizeK, bh = (12 + rnd() * 30) * sizeK;
    ctx.fillStyle = rnd() > 0.5 ? "rgba(58,34,16," + (0.04 * (1.15 - lum * 0.5)).toFixed(3) + ")" : "rgba(255,244,226," + (0.055 * lightK).toFixed(3) + ")";
    ctx.beginPath(); ctx.ellipse(bx, by, bw, bh, (rnd() - 0.5) * 0.5, 0, Math.PI * 2); ctx.fill();
  }
  /* ② 断续短痕：每条只有几十像素长，起笔落笔位置、角度、深浅全随机，
     绝不连成整圈——这是和「年轮感」的根本区别 */
  for (var d2 = 0; d2 < 300; d2++){
    var dx0 = rnd() * W, dy0 = rnd() * Hh, dl = 14 + rnd() * 72, da = (rnd() - 0.5) * 0.26;
    ctx.strokeStyle = rnd() > 0.46 ? "rgba(60,35,18," + (0.065 * darkK).toFixed(3) + ")" : "rgba(255,246,230," + (0.065 * dotK).toFixed(3) + ")";
    ctx.lineWidth = 0.8 + rnd() * 1.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(dx0, dy0); ctx.lineTo(dx0 + Math.cos(da) * dl, dy0 + Math.sin(da) * dl); ctx.stroke();
  }
  /* ③ 砂粒与气孔：细小斑点，绕陶散布，转动时跟着陶面走。
     数量、大小、alpha 都随底色明度收敛：深色釉面上只剩极稀疏、极淡的细点，
     是釉面本身的颗粒，不是浮在表面的一层泥点 */
  var speckN = Math.round(520 * (0.3 + lum * 0.7));
  for (var i = 0; i < speckN; i++){
    var sx = rnd() * W, sy = rnd() * Hh, sr = (0.6 + rnd() * 1.4) * sizeK;
    ctx.fillStyle = rnd() > 0.5 ? "rgba(58,34,16," + (0.085 * darkK).toFixed(3) + ")" : "rgba(255,244,226," + (0.085 * dotK).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
  }
  /* ④ 几处淡淡的水光：不规则形状，不是竖条纹带；同样按底色明度压强度，
     不然深色釉面上会多出几条竖着的浅色水痕 */
  for (var s3 = 0; s3 < 9; s3++){
    var wx = rnd() * W, wy = rnd() * Hh, ww = (8 + rnd() * 26) * sizeK, wh = (26 + rnd() * 90) * sizeK;
    ctx.fillStyle = "rgba(255,248,235," + (0.04 * lightK).toFixed(3) + ")";
    ctx.beginPath(); ctx.ellipse(wx, wy, ww, wh, (rnd() - 0.5) * 0.3, 0, Math.PI * 2); ctx.fill();
  }
}
function buildPotTexture(baseHex, layers){
  /* 不再「没画过就返回 null」：陶面永远带质感贴图，旋转才看得见 */
  if (!potTexCanvas){ potTexCanvas = document.createElement("canvas"); potTexCanvas.width = 1024; potTexCanvas.height = 512; }
  var ctx = potTexCanvas.getContext("2d");
  drawClaySurface(ctx, 1024, 512, baseHex);
  /* 釉色（底色）层：画在泥面之上、所有笔触之下。绘制顺序写死在这里，
     所以不管先选色再画、还是先画了再补色，它永远只垫在画下面，不会盖住画 */
  if (typeof baseCoatHex !== "undefined" && baseCoatHex){
    ctx.save(); ctx.globalAlpha = 0.88; ctx.fillStyle = baseCoatHex; ctx.fillRect(0, 0, 1024, 512); ctx.restore();
  }
  (layers || []).forEach(function(l){ drawDecorLayer(ctx, l, 1024, 512); });
  drawPaintStrokes(ctx, state.paintStrokes, 1024, 512);
  if (!potTex && typeof THREE !== "undefined"){ potTex = new THREE.CanvasTexture(potTexCanvas); potTex.wrapS = THREE.RepeatWrapping; }
  if (potTex) potTex.needsUpdate = true;
  return potTex;
}
/* 绘画中逐点增量绘制（不整张重绘，跟手）：画法必须和 drawBrushStrokeStyled 的全量重绘对得上，
   不然松手后整张重绘时笔触会变样。虚线 / 爱心 / 星光靠 st._acc 累计这一笔走过的距离决定落点 */
function drawDabIncremental(p, prev){
  if (!potTexCanvas || !potTex) return;
  var ctx = potTexCanvas.getContext("2d");
  var st = currentStroke; if (!st) return;
  var W = 1024, Hh = 512;
  /* u 是跨缝展开值（可累积到 2、3……）：先整体平移回当前所在的那一圈再画，
     prev 与 p 相距很近、平移同一量后相对位置不变，跨缝那一小段仍由 ±W 拷贝补齐 */
  var wrapShift = Math.floor(p.u) * W;
  var x = p.u * W - wrapShift, y = (1 - p.v) * Hh;
  var style = st.style || "solid";
  var segLen = 0, x0 = x, y0 = y;
  if (prev && Math.abs(p.u - prev.u) > 0.5) prev = null;   // 展开后相邻点本不该跳半圈；真跳了（射线瞬断）就断笔，不连线
  if (prev){
    x0 = prev.u * W - wrapShift; y0 = (1 - prev.v) * Hh;
    segLen = Math.hypot(x - x0, y - y0);
  }
  [-W, 0, W].forEach(function(off){
    ctx.save();
    ctx.strokeStyle = st.color; ctx.fillStyle = st.color; ctx.lineCap = "round";
    if (style === "dry"){
      ctx.globalAlpha = 0.92; ctx.lineWidth = st.size * 0.82;
      ctx.beginPath(); ctx.arc(x + off, y, st.size * 0.41, 0, Math.PI * 2); ctx.fill();
      if (prev){ ctx.beginPath(); ctx.moveTo(x0 + off, y0); ctx.lineTo(x + off, y); ctx.stroke(); }
    } else if (style === "dashed"){
      var period = st.size * 2.3, onLen = st.size * 1.25;
      var steps = Math.max(1, Math.ceil(segLen / Math.max(2, st.size * 0.4)));
      for (var s2 = prev ? 1 : 0; s2 <= steps; s2++){
        var d = (st._acc || 0) + segLen * s2 / steps;
        if (d % period < onLen){ ctx.beginPath(); ctx.arc(x0 + (x - x0) * s2 / steps + off, y0 + (y - y0) * s2 / steps, st.size / 2, 0, Math.PI * 2); ctx.fill(); }
      }
    } else if (style === "splash"){
      ctx.globalAlpha = 0.16;
      ctx.beginPath(); ctx.arc(x + off, y, st.size * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.20;
      ctx.beginPath(); ctx.arc(x + off, y, st.size * 0.8, 0, Math.PI * 2); ctx.fill();
    } else if (style === "heart" || style === "sparkle"){
      if (!prev || (st._acc || 0) >= st.size * 2.1){
        var s = st.size * 0.95;
        if (style === "heart") drawHeartMotif(ctx, x + off, y, s, st.color);
        else drawSparkleMotif(ctx, x + off, y, s * 1.15, st.color);
      }
    } else {
      ctx.lineWidth = st.size;
      ctx.beginPath(); ctx.arc(x + off, y, st.size / 2, 0, Math.PI * 2); ctx.fill();
      if (prev){ ctx.beginPath(); ctx.moveTo(x0 + off, y0); ctx.lineTo(x + off, y); ctx.stroke(); }
    }
    ctx.restore();
  });
  if ((style === "heart" || style === "sparkle") && (!prev || (st._acc || 0) >= st.size * 2.1)) st._acc = 0;
  st._acc = (st._acc || 0) + segLen;
  potTex.needsUpdate = true;
}
var currentStroke = null;
/* 内壁专用贴图：只有坯面质感 + 釉色底（和外壁贴图共用 drawClaySurface / baseCoatHex），
   绝不画 decorLayers 和 paintStrokes——画笔、印章、纹样再怎么画也进不了这张图，
   内壁和腔底（材质分组里的 materialIndex 1）永远是干净的釉色/坯色 */
var potInnerTexCanvas = null, potInnerTex = null;
function buildInnerTexture(baseHex){
  if (!potInnerTexCanvas){ potInnerTexCanvas = document.createElement("canvas"); potInnerTexCanvas.width = 1024; potInnerTexCanvas.height = 512; }
  var ctx = potInnerTexCanvas.getContext("2d");
  drawClaySurface(ctx, 1024, 512, baseHex);
  if (typeof baseCoatHex !== "undefined" && baseCoatHex){
    ctx.save(); ctx.globalAlpha = 0.88; ctx.fillStyle = baseCoatHex; ctx.fillRect(0, 0, 1024, 512); ctx.restore();
  }
  if (!potInnerTex && typeof THREE !== "undefined"){ potInnerTex = new THREE.CanvasTexture(potInnerTexCanvas); potInnerTex.wrapS = THREE.RepeatWrapping; }
  if (potInnerTex) potInnerTex.needsUpdate = true;
  return potInnerTex;
}
function refreshPotTexture(){
  if (!mat) return;
  var wet = !state.viewing && currentBaseHex === CLAY;
  var glazed = !wet || !!baseCoatHex;
  mat.clearcoat = innerWallMat.clearcoat = !wet ? 0.68 : glazed ? 0.42 : 0.16;
  mat.clearcoatRoughness = innerWallMat.clearcoatRoughness = glazed ? 0.25 : 0.41;
  mat.bumpScale = innerWallMat.bumpScale = glazed ? 0.006 : 0.012;
  if (wet) mat.roughness = innerWallMat.roughness = glazed ? 0.34 : 0.49;
  var tex = buildPotTexture(currentBaseHex, state.decorLayers);
  if (tex) tex.encoding = glazed ? THREE.sRGBEncoding : THREE.LinearEncoding;
  mat.map = tex;
  mat.color.setHex(tex ? 0xffffff : currentBaseHex);
  mat.needsUpdate = true;
  if (innerWallMat){
    var itex = buildInnerTexture(currentBaseHex);
    if (itex) itex.encoding = glazed ? THREE.sRGBEncoding : THREE.LinearEncoding;
    innerWallMat.map = itex;
    innerWallMat.color.setHex(itex ? 0xffffff : currentBaseHex);
    innerWallMat.needsUpdate = true;
  }
}
/* 坯体上色：外壁和内壁是同一张网格、同一底色，颜色天然一致；
   区别只在贴图——外壁带彩绘，内壁只有干净底色（见 buildInnerTexture），
   不再有旧版那种独立内腔网格在捏细穿出时造成的突然变色 */
function setPotColors(hex, rough){
  currentBaseHex = hex;
  if (innerWallMat) innerWallMat.roughness = rough;
  if (mat){ mat.color.setHex(hex); mat.roughness = rough; refreshPotTexture(); }
}
/* ================= 装饰环节 ================= */
var PATTERN_NAME = { wave:"波浪纹", dots:"圆点", stripes:"竖条纹", mountain:"山峦", flower:"小花藤", diamond:"菱格", spiral:"螺旋圈", incise:"刻线", crane:"飞鹤", koi:"游鲤", plum:"寒梅", whale_seal:"鲸纹小印" };
var UNLOCKABLE_STAMPS = { crane: 1, koi: 1, plum: 1, whale_seal: 1 };
var ZONE_NAME = { rim:"口沿", upper:"上部", middle:"中部", lower:"下部", all:"满身" };
var FINISH_NAME = { paint:"彩绘", incise:"刻画", speckle:"撒斑点", drip:"垂流" };
function bindDecorRow(rowId, attr, key){
  document.querySelectorAll("#" + rowId + " [data-" + attr + "]").forEach(function(btn){
    btn.addEventListener("click", function(){
      var val = btn.getAttribute("data-" + attr);
      if (key === "pattern" && UNLOCKABLE_STAMPS[val] && !isUnlockableAllowed("stamp", val)){
        showStagePop("典藏印章未解锁", "「" + (PATTERN_NAME[val] || val) + "」需要先在顶栏「📖 经营 → 小店升级」里用陶币解锁。");
        return;
      }
      document.querySelectorAll("#" + rowId + " [data-" + attr + "]").forEach(function(b){ b.classList.remove("on"); });
      btn.classList.add("on");
      decorSel[key] = val;
    });
  });
}
bindDecorRow("dPatternRow", "dpattern", "pattern");
function syncStampPreviewMotif(){
  var box = $("stampSizePreview");
  if (!box) return;
  var active = document.querySelector("#dPatternRow [data-dpattern].on");
  var svg = active ? active.querySelector("svg") : null;
  box.innerHTML = svg ? svg.outerHTML : "";
}
document.querySelectorAll("#dPatternRow [data-dpattern]").forEach(function(btn){
  btn.addEventListener("click", syncStampPreviewMotif);
});
syncStampPreviewMotif();
/* 印章面板里的颜色行和画笔的完全一致（同一套分组颜色）：直接克隆画笔行，
   两边共用 decorSel.color、选中态互相同步——印章能自己选颜色，
   不用先切回画笔改色再切回来 */
$("stampColorRow").innerHTML = $("dColorRow").innerHTML;
/* 当前绘画颜色的统一出口：色点阵选中态、取色器预览方块、颜色名、
   样式瓷砖的预览颜色（--pcol）全从这里同步，画笔和印章共用一个颜色 */
var PAINT_COLOR_NAME = {};
document.querySelectorAll("#dColorRow [data-dcolor]").forEach(function(b){ PAINT_COLOR_NAME[b.getAttribute("data-dcolor")] = b.title || ""; });
function syncPaintColorUI(){
  document.querySelectorAll("[data-dcolor]").forEach(function(b){
    b.classList.toggle("on", b.getAttribute("data-dcolor") === decorSel.color);
  });
  document.querySelectorAll("[data-eyeprev]").forEach(function(p){ p.style.background = decorSel.color; });
  var nm = PAINT_COLOR_NAME[decorSel.color] || decorSel.color;
  $("brushColorName").textContent = nm;
  $("stampColorName").textContent = nm;
  $("decorCard").style.setProperty("--pcol", decorSel.color);
  var ci = $("customColorInput"); if (ci) ci.value = decorSel.color;
}
function setPaintColor(hex){
  if (!hex) return;
  decorSel.color = hex;
  syncPaintColorUI();
}
function bindPaintColorRow(rowId){
  document.querySelectorAll("#" + rowId + " [data-dcolor]").forEach(function(btn){
    btn.addEventListener("click", function(){ setPaintColor(btn.getAttribute("data-dcolor")); });
  });
}
bindPaintColorRow("dColorRow");
bindPaintColorRow("stampColorRow");
syncPaintColorUI();
/* 取色器：支持 EyeDropper 的浏览器直接从屏幕上吸色（能吸到陶身上的颜色）；
   不支持的退回系统取色盘（隐藏的 color 输入）。预览方块点按走同一条路 */
/* 取色 / 全色板的目标：paint = 画笔/印章颜色，glaze = 釉色。
   釉色面板里的取色器和全色板是这次按用户要求补上的，和画笔共用同一套取色组件，
   只是落点不同：选出的颜色会成为一只「自定义」釉（见 setCustomGlaze） */
var colorTarget = "paint";
function applyPickedColor(hex){
  if (colorTarget === "glaze") setCustomGlaze(hex);
  else setPaintColor(hex);
}
function openEyedropper(){
  if (window.EyeDropper){
    try {
      new window.EyeDropper().open().then(function(res){ if (res && res.sRGBHex) applyPickedColor(res.sRGBHex); }).catch(function(){});
      return;
    } catch (err) { /* 落到下面的取色盘 */ }
  }
  var ci = $("customColorInput");
  ci.value = colorTarget === "glaze" && state.glaze && GLAZES[state.glaze] ? hexCss(GLAZES[state.glaze].wet) : decorSel.color;
  ci.click();
}
document.querySelectorAll("[data-eyedrop], [data-eyeprev]").forEach(function(b){
  b.addEventListener("click", function(){ colorTarget = "paint"; openEyedropper(); });
});
$("customColorInput").addEventListener("input", function(e){ applyPickedColor(e.target.value); });
/* 全色板（用户要求：取色器之外再加一个能选任意自定义颜色的全色板）：
   饱和度 × 明度方格 + 色相条，拖动实时写进同一个 decorSel.color，
   画笔和印章共用一块面板（两个面板里的「全色板」按钮打开的都是它）。
   打开时从当前颜色反推 HSV 定位圆点和色相条，不会一打开就跳色 */
function hexToHsv(hex){
  var n = parseInt(hex.slice(1), 16);
  var r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
  if (d){
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h: h, s: mx ? d / mx : 0, v: mx };
}
function hsvToHex(h, s, v){
  var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c, r = 0, g = 0, b = 0;
  if (h < 60){ r = c; g = x; } else if (h < 120){ r = x; g = c; }
  else if (h < 180){ g = c; b = x; } else if (h < 240){ g = x; b = c; }
  else if (h < 300){ r = x; b = c; } else { r = c; b = x; }
  function p(q){ return Math.round((q + m) * 255).toString(16).padStart(2, "0"); }
  return "#" + p(r) + p(g) + p(b);
}
var palHSV = { h: 212, s: 0.65, v: 0.54 };
function renderPalette(){
  var hex = hsvToHex(palHSV.h, palHSV.s, palHSV.v);
  $("paletteSV").style.background =
    "linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, rgba(255,255,255,0)), hsl(" + palHSV.h + ", 100%, 50%)";
  var dot = $("paletteDot");
  dot.style.left = (palHSV.s * 100) + "%";
  dot.style.top = ((1 - palHSV.v) * 100) + "%";
  dot.style.background = hex;
  $("paletteHue").value = Math.round(palHSV.h);
  $("palettePrev").style.background = hex;
  $("paletteHex").textContent = hex.toUpperCase();
  return hex;
}
function applyPalette(){
  var hex = renderPalette();
  if (colorTarget === "glaze") setCustomGlaze(hex);
  else setPaintColor(hex);
}
function openPalette(){
  var cur = colorTarget === "glaze" && state.glaze && GLAZES[state.glaze] ? hexCss(GLAZES[state.glaze].wet) : decorSel.color;
  palHSV = hexToHsv(cur);
  renderPalette();
  $("palettePop").classList.toggle("show");
}
document.querySelectorAll("[data-palette]").forEach(function(b){
  b.addEventListener("click", function(){ colorTarget = "paint"; openPalette(); });
});
/* 釉色面板自己的取色器 / 全色板入口：目标切到 glaze，选出的颜色落进自定义釉 */
$("glazeEyeBtn").addEventListener("click", function(){ colorTarget = "glaze"; openEyedropper(); });
$("glazeEyePrev").addEventListener("click", function(){ colorTarget = "glaze"; openEyedropper(); });
$("glazePaletteBtn").addEventListener("click", function(){ colorTarget = "glaze"; openPalette(); });
$("paletteClose").addEventListener("click", function(){ $("palettePop").classList.remove("show"); });
$("paletteDone").addEventListener("click", function(){ $("palettePop").classList.remove("show"); });
$("paletteHue").addEventListener("input", function(e){ palHSV.h = +e.target.value; applyPalette(); });
(function(){
  var sv = $("paletteSV"), dragging = false;
  function pick(e){
    var r = sv.getBoundingClientRect();
    palHSV.s = clamp((e.clientX - r.left) / r.width, 0, 1);
    palHSV.v = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
    applyPalette();
  }
  sv.addEventListener("pointerdown", function(e){ dragging = true; sv.setPointerCapture(e.pointerId); pick(e); });
  sv.addEventListener("pointermove", function(e){ if (dragging) pick(e); });
  sv.addEventListener("pointerup", function(){ dragging = false; });
  sv.addEventListener("pointercancel", function(){ dragging = false; });
})();
/* 画笔样式：选中的样式存进 brushSel.style，落笔时写进笔触，六种样式在
   drawPaintStrokes / drawDabIncremental 里各自成画法（见那两处） */
document.querySelectorAll("#brushStyleRow [data-bstyle]").forEach(function(btn){
  btn.addEventListener("click", function(){
    brushSel.style = btn.getAttribute("data-bstyle");
    document.querySelectorAll("#brushStyleRow [data-bstyle]").forEach(function(b){
      b.classList.toggle("on", b.getAttribute("data-bstyle") === brushSel.style);
    });
  });
});
/* 尺寸调节器统一绑定：画笔粗细 / 印章大小 / 橡皮大小各自独立，支持滑杆、−/+微调、4档快捷与实时视觉预览 */
function paintRangeFill(input){
  if (!input) return;
  var min = +input.min, max = +input.max, v = +input.value;
  input.style.setProperty("--fill", ((v - min) / (max - min) * 100).toFixed(1) + "%");
}
function setupSizeKit(opts){
  var range = $(opts.rangeId);
  var out = $(opts.outId);
  var kit = range ? range.closest(".sizekit") : null;
  if (!range || !kit) return;
  var min = +range.min, max = +range.max;

  function applyVal(raw){
    var v = clamp(Math.round(+raw), min, max);
    brushSel[opts.key] = v;
    range.value = String(v);
    if (out) out.textContent = v + " px";
    paintRangeFill(range);
    var t = (v - min) / Math.max(1, max - min);
    if (opts.onPreview) opts.onPreview(v, t);
    kit.querySelectorAll(".sz-chip[data-sz]").forEach(function(chip){
      chip.classList.toggle("on", +chip.getAttribute("data-sz") === v);
    });
  }

  range.addEventListener("input", function(e){ applyVal(e.target.value); });
  kit.querySelectorAll(".sz-chip[data-sz]").forEach(function(chip){
    chip.addEventListener("click", function(){ applyVal(chip.getAttribute("data-sz")); });
  });
  kit.querySelectorAll(".sz-step[data-szstep]").forEach(function(btn){
    btn.addEventListener("click", function(){
      applyVal((brushSel[opts.key] || +range.value) + (+btn.getAttribute("data-szstep")));
    });
  });
  applyVal(brushSel[opts.key]);
}
setupSizeKit({
  key: "size",
  rangeId: "brushSizeRange",
  outId: "brushSizeOut",
  onPreview: function(_v, t){
    var dot = $("brushSizeDot");
    if (!dot) return;
    var px = Math.round(5 + t * 31);
    dot.style.width = px + "px";
    dot.style.height = px + "px";
  }
});
setupSizeKit({
  key: "stampSize",
  rangeId: "stampSizeRange",
  outId: "stampSizeOut",
  onPreview: function(_v, t){
    var m = $("stampSizePreview");
    if (!m) return;
    var sc = (0.52 + t * 0.86).toFixed(3);
    m.style.transform = "scale(" + sc + ")";
  }
});
setupSizeKit({
  key: "eraserSize",
  rangeId: "eraserSizeRange",
  outId: "eraserSizeOut",
  onPreview: function(_v, t){
    var dot = $("eraserSizeDot");
    if (!dot) return;
    var px = Math.round(10 + t * 28);
    dot.style.width = px + "px";
    dot.style.height = px + "px";
  }
});
/* 釉色 = 底色（同一个功能，只选一次）：工具栏第一个工具选的颜色存进 state.glaze。
   装饰阶段它就是画下面的那层底色——贴图重绘时永远先于笔触绘制，只垫在画下面、不盖画；
   烧制时同一个颜色就是釉，烧成它的 fired 色。不再有「刚填完底色又让选釉色」的第二次选择。
   baseCoatHex 只是这个颜色在装饰阶段画进贴图时的 CSS 色值（取 GLAZES 的 wet） */
var baseCoatHex = null;
/* 釉色选中态同步：工具栏底色行和烧制弹窗的釉色签是同一个选择，两边一起亮 */
function syncGlazeUI(){
  publishCraftGuide();
  document.querySelectorAll("#baseColorRow [data-gbase]").forEach(function(b){
    b.classList.toggle("on", (b.getAttribute("data-gbase") || null) === (state.glaze || null));
  });
  var gn = $("glazeColorName");
  if (gn) gn.textContent = state.glaze ? GLAZES[state.glaze].name : "暂不选";
  document.querySelectorAll(".sw").forEach(function(sw2){ sw2.classList.toggle("on", sw2.getAttribute("data-glaze") === state.glaze); });
  var gp = $("glazeEyePrev");
  if (gp) gp.style.background = state.glaze && GLAZES[state.glaze] ? hexCss(GLAZES[state.glaze].wet) : "#7fa08b";
}
var shopUnlockChecker = null;
var firedListeners = [];
function isUnlockableAllowed(kind, id){
  if (typeof shopUnlockChecker !== "function") return true;
  return !!shopUnlockChecker(kind, id);
}
function selectGlazeBase(key){
  if (key && GLAZES[key] && GLAZES[key].unlockable && !isUnlockableAllowed("glaze", key)){
    showStagePop("大师釉未解锁", "「" + GLAZES[key].name + "」需要先在顶栏「📖 经营 → 小店升级」里用陶币解锁。");
    return false;
  }
  /* 装饰阶段里换釉色也是一步可撤销的操作：改之前先把当前状态存进历史 */
  if (state.phase === "decorate" && (key || null) !== (state.glaze || null)) commitDecorHistory();
  if (key && state.glaze !== key) potterySound("glaze");
  state.glaze = key || null;
  baseCoatHex = key ? hexCss(GLAZES[key].wet) : null;
  syncGlazeUI();
  refreshPotTexture();
  return true;
}
/* 自定义釉：取色器 / 全色板给釉色选出的任意颜色，注册成 GLAZES.custom 再走同一条选择路径。
   烧成色按湿色压暗约 18%（釉烧成后普遍比湿坯深一点），粗糙度取中值。
   这样收藏、展示架、烧制结果读的还是同一张 GLAZES 表，不用给自定义色开第二套逻辑 */
function setCustomGlaze(hex){
  if (!/^#[\da-f]{6}$/i.test(hex)) return;
  var n = parseInt(hex.slice(1), 16);
  if (state.phase === "decorate" && state.glaze === "custom" && GLAZES.custom?.wet !== n) commitDecorHistory();
  var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  function dk(v){ return Math.round(v * 0.82); }
  GLAZES.custom = { name: "自定义釉", wet: n, fired: (dk(r) << 16) | (dk(g) << 8) | dk(b), rough: 0.32 };
  var btn = $("glazeCustomBtn");
  if (btn){ btn.style.display = ""; $("glazeCustomDot").style.background = hex; }
  var prev = $("glazeEyePrev"); if (prev) prev.style.background = hex;
  selectGlazeBase("custom");
}
function setBaseCoat(css){ /* 兼容旧调用（清除等）：按 CSS 色值反查釉色键，走同一条选择路径 */
  if (!css){ selectGlazeBase(null); return; }
  var found = null;
  for (var k in GLAZES){ if (hexCss(GLAZES[k].wet) === css) found = k; }
  if (found) selectGlazeBase(found);
  else { baseCoatHex = css; refreshPotTexture(); }
}
document.querySelectorAll("#baseColorRow [data-gbase]").forEach(function(btn){
  btn.addEventListener("click", function(){ selectGlazeBase(btn.getAttribute("data-gbase") || null); });
});
/* 橡皮擦（局部擦除）：只擦橡皮圈内的那一小块，大小由「橡皮大小」滑杆决定（贴图 px）。
   笔触按点逐个判断：圈内的点去掉，一笔被擦成两段时自动断成两笔，不会连线跨过擦掉的地方；
   印章只在橡皮盖住它中心时才去掉。不再整笔删除，更不会一擦全没 */
function eraseAt(uv){
  var r = brushSel.eraserSize || 30;
  var cx = uv.u * 1024, cy = uv.v * 512;
  function distPx(p){
    /* 笔触的 u 是跨缝展开值（可能 >1 或 <0，见 paintFrame），距离按绕圈取模算最短弧 */
    var du = Math.abs(p.u - uv.u) % 1; if (du > 0.5) du = 1 - du;
    var dx = du * 1024, dy = (p.v - uv.v) * 512;
    return Math.sqrt(dx * dx + dy * dy);
  }
  var changed = false;
  var out = [];
  state.paintStrokes.forEach(function(st){
    if (st.type === "stamp"){
      if (distPx(st) < r + st.size * 1.2){ changed = true; return; }
      out.push(st); return;
    }
    var seg = [];
    function flush(){
      if (seg.length){ out.push({ type:"brush", color: st.color, size: st.size, style: st.style || "solid", pts: seg }); seg = []; }
    }
    st.pts.forEach(function(p){
      if (distPx(p) < r){ changed = true; flush(); }
      else seg.push(p);
    });
    flush();
  });
  if (changed || out.length !== state.paintStrokes.length){
    state.paintStrokes = out;
    refreshPotTexture();
  }
}
/* 转速 · 塑形力度（合并后的单一设置）：同一个值同时决定转盘转速和塑形力度——
   转盘转得越快，每一下手势改动陶的幅度就越大，不再有单独的「灵敏度」滑杆。
   设置抽屉和开始页设置共用同一个数值 */
function setWheelSpeed(v){
  state.speed = clamp(Math.round(v), 0, 100);
  state.force = state.speed;   // 塑形力度 = 转速，shapeStep 的 forceK 直接读它
  $("speedOut").textContent = state.speed;
  var sr = $("speedRange"); if (sr) sr.value = state.speed;
  if (!state.wheelOn && state.speed > 0){ state.wheelOn = true; $("wheelBtn").textContent = "⏸ 暂停转盘"; }
}
function addDecorLayer(layer){
  state.decorLayers.push(layer);
  refreshPotTexture();
}
/* ===== 装饰撤销 / 重做：快照式历史 =====
   以前只有「撤销」而且是直接 pop 最后一笔——撤销了就再也回不来，釉色改动更不算步。
   现在每次动手前（落笔 / 盖章 / 开始擦 / 换釉色 / 清除）先把
   {笔触, 纹样层, 釉色} 整体存一份快照：撤销 = 回到上一份快照，重做 = 再往前走一份。
   笔触在绘制中会逐点往 pts 里追加，快照必须深拷贝，不然历史里的那一笔会跟着长 */
function copyStrokes(list){
  return (list || []).map(function(s){
    return s.type === "stamp"
      ? { type:"stamp", pattern:s.pattern, color:s.color, size:s.size, u:s.u, v:s.v }
      : { type:"brush", color:s.color, size:s.size, style:s.style || "solid", pts:s.pts.map(function(p){ return { u:p.u, v:p.v }; }) };
  });
}
function copyLayers(list){
  return (list || []).map(function(l){ return { pattern:l.pattern, color:l.color, zone:l.zone, finish:l.finish }; });
}
var decorUndoStack = [], decorRedoStack = [];
function decorSnapshot(){
  return { strokes: copyStrokes(state.paintStrokes), layers: copyLayers(state.decorLayers),
           glaze: state.glaze, baseCoatHex: baseCoatHex, customGlaze: GLAZES.custom && { ...GLAZES.custom } };
}
function commitDecorHistory(){
  decorUndoStack.push(decorSnapshot());
  if (decorUndoStack.length > 40) decorUndoStack.shift();
  decorRedoStack.length = 0;
  updateUndoRedoBtns();
}
function applyDecorSnapshot(s){
  state.paintStrokes = copyStrokes(s.strokes);
  state.decorLayers = copyLayers(s.layers);
  state.glaze = s.glaze; baseCoatHex = s.baseCoatHex;
  if (s.customGlaze){
    GLAZES.custom = { ...s.customGlaze };
    $("glazeCustomDot").style.background = hexCss(GLAZES.custom.wet);
  }
  syncGlazeUI();
  refreshPotTexture(); updateUndoRedoBtns();
}
function updateUndoRedoBtns(){
  var u = $("undoDecorBtn"), r = $("redoDecorBtn");
  if (u) u.disabled = !decorUndoStack.length;
  if (r) r.disabled = !decorRedoStack.length;
}
$("undoDecorBtn").addEventListener("click", function(){
  if (!decorUndoStack.length) return;
  decorRedoStack.push(decorSnapshot());
  applyDecorSnapshot(decorUndoStack.pop());
});
$("redoDecorBtn").addEventListener("click", function(){
  if (!decorRedoStack.length) return;
  decorUndoStack.push(decorSnapshot());
  applyDecorSnapshot(decorRedoStack.pop());
});
updateUndoRedoBtns();
$("clearDecorBtn").addEventListener("click", function(){
  if (state.paintStrokes.length || state.decorLayers.length || state.glaze) commitDecorHistory();
  state.paintStrokes = []; state.decorLayers = [];
  state.glaze = null; baseCoatHex = null; syncGlazeUI();
  refreshPotTexture();
});
function leaveDecorToGlaze(){
  $("decorCard").classList.remove("show");
  $("brushDock").classList.remove("show");
  $("brushFab").classList.remove("show", "on");
  var cf2 = $("confirmShapeBtn"); if (cf2) cf2.classList.remove("show");
  state.phase = "glaze"; updateStepsUI();
  /* 没有单独的「上釉」一步了：装饰时选的釉色（底色）就是釉，弹窗只确认 + 入窑；
     装饰时没选过，弹窗才露出同一套釉色签，先选再烧 */
  if (state.glaze){
    showStagePop("装饰完成 ✓", "下一步 · <b>烧制</b>：釉色已定（" + GLAZES[state.glaze].name + "），确认后点「入窑烧制」");
  } else {
    showStagePop("装饰完成 ✓", "下一步 · <b>烧制</b>：先在弹窗里选釉色，再点「入窑烧制」");
  }
  updateGlazePop();
}
$("doneDecorBtn").addEventListener("click", leaveDecorToGlaze);

/* ================= 模板 / 目标 / 釉色 / 烧制 ================= */
function startPreset(name){
  if (state.firing >= 0 || state.phase === "fired") return;
  state.anim = { from: state.profile.slice(), to: TEMPLATES[name].slice(), t: 0 };
  state.stageIdx = 3; state.stageProg = 1; state.centerOff = 0; state.openDepth = Math.max(state.openDepth, 0.7);
  /* 用模板 = 重新开始一只坯：回到未确认状态，画板重新隐藏，等用户点确认再进装饰 */
  state.phase = "shape"; state.shapeLocked = false; state.shapeConfirmed = false;
  $("brushDock").classList.remove("show");
  $("decorCard").classList.remove("show");
  onStageChange();
}
document.querySelectorAll("[data-preset]").forEach(function(btn){
  btn.addEventListener("click", function(){ startPreset(btn.getAttribute("data-preset")); });
});
function resetClay(){
  if (state.firing >= 0) return;
  if (carryAnim || playerCarrying()) { showCarryBlockPop("换泥"); return; }
  if (carryState === "toPickup") { guideToPickup(); return; }
  if (state.viewing) exitView();
  if (carryState){ detachCarry(); carryState = ""; carryAnim = false; firingManual = false; $("fireChip").style.display = "none"; if (exploreOn) exitExplore(); }
  if (potGroup) potGroup.visible = true;   // 换新泥：转盘上的陶重新出现（抱陶期间它是隐藏的）
  currentPiece = null;
  state.glaze = null;
  state.decorLayers = []; state.paintStrokes = []; baseCoatHex = null;
  decorUndoStack = []; decorRedoStack = []; updateUndoRedoBtns();
  document.querySelectorAll("#baseColorRow [data-gbase]").forEach(function(b){ b.classList.toggle("on", !b.getAttribute("data-gbase")); });
  $("decorCard").classList.remove("show");
  $("brushDock").classList.remove("show");
  $("brushFab").classList.remove("show", "on");
  document.querySelectorAll(".sw").forEach(function(s){ s.classList.remove("on"); });
  if (mat){ setPotColors(CLAY, 0.52); }
  $("fireBtn").disabled = true;
  $("fireHint").textContent = "先选一款釉，再入窑。";
  $("resultCard").classList.remove("show");
  state.phase = "shape"; state.shapeLocked = false; state.shapeConfirmed = false; state.stageIdx = 0; state.stageProg = 0; state.centerOff = 1;
  state.openDepth = 0; state.heightFactor = 1; state.pullPasses = 0; state.riseAccum = 0; state.stability = 100;
  state.anim = { from: state.profile.slice(), to: TEMPLATES.lump.slice(), t: 0 };
  onStageChange();
}
$("resetBtn").addEventListener("click", resetClay);
$("againBtn").addEventListener("click", resetClay);
$("smoothBtn").addEventListener("click", function(){
  if (state.firing >= 0 || state.phase === "fired") return;
  var p = state.profile, out = p.slice();
  for (var i=1;i<SEG-1;i++) out[i] = (p[i-1] + p[i]*2 + p[i+1]) / 4;
  state.anim = { from: p.slice(), to: out, t: 0 };
});
document.querySelectorAll("[data-target]").forEach(function(btn){
  btn.addEventListener("click", function(){
    document.querySelectorAll("[data-target]").forEach(function(b){ b.classList.remove("on"); });
    btn.classList.add("on");
    state.target = btn.getAttribute("data-target");
    refreshStats();
  });
});
document.querySelectorAll(".sw").forEach(function(sw){
  sw.addEventListener("click", function(){
    if (state.firing >= 0 || state.phase === "fired") return;
    /* 烧制弹窗里的釉色签只在「装饰时没选釉色」时才露出，和工具栏是同一个选择：
       走同一条 selectGlazeBase，颜色落在贴图底色层，笔触仍在它上面 */
    selectGlazeBase(sw.getAttribute("data-glaze"));
    $("fireHint").textContent = "已选釉色：" + GLAZES[state.glaze].name + "。可以入窑了。";
    updateGlazePop();
  });
});
$("fireBtn").addEventListener("click", function(){
  if (!state.glaze || state.firing >= 0) return;
  clearStaleCarry();
  if (playerCarrying()){ showCarryBlockPop("开始烧制这一只"); return; }
  if (carryState === "firing" || carryState === "toPickup"){
    showStagePop("窑里还有一只陶", carryState === "firing" ? "窑里正在烧制，等这窑烧好取出后再送下一只。" : "窑里有一只烧好的陶还没取出，先去窑边按 <b>E</b> 取出吧。");
    return;
  }
  setDrawer(false);
  startCarryToKiln();
});
/* ===== 抱陶入窑（替代旧的自动入窑过场，用户定的新流程） =====
   选好釉 → 点「抱起陶」→ 自动进小屋探索，小陶匠抱着陶（carryMesh 跟在身前）→
   走到右边窑前按 E 入窑 → 窑真的烧（窑火光 + 顶部窑温条，约 6 秒，人可以在屋里走动等）→
   烧好后到窑边按 E 取出 → 抱到后墙展示架前按 E 摆上去 → 才回到出窑结算卡。
   旧的自动入窑过场（DOM + 逻辑）已整体删除，烧制只走这条手动流程 */
var carryState = "";        // "" | "toKiln" | "firing" | "toPickup" | "toShelf" | "done"
var carryMesh = null;
var carryAnim = false;      // 入窑 / 出窑过场动画进行中：逐帧跟随让位给动画，互动不重复触发
/* 端托盘的位置：离身体 1.62（小陶匠躯干半径约 0.91、陶半径约 0.5，
   以前只离 1.05，陶的后半截直接嵌进躯干里）；高度 0.30 正好是双手前伸托住托盘的高度 */
var CARRY_DIST = 1.38, CARRY_Y = -0.68;
var carryPickupStartAt = 0;
var firingManual = false;
/* 抱陶 = 端着一个木托盘，陶稳稳坐在托盘上（用户定的样子：不是把陶嵌进身体里抱）。
   返回一个组：托盘在下、陶在上，组原点在托盘底面，逐帧跟随时把组放到双手托住的位置 */
function buildCarryMesh(fired){
  var piece = {
    glaze: state.glaze, profile: state.profile.slice(), heightFactor: state.heightFactor,
    openDepth: state.openDepth, decorLayers: state.decorLayers, paintStrokes: state.paintStrokes,
    baseCoat: fired ? null : baseCoatHex
  };
  var pot = makeShelfMesh(fired && currentPiece ? currentPiece : piece);
  pot.scale.multiplyScalar(1.15);
  pot.position.y = 0.05;
  var grp = new THREE.Group();
  grp.add(pot);
  if (typeof THREE !== "undefined"){
    var maxR = 0.3;
    for (var i = 0; i < piece.profile.length; i++) maxR = Math.max(maxR, piece.profile[i]);
    var trayR = Math.max(0.40, maxR * POT_SCALE * 1.15 + 0.17);
    var tray = new THREE.Mesh(
      new THREE.CylinderGeometry(trayR, trayR * 0.9, 0.05, 30),
      new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.7, bumpMap: (typeof texWoodLight !== 'undefined' ? texWoodLight : null), bumpScale: 0.3 })
    );
    tray.position.y = 0.025; tray.castShadow = true; grp.add(tray);
    var trayRim = new THREE.Mesh(
      new THREE.TorusGeometry(trayR - 0.012, 0.02, 8, 36),
      new THREE.MeshStandardMaterial({ color: 0x9a6a35, roughness: 0.7 })
    );
    trayRim.rotation.x = Math.PI / 2; trayRim.position.y = 0.052; grp.add(trayRim);
  }
  return grp;
}
function attachCarry(fired){
  detachCarry();
  if (!threeOK) return;
  carryMesh = buildCarryMesh(fired);
  carryPickupStartAt = performance.now();
  scene.add(carryMesh);
}
function detachCarry(){
  if (carryMesh && threeOK) { scene.remove(carryMesh); releasePieceMesh(carryMesh); }
  carryMesh = null;
}
function startCarryToKiln(){
  carryState = "toKiln";
  updateGlazePop();
  enterExplore();
  attachCarry(false);
  /* 抱起之后桌上就不能再有一只一模一样的：转盘上的陶本体立刻隐藏，
     从这一刻起屋里只有手里托盘上的这一只（用户明确报过这个「整两个东西」的问题）。
     隐藏一直持续到摆上架 / 换新泥；查看收藏时 enterView 会临时把它亮出来当展示台 */
  if (potGroup) potGroup.visible = false;
  showStagePopAction("送陶入窑", "往小屋右边走，靠近窑炉按 <b>E</b> 或点入窑。", "走到窑炉前", function(){
    if (carryState === "toKiln" && !carryAnim) guideToCarryTarget();
  });
}
/* 入窑 / 出窑过场的两个定点（世界坐标）：窑组在 (8.85,-2.6,-6.55)、转角 -0.62。
   KILN_IN = 窑膛里托盘落位：本地 (0, 0.30, 0.05)——托盘底正落在窑膛地板（本地 y 0.285）上；
   KILN_FRONT = 窑门正前方的接应点：本地 (0, 0.30, 1.55)，在门外 0.6 处。
   托盘路线写死成「手上 → KILN_FRONT → 沿窑门轴线直进 KILN_IN」：最后一段严格沿窑轴走、
   且发生在开门之后，所以不蹭门框、不穿砖柱、不斜切窑墙（旧版是一条直线斜插进窑口，
   陶和托盘一路穿过关着的门和窑体，就是用户看到的穿模） */
var KILN_IN = { x: 8.82, y: -2.30, z: -6.51 };
var KILN_FRONT = { x: 7.95, y: -2.30, z: -5.29 };
/* 窑门开关动画：绕左侧铰链轴（kilnDoorPivot）从关 (0) 到开 (-1.78)，开门才动陶、陶到位才关门 */
function animateKilnDoor(open01, dur, done){
  if (typeof kilnDoorPivot === "undefined" || !kilnDoorPivot){ if (done) done(); return; }
  var from = kilnDoorPivot.rotation.y, to = -1.78 * open01;
  addFx(dur, function(k){
    var e = k * k * (3 - 2 * k);
    kilnDoorPivot.rotation.y = from + (to - from) * e;
    if (carryState === "toShelf") kilnGlowMat.opacity = Math.abs(kilnDoorPivot.rotation.y) * 0.27;
  }, done);
}
/* 两段路线的逐帧位置：k<0.52 走第一段（a→b），之后走第二段（b→c），各段自己平滑 */
function trayPathPos(out, a, b, c, k){
  var e, kk;
  if (k < 0.52){ kk = k / 0.52; e = kk * kk * (3 - 2 * kk); out.lerpVectors(a, b, e); }
  else { kk = (k - 0.52) / 0.48; e = kk * kk * (3 - 2 * kk); out.lerpVectors(b, c, e); }
  return out;
}
function carryUpdated(){
  emitEngineEvent("carry", { state: carryState, animating: carryAnim });
}
function finishPickup(){
  if (carryState !== "toShelf" || !currentPiece) return;
  carryAnim = false;
  carryUpdated();
  potterySound("reveal");
  window.dispatchEvent(new CustomEvent("pottery:reveal", {
    detail: { id: currentPiece.id, name: currentPiece.name, x: exPos.x, z: exPos.z }
  }));
  if (titleOpen) return;
  exKeys = {};
  exVel.x = exVel.z = joyVec.x = joyVec.y = 0;
  $("stagePop").classList.remove("show");
  portraitOf(currentPiece, function(choice){
    if (carryState !== "toShelf") return;
    if (choice === "collect") { keepTrayPiece(); return; }
    var counter = choice === "counter";
    var dest = counter ? ARTWORK_ROOMS.counter.playerSpot : { x: 0, z: -4.55 };
    var walking = window.__cottageArch?.walkPlayerTo?.(dest.x, dest.z, Math.PI);
    if (!walking && !counter) { guideToCarryTarget(); return; }
    showStagePop(counter ? "去展厅前台" : "去展示架",
      counter ? "穿过拱门，到前台按 <b>E</b> 或点交付。" : "走到架前按 <b>E</b> 或点摆上架。");
  });
}
function portraitOf(piece, onChoose){
  if (!piece || $("piecePortrait")?.open) return;
  showPiecePortrait({
    piece, THREE, renderer, makeMesh: function(p){ return makeShelfMesh(p, true); }, fallback: drawPiecePreview,
    delivery: window.__shopTycoon?.getState()?.activeOrder ? window.__shopTycoon.inspect(piece) : null,
    rename: function(name){ window.__ceramicsEngine.namePiece(piece.id, name); },
    onChoose
  });
}
function keepTrayPiece(){
  if (carryAnim || carryState !== "toShelf" || !currentPiece) return;
  if (!window.__ceramicsEngine.consumeCarryForDelivery()) return;
  exitExplore();
  syncResultButtons();
  $("resultCard").classList.add("show");
  potterySound("chime");
}
function beginKilnFiring(){
  detachCarry();
  carryState = "firing";
  firingManual = true;
  state.firing = 0;
  $("kiln").classList.add("on");
  $("fireChip").style.display = "flex";
  potterySound("kiln");
  carryUpdated();
  showStagePop("窑火升起", "釉面在高温下融化，等凉下来就能开窑。");
}
function manualKilnAction(){
  if (carryState === "toKiln"){
    if (carryAnim) return true;
    /* 入窑过场（固定时序，用户定的「正常开门放进去」）：
       ① 窑门绕铰链打开 → ② 托盘先降到窑门正前方、再沿窑轴直滑进窑膛落位 →
       ③ 窑门关上 → ④ 才开始烧。四步串行，托盘移动时门已经开着、路线不碰任何窑体 */
    var cmIn = carryMesh;
    if (cmIn && threeOK){
      carryAnim = true;
      // 入窑过场开始时自动转向正对窑口，动作更自然
      exFace = Math.atan2(KILN_IN.x - exPos.x, KILN_IN.z - exPos.z);
      exVel.x = 0; exVel.z = 0;
      var fromIn = cmIn.position.clone();
      var frontIn = new THREE.Vector3(KILN_FRONT.x, KILN_FRONT.y, KILN_FRONT.z);
      var inIn = new THREE.Vector3(KILN_IN.x, KILN_IN.y, KILN_IN.z);
      var tmpIn = new THREE.Vector3();
      showStagePop("送坯入窑", "托盘放稳后，关门点火。");
      animateKilnDoor(1, 0.7, function(){
        if (carryState !== "toKiln"){ carryAnim = false; return; }
        addFx(1.7, function(k){
          if (!cmIn) return;
          trayPathPos(tmpIn, fromIn, frontIn, inIn, k);
          cmIn.position.copy(tmpIn);
          cmIn.rotation.y += (0 - cmIn.rotation.y) * 0.08;
        }, function(){
          if (carryState !== "toKiln"){ carryAnim = false; return; }
          animateKilnDoor(0, 0.6, function(){
            carryAnim = false;
            if (carryState !== "toKiln") return;   // 动画途中换了新泥等：别把新流程拽回烧制
            beginKilnFiring();
          });
        });
      });
    } else {
      beginKilnFiring();
    }
    return true;
  }
  if (carryState === "toPickup"){
    if (carryAnim) return true;
    /* 出窑过场（入窑的逆序，同样不穿模）：① 先开门 → ② 托盘托着陶沿窑轴滑出到门前、
       再升回手里 → ③ 关门。取陶期间门一直开着，托盘不碰门 */
    carryState = "toShelf";
    if (threeOK){
      carryAnim = true;
      // 出窑过场面向窑口准备双手接住烧好的陶瓷
      exFace = Math.atan2(KILN_IN.x - exPos.x, KILN_IN.z - exPos.z);
      exVel.x = 0; exVel.z = 0;
      showStagePop("开窑", "来看看这次烧出了什么颜色。");
      animateKilnDoor(1, 0.6, function(){
        attachCarry(true);
        var cmOut = carryMesh;
        if (!cmOut){ animateKilnDoor(0, 0.5, finishPickup); return; }
        var inOut = new THREE.Vector3(KILN_IN.x, KILN_IN.y, KILN_IN.z);
        var frontOut = new THREE.Vector3(KILN_FRONT.x, KILN_FRONT.y, KILN_FRONT.z);
        var tmpOut = new THREE.Vector3();
        cmOut.position.copy(inOut);
        cmOut.visible = true;
        addFx(1.7, function(k){
          if (cmOut !== carryMesh) return;
          if (!cmOut) return;
          var anchor = window.__potterHandAnchor;
          var hand = (anchor && anchor.valid)
            ? new THREE.Vector3(anchor.x, anchor.y, anchor.z)
            : new THREE.Vector3(exPos.x + Math.sin(exFace) * CARRY_DIST, CARRY_Y, exPos.z + Math.cos(exFace) * CARRY_DIST);
          trayPathPos(tmpOut, inOut, frontOut, hand, k);
          cmOut.position.copy(tmpOut);
          cmOut.rotation.y = exFace;
        }, function(){
          if (cmOut === carryMesh) animateKilnDoor(0, 0.55, finishPickup);
        });
      });
    } else {
      attachCarry(true);
      finishPickup();
    }
    return true;
  }
  if (carryState === "firing"){
    showStagePop("窑门还关着", "等冷却结束，再来取这只陶。");
    return true;
  }
  return false;
}
function retireShelfPiece(piece){
  if (!piece) return;
  piece.onShelf = false;
  if (!piece.collected) {
    piece.collected = true;
    if (!collection.includes(piece)) collection.push(piece);
  }
  if (piece.mesh) {
    shelfGroup?.remove(piece.mesh);
    releasePieceMesh(piece.mesh);
    piece.mesh = null;
  }
}
function manualShelfAction(replaceId){
  if (carryState !== "toShelf" || !currentPiece) return false;
  if (carryAnim) return true;   // 出窑过场还没走完（陶还在托盘上往手里回），先别摆
  var shelf = shelfPlacedPieces();
  var slot = chooseShelfSlot(shelf, SHELF_MAX, replaceId);
  if (!slot.ok){
    showShelfChooser({ shelf, replace: manualShelfAction, collect: keepTrayPiece });
    return true;
  }
  var finishPlace = function(){
    retireShelfPiece(slot.replace);
    detachCarry();
    carryAnim = false;
    carryState = "done";
    if (!currentPiece.collected){
      currentPiece.collected = true;
      collection.push(currentPiece);
    }
    if (!currentPiece.onShelf){
      currentPiece.onShelf = true;
      if (threeOK && shelfGroup){
        if (!currentPiece.mesh) currentPiece.mesh = makeShelfMesh(currentPiece);
        shelfGroup.add(currentPiece.mesh);
      }
    }
    renderCollection();
    carryUpdated();
    /* 摆上架不直接跳回结算：先进展示过场——镜头转到展示架前缓缓环绕这只新作，
       展示卡报名字和尺寸，看完再决定 360° 看 / 再做一只 / 回结算卡 */
    startShowcase(currentPiece);
  };
  if (threeOK && carryMesh){
    carryAnim = true;
    exFace = Math.atan2(0 - exPos.x, -7.1 - exPos.z);
    exVel.x = 0; exVel.z = 0;
    var cmShelf = carryMesh;
    var fromP = cmShelf.position.clone();
    var nextSlot = shelfSlots[Math.min(shelf.length, SHELF_MAX - 1)];
    var toP = shelfGroup.localToWorld(new THREE.Vector3(nextSlot.x, nextSlot.y, -5.02));
    addFx(0.55, function(k){
      if (!cmShelf) return;
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      cmShelf.position.lerpVectors(fromP, toP, e);
    }, finishPlace);
  } else {
    finishPlace();
  }
  return true;
}
/* ================= 收藏 · 展示架 · 取下查看 =================
   出窑 → 收入收藏（作品库）→ 摆上后墙正中那块固定展示架（3D 场景里真的出现）
   → 随时取下来放回转盘，拖动画面 360° 查看。收藏和展示位置会写入玩家选择的存档位。 */
var collection = [];        // {id,name,glaze,kind,profile,heightFactor,openDepth,top,belly,onShelf,mesh}
var currentPiece = null;    // 刚出窑、还停在转盘上的这一只
var viewingPiece = null;
var preView = null;         // 进入查看前转盘上的状态，退出时还原
var SHELF_MAX = 6;

function makeShelfTexture(piece){
  var hasLayers = piece.decorLayers && piece.decorLayers.length;
  var hasPaint = piece.paintStrokes && piece.paintStrokes.length;
  if (!hasLayers && !hasPaint && !piece.baseCoat) return null;
  var cv = document.createElement("canvas"); cv.width = 1024; cv.height = 512;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = hexCss((piece.finish || GLAZES[piece.glaze]).fired); ctx.fillRect(0, 0, 1024, 512);
  if (piece.baseCoat){ ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = piece.baseCoat; ctx.fillRect(0, 0, 1024, 512); ctx.restore(); }
  (piece.decorLayers || []).forEach(function(l){ drawDecorLayer(ctx, l, 1024, 512); });
  drawPaintStrokes(ctx, piece.paintStrokes, 1024, 512);
  var t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; return t;
}
function makeShelfMesh(piece, portrait){
  var surface = firedProfile(piece.profile, H, piece.openDepth, portrait ? 3 : 1);
  var rings = surface.outer.length;
  var pts = [{ x: 0, y: 0 }].concat(surface.outer, surface.inside);
  var g = piece.finish || GLAZES[piece.glaze];
  var shelfTex = makeShelfTexture(piece);
  /* 成品陶材质纠正：以前拿彩绘贴图本身当 bumpMap，画上去的圆圈爱心全被压成浮雕，
     釉面又哑光发灰，看着像布上印花。现在和架上装饰陶统一走 glazeMat：清漆釉面、
     彩绘只作颜色贴图、凹凸只用细颗粒图 */
  var shelfMat = glazeMat(shelfTex ? 0xffffff : g.fired, g.rough, { side: THREE.DoubleSide, map: shelfTex || null });
  /* 成品内壁同样不串色：Lathe 轮廓外壁之后的点是口沿内折 + 内壁 + 腔底中心。
     LatheGeometry 的索引是按角度扇区排的、不是按轮廓行排，没法直接按行分组，
     所以先按三角形所属的轮廓行把索引重排成「外壁在前、口沿内折+内壁+腔底在后」，
     再分两组：后一组用干净釉面材质（无彩绘贴图），口沿圆环也用它——
     摆上架 / 360° 查看时，陶里面保持干净的烧成釉色。
     顶点序号 = 角度段 × 点数 + 点位序号，所以点位序号 = 顶点序号 % 点数 */
  var shelfInnerMat = glazeMat(g.fired, g.rough, { side: THREE.DoubleSide });
  // Palette swatches and painted canvas colours are sRGB. Without decoding
  // the display pass washes out both the clay and its coloured decoration.
  if (shelfTex) shelfTex.encoding = THREE.sRGBEncoding;
  else shelfMat.color.convertSRGBToLinear();
  shelfInnerMat.color.convertSRGBToLinear();
  var shelfGeo = new THREE.LatheGeometry(pts, portrait ? 128 : 48);
  (function(){
    var srcIdx = shelfGeo.index.array, P = pts.length;
    // UV spans only the exterior, excluding the centre, lip and inner rings.
    var uv = shelfGeo.attributes.uv;
    for (var v = 0; v < uv.count; v++) uv.setY(v, pieceSurfaceV(v, P, rings));
    var outerTris = [], innerTris = [];
    for (var t = 0; t < srcIdx.length; t += 3){
      var jMin = Math.min(srcIdx[t] % P, srcIdx[t + 1] % P, srcIdx[t + 2] % P);
      var bucket = jMin >= rings ? innerTris : outerTris;
      bucket.push(srcIdx[t], srcIdx[t + 1], srcIdx[t + 2]);
    }
    shelfGeo.setIndex(outerTris.concat(innerTris));
    shelfGeo.addGroup(0, outerTris.length, 0);
    shelfGeo.addGroup(outerTris.length, innerTris.length, 1);
  })();
  var m = new THREE.Mesh(shelfGeo, [shelfMat, shelfInnerMat]);
  m.castShadow = false;
  var s = POT_SCALE * piece.heightFactor;
  m.scale.set(POT_SCALE, s, POT_SCALE);
  return m;
}
/* 架上作品的权威名单：收藏里的 + 还没点「收入收藏」就直接摆上架的那一只（currentPiece）。
   以前 layoutShelf 只数收藏里的：没收藏先摆架时，网格加进了 shelfGroup 却没人给它设位置，
   停在组原点 (0,0,0)——离架子十万八千里，悬在房间半空，就是用户看到的「摆上去的陶瓷悬空了」 */
function shelfPlacedPieces(){
  var placed = collection.filter(function(p){ return p.onShelf; });
  if (currentPiece && currentPiece.onShelf && placed.indexOf(currentPiece) < 0) placed.push(currentPiece);
  return placed;
}
function layoutShelf(){
  if (!shelfGroup) return;
  /* 槽位 y 就是板面上表面：板厚 0.13、板心在 1.28 / 2.72，面上沿正好 1.345 / 2.785，
     槽位取 1.35 / 2.79（差 0.005，肉眼不可见）；网格几何底面在本地 y=0，底座严丝合缝落在板上 */
  shelfPlacedPieces().forEach(function(p, idx){ var sl = shelfSlots[idx]; if (p.mesh && sl) p.mesh.position.set(sl.x, sl.y, -5.02); });
}
function drawPiecePreview(cv, piece){
  var ctx = cv.getContext("2d");
  var W = cv.width, Hh = cv.height;
  ctx.clearRect(0, 0, W, Hh);
  var col = hexCss((piece.finish || GLAZES[piece.glaze]).fired);
  var maxR = 0; for (var i = 0; i < SEG; i++) maxR = Math.max(maxR, piece.profile[i]);
  var sc = Math.min((W/2 - 14) / maxR, (Hh - 16) / (H * piece.heightFactor));
  var span = sc * maxR;
  var foot = piece.profile[0] * sc;
  ctx.fillStyle = "rgba(85,54,39,.16)";
  ctx.beginPath(); ctx.ellipse(W / 2, Hh - 8, foot + 10, 6, 0, 0, Math.PI*2); ctx.fill();
  ctx.beginPath();
  for (var a = 0; a < SEG; a++){
    var t = a/(SEG-1), x = W/2 + piece.profile[a] * sc, y = Hh - 8 - t * H * piece.heightFactor * sc;
    if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (var b = SEG-1; b >= 0; b--){
    var t2 = b/(SEG-1);
    ctx.lineTo(W/2 - piece.profile[b] * sc, Hh - 8 - t2 * H * piece.heightFactor * sc);
  }
  ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
  ctx.save();
  ctx.clip();
  if (piece.baseCoat){ ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = piece.baseCoat; ctx.fill(); ctx.restore(); }
  /* 预览里把装饰画成横向色带 / 点列，裁剪在器型轮廓内，能看出大概画了什么 */
  if (piece.decorLayers) piece.decorLayers.forEach(function(l){
    var zone = ZONE_Y[l.zone] || ZONE_Y.middle;
    var zy = Hh - 8 - (1 - zone[0] / 512) * H * piece.heightFactor * sc;
    ctx.strokeStyle = l.color; ctx.fillStyle = l.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(10, zy); ctx.lineTo(W - 10, zy); ctx.stroke();
    if (l.pattern === "dots"){ for (var dxi = 20; dxi < W - 10; dxi += 22){ ctx.beginPath(); ctx.arc(dxi, zy - 7, 3, 0, Math.PI * 2); ctx.fill(); } }
  });
  /* 自由笔触在预览里画成对应的小段线条（跨 UV 接缝时断笔重起，避免横穿画面的直线伪影） */
  if (piece.paintStrokes) piece.paintStrokes.forEach(function(s){
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = 2.5; ctx.lineCap = "round";
    if (s.type === "stamp"){
      ctx.beginPath(); ctx.arc(14 + (((s.u % 1) + 1) % 1) * (W - 28), Hh - 8 - s.v * H * piece.heightFactor * sc, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath();
      var prevPu = null;
      s.pts.forEach(function(p, idx){
        var pu = ((p.u % 1) + 1) % 1;
        var x = 14 + pu * (W - 28), y = Hh - 8 - p.v * H * piece.heightFactor * sc;
        if (idx === 0 || (prevPu !== null && Math.abs(pu - prevPu) > 0.45)) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        prevPu = pu;
      });
      ctx.stroke();
    }
  });
  var sheen = ctx.createLinearGradient(W/2 - span, 0, W/2 + span, 0);
  sheen.addColorStop(0, "rgba(44,25,12,.34)");
  sheen.addColorStop(.33, "rgba(255,248,225,.34)");
  sheen.addColorStop(.51, "rgba(255,248,225,.04)");
  sheen.addColorStop(.87, "rgba(44,25,12,.25)");
  sheen.addColorStop(1, "rgba(255,248,225,.13)");
  ctx.fillStyle = sheen; ctx.fillRect(0, 0, W, Hh);
  ctx.restore();
  var lip = piece.profile[SEG-1] * sc;
  ctx.fillStyle = col; ctx.strokeStyle = "rgba(255,249,226,.65)"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(W/2, Hh - 8 - H * piece.heightFactor * sc, lip, Math.min(6, lip * .18), 0, 0, Math.PI*2);
  ctx.fill(); ctx.fillStyle = "rgba(45,22,12,.31)"; ctx.fill(); ctx.stroke();
}
function renderCollection(){
  var grid = $("pieceGrid");
  grid.innerHTML = "";
  $("emptyNote").style.display = collection.length ? "none" : "block";
  $("shelfCount").textContent = collection.length;
  var placedCount = shelfPlacedPieces().length;
  collection.forEach(function(piece){
    var card = document.createElement("div");
    card.className = "piececard";
    var cv = document.createElement("canvas");
    cv.width = 300; cv.height = 150;
    card.appendChild(cv);
    var h = document.createElement("h4"); h.textContent = piece.name; card.appendChild(h);
    if (piece.dedication){ var ded = document.createElement("div"); ded.className = "piece-dedication"; ded.textContent = "「" + piece.dedication + "」"; card.appendChild(ded); }
    var dims = document.createElement("div"); dims.className = "dims";
    dims.textContent = "口径 " + piece.top + " · 最大腹径 " + piece.belly;
    card.appendChild(dims);
    var where = document.createElement("div"); where.className = "where";
    where.textContent = dateOfPiece(piece) + (piece.onShelf ? " · 已展示" : " · 已收藏");
    var mark = document.createElement("span");
    mark.dataset.pieceDelivered = String(piece.id);
    mark.hidden = !window.__shopTycoon?.getState()?.deliveredPieceIds?.includes(String(piece.id));
    mark.textContent = " · 已交付";
    where.appendChild(mark);
    card.appendChild(where);
    var btns = document.createElement("div"); btns.className = "pbtns";
    var viewB = document.createElement("button"); viewB.type = "button"; viewB.className = "btn small"; viewB.textContent = "赏陶";
    viewB.addEventListener("click", function(){ $("collectionSection").classList.remove("open"); enterView(piece); });
    var placeB = document.createElement("button"); placeB.type = "button"; placeB.className = "btn small";
    placeB.textContent = piece.onShelf ? "取下" : "上架";
    if (!piece.onShelf && placedCount >= SHELF_MAX) placeB.textContent = "替换";
    placeB.addEventListener("click", function(){ toggleShelf(piece); });
    btns.appendChild(viewB); btns.appendChild(placeB);
    card.appendChild(btns);
    var detailB = document.createElement("button");
    detailB.type = "button"; detailB.className = "btn small piece-detail-btn"; detailB.textContent = "取名与拍照";
    detailB.addEventListener("click", function(){ portraitOf(piece); });
    card.appendChild(detailB);
    grid.appendChild(card);
    drawPiecePreview(cv, piece);
  });
  layoutShelf();
}
function toggleShelf(piece, replaceId){
  if (!piece.onShelf){
    var shelf = shelfPlacedPieces();
    var slot = chooseShelfSlot(shelf, SHELF_MAX, replaceId);
    if (!slot.ok){
      showShelfChooser({ shelf, replace: function(id){ toggleShelf(piece, id); } });
      return;
    }
    retireShelfPiece(slot.replace);
    if (!piece.collected){ piece.collected = true; collection.push(piece); }
  }
  piece.onShelf = !piece.onShelf;
  if (threeOK && shelfGroup){
    if (piece.onShelf){
      if (!piece.mesh) piece.mesh = makeShelfMesh(piece);
      shelfGroup.add(piece.mesh);
    } else if (piece.mesh){
      shelfGroup.remove(piece.mesh);
      releasePieceMesh(piece.mesh);
      piece.mesh = null;
    }
  }
  if (currentPiece === piece) syncResultButtons();
  renderCollection();
  /* 从结算卡把刚出窑的这只摆上架：也走一遍展示过场，不直接停在结算卡上 */
  if (piece.onShelf && piece === currentPiece && $("resultCard").classList.contains("show")) startShowcase(piece);
}
function syncResultButtons(){
  if (!currentPiece) return;
  $("resultTitle").textContent = currentPiece.name;
  $("collectBtn").textContent = currentPiece.collected ? "✓ 已收入收藏" : "🗄 收入收藏";
  $("collectBtn").disabled = !!currentPiece.collected;
  $("placeBtn").textContent = currentPiece.onShelf ? "从展示架取下" : "摆上展示架";
}
/* ===== 上架展示过场 =====
   摆上架的那一刻进入：退出探索，镜头由 tick 接管、转到展示架前对着这只新作缓缓左右环绕，
   底部展示卡报名字 / 釉色 / 尺寸。过场期间转盘上的陶保持隐藏（陶已经在架子上了），
   所以画面里同一只陶只出现一次；点「360°」进查看时架上那只也会先藏起来（见 enterView） */
var showcase = { active: false, t: 0, piece: null, slotIdx: 0 };
function startShowcase(piece){
  if (!piece) return;
  exitExplore();
  $("resultCard").classList.remove("show");
  var placed = shelfPlacedPieces();
  showcase.active = true; showcase.t = 0; showcase.piece = piece;
  showcase.slotIdx = Math.max(0, placed.indexOf(piece));
  if (piece.mesh) piece.mesh.visible = true;
  $("showcaseName").textContent = piece.name;
  $("showcaseText").textContent = piece.finish.name + piece.kind + " · 口径 " + piece.top + " · 展示架第 " + (showcase.slotIdx + 1) + " 格";
  $("showcaseCard").classList.add("show");
  window.dispatchEvent(new CustomEvent("pottery:sound", { detail: "chime" }));
}
function endShowcase(toResult){
  if (!showcase.active) return;
  showcase.active = false; showcase.piece = null;
  $("showcaseCard").classList.remove("show");
  if (toResult){ syncResultButtons(); $("resultCard").classList.add("show"); }
}
$("showcaseDoneBtn").addEventListener("click", function(){ endShowcase(true); });
$("showcaseViewBtn").addEventListener("click", function(){
  var p = showcase.piece; endShowcase(false); if (p) enterView(p);
});
$("showcaseAgainBtn").addEventListener("click", function(){ endShowcase(false); resetClay(); });
function enterView(piece){
  if (state.viewing || state.firing >= 0) return;
  if (showcase.active) endShowcase(false);
  /* 重复显示的根源：查看是把作品的轮廓/贴图搬到转盘的陶身上展示，
     架上那只网格还站着，就会同屏出现两只一模一样的（用户报的「台子上和展示栏上都有一个」）。
     进查看先把架上那只藏起来——同一只陶同一时间只出现一份；退出查看时原样放回 */
  if (piece.mesh) piece.mesh.visible = false;
  preView = {
    profile: state.profile.slice(), heightFactor: state.heightFactor, openDepth: state.openDepth,
    glaze: state.glaze, phase: state.phase, decorLayers: state.decorLayers, paintStrokes: state.paintStrokes,
    baseCoat: baseCoatHex
  };
  state.viewing = true; viewingPiece = piece;
  state.anim = { from: state.profile.slice(), to: piece.profile.slice(), t: 0 };
  state.heightFactor = piece.heightFactor; state.openDepth = piece.openDepth;
  state.decorLayers = (piece.decorLayers || []).slice();
  baseCoatHex = piece.baseCoat || null;
  state.paintStrokes = (piece.paintStrokes || []).map(function(s){
    return s.type === "stamp" ? { type:"stamp", pattern:s.pattern, color:s.color, size:s.size, u:s.u, v:s.v }
                              : { type:"brush", color:s.color, size:s.size, style:s.style || "solid", pts:s.pts.slice() };
  });
  setPotColors(piece.finish.fired, piece.finish.rough);
  if (potGroup) potGroup.visible = true;   // 查看就是把作品放到转盘上看：抱陶期间隐藏的陶体临时亮出来当展示台
  var cfv = $("confirmShapeBtn"); if (cfv) cfv.classList.remove("show");   // 查看期间右下角确认/画板都让位
  var fbv = $("brushFab"); if (fbv) fbv.classList.remove("show");
  $("resultCard").classList.remove("show");
  $("viewName").textContent = piece.name;
  $("viewBanner").classList.add("show");
  stageEl.scrollIntoView({ behavior: "smooth", block: "center" });
}
function exitView(){
  if (!state.viewing) return;
  /* 架上那只放回去（进查看时藏起来的，见 enterView）：还摆在架上的才恢复显示 */
  if (viewingPiece && viewingPiece.mesh && viewingPiece.onShelf) viewingPiece.mesh.visible = true;
  state.viewing = false; viewingPiece = null;
  $("viewBanner").classList.remove("show");
  if (preView){
    state.anim = { from: state.profile.slice(), to: preView.profile.slice(), t: 0 };
    state.heightFactor = preView.heightFactor; state.openDepth = preView.openDepth;
    state.decorLayers = preView.decorLayers || [];
    state.paintStrokes = preView.paintStrokes || [];
    baseCoatHex = preView.baseCoat || null;
    if (preView.phase === "fired" && currentPiece) setPotColors(currentPiece.finish.fired, currentPiece.finish.rough);
    else setPotColors(CLAY, 0.52);   /* 未烧时釉色只是贴图里的底色层（baseCoatHex 已在上面还原），坯体本身仍是陶土色 */
    preView = null;
  }
  /* 退出查看后恢复抱陶期间的隐藏：陶已经端走 / 摆上架了，转盘上不能再冒出一只 */
  if (potGroup) potGroup.visible = !carryState;
  if (state.phase === "fired") $("resultCard").classList.add("show");
  syncShapeGateUI();   // 查看结束：按当前阶段把确认按钮 / 画板恢复成应有的显隐
}
$("exitViewBtn").addEventListener("click", exitView);
$("shelfBtn").addEventListener("click", function(){
  /* 全屏布局下收藏架是左侧滑出面板，不再是页面下方的一段 */
  $("collectionSection").classList.add("open");
});
$("collectionClose").addEventListener("click", function(){
  $("collectionSection").classList.remove("open");
});
$("menuCloseBtn").addEventListener("click", function(){
  $("menuCard").classList.remove("show");
});
/* ===== 今日菜单可编辑：改菜单卡 → 保存 → 墙上黑板（chalkFace 的贴图画布）同步重绘 =====
   数据只存本次会话内存（静态页无后端）；黑板贴图是 CanvasTexture，
   直接在它的画布上按同样的粉笔样式重画即可，不用动 3D 模型 */
var menuData = {
  title: "今日小陶",
  items: [
    ["拉坯体验（定中心到成型）", "慢慢做"],
    ["釉下彩装饰（画笔 / 印章）", "18 款釉色"],
    ["抱去窑炉烧制", "1280°C"],
    ["今日可做：茶杯 · 小碗 · 花瓶", "照模板捏"],
    ["新作上架", "展示架 6 位"]
  ],
  note: "拉坯 · 上釉 · 烧制，慢慢做。新作上架，欢迎看看架子上的成品。"
};
function renderMenuCard(){
  $("menuTitle").textContent = menuData.title;
  $("menuNote").textContent = menuData.note;
  var ul = $("menuList"); ul.innerHTML = "";
  menuData.items.forEach(function(it){
    var li = document.createElement("li");
    var a = document.createElement("span"); a.textContent = it[0];
    var b = document.createElement("span"); b.textContent = it[1] || "";
    li.appendChild(a); li.appendChild(b); ul.appendChild(li);
  });
}
function redrawChalkBoard(){
  if (typeof chalkFace === "undefined" || !chalkFace || !chalkFace.material || !chalkFace.material.map) return;
  var cv = chalkFace.material.map.image; if (!cv || !cv.getContext) return;
  var c = cv.getContext("2d"), W = cv.width, Hh = cv.height;
  c.fillStyle = "#33523f"; c.fillRect(0, 0, W, Hh);
  c.strokeStyle = "rgba(255,255,255,0.45)"; c.lineWidth = 4; c.strokeRect(22, 22, W - 44, Hh - 44);
  c.fillStyle = "rgba(255,252,240,0.95)"; c.textAlign = "center";
  c.font = "900 64px 'Noto Sans SC', sans-serif";
  c.fillText(menuData.title, W / 2, 108);
  c.font = "700 34px 'Noto Sans SC', sans-serif";
  menuData.items.slice(0, 3).forEach(function(it, i){
    c.fillText(it[0], W / 2, 185 + i * 58);
  });
  c.font = "700 28px 'Noto Sans SC', sans-serif";
  c.fillStyle = "rgba(255,217,168,0.95)";
  c.fillText("新作上架，欢迎看看", W / 2, Hh - 42);
  chalkFace.material.map.needsUpdate = true;
}
renderMenuCard();
$("menuEditBtn").addEventListener("click", function(){
  $("menuTitleInput").value = menuData.title;
  $("menuNoteInput").value = menuData.note;
  $("menuItemsInput").value = menuData.items.map(function(it){ return it[1] ? it[0] + " | " + it[1] : it[0]; }).join("\n");
  $("menuEditBox").style.display = "block";
  $("menuBtnRow").style.display = "none";
});
$("menuCancelBtn").addEventListener("click", function(){
  $("menuEditBox").style.display = "none";
  $("menuBtnRow").style.display = "flex";
});
$("menuSaveBtn").addEventListener("click", function(){
  var title = $("menuTitleInput").value.trim();
  if (title) menuData.title = title;
  menuData.note = $("menuNoteInput").value.trim();
  var items = [];
  $("menuItemsInput").value.split("\n").forEach(function(line){
    var s = line.trim(); if (!s) return;
    var parts = s.split("|");
    items.push([parts[0].trim(), (parts[1] || "").trim()]);
  });
  if (items.length) menuData.items = items.slice(0, 8);
  renderMenuCard();
  redrawChalkBoard();
  $("menuEditBox").style.display = "none";
  $("menuBtnRow").style.display = "flex";
  showStagePop("菜单改好了", "菜单卡和墙上的小黑板已经同步换成新内容。");
});
$("viewResetBtn").addEventListener("click", function(){ orbit.azT = 0; orbit.elT = 31; orbit.distT = 3.4; });
/* 全屏：点按钮进入，ESC 由浏览器原生退出（fullscreenchange 里同步按钮文字） */
$("fsBtn").addEventListener("click", function(){
  if (document.fullscreenElement){
    if (document.exitFullscreen) document.exitFullscreen();
  } else if (document.documentElement.requestFullscreen){
    var p = document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(function(){});
  }
});
document.addEventListener("fullscreenchange", function(){
  $("fsBtn").textContent = document.fullscreenElement ? "⛶ 退出全屏" : "⛶ 全屏";
});
$("collectBtn").addEventListener("click", function(){
  if (!currentPiece || currentPiece.collected) return;
  currentPiece.collected = true;
  collection.push(currentPiece);
  syncResultButtons();
  renderCollection();
});
$("placeBtn").addEventListener("click", function(){ if (currentPiece) toggleShelf(currentPiece); });
$("viewBtn").addEventListener("click", function(){ if (currentPiece) enterView(currentPiece); });
var portraitButton = document.createElement("button");
portraitButton.id = "piecePortraitBtn"; portraitButton.className = "btn"; portraitButton.type = "button";
portraitButton.textContent = "取名与拍照";
portraitButton.onclick = function(){ portraitOf(currentPiece); };
$("viewBtn").textContent = "360° 查看";
$("viewBtn").after(portraitButton);

function guideToPickup(){
  showStagePopAction("可以开窑了", "到窑边按 <b>E</b> 或点取陶，看看烧成的釉色。", "走到窑炉前", function(){
    if (carryState !== "toPickup") return;
    var near = KILN_STATION.approach;
    walkPlayerTo(near.x, near.z, Math.atan2(KILN_IN.x - near.x, KILN_IN.z - near.z));
  });
}
function finishFiring(){
  var g = GLAZES[state.glaze];
  /* 釉色就是底色：烧成后坯体本身变成烧成色，贴图不再叠装饰阶段那层湿色，
     不然颜色发闷、笔触也显脏。笔触仍画在最上层，透过釉面留下来 */
  baseCoatHex = null;
  if (mat){ setPotColors(g.fired, g.rough); mat.emissive.setHex(0x000000); if (innerWallMat) innerWallMat.emissive.setHex(0x000000); }
  $("kiln").classList.remove("on");
  state.phase = "fired"; updateStepsUI();
  var kind = KIND_NAME[classify()];
  var sim = similarity();
  currentPiece = readArtwork({
    id: Date.now(), name: g.name + kind, glaze: state.glaze, kind: kind,
    profile: state.profile.slice(), heightFactor: state.heightFactor, openDepth: state.openDepth,
    stability: Math.round(clamp(state.stability, 0, 100)),   // 塑形当时的稳定性快照：交付评分「完整」读这只碗自己的数据，不读交付那一刻的全局状态
    top: $("statTop").textContent, belly: $("statBelly").textContent,
    baseCoat: baseCoatHex,
    decorLayers: state.decorLayers.map(function(l){ return { pattern:l.pattern, color:l.color, zone:l.zone, finish:l.finish }; }),
    paintStrokes: state.paintStrokes.map(function(s){
      return s.type === "stamp" ? { type:"stamp", pattern:s.pattern, color:s.color, size:s.size, u:s.u, v:s.v }
                                : { type:"brush", color:s.color, size:s.size, style:s.style || "solid", pts:s.pts.slice() };
    }),
    onShelf: false, collected: false
  }, GLAZES);
  if (typeof metaOnFired === "function") metaOnFired(currentPiece);   // 成就：「初窑」/「意外的惊喜」（窑变釉）
  firedListeners.forEach(function(fn){ try { fn(currentPiece); } catch (_e) {} });
  var txt = dateOfPiece(currentPiece) + " · " + g.name + kind + " · 口径 " + currentPiece.top;
  if (sim !== null){
    txt += " 和目标「" + KIND_NAME[state.target] + "」的相似度是 <b>" + sim + "%</b>，" +
           (sim >= 90 ? "手很稳，几乎照着样子出来了。" : sim >= 75 ? "大形对了，细节还能再修修。" : "歪有歪的味道——这一只更像自由创作。");
  }
  var paintTotal = currentPiece.decorLayers.length + currentPiece.paintStrokes.length;
  if (paintTotal) txt += " · " + paintTotal + " 笔釉下彩";
  $("resultTitle").textContent = "出窑 · " + g.name + kind;
  $("resultText").textContent = txt.replace(/<\/?b>/g, "");
  if (firingManual){
    /* 手动流程：出窑不直接弹结算卡——陶还在窑里等你去取。
       取出 → 抱到展示架摆好（manualShelfAction）之后才亮结算卡 */
    firingManual = false;
    carryState = "toPickup";
    $("fireChip").style.display = "none";
    if (typeof kilnGlowMat !== "undefined" && kilnGlowMat) kilnGlowMat.opacity = 0;
    carryUpdated();
    potterySound("chime");
    guideToPickup();
    syncResultButtons();
    return;
  }
  $("resultCard").classList.add("show");
  syncResultButtons();
}

/* ================= 参数与模式 ================= */
$("speedRange").addEventListener("input", function(e){ setWheelSpeed(+e.target.value); });
$("spacingRange").addEventListener("input", function(e){
  if (state.mode !== "mouse") return;
  vSpacing = +e.target.value / 100;
  $("spacingRangeOut").textContent = (vSpacing*2*CM).toFixed(1) + " cm";
});
$("wheelBtn").addEventListener("click", function(){
  state.wheelOn = !state.wheelOn;
  $("wheelBtn").textContent = state.wheelOn ? "⏸ 暂停转盘" : "▶ 继续转动";
});
if (!soundOn) {
  $("soundBtn").setAttribute("aria-pressed","false");
  $("soundBtn").classList.add("off");
  $("soundBtn").textContent="🔇 声音：关";
  $("soundBtn").title="打开声音";
}
$("soundBtn").addEventListener("click", function(){
  soundOn = !soundOn;
  try { localStorage.setItem("ceramics.solo.sound", soundOn ? "on" : "off"); } catch {}
  $("soundBtn").textContent = soundOn ? "🔊 声音：开" : "🔇 声音：关";
  $("soundBtn").title = soundOn ? "音乐 · 声音：开（点此关闭）" : "音乐 · 声音：关（点此开启）";
  $("soundBtn").classList.toggle("off", !soundOn);
  $("soundBtn").setAttribute("aria-pressed", soundOn ? "true" : "false");
  if (!soundOn){
    if (bgmTimer){ clearInterval(bgmTimer); bgmTimer = null; }
    bgmStarted = false;
    if (bgmGain) bgmGain.gain.value = 0;
    if (sfxGain) sfxGain.gain.value = 0;
  } else {
    if (bgmGain) bgmGain.gain.value = 0.34;
    if (sfxGain) sfxGain.gain.value = 0.7;
    startBgm();
    /* 点开开关立刻能听见：补一声试听拨弦，不用等下一小节才确认音乐在放 */
    if (ensureAudio() && audioCtx){
      var tt = audioCtx.currentTime + 0.03;
      bgmPluck(523.25, tt, 0.3, 1.4); bgmPluck(659.25, tt + 0.16, 0.22, 1.4); bgmPluck(783.99, tt + 0.32, 0.18, 1.6);
    }
  }
});
document.querySelectorAll("#toolSeg [data-tool]").forEach(function(btn){
  btn.addEventListener("click", function(){
    document.querySelectorAll("#toolSeg [data-tool]").forEach(function(b){ b.classList.remove("on"); });
    btn.classList.add("on");
    var v = btn.getAttribute("data-tool");
    state.toolOverride = v === "auto" ? null : v;
    $("toolNow").textContent = state.toolOverride ? TOOLS[state.toolOverride].name + "（手动）" : "自动（按工序）";
  });
});
function setToolOverride(v){
  state.toolOverride = v;
  document.querySelectorAll("#toolSeg [data-tool]").forEach(function(b){
    b.classList.toggle("on", b.getAttribute("data-tool") === (v || "auto"));
  });
  $("toolNow").textContent = v ? TOOLS[v].name + "（手动）" : "自动（按工序）";
}
$("modeMouse").addEventListener("click", function(){ setMode("mouse"); });
$("modeHand").addEventListener("click", function(){ setMode("hand"); });
function setMode(m){
  state.mode = m;
  if (m === "mouse"){ state.handGesture = "operate"; gestureVotes.operate = 0; gestureVotes.stopped = 0; }
  updateGestureChip();
  $("modeMouse").classList.toggle("on", m === "mouse");
  $("modeHand").classList.toggle("on", m === "hand");
  $("modeMouse").setAttribute("aria-pressed", String(m === "mouse"));
  $("modeHand").setAttribute("aria-pressed", String(m === "hand"));
  $("handMeters").style.display = m === "hand" ? "flex" : "none";
  updateCamViewUI();
  if (m === "mouse"){
    /* 摄像头模式开流与鼠标模式清理（同步收起 #camGuideCard） */
    if (typeof syncCamGuideCard === "function") syncCamGuideCard();
    /* 切回虚拟双手就把摄像头关掉，识别和画面一起停，不留后台开着的摄像头 */
    if (camState !== "idle") stopCamera();
    statusChip.classList.remove("live", "is-cam-active");
    statusText.textContent = "虚拟双手 · 移动光标把双手贴上坯体";
    warnChip.classList.remove("show");
    feedVirtual();
  } else {
    raw.present = false; raw.both = false; raw.engaged = false; raw.fist = false; raw.openPose = false; raw.toolL = ""; raw.toolR = "";
    statusChip.classList.add("is-cam-active");
    /* 点「摄像头双手」就直接开摄像头：不再有单独的「摄像头开启」按钮，
       点击本身就是开启动作，浏览器会立刻弹权限确认；切回「虚拟双手」自动关闭 */
    if (camState === "idle" || camState === "error") startCamera();
    statusText.textContent = camState === "running"
      ? "摄像头双手 · 已连接，等双手入画"
      : "摄像头双手 · 正在打开摄像头，请在浏览器弹窗里允许权限";
  }
  onStageChange();
}

/* ================= 虚拟双手适配器（鼠标 / 触屏 / 键盘） =================
   光标 = 双手中点；滚轮 / 双指距离 / 滑杆 = 两手间距；单只指针的绝对位置不单独生效——
   它只定义“双手中点”，与摄像头模式共用同一套三量输入。 */
var vSpacing = 1.25;                 // 虚拟间距（半径单位）
var vBand = 0.45, vHover = false, vDown = false;
var pointers = new Map();            // 多点触控：两指距离 = 间距
function stagePoint(e){
  var rect = stageEl.getBoundingClientRect();
  return { x:(e.clientX - rect.left)/rect.width, y:(e.clientY - rect.top)/rect.height, rect:rect };
}
function bandFromY(sy){ return clamp((0.86 - sy) / 0.72, 0.02, 0.99); }
function feedVirtual(){
  if (state.mode !== "mouse") return;
  var both = vHover || vDown || pointers.size > 0;
  raw.present = both; raw.both = both;
  raw.engaged = vDown || pointers.size >= 2;
  raw.spacing = vSpacing;
  raw.bandT = vBand;
  raw.mid = 1 - vBand;
  raw.handDiff = 0;
  raw.curlAvg = avgCurlOf(TOOLS[effTool()]);
  raw.lastUpdate = performance.now();
}
function avgCurlOf(tool){ return (tool.curl[0]+tool.curl[1]+tool.curl[2]+tool.curl[3])/4; }
/* 视角拖拽：按下点在坯体上 = 塑形（仅虚拟模式）；在坯体以外、右键拖动、
   查看模式下、或摄像头模式下用鼠标拖动 = 旋转视角，两套互不抢。 */
var orbitDrag = null;
/* ===== 釉下彩画笔：射线取陶面 UV，笔尖点住不动时转盘转动会让 UV 自己绕一圈 ===== */
var paintRay = threeOK ? new THREE.Raycaster() : null;
var paintNDC = null, paintHeld = false, paintPointerId = null, lastPaintPt = null;
var erasePointerId = null;
/* 摄像头手控绘画：第一只手的食指尖（画面坐标）+ 捏指状态，由 onHandResults 每帧写入，tick 里消费 */
var paintHand = { present: false, x: 0, y: 0, pinch: false };
var ghostSmNdc = null;   // 虚影用的平滑后手位（NDC），手离开画面时清空
/* 装饰阶段的掌心橡皮擦：手心朝上 / 朝镜头的那只手，掌心中心就是橡皮位置。
   palmEraseOn 带滞回（进 0.55 / 出 0.38），掌心读数在门槛附近抖动不会让橡皮闪烁 */
var eraseHand = { present: false, x: 0, y: 0 };
var palmEraseOn = false;
var handEraseCommitted = false;   // 捏指橡皮（手势模式）的一次擦除手势只存一次历史快照
var handPainting = false;
var paintProxy = null;   // 绘画兜底代理：与坯体同轴的圆柱，网格射线万一落空时用它取 UV
/* 射线打陶：先打真实网格；没命中（双面材质/包围球/自交都可能让它偶发落空）时，
   改打一只紧贴坯体的隐形圆柱兜底。圆柱 UV 同样是 u 绕圈、v 沿高。
   落笔取 UV 和虚影取落点共用这一条链——以前虚影只打网格、手一抖射线擦过边缘就落空，
   虚影逐帧闪没，看着像「手势画画没有虚影」；落笔有兜底、虚影也要有 */
/* 命中点是不是内壁 / 腔底 / 口沿内侧：装饰只能落在外壁上，这些面一律不落笔。
   判定以几何为准（不依赖射线返回的材质索引）：把命中点换回坯体本地坐标，
   同高度外半径由 profileAt 给出，内壁半径 = 外半径 − 壁厚 0.15；
   命中半径小于两者中线就是内侧。口沿过渡圈（本地 y≈H、半径在壁厚带内偏内的一半）
   和腔底扇（半径远小于同高外半径）都会被这条规则自然判进来 */
function isInnerWallHit(hit){
  if (!hit || !hit.point) return false;
  if (hit.face && typeof hit.face.materialIndex === "number" && hit.face.materialIndex === 1) return true;
  if (!potGroup) return false;
  var lp = null;
  try { lp = potGroup.worldToLocal(hit.point.clone()); } catch (err) { lp = null; }
  if (!lp) return false;
  var t = clamp(lp.y / H, 0, 1);
  var outerR = profileAt(t);
  var rr = Math.hypot(lp.x, lp.z);
  if (rr < outerR - 0.075) return true;
  if (lp.y >= H - 0.02 && rr < outerR - 0.02) return true;   // 口沿顶圈偏内的一侧
  return false;
}
function raycastPotHit(ndc){
  if (!paintRay || !potMesh || !ndc) return null;
  paintRay.setFromCamera(ndc, camera);
  var hits = paintRay.intersectObject(potMesh);
  if (hits.length){
    /* 第一命中是内壁 / 口沿内侧 / 腔底：直接判「挡住」，不落笔、也不穿过去
       打后面的兜底圆柱或外壁——否则透过开口画内壁时，颜色会隔空落到外壁上，
       或者以内壁的 UV（和外壁同值）把笔触写进外壁贴图，就是这次串色的来源之一 */
    if (isInnerWallHit(hits[0])) return { blocked: true, point: hits[0].point, uv: hits[0].uv || null };
    if (hits[0].uv) return { point: hits[0].point, uv: hits[0].uv };
  }
  if (!paintProxy && threeOK){
    paintProxy = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 48, 1, true),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    paintProxy.renderOrder = -1;
    potGroup.add(paintProxy);
  }
  if (paintProxy){
    var maxR = 0.3;
    for (var i = 0; i < SEG; i++) maxR = Math.max(maxR, state.profile[i]);
    /* 圆柱是 potGroup 的子物体，组上已有 scale.y = heightFactor，本地尺寸按 H 写就对，
       不要再乘一次 heightFactor（会把兜底圆柱拉得比陶还高一截） */
    paintProxy.scale.set(maxR + 0.03, H, maxR + 0.03);
    paintProxy.position.set(0, H / 2, 0);
    paintProxy.updateMatrixWorld(true);
    var ph = paintRay.intersectObject(paintProxy);
    if (ph.length && ph[0].uv) return { point: ph[0].point, uv: ph[0].uv };
  }
  return null;
}
function raycastPotUV(ndc){
  var h = raycastPotHit(ndc);
  if (!h || h.blocked || !h.uv) return null;   // 内壁 / 口沿内侧 / 腔底：不落笔、不盖章、不擦除
  return { u: h.uv.x, v: h.uv.y };
}
function ndcFromEvent(e){
  var p = stagePoint(e);
  return new THREE.Vector2(p.x * 2 - 1, -(p.y * 2 - 1));
}
/* 绘画虚影：把射线命中的陶面点变成一个贴面半透明圈，落笔前预览落点与大小。
   鼠标悬停、手指（摄像头）都走这里；没命中陶面或不在装饰阶段就藏起来。
   手势模式下手位逐帧抖动，射线偶尔一两帧擦空：连续落空 5 帧内先留住上一帧的位置，
   不一帧空就闪没——否则虚影在手势下基本等于不存在（这就是这次「没有虚影」的修法之一） */

var ghostMiss = 0;
function updatePaintGhost(ndc){
  if (!paintGhost || !paintRay || !potMesh) return;
  if (state.phase !== "decorate" || state.drawerOpen){ paintGhost.visible = false; ghostMiss = 0; return; }
  var hit = raycastPotHit(ndc);
  if (!hit){ if (++ghostMiss > 5) paintGhost.visible = false; return; }
  /* 笔尖移到口沿内侧 / 内壁 / 腔底：这些地方不落笔，虚影立刻收起，
     不给用户「这里能画」的错觉，也不留上一帧外壁位置的残影 */
  if (hit.blocked){ paintGhost.visible = false; ghostMiss = 0; return; }
  ghostMiss = 0;
  var profR = Math.max(0.3, profileAt(hit.uv.y));
  /* 掌心橡皮擦激活时虚影按橡皮算（大小 = 橡皮大小、红色），和落下去擦的范围一致 */
  var gMode = palmEraseOn ? "erase" : brushSel.mode;
  var worldR;
  if (gMode === "erase") worldR = (brushSel.eraserSize || 30) * 2 * Math.PI * profR / 1024;
  else if (gMode === "stamp") worldR = (brushSel.stampSize || 18) * 2.6 * 2 * Math.PI * profR / 1024;
  else if (brushSel.style === "heart" || brushSel.style === "sparkle") worldR = brushSel.size * 2.4 * Math.PI * profR / 1024;
  else if (brushSel.style === "splash") worldR = brushSel.size * 2.9 * Math.PI * profR / 1024;
  else worldR = brushSel.size * Math.PI * profR / 1024;
  /* profR 是坯体本地半径，先乘 POT_SCALE 换成世界半径再夹：
     下限保证虚影在真实大小的陶身上仍一眼能找到（陶腹径才约 0.7 单位） */
  worldR = clamp(worldR * POT_SCALE, 0.02, 0.26);
  var p = hit.point;
  var nx = p.x, nz = p.z - POT_Z;
  var nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  paintGhost.position.set(p.x + nx * 0.025, p.y, p.z + nz * 0.025);
  paintGhost.lookAt(p.x + nx, p.y, p.z + nz);
  paintGhost.scale.setScalar(worldR);
  var col = gMode === "erase" ? "#e0483c" : decorSel.color;
  paintGhost.children.forEach(function(ch){ if (ch.material) ch.material.color.set(col); });
  paintGhost.visible = true;
}
function hidePaintGhost(){ if (paintGhost) paintGhost.visible = false; }
function beginPaint(e){
  if (state.phase !== "decorate" || state.drawerOpen) return false;
  paintNDC = ndcFromEvent(e);
  var uv = raycastPotUV(paintNDC);
  if (!uv) return false;
  if (brushSel.mode === "erase"){
    commitDecorHistory();   /* 一次按住拖擦算一步：按下时存快照，拖动中的连续擦除不再重复存 */
    eraseAt(uv);
    paintHeld = false; paintPointerId = e.pointerId; erasePointerId = e.pointerId;
    return true;
  }
  if (brushSel.mode === "stamp"){
    commitDecorHistory();
    state.paintStrokes.push({ type:"stamp", pattern: decorSel.pattern, color: decorSel.color, size: brushSel.stampSize || 18, u: uv.u, v: uv.v });
    refreshPotTexture();
    paintHeld = false; paintPointerId = e.pointerId;
    return true;
  }
  commitDecorHistory();
  currentStroke = { type:"brush", color: decorSel.color, size: brushSel.size, style: brushSel.style, pts: [{ u: uv.u, v: uv.v }] };
  state.paintStrokes.push(currentStroke);
  refreshPotTexture();
  paintHeld = true; paintPointerId = e.pointerId; lastPaintPt = { u: uv.u, v: uv.v, rawU: uv.u };
  return true;
}
function paintFrame(){
  if (!paintHeld || !currentStroke || !paintNDC) return;
  var uv = raycastPotUV(paintNDC);
  if (!uv) return;
  /* 跨缝 unwrap（和几何层的接缝重复顶点配套，堵住「画到分界处自动画一圈」）：
     射线返回的 u 永远在 [0,1]，笔跨过接缝时它从 0.99 跳到 0.01。以前存原始值，
     重绘时相邻两点一连就是横跨整张贴图的线。现在按「最短弧」把跳变展开成连续坐标
     （0.99 → 1.01），存进笔触的是展开值；绘制时三份偏移拷贝（-W/0/W）会把跨缝那一小段
     正确画在贴图另一侧边缘，线在缝上连续、又不会横穿整张贴图。
     转盘转动画环线同理：u 一圈圈展开累积（1.0、2.0……），环线是笔尖真按住不动画出来的 */
  var rawPrev = (lastPaintPt.rawU != null) ? lastPaintPt.rawU : lastPaintPt.u;
  var duW = uv.u - rawPrev;
  if (duW > 0.5) duW -= 1; else if (duW < -0.5) duW += 1;
  var dv = Math.abs(uv.v - lastPaintPt.v);
  if (duW * duW + dv * dv < 0.000012) return;
  var pt = { u: lastPaintPt.u + duW, v: uv.v };
  currentStroke.pts.push(pt);
  if (!lastPaintPt) potterySound("brush");
  drawDabIncremental(pt, lastPaintPt);
  lastPaintPt = { u: pt.u, v: pt.v, rawU: uv.u };
}
function endPaint(){
  paintHeld = false; paintPointerId = null; currentStroke = null; lastPaintPt = null;
}
/* 摄像头手控绘画（装饰阶段）：一只手的食指尖当笔尖——指尖在画面里的位置映射到舞台，
   对陶面做同一套射线取 UV；拇指捏住食指 = 落笔，松开 = 抬笔；张掌停手时强制抬笔。
   笔尖停住不动时转盘在转，paintNDC 每帧按手的位置更新、paintFrame 逐帧补点，线自己绕陶一圈，
   和鼠标绘画是同一条链，只是输入换成了手 */
/* 掌心橡皮擦的界面反馈：只在开 / 关切换的那一刻改提示文字和状态条，不逐帧刷 */
function setPalmEraseUI(on){
  if (palmEraseOn === on) return;
  palmEraseOn = on;
  /* 掌心擦除开始的那一刻存一次快照：这一段掌心擦掉的东西，撤销能整段回来 */
  if (on && state.phase === "decorate") commitDecorHistory();
  updateGestureChip();
}
function handPaintStep(){
  /* 掌心橡皮擦优先于捏指画笔：装饰阶段手心朝上 / 朝镜头 = 橡皮擦，
     掌心中心对着哪里就擦哪里（同一套射线取 UV + eraseAt，大小用橡皮大小设置）。
     这一条只在装饰阶段生效——塑形阶段的掌心停手语义完全不变；
     也正因为装饰阶段掌心改作橡皮擦，这里不再用 handGesture=stopped 做总闸 */
  if (state.phase === "decorate" && state.mode === "hand" && !state.drawerOpen && eraseHand.present){
    if (handPainting){ endPaint(); handPainting = false; }
    setPalmEraseUI(true);
    paintNDC = new THREE.Vector2((1 - eraseHand.x) * 2 - 1, -(eraseHand.y * 2 - 1));
    var uvP = raycastPotUV(paintNDC);
    if (uvP) eraseAt(uvP);
    return;
  }
  if (palmEraseOn) setPalmEraseUI(false);
  var want = state.phase === "decorate" && state.mode === "hand" && !state.drawerOpen
    && paintHand.present && paintHand.pinch;
  if (!want){
    if (handPainting){ endPaint(); handPainting = false; }
    handEraseCommitted = false;
    return;
  }
  /* 画面是镜像显示的：x 取反后才是用户看到的手的位置 */
  paintNDC = new THREE.Vector2((1 - paintHand.x) * 2 - 1, -(paintHand.y * 2 - 1));
  if (brushSel.mode === "stamp"){
    var uvS = raycastPotUV(paintNDC);
    if (uvS){
      var lastS = state.paintStrokes[state.paintStrokes.length - 1];
      var sSz = brushSel.stampSize || 18;
      var duMin = Math.max(0.032, sSz * 0.0024), dvMin = Math.max(0.048, sSz * 0.0036);
      if (!lastS || lastS.type !== "stamp" || Math.abs(lastS.u - uvS.u) > duMin || Math.abs(lastS.v - uvS.v) > dvMin){
        commitDecorHistory();
        state.paintStrokes.push({ type:"stamp", pattern: decorSel.pattern, color: decorSel.color, size: sSz, u: uvS.u, v: uvS.v });
        refreshPotTexture();
      }
    }
    return;
  }
  if (brushSel.mode === "erase"){
    var uvE = raycastPotUV(paintNDC);
    if (uvE){
      if (!handEraseCommitted){ commitDecorHistory(); handEraseCommitted = true; }
      eraseAt(uvE);
    }
    return;
  }
  if (!handPainting){
    var uv0 = raycastPotUV(paintNDC);
    if (!uv0) return;
    commitDecorHistory();
    currentStroke = { type:"brush", color: decorSel.color, size: brushSel.size, style: brushSel.style, pts: [{ u: uv0.u, v: uv0.v }] };
    state.paintStrokes.push(currentStroke);
    refreshPotTexture();
    paintHeld = true; handPainting = true; lastPaintPt = { u: uv0.u, v: uv0.v, rawU: uv0.u };
  }
}
function hitPot(e){
  if (!paintRay || !potMesh) return false;
  paintRay.setFromCamera(ndcFromEvent(e), camera);
  var targets = [potMesh];
  if (rimDisc) targets.push(rimDisc);
  if (innerWall) targets.push(innerWall);
  return paintRay.intersectObjects(targets, false).length > 0;
}
function isOrbitStart(e, p){
  if (state.viewing) return true;
  if (e.button === 2) return true;
  if (state.mode !== "mouse") return true;
  /* 按在陶身上 = 塑形，按在陶以外 = 转视角。以前用写死的矩形区域判定：
     陶拉高或视角转过之后矩形和陶对不上，按在陶上会被误判成转视角，塑形这条链就断了。
     现在用射线打真实坯体，点中陶身（或口沿、内壁）就是塑形 */
  if (hitPot(e)) return false;
  var onPot = p.x > 0.38 && p.x < 0.62 && p.y > 0.18 && p.y < 0.84;
  return !onPot;
}
if (threeOK){
  var cvs = renderer.domElement;
  cvs.addEventListener("contextmenu", function(e){ e.preventDefault(); });
  cvs.addEventListener("pointerdown", function(e){
    tapInfo = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), paint: false };
    if (exploreOn){
      /* 探索模式：拖动只转视角，轻点（抬起时判）在 pointerup 里触发互动 */
      exploreDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    var p = stagePoint(e);
    tapInfo.onPot = hitPot(e);   // 点在陶身上永远是做陶，不触发陶后面的家具
    if (state.phase === "decorate") updatePaintGhost(ndcFromEvent(e));
    if (state.phase === "decorate" && beginPaint(e)){
      tapInfo.paint = true;
      try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    /* 装饰阶段点舞台空白处（没点在陶上）：收起选项面板，别让它一直遮着画面。
       选中状态保留，随后拖动转视角照常 */
    if (state.phase === "decorate" && !tapInfo.onPot){
      $("decorCard").classList.remove("show");
      $("palettePop").classList.remove("show");
    }
    if (isOrbitStart(e, p)){
      orbitDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    if (state.mode !== "mouse") return;
    pointers.set(e.pointerId, e);
    try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
    vBand = bandFromY(p.y); vDown = true; vHover = true;
    if (pointers.size === 2){
      var pts = Array.from(pointers.values());
      var d = Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY);
      vSpacing = clamp(d / p.rect.width * 3.4, R_MIN, R_MAX);
      syncSpacingUI();
    }
    feedVirtual();
  });
  cvs.addEventListener("pointermove", function(e){
    if (exploreOn && exploreDrag && e.pointerId === exploreDrag.id){
      var edx = e.clientX - exploreDrag.x, edy = e.clientY - exploreDrag.y;
      exploreDrag.x = e.clientX; exploreDrag.y = e.clientY;
      if (potterAutoTarget) potterAutoTarget.guideView = false;
      exYaw += edx * 0.00785;
      exPitch = clamp(exPitch + edy * 0.005, 0.06, 1.1);
      return;
    }
    if (state.phase === "decorate" && state.mode === "mouse" && !exploreOn) updatePaintGhost(ndcFromEvent(e));
    if (paintPointerId === e.pointerId && state.phase === "decorate"){
      paintNDC = ndcFromEvent(e);
      if (brushSel.mode === "stamp"){
        var uv2 = raycastPotUV(paintNDC);
        if (uv2){
          var lastStamp = state.paintStrokes[state.paintStrokes.length - 1];
          var dSz = brushSel.stampSize || 18;
          var duStep = Math.max(0.026, dSz * 0.0020), dvStep = Math.max(0.042, dSz * 0.0032);
          if (!lastStamp || lastStamp.type !== "stamp" || Math.abs(lastStamp.u - uv2.u) > duStep || Math.abs(lastStamp.v - uv2.v) > dvStep){
            state.paintStrokes.push({ type:"stamp", pattern: decorSel.pattern, color: decorSel.color, size: dSz, u: uv2.u, v: uv2.v });
            refreshPotTexture();
          }
        }
      } else if (erasePointerId === e.pointerId) {
        var uvE = raycastPotUV(paintNDC);
        if (uvE) eraseAt(uvE);
      } else if (paintHeld) { paintFrame(); }
      return;
    }
    if (orbitDrag && e.pointerId === orbitDrag.id){
      var dx = e.clientX - orbitDrag.x, dy = e.clientY - orbitDrag.y;
      orbitDrag.x = e.clientX; orbitDrag.y = e.clientY;
      orbit.azT += dx * 0.45;
      orbit.elT = clamp(orbit.elT + dy * 0.3, -4, 62);
      return;
    }
    if (state.mode !== "mouse") return;
    var p = stagePoint(e);
    vHover = true;
    if (pointers.has(e.pointerId)){
      var prevEv = pointers.get(e.pointerId);
      /* 断掉的链路就在这里：以前横向拖动被直接扔掉，只更新了高度，
         所以按住往左拽、往右拽陶一点反应都没有。现在单指按住陶身横向拖 = 双手张合：
         往右拽两手张开（那一圈变粗），往左拽两手合拢（变细），和滚轮调的是同一个间距量 */
      if (vDown && pointers.size === 1){
        var dxm = e.clientX - prevEv.clientX;
        if (dxm !== 0){
          vSpacing = clamp(vSpacing + dxm * 0.0038, R_MIN, R_MAX);
          syncSpacingUI();
        }
      }
      pointers.set(e.pointerId, e);
    }
    if (pointers.size === 2){
      var pts = Array.from(pointers.values());
      var mx = (pts[0].clientX + pts[1].clientX) / 2, my = (pts[0].clientY + pts[1].clientY) / 2;
      var rect = stageEl.getBoundingClientRect();
      vBand = bandFromY((my - rect.top) / rect.height);
      vSpacing = clamp(Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY) / rect.width * 3.4, R_MIN, R_MAX);
      syncSpacingUI();
    } else {
      vBand = bandFromY(p.y);
    }
    feedVirtual();
  });
  function pEnd(e){
    /* 轻点判定：按下到抬起几乎没动、时间也短，又不是在陶上落笔，
       就当作「点了某个家具」——吊灯、门、时钟这些可交互物件在这里触发 */
    var wasPaint = (paintPointerId === e.pointerId) || (tapInfo && tapInfo.paint && tapInfo.id === e.pointerId);
    if (tapInfo && tapInfo.id === e.pointerId){
      var tapMoved = Math.hypot(e.clientX - tapInfo.x, e.clientY - tapInfo.y);
      if (tapMoved < 7 && performance.now() - tapInfo.t < 600 && !wasPaint && !tapInfo.onPot) handleTapInteract(e);
      tapInfo = null;
    }
    if (exploreDrag && e.pointerId === exploreDrag.id) exploreDrag = null;
    if (erasePointerId === e.pointerId) erasePointerId = null;
    if (paintPointerId === e.pointerId){ endPaint(); paintPointerId = null; }
    if (orbitDrag && e.pointerId === orbitDrag.id) orbitDrag = null;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) vDown = false;
    feedVirtual();
  }
  cvs.addEventListener("pointerup", pEnd);
  cvs.addEventListener("pointercancel", pEnd);
  cvs.addEventListener("pointerleave", function(){ hidePaintGhost(); if (pointers.size === 0) { vHover = false; feedVirtual(); } });
  cvs.addEventListener("wheel", function(e){
    e.preventDefault();
    /* 滚轮 = 相机到陶的距离（这次补上的缩放，塑形、查看、摄像头模式都管用）。
       以前滚轮被拿去调双手间距：用户想缩放画面时一滚，间距目标就被推着跑，
       口沿那圈径直冲向最大半径——飞碟盘面的一半是这么滚出来的。
       现在滚轮只管距离，间距改由按住陶左右拖、设置滑杆和方向键调。
       上下限：近限 1.3（陶的世界腹径最大约 1.12，镜头永远在陶身之外，不会穿进陶里）；
       远限放大到 12.5（用户反馈 8.6 时离最远还是太近），再叠加 tick 里放宽后的
       房间活动盒，缩到最远能把整间小屋和陶一起看全，墙面靠变淡保险不挡镜头 */
    var dz = clamp(e.deltaY, -120, 120) / 120 * 0.55;
    if (exploreOn){ exDist = clamp(exDist + dz * 2.4, 6, 14); return; }
    orbit.distT = clamp(orbit.distT + dz, 1.3, 12.5);
  }, { passive:false });
}
function syncSpacingUI(){
  $("spacingRange").value = Math.round(vSpacing * 100);
  $("spacingRangeOut").textContent = (vSpacing*2*CM).toFixed(1) + " cm";
}
syncSpacingUI();
window.addEventListener("keydown", function(e){
  if (e.defaultPrevented || titleOpen || state.drawerOpen || document.querySelector(".metaModal.show, .guidecard.show")) return;
  var tag = (document.activeElement && document.activeElement.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  if (exploreOn) return;   // 探索模式的方向键是走路，别顺手改了双手间距
  if (state.mode !== "mouse") return;
  var tools = ["flat","cup","pinch","tips","hook"];
  if (e.key >= "1" && e.key <= "5"){ setToolOverride(tools[+e.key - 1]); return; }
  if (e.key === "0"){ setToolOverride(null); return; }
  if (e.key === "ArrowLeft"){ vSpacing = clamp(vSpacing - 0.06, R_MIN, R_MAX); syncSpacingUI(); feedVirtual(); }
  if (e.key === "ArrowRight"){ vSpacing = clamp(vSpacing + 0.06, R_MIN, R_MAX); syncSpacingUI(); feedVirtual(); }
  if (e.key === "ArrowUp"){ vBand = clamp(vBand + 0.04, 0.02, 0.99); feedVirtual(); }
  if (e.key === "ArrowDown"){ vBand = clamp(vBand - 0.04, 0.02, 0.99); feedVirtual(); }
});

/* ================= 摄像头双手（MediaPipe Hands, maxNumHands=2） =================
   只提取三个量：两手中心距（间距）、每只手的指弯（手形）、双手中点/间距的变化（相对运动）。
   只识别到一只手时 both=false，塑形暂停，绝不降级为单手模式。
   摄像头仍页面自己 getUserMedia，不用官方 camera_utils（失败原因会被它吞掉）。 */
var MP_LOCAL_BASE = new URL("./vendor/mediapipe/hands/", window.location.href).href;
var MP_BASE = MP_LOCAL_BASE;
var mpScriptsPromise = null;
var mpWarmedUp = false;
var camState = "idle";        // idle | loading | running | error
var camGeneration = 0;
var mediaStream = null, handsObj = null;
var pumpOn = false, frameSending = false, sendFails = 0;
var lastBothAt = 0;           // 上一次双手齐全的时刻，用于丢手宽限（宽容模式 2 秒）
var HAND_GRACE_MS = 2000;

function loadScriptOnce(src){
  return new Promise(function(resolve, reject){
    var s = document.createElement("script");
    s.src = src; s.async = false;
    s.onload = function(){ resolve(); };
    s.onerror = function(){ reject(new Error("load failed: " + src)); };
    document.head.appendChild(s);
  });
}
function loadMpScripts(){
  if (typeof Hands !== "undefined") return Promise.resolve();
  if (!mpScriptsPromise){
    mpScriptsPromise = loadScriptOnce(MP_LOCAL_BASE + "hands.js").then(function(){
      MP_BASE = MP_LOCAL_BASE;
      return loadScriptOnce(MP_LOCAL_BASE + "drawing_utils.js").catch(function(){});
    }).catch(function(e){ mpScriptsPromise = null; throw e; });
  }
  return mpScriptsPromise;
}
/* 进店闲置后静默预热 MediaPipe Hands 脚本、WASM 编译器与模型权重（不申请摄像头权限），让首次点开 1~2 秒内出骨架线 */
var handsReadyPromise = null;
function ensureHandsEngineReady(){
  if (handsReadyPromise) return handsReadyPromise;
  handsReadyPromise = loadMpScripts().then(function(){
    if (!handsObj){
      handsObj = new Hands({ locateFile: function(f){ return MP_BASE + f; } });
      /* 低配极速档使用精简手势模型（2.0MB）加快初始化与帧率，均衡/精致档用完整模型保精度 */
      var complexity = (typeof perfState !== "undefined" && perfState.effectiveId === "fast") ? 0 : 1;
      handsObj.setOptions({ maxNumHands: 2, modelComplexity: complexity, minDetectionConfidence: 0.32, minTrackingConfidence: 0.28 });
      handsObj.onResults(onHandResults);
    }
    var initP = typeof handsObj.initialize === "function" ? handsObj.initialize() : Promise.resolve();
    return initP.then(function(){
      if (typeof document !== "undefined"){
        var warmCv = document.createElement("canvas");
        warmCv.width = 64; warmCv.height = 64;
        return handsObj.send({ image: warmCv }).catch(function(){});
      }
    });
  }).catch(function(err){
    handsReadyPromise = null;
    throw err;
  });
  return handsReadyPromise;
}
function prewarmMediaPipeAssets(){
  if (mpWarmedUp || typeof window === "undefined") return;
  if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return;
  mpWarmedUp = true;
  var runWarm = function(){ ensureHandsEngineReady().catch(function(){}); };
  if (typeof window.requestIdleCallback === "function"){
    window.requestIdleCallback(runWarm, { timeout: 3500 });
  } else {
    setTimeout(runWarm, 600);
  }
}
if (typeof window !== "undefined") {
  setTimeout(prewarmMediaPipeAssets, 2400);
}
var camStatusTimer = null;
function setCamStatus(msg, isErr){
  var el = $("camStatus");
  el.style.display = "block";
  el.textContent = msg;
  el.classList.toggle("err", !!isErr);
  /* 普通提示 4.5 秒后自动收起（右上角引导卡与上方状态条持续提示）；报错留着，直到处理好 */
  if (camStatusTimer) clearTimeout(camStatusTimer);
  if (!isErr) camStatusTimer = setTimeout(function(){ el.style.display = "none"; }, 4500);
}
/* 摄像头开关不再有单独按钮：点左上角「摄像头双手」= 开（setMode 里直接 startCamera，
   浏览器随即弹权限确认），点「虚拟双手」= 关（setMode 里 stopCamera）。
   出错时才在左上角露出「↻ 重新连接」 */
function stopCamera(){
  camGeneration++;
  pumpOn = false;
  if (mediaStream){ mediaStream.getTracks().forEach(function(t){ t.stop(); }); mediaStream = null; }
  try { $("camVideo").srcObject = null; } catch (e) {}
  try { $("camPipVideo").srcObject = null; } catch (e) {}
  $("camPipEmpty").style.display = "grid";
  camState = "idle";
  raw.present = false; raw.both = false; raw.engaged = false; raw.fist = false; raw.openPose = false;
  statusChip.classList.remove("live");
  clearTimeout(camStatusTimer);
  $("camStatus").style.display = "none";
  $("camRetry").hidden = true;
}
function camFail(msg){
  stopCamera();
  camState = "error";
  setCamStatus(msg, true);
  $("camPipEmpty").textContent = "摄像头未连接";
  $("camRetry").hidden = state.mode !== "hand";
  statusChip.classList.remove("live");
  statusText.textContent = "摄像头双手 · 未连接";
}
function camErrorMessage(err){
  var name = err && err.name ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError"){
    return "请在地址栏的站点设置中允许摄像头权限，再点「重试摄像头」。";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError"){
    return "没有找到摄像头。请接好设备后重试。";
  }
  if (name === "NotReadableError" || name === "AbortError"){
    return "摄像头无法读取。关闭正在使用摄像头的其他应用后重试。";
  }
  return "摄像头未能开启，请重试或切回虚拟双手。";
}
function startCamera(){
  updateCamViewUI();
  if (camState === "running"){ setCamStatus("摄像头已开启，把两只手举到画面里试试。"); return; }
  if (camState === "loading") return;
  $("camRetry").hidden = true;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function"){
    camFail("当前页面环境没有提供摄像头接口：多半是在 App 内嵌预览里打开、或页面不是 HTTPS。换到 Chrome / Edge / Safari 里直接打开本页，摄像头双手就能用；虚拟双手不受影响。");
    return;
  }
  camState = "loading";
  var generation = ++camGeneration;
  setCamStatus("正在请求摄像头权限并唤醒手势识别引擎…");
  var pipEmptyEl = $("camPipEmpty");
  if (pipEmptyEl) pipEmptyEl.innerHTML = "摄像头与手势引擎启动中…<br/>请在弹窗点「允许」";

  /* 摄像头开流与 MediaPipe WASM/TFLite 引擎预热并行触发，显著缩短冷启动等待 */
  var enginePromise = ensureHandsEngineReady();
  var streamPromise = navigator.mediaDevices.getUserMedia({
    audio: false,
    /* 960x540 (16:9)：相比 720p 减少 44% 每帧纹理拷贝耗时，兼顾双手靠近时的检出精度 */
    video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 540 } }
  });

  var attachedStream = streamPromise.then(function(stream){
    if (generation !== camGeneration){
      stream.getTracks().forEach(function(t){ t.stop(); });
      return null;
    }
    mediaStream = stream;
    var video = $("camVideo");
    video.srcObject = stream;
    var played = video.play();
    if (played && played.catch) played.catch(function(){});
    /* 先把摄像头画面立刻喂进右上角小窗，不再让用户面对黑框干等引擎加载 */
    var pipVideo = $("camPipVideo");
    try {
      pipVideo.srcObject = stream;
      var pp = pipVideo.play();
      if (pp && pp.catch) pp.catch(function(){});
      if (pipEmptyEl) pipEmptyEl.style.display = "none";
    } catch (e) {}
    statusChip.classList.add("live");
    statusText.textContent = "摄像头双手 · 画面已就绪，正在出骨架线…";
    return stream;
  });

  Promise.all([enginePromise, attachedStream]).then(function(pair){
    var stream = pair[1];
    if (!stream || generation !== camGeneration) return;
    updateCamViewUI();
    camState = "running";
    sendFails = 0;
    setCamStatus("手势识别已就绪！请举起双手并对照右侧「✋ 手势速查」开始捏陶。");
    statusChip.classList.add("live");
    statusText.textContent = "摄像头双手 · 已连接，等双手入画";
    startPump();
  }).catch(function(err){
    if (generation !== camGeneration) return;
    if (err && ["NotAllowedError", "SecurityError", "NotFoundError", "OverconstrainedError", "NotReadableError", "AbortError"].includes(err.name)){
      camFail(camErrorMessage(err));
    } else {
      camFail("手势识别启动失败，请刷新后重试。");
    }
  });
}
$("camRetry").addEventListener("click", function(){ startCamera(); });
window.addEventListener("pagehide", function(){
  if (state.mode === "hand") setMode("mouse");
});
var lastResultsAt = 0, lastHandsResetAt = 0;
function startPump(){
  if (pumpOn) return;
  pumpOn = true;
  var generation = camGeneration;
  lastResultsAt = performance.now();
  var video = $("camVideo");
  (function pump(){
    if (!pumpOn || generation !== camGeneration) return;
    requestAnimationFrame(pump);
    if (camState !== "running" || !handsObj || frameSending) return;
    if (video.readyState < 2 || !video.videoWidth) return;
    /* 看门狗：模型偶尔会卡在「一直返回空结果」的状态（两只手举着也认不到）。
       超过 5 秒没有任何结果回来、且距上次重置超过 5 秒，就 reset 一次模型重新检，
       不用用户自己刷新页面 */
    if (lastResultsAt && performance.now() - lastResultsAt > 5000 && performance.now() - lastHandsResetAt > 5000){
      lastHandsResetAt = performance.now();
      lastResultsAt = performance.now();
      try { if (handsObj.reset) handsObj.reset(); } catch (e) {}
    }
    frameSending = true;
    handsObj.send({ image: video }).then(function(){
      frameSending = false;
      if (generation === camGeneration) sendFails = 0;
    }).catch(function(){
      frameSending = false;
      if (generation !== camGeneration) return;
      sendFails++;
      if (sendFails === 6){
        camFail("手势识别已中断，请重试摄像头。");
      }
    });
  })();
}
function d2(lm, a, b){ var dx = lm[a].x - lm[b].x, dy = lm[a].y - lm[b].y; return Math.sqrt(dx*dx + dy*dy); }
/* 带深度（z）的 3D 距离：手弓起来或手背朝镜头时，2D 投影会把手指长度压短、把弯曲读错；
   3D 距离不受视角影响，捧陶式的弓形手也能算出真实的指弯 */
function d3(lm, a, b){ var dx = lm[a].x - lm[b].x, dy = lm[a].y - lm[b].y, dz = (lm[a].z || 0) - (lm[b].z || 0); return Math.sqrt(dx*dx + dy*dy + dz*dz); }
var FINGERS = [[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
/* 五根手指逐根绑定（关节点链 + 名字 + 骨架配色）：拇 1-4、食 5-8、中 9-12、无 13-16、小 17-20。
   以前只有食指到小指四根的「平均弯曲」被算出来用，小拇指只在 spread 里露过一次脸，
   既看不出它单独的状态、也没法拿它配新动作。现在每根手指独立输出
   { curl 弯曲 0..1, ext 是否伸直, tip 指尖坐标 }，读数面板逐根显示，
   之后要配「小拇指单独做什么」这类新动作，直接读 m.fingers[4] 就行 */
var FINGERS5 = [[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
var FINGER_NAMES = ["拇","食","中","无","小"];
var FINGER_COLORS = ["#ffd166","#7fd4ff","#9fe870","#ffb35c","#e39bff"];
function fingerCurl(lm, g){
  var chain = d3(lm, g[0], g[1]) + d3(lm, g[1], g[2]) + d3(lm, g[2], g[3]);
  var straight = chain > 0 ? d3(lm, g[0], g[3]) / chain : 1;
  return clamp((0.97 - straight) / 0.38, 0, 1);
}
function handMetrics(lm, handLabel){
  var size = Math.max(0.05, d3(lm, 0, 9));
  var curls = [];
  for (var f=0; f<4; f++) curls.push(fingerCurl(lm, FINGERS[f]));
  var fingers = [];
  for (var f5=0; f5<5; f5++){
    var g5 = FINGERS5[f5], fc = fingerCurl(lm, g5);
    fingers.push({ name:FINGER_NAMES[f5], curl:fc, ext: fc < 0.32,
      tip:{ x:lm[g5[3]].x, y:lm[g5[3]].y }, base:{ x:lm[g5[0]].x, y:lm[g5[0]].y } });
  }
  var pinch = d3(lm, 4, 8) / size < 0.38;
  var avg = (curls[0]+curls[1]+curls[2]+curls[3]) / 4;
  /* 指尖张开度：食指尖到小指尖的距离 / 手长。张掌停手时五指大张，这个值明显大；
     虚拢捧陶或平掌塑形时手指并拢，这个值小——靠它把「停手张掌」和「平掌工具」分开 */
  var spread = d3(lm, 8, 20) / size;
  /* 深度蜷曲：指尖相对自己的掌根关节、朝镜头反方向（朝自己）蜷了多少，再除以手长归一。
     虚拢捧陶时手指是朝自己蜷的，depthCurl 明显为正；张掌朝镜头时四指基本和掌根在一个平面上，接近 0。
     这是和「弯曲」「张开度」互相独立的第二个证据：虚拢的 3D 弯曲就算被读低，深度蜷曲也会露馅 */
  var depthSum = 0, extCount = 0;
  for (var f2 = 0; f2 < 4; f2++){
    var g2 = FINGERS[f2];
    depthSum += (lm[g2[3]].z || 0) - (lm[g2[0]].z || 0);
    if (curls[f2] < 0.28) extCount++;
  }
  var depthCurl = (depthSum / 4) / size;
  /* 手掌朝向（掌面法线）：取 |nz|——1 = 掌面正对镜头，越接近 0 = 手越斜/越侧。
     只取绝对值不取符号：符号要靠左右手标签在镜像画面里换算，极易弄反；
     而区分两个姿势只需要知道「掌面是不是正对镜头」：张掌停手是正对的，
     手背斜对着镜头捧陶（图二）时掌面是斜的，|nz| 明显小于 1 */
  var v1x = lm[5].x - lm[0].x, v1y = lm[5].y - lm[0].y, v1z = (lm[5].z || 0) - (lm[0].z || 0);
  var v2x = lm[17].x - lm[0].x, v2y = lm[17].y - lm[0].y, v2z = (lm[17].z || 0) - (lm[0].z || 0);
  var nnx = v1y * v2z - v1z * v2y, nny = v1z * v2x - v1x * v2z, nnz = v1x * v2y - v1y * v2x;
  var nnl = Math.sqrt(nnx * nnx + nny * nny + nnz * nnz) || 1;
  var palmFrontal = Math.abs(nnz / nnl);
  /* 带符号的掌心朝向（这次修复的核心）：palmFrontal 只取绝对值，分不清「手心朝镜头」
     和「手背朝镜头」——两者掌面都正对镜头。叉积 v1×v2 的方向和左右手有关：
     对右手它指向手背、对左手指向手心，所以按 handedness 标签乘 -hs 统一成「掌心法线」。
     掌心法线归一后：朝镜头 = -z 分量大，朝上（手心朝上摊开）= -y 分量大（画面 y 向下）。
     操作姿势（手背朝上、手心朝里捧陶）的掌心指向内侧 / 下方 / 背向镜头，这两个分量都低；
     停手姿势（手心朝上或正对镜头）的掌心正对着上方或镜头，这两个分量必有一个高。
     palmOut 合成这两个分量（合成时有一道防误判护栏，见下方），就是「掌心露给了上方 / 镜头」的程度，捧陶手伪造不出来 */
  var hs = handLabel === "Right" ? 1 : handLabel === "Left" ? -1 : 0;
  var palmKnown = hs !== 0;
  var palmNx = palmKnown ? -hs * nnx / nnl : 0;
  var palmNy = palmKnown ? -hs * nny / nnl : 0;
  var palmNz = palmKnown ? -hs * nnz / nnl : 0;
  /* 两条分量合成 palmOut 时加一道护栏：手指朝镜头伸时掌面会倾斜，手背朝上（掌心朝下）
     的法线也会带上一点朝镜头分量（实测能到 0.5），离门槛太近会误停。
     所以掌心明显朝下（palmNy > 0.45）时，「朝镜头」分量作废——那种姿势只认朝上分量，
     而它的朝上分量是负的，怎么都过不了；真正手心朝镜头的掌心不会明显朝下，不受影响 */
  var palmOut = 0;
  if (palmKnown){
    var camScore = palmNy < 0.45 ? -palmNz : -1;
    palmOut = Math.max(-palmNy, camScore);
  }
  /* 开洞姿势（用户录视频定的动作）：握拳、四指蜷紧，只有大拇指伸直朝下——像双手一起把拇指按进泥里。
     判据三条：① 四指都蜷（每根 curl > 0.50、平均 > 0.62）；② 拇指是伸开的（指根→指尖的 3D 长 > 0.5 个手长，
     握拳把拇指扣在指头上时这根是弯的、达不到）；③ 拇指尖明显在拇指根下方（画面 y 向下，
     (lm4.y - lm2.y)/size > 0.42），且主要是朝下而不是朝侧（竖直分量 > 水平分量 × 1.15）。
     普通握拳（拇指扣住）过不了 ②③，平掌 / 捧陶过不了 ①，所以不会和停手、握拳视角手势抢（握拳判据还额外排除 thumbDown） */
  var thumbLen = d3(lm, 2, 4) / size;
  var thumbDownDy = (lm[4].y - lm[2].y) / size;
  var thumbDownDx = Math.abs(lm[4].x - lm[2].x) / size;
  var minCurl = Math.min(curls[0], curls[1], curls[2], curls[3]);
  var thumbDown = minCurl > 0.50 && avg > 0.62 && thumbLen > 0.50 && thumbDownDy > 0.42 && thumbDownDy > thumbDownDx * 1.15;
  var thumbSpread = d3(lm, 4, 20) / size;  // 拇指尖到小指尖：张掌时拇指也大张（大）；捧陶时拇指收着扣住器壁（小）
  var thumbTuck = d3(lm, 4, 5) / size;     // 拇指尖到食指根：捧/握时拇指贴在食指侧（小）；张掌时伸远（大）
  var depthAbs = Math.abs(depthCurl);      // 方向无关的深度蜷曲：朝自己蜷（手心朝己）和朝镜头蜷（手背朝镜头捧陶）都算「在握着东西」
  var tool;
  if (pinch) tool = "pinch";
  else if (curls[0] > 0.72 && avg < 0.52) tool = "hook";
  else if (avg < 0.25) tool = "flat";
  else if (avg < 0.58) tool = "cup";
  else tool = "tips";
  return { cx:(lm[0].x + lm[9].x)/2, cy:(lm[0].y + lm[9].y)/2, curls:curls, fingers:fingers, avg:avg, tool:tool, pinch:pinch, spread:spread, depthCurl:depthCurl, extCount:extCount, palmFrontal:palmFrontal, thumbSpread:thumbSpread, thumbTuck:thumbTuck, depthAbs:depthAbs, palmOut:palmOut, palmKnown:palmKnown, palmNy:palmNy, palmNz:palmNz, thumbDown:thumbDown, thumbDownDy:thumbDownDy };
}
/* ===== 固定手势：捧陶（手心朝自己虚拢，或手背朝镜头微微弯曲）= 操作；五指张开、手心朝镜头 = 停手 =====
   三个姿势在分类器里靠互相独立的证据分开（设置抽屉的「手势证据」一行能看到实时数值）：
   · 张掌停手：伸直（avg 低、≥3 指各自伸直）＋ 四指大张（spread 高）＋ 拇指大张（thumbSpread 高）
     ＋ 掌面正对镜头（palmFrontal 高）＋ 指尖朝任何方向都没蜷（depthAbs 低），六条全中才算
   · 虚拢操作：手指朝自己蜷——avg 高或 depthCurl（正方向）高
   · 手背捧陶操作：手指并拢＋轻微弯曲 / 反方向深度蜷曲 / 拇指收贴，见 isHoldingHand
   切换防抖改成投票累积（见 applyGestureCandidate）：边界姿势分类跳几帧只扣分不清零，
   不会再出现「停手之后怎么恢复都攒不满时间、永远锁在停手」的情况。 */
function isPalmOutStop(m){
  /* 手心朝上 / 朝镜头摊开 = 停手（这次修复）：旧 isOpenPalm 的六条证据缺一不可，
     手心朝上的手有一条凑不齐（比如掌面不再正对镜头、拇指没完全张开）就整只落选，
     双手路径又默认「不是张掌就是操作」，于是它被反判成操作候选，陶跟着手走。
     新判据换成决定性证据——掌心朝向（palmOut）：手指摊开（微弯、≥2 指伸直、指尖分开）
     ＋ 掌心确实朝上或朝镜头（palmOut > 0.55）。操作姿势手背朝上、手心朝里，
     掌心指向内 / 下 / 背向镜头，palmOut 天然低，再摊开也过不了这一条；
     没有左右手标签时退回旧证据组合（掌面正对 + 拇指张开），门槛略放宽 */
  if (!m) return false;
  if (!(m.avg < 0.36 && m.extCount >= 2 && m.spread > 0.46)) return false;
  if (m.palmKnown) return m.palmOut > 0.55;
  return m.palmFrontal > 0.70 && m.thumbSpread > 0.90;
}
function isStrongPalmOut(m){
  /* 强证据版：掌心几乎正朝上 / 正对镜头且手指明显摊开——这种姿势不可能是捧陶，
     不等投票攒满，检出当帧就锁定停手并断开塑形，陶一帧都不会跟 */
  if (!m) return false;
  if (!(m.avg < 0.30 && m.extCount >= 3 && m.spread > 0.52)) return false;
  if (m.palmKnown) return m.palmOut > 0.75;
  return m.palmFrontal > 0.82 && m.thumbSpread > 1.02;
}
function isOpenPalm(m){
  /* 停手 = 五指张开 + 手心露出，任一条路径命中都算：
     · 旧六条证据（弯曲低 + ≥3 指伸直 + 四指大张 + 拇指大张 + 没蜷 + 掌面正对）；
     · 新掌心朝向路径 isPalmOutStop——专治手心朝上：那种姿势掌面不正对镜头、
       拇指也未必大张，旧六条总缺一条，但掌心朝上这一条它躲不掉 */
  if (!m) return false;
  if (isPalmOutStop(m)) return true;
  return m.avg < 0.24 && m.extCount >= 3 && m.spread > 0.60
      && m.thumbSpread > 1.02 && m.depthAbs < 0.24 && m.palmFrontal > 0.70;
}
function isCuppedHand(m){
  return !!m && (m.avg > 0.30 || m.depthCurl > 0.30);
}
function isHoldingHand(m){
  /* 捧陶操作手（这次新增）：手背以一个角度朝向镜头、手指微微弯曲，像面前真有个陶那样捧着。
     它在旧分类器里三条路全被堵死，就是用户说的「识别不到、一直停手」：
     · 手指伸得比较开 → avg 低，过不了虚拢的 avg>0.30；
     · 手背朝镜头时指尖是朝镜头方向蜷的 → depthCurl 为负，过不了只认正方向的 depthCurl>0.30；
     · 单手路径里它既不是张掌也不是虚拢 → 候选根本不产生，停手状态永远没人来解。
     新判据：手指并拢没大张（spread 小）＋ 三条「在握东西」证据占一条——
     轻到中度弯曲（avg 在 0.10–0.80）、任一方向的深度蜷曲（depthAbs）、或拇指收贴食指侧（thumbTuck 小） */
  return !!m && m.spread < 0.58 && ( (m.avg > 0.10 && m.avg < 0.80) || m.depthAbs > 0.16 || m.thumbTuck < 0.68 );
}
/* 握拳（视角切换的固定手势，用户定的新方案，替代旧的双手剪刀手）：
   任意一只手五指收拢握成拳（逐根手指读数，四指弯曲都要够），保持 0.8 秒才切换——
   保持时间比旧剪刀手更长，且左上角先出现进度提示攒满才触发，就是为了防拉坯时
   攥紧手被误读：路过式的握一下（<0.8 秒）什么都不会发生。
   开洞的拇指朝下姿势（thumbDown）排除在外：那也是四指蜷紧，但它是开洞不是切视角 */
function isFistPose(m){
  if (!m || m.thumbDown) return false;
  if (m.fingers && m.fingers.length >= 5){
    return m.fingers[1].curl > 0.58 && m.fingers[2].curl > 0.58 && m.fingers[3].curl > 0.58 && m.fingers[4].curl > 0.58;
  }
  return m.avg > 0.70;
}
var viewPose = { since: 0, armed: true };
var VIEW_FIST_MS = 800;
function stepViewFist(active){
  var chip = $("viewPoseChip"), fill = $("viewPoseFill");
  if (!active){
    viewPose.since = 0; viewPose.armed = true;
    if (chip) chip.classList.remove("show");
    return;
  }
  if (!viewPose.since) viewPose.since = performance.now();
  var el = performance.now() - viewPose.since;
  if (!viewPose.armed){ if (chip) chip.classList.remove("show"); return; }
  if (chip){ chip.classList.add("show"); if (fill) fill.style.width = Math.min(100, el / VIEW_FIST_MS * 100).toFixed(0) + "%"; }
  if (el >= VIEW_FIST_MS){
    viewPose.armed = false;
    if (chip) chip.classList.remove("show");
    orbit.azT = (Math.round(orbit.azT / 45) + 1) * 45;
    showStagePop("视角切换 · " + viewAzName(orbit.azT),
      "单手握拳保持 0.8 秒切一次视角（共 8 个方位）。松开拳头再握一次，切到下一个方位。");
  }
}
var VIEW_AZ_NAMES = ["正面", "右前方", "右侧面", "右后方", "背面", "左后方", "左侧面", "左前方"];
function viewAzName(az){
  var n = ((Math.round(az / 45) % 8) + 8) % 8;
  return VIEW_AZ_NAMES[n];
}
var gestureVotes = { operate: 0, stopped: 0 };
/* 掌心拦截的保持期：检出手心朝上 / 朝镜头后 450ms 内塑形保持断开，
   掌心朝向读数在门槛附近抖几帧也不会让陶趁空档跟一下 */
var palmVetoUntil = 0;
function latchStoppedNow(){
  state.handGesture = "stopped";
  gestureVotes.operate = 0; gestureVotes.stopped = 0;
  updateGestureChip();
}
function applyGestureCandidate(cand){
  /* 投票累积防抖（替代原来的「连续计时」）：候选每出现一帧 +2 分、对方 −3 分，
     累积到 24 分才切换（约 0.4–0.5 秒的持续姿势）。
     旧做法要求候选在时间上连续不断地出现满 0.5 秒，分类在两个姿势之间跳一帧就几乎清零；
     手背捧陶这种卡在分类边界上的姿势会不停地跳，于是「恢复操作」永远攒不满、锁死在停手。
     投票制下偶尔跳几帧只扣几分，姿势主体对了就能稳稳攒够 */
  if (!cand) return;
  var other = cand === "stopped" ? "operate" : "stopped";
  gestureVotes[cand] = Math.min(40, gestureVotes[cand] + 2);
  gestureVotes[other] = Math.max(0, gestureVotes[other] - 3);
  if (gestureVotes[cand] >= 24 && state.handGesture !== cand){
    state.handGesture = cand;
    gestureVotes.operate = 0; gestureVotes.stopped = 0;
    updateGestureChip();
  }
}
function updateGestureChip(){
  var chip = $("gestureChip"); if (!chip) return;
  if (state.mode !== "hand"){ chip.classList.remove("show"); return; }
  chip.classList.add("show");
  /* 装饰阶段手势语义不同：捏指 = 笔、掌心 = 橡皮擦，没有「停手」一说；换工具点画板按钮（挥手切工具已去掉） */
  if (state.phase === "decorate"){
    chip.classList.remove("stopped");
    $("gestureText").textContent = palmEraseOn
      ? "橡皮擦（掌心）· 移动手心擦掉笔迹"
      : "装饰手势 · 捏指画画（先看虚影）/ 掌心朝镜头擦除 · 换工具请点画板";
    return;
  }
  var stopped = state.handGesture === "stopped";
  chip.classList.toggle("stopped", stopped);
  $("gestureText").textContent = stopped
    ? "已停手 · 手怎么动都不碰陶（手背朝上、手心朝里捧陶恢复操作）"
    : "操作中 · 捧陶的手势（手背朝上、手心朝里；手心朝上或朝镜头摊开 = 停手）";
}
/* ===== 挥手切工具已按需求整体移除 =====
   下面的 waveHist / cycleDecorToolByWave / waveStep 只是历史代码：waveStep 开头直接 return、
   且 onHandResults 不再喂任何手的轨迹进来，所以永远不会触发。
   装饰阶段换工具只走画板 / 工具栏点击 */
var waveHist = [], waveCooldownUntil = 0, waveLabel = "";
var TOOL_CYCLE = ["base", "brush", "erase", "stamp"];
var TOOL_CYCLE_NAME = { base: "釉色", brush: "画笔", erase: "橡皮擦", stamp: "印章" };
function cycleDecorToolByWave(dir){
  var idx = TOOL_CYCLE.indexOf(curTool);
  if (idx < 0) idx = 0;
  var next = TOOL_CYCLE[(idx + dir + TOOL_CYCLE.length) % TOOL_CYCLE.length];
  /* 画板没展开时先展开：装饰选项卡挂在画板（brushDock）里面，画板收着时
     工具条和选项卡都是 display:none，光切 curTool 用户什么都看不到 */
  if (!$("brushDock").classList.contains("show")){
    $("brushDock").classList.add("show");
    $("brushFab").classList.add("on");
  }
  selectTool(next);
  showStagePop((dir < 0 ? "向左挥手 · 上一个功能" : "向右挥手 · 下一个功能") + "：" + TOOL_CYCLE_NAME[next],
    "现在是 <b>" + TOOL_CYCLE_NAME[next] + "</b>。向左挥切上一个、向右挥切下一个，挥一下切一次。");
}
function waveStep(m){
  /* 挥手切工具已移除：保留空壳防旧引用报错，任何挥手都不再切工具 */
  return;
  if (exploreOn || state.phase !== "decorate" || state.mode !== "hand" || !m){ waveHist.length = 0; waveLabel = ""; return; }
  var now = performance.now();
  /* 换了一只手就重新攒轨迹：两只手轮流入选时掌心中心在两个位置之间跳，
     轨迹会被跳点污染——要么凑出假幅度、要么把真挥手切成两段谁都不达标 */
  if (m.label !== waveLabel){ waveHist.length = 0; waveLabel = m.label; }
  waveHist.push({ t: now, x: m.cx, y: m.cy });
  while (waveHist.length && now - waveHist[0].t > 700) waveHist.shift();
  if (now < waveCooldownUntil || m.avg > 0.5 || waveHist.length < 3) return;
  var minX = 1e9, maxX = -1e9;
  for (var i = 0; i < waveHist.length; i++){ minX = Math.min(minX, waveHist[i].x); maxX = Math.max(maxX, waveHist[i].x); }
  var last = waveHist[waveHist.length - 1];
  var rangeX = maxX - minX;
  var rangeY = 0, minY = 1e9, maxY = -1e9;
  for (var j = 0; j < waveHist.length; j++){ minY = Math.min(minY, waveHist[j].y); maxY = Math.max(maxY, waveHist[j].y); }
  rangeY = maxY - minY;
  var atExtreme = Math.min(Math.abs(last.x - minX), Math.abs(last.x - maxX)) < 0.06;
  if (rangeX > 0.23 && rangeX > 1.7 * rangeY && atExtreme){
    /* 手最后停在扫动的哪一端，就说明它朝哪个方向挥完了这一挥：
       停在 maxX 端 = 原始坐标向右扫完 = 用户向左挥（上一个）；停在 minX 端 = 向右挥（下一个） */
    var dir = Math.abs(last.x - maxX) <= Math.abs(last.x - minX) ? -1 : 1;
    waveCooldownUntil = now + 1300;
    waveHist.length = 0;
    cycleDecorToolByWave(dir);
  }
}
/* ===== 关节点平滑：MediaPipe 原始关节点逐帧有抖动，弯曲/张开这些读数卡在门槛附近时
   姿势会在「认到 / 没认到」之间跳——用户摆好动作却没被识别，一部分就是这么来的。
   每只手（按左右手标签对位）的 21 个关节点先过一层指数平滑再喂给分类和绘制：
   手腕一帧跳太远（>0.35，多半是换了只手或刚重新检出）就直接吸附，不拖影 ===== */
var smoothHands = {};
function smoothLandmarks(rawLm, key){
  var now = performance.now();
  var prev = smoothHands[key];
  var jump = !prev || !prev.pts || prev.pts.length !== rawLm.length || now - prev.lastSeen > 600
    || Math.hypot(rawLm[0].x - prev.pts[0].x, rawLm[0].y - prev.pts[0].y) > 0.35;
  if (jump){
    var fresh = { pts: rawLm.map(function(p){ return { x:p.x, y:p.y, z:p.z || 0 }; }), lastSeen: now };
    smoothHands[key] = fresh;
    return fresh.pts;
  }
  var a = 0.55;
  for (var i=0;i<rawLm.length;i++){
    var p = prev.pts[i], q = rawLm[i];
    p.x += (q.x - p.x) * a; p.y += (q.y - p.y) * a; p.z += ((q.z || 0) - p.z) * a;
  }
  prev.lastSeen = now;
  return prev.pts;
}
/* ===== 骨架绘制：21 个关节点全画、五根手指逐根上色（颜色和 FINGER_COLORS 对应：
   拇=黄 食=蓝 中=绿 无=橙 小=紫）。以前用官方 drawConnectors 一把梭，
   所有手指一个颜色、点又小，小拇指那一串在画面边上根本看不出绑没绑上；
   现在每根手指一条自己的颜色链，指尖点加大描白边——哪根没跟上，一眼能看出来 ===== */
var PALM_LINKS = [[0,1],[0,5],[5,9],[9,13],[13,17],[0,17]];
var TIP_IDX = { 4:0, 8:1, 12:2, 16:3, 20:4 };
function drawHandSkeleton(c2, lm){
  var W = c2.canvas.width, Hh = c2.canvas.height;
  var lw = Math.max(2, W / 300);
  c2.lineCap = "round"; c2.lineJoin = "round";
  function px(p){ return p.x * W; }
  function py(p){ return p.y * Hh; }
  c2.strokeStyle = "rgba(245,245,240,.72)"; c2.lineWidth = lw;
  c2.beginPath();
  for (var s=0; s<PALM_LINKS.length; s++){
    c2.moveTo(px(lm[PALM_LINKS[s][0]]), py(lm[PALM_LINKS[s][0]]));
    c2.lineTo(px(lm[PALM_LINKS[s][1]]), py(lm[PALM_LINKS[s][1]]));
  }
  c2.stroke();
  for (var f=0; f<5; f++){
    var g = FINGERS5[f];
    c2.strokeStyle = FINGER_COLORS[f]; c2.lineWidth = lw * 1.25;
    c2.beginPath();
    c2.moveTo(px(lm[g[0]]), py(lm[g[0]]));
    for (var k=1; k<4; k++) c2.lineTo(px(lm[g[k]]), py(lm[g[k]]));
    c2.stroke();
  }
  for (var j=0; j<21; j++){
    var isTip = Object.prototype.hasOwnProperty.call(TIP_IDX, j);
    var col = isTip ? FINGER_COLORS[TIP_IDX[j]] : (j === 0 ? "#f5f5f0" : null);
    if (!col){
      /* 非指尖的中间关节：归到它所属手指的颜色 */
      for (var f2=0; f2<5; f2++) if (FINGERS5[f2].indexOf(j) >= 0){ col = FINGER_COLORS[f2]; break; }
    }
    c2.beginPath();
    c2.arc(px(lm[j]), py(lm[j]), isTip ? lw * 1.7 : lw * 1.05, 0, Math.PI * 2);
    c2.fillStyle = col || "#f5f5f0";
    c2.fill();
    if (isTip){ c2.strokeStyle = "rgba(255,255,255,.95)"; c2.lineWidth = 1.4; c2.stroke(); }
  }
}
function onHandResults(res){
  lastResultsAt = performance.now();
  if (state.mode !== "hand" || camState !== "running") return;
  var cvs = $("camCanvas"), ctx = cvs.getContext("2d");
  var pipCvs = $("camPipCanvas"), pipCtx = pipCvs ? pipCvs.getContext("2d") : null;
  /* 画布尺寸跟摄像头流的真实分辨率对齐（流一开就校准一次）：关节点是按流的宽高
     归一化的，画布比例和流不一致时，画出来的骨架会和视频里的手错位——
     越靠画面边缘偏得越多，小拇指经常整个偏出手外，看着像没绑上。
     小窗的宽高比也跟着流走，video 的 object-fit:cover 不再裁剪画面 */
  var vv = $("camVideo");
  if (vv && vv.videoWidth && (cvs.width !== vv.videoWidth || cvs.height !== vv.videoHeight)){
    cvs.width = vv.videoWidth; cvs.height = vv.videoHeight;
    if (pipCvs){ pipCvs.width = vv.videoWidth; pipCvs.height = vv.videoHeight; }
    var pipEl = $("camPip");
    if (pipEl) pipEl.style.aspectRatio = vv.videoWidth + " / " + vv.videoHeight;
  }
  ctx.clearRect(0, 0, cvs.width, cvs.height);
  if (pipCtx) pipCtx.clearRect(0, 0, pipCvs.width, pipCvs.height);
  var handed = res.multiHandedness || [];
  var rawLms = res.multiHandLandmarks || [];
  var usedKeys = {};
  var lms = rawLms.map(function(rl, i){
    var key = (handed[i] && handed[i].label) || ("slot" + i);
    /* 同一帧里两只手标签撞车时第二只改用槽位键，免得两只手的平滑点互相串味 */
    if (usedKeys[key]) key = "slot" + i;
    usedKeys[key] = true;
    return smoothLandmarks(rl, key);
  });
  var mets = [];
  for (var i=0;i<lms.length;i++){
    drawHandSkeleton(ctx, lms[i]);
    if (pipCtx && state.camView) drawHandSkeleton(pipCtx, lms[i]);
    var m = handMetrics(lms[i], handed[i] ? handed[i].label : "");
    m.label = handed[i] ? handed[i].label : "";
    mets.push(m);
  }
  if (mets.length){
    var dm = mets[0];
    var fstr = dm.fingers.map(function(fg){ return fg.name + fg.curl.toFixed(1); }).join(" ");
    raw.debugText = "指弯 " + fstr + " · 弯" + dm.avg.toFixed(2) + " 张" + dm.spread.toFixed(2) + " 拇张" + dm.thumbSpread.toFixed(2) + " 掌正" + dm.palmFrontal.toFixed(2) + " 深蜷" + dm.depthCurl.toFixed(2) + " 掌向" + (dm.palmKnown ? dm.palmOut.toFixed(2) : "–") + " 拇下" + (dm.thumbDown ? "✓" : dm.thumbDownDy.toFixed(2));
  }
  /* 装饰用手（每只手都算，不再只看第一只）：
     · 笔尖 = 捏指点：拇指尖与食指尖的中点——捏成尖时笔实际落在两指之间，只取食指尖会偏；
       两只手都捏住、且两个捏指点挨得近（<0.13）时，笔尖取两点的中点（双手捏成一个尖）；
       没人捏时笔尖跟第一只手的捏指点走，只给虚影预览落点、不落笔
     · 橡皮手 = 手心朝上 / 朝镜头、手指摊开、且不在捏指的那只手（带滞回：palmOut 进 0.55、出 0.38，
       或旧张掌证据），掌心中心（手腕与中指根中点，即 mets 的 cx/cy）就是橡皮位置；
       捏着笔的手永远算笔、不算橡皮——按用户录的视频对齐：捏指 = 画笔、张掌 = 橡皮（挥手切工具已去掉） */
  paintHand.present = false; paintHand.pinch = false;
  eraseHand.present = false;
  var penPts = [];
  for (var hi = 0; hi < lms.length; hi++){
    var hlm = lms[hi], hm = mets[hi];
    /* 捏指改用 3D 距离（和 handMetrics 的 pinch 同一套）：旧的 2D 距离在手倾斜时会被
       投影压短/拉长，捏没捏住飘忽不定，画笔时落时断 */
    var pinching = d3(hlm, 4, 8) < d3(hlm, 0, 9) * 0.42;
    penPts.push({ x: (hlm[4].x + hlm[8].x) / 2, y: (hlm[4].y + hlm[8].y) / 2, pinch: pinching });
    /* 橡皮手的核心修复：旧判据有一条只看掌心朝向（palmOut > 0.55）的支路，
       不要求手指摊开、也不管这只手是不是正在捏指。她捏笔时手心半朝着镜头，
       这条支路就把捏着笔的手抢成橡皮擦——画笔落不下去，还可能反把已画的擦掉，
       这就是用户说的「画笔那一段手势有问题」。现在：捏指的手永远是笔；
       掌心支路必须同时有手指摊开的证据（弯曲低、≥2 指伸直、指尖分开）才算张掌橡皮 */
    var palmCand = !pinching && (isPalmOutStop(hm)
      || (hm.palmKnown && hm.palmOut > 0.55 && hm.avg < 0.40 && hm.extCount >= 2 && hm.spread > 0.44));
    var palmHold = !pinching && palmEraseOn && hm.palmKnown && hm.palmOut > 0.38 && hm.avg < 0.45;
    if ((palmCand || palmHold) && !eraseHand.present){
      eraseHand.present = true; eraseHand.x = hm.cx; eraseHand.y = hm.cy;
    }
  }
  if (penPts.length){
    var pp = penPts[0];
    if (penPts.length > 1 && penPts[0].pinch && penPts[1].pinch
        && Math.hypot(penPts[0].x - penPts[1].x, penPts[0].y - penPts[1].y) < 0.13){
      paintHand.x = (penPts[0].x + penPts[1].x) / 2;
      paintHand.y = (penPts[0].y + penPts[1].y) / 2;
      paintHand.pinch = true; paintHand.present = true;
    } else {
      var penSel = pp;
      for (var pi = 0; pi < penPts.length; pi++) if (penPts[pi].pinch){ penSel = penPts[pi]; break; }
      paintHand.x = penSel.x; paintHand.y = penSel.y;
      paintHand.pinch = penSel.pinch; paintHand.present = true;
    }
  }
  /* 挥手切工具已按需求整体去掉：不再追踪任何手的横扫轨迹，
     装饰阶段换工具只走画板 / 工具栏的按钮点击，手怎么挥都不会切走当前功能 */
  if (state.mode !== "hand") return;
  raw.lastUpdate = performance.now();
  if (mets.length === 0){
    /* 宽限：刚丢手 2 秒内保持上一状态，不立刻中断（识别抖动很常见） */
    if (lastBothAt && performance.now() - lastBothAt < HAND_GRACE_MS && raw.both){
      warnChip.classList.add("show");
      statusText.textContent = "摄像头双手 · 手暂时离开，2 秒内回来就能继续";
      return;
    }
    raw.present = false; raw.both = false; raw.engaged = false; raw.fist = false; raw.openPose = false;
    raw.toolL = ""; raw.toolR = "";
    stepViewFist(false);
    warnChip.classList.remove("show");
    statusChip.classList.remove("live");
    statusText.textContent = "摄像头双手 · 未检测到手";
    return;
  }
  /* 画面是镜像的：MediaPipe 的 Left 指画面右侧，按标签对位到影子手即可 */
  var a = mets[0], b = mets.length > 1 ? mets[1] : null;
  var left = a, right = b;
  if (b){
    if (a.label === "Right" && b.label === "Left"){ left = b; right = a; }
    else if (!a.label && !b.label && a.cx < b.cx){ left = b; right = a; }
  }
  raw.toolL = left ? left.tool : "";
  raw.toolR = right ? right.tool : "";
  raw.present = true;
  if (!b){
    /* 单手张掌也能停手：图 2 就是一只手五指张开朝镜头；
       单手虚拢、手背捧陶也能把「恢复操作」的候选先攒起来——以前单手路径只认虚拢，
       手背捧陶姿势（图二）在这条路上不产生任何候选，停手锁存就卡死在那儿 */
    if (isStrongPalmOut(a)){ palmVetoUntil = performance.now() + 450; latchStoppedNow(); }
    else if (isOpenPalm(a)) applyGestureCandidate("stopped");
    else if (isCuppedHand(a) || isHoldingHand(a)) applyGestureCandidate("operate");
    /* 只剩一只手时，单手握拳切视角照样成立（这正是「单手」握拳的用法） */
    stepViewFist(!exploreOn && state.phase !== "decorate" && isFistPose(a));
    /* 只剩一只手：先给 2 秒宽限保持塑形，超时才暂停；始终不降级成单手、不拿单手位置算形状 */
    if (lastBothAt && performance.now() - lastBothAt < HAND_GRACE_MS && raw.both){
      warnChip.classList.add("show");
      statusChip.classList.add("live");
      statusText.textContent = "摄像头双手 · 一只手暂时离开，2 秒内回来就能继续";
      return;
    }
    raw.both = false; raw.engaged = false; raw.fist = false; raw.openPose = false;
    warnChip.classList.add("show");
    statusChip.classList.add("live");
    statusText.textContent = "摄像头双手 · 只检测到一只手";
    return;
  }
  lastBothAt = performance.now();
  warnChip.classList.remove("show");
  /* 固定手势判定：任意一只手手心朝上 / 朝镜头摊开（或旧六条张掌全中）→ 停手；其余 → 操作。
     操作本来就要求双手一起捧着陶（手背朝上、手心朝里），所以一只手明确露出掌心就足够表达「我停了」。
     另有即时拦截 palmStopNow：掌心检出的当帧就断开塑形（见下方 stoppedNow），
     不等投票攒满——旧版光靠投票，从举起手心到票数攒够的那段时间陶还在跟着手走 */
  var palmStopNow = isOpenPalm(a) || isOpenPalm(b);
  if (palmStopNow) palmVetoUntil = performance.now() + 450;
  if (isStrongPalmOut(a) || isStrongPalmOut(b)) latchStoppedNow();
  applyGestureCandidate(palmStopNow ? "stopped" : "operate");
  /* 握拳只暂停塑形，不再转视角：旧版「双手握拳拖动 → 中点移动旋转场景」
     已按用户反馈删除——捏坯攥紧时双手很容易被读成握拳，视角会突然跟着手走。
     现在视角只认下面那个固定手势，其余任何手部移动都不碰相机。
     开洞阶段双手拇指朝下本身就是握拳的变体（四指蜷紧），同样排除在 fistNow 外 */
  var fistNow = a.avg > 0.85 && b.avg > 0.85 && !(state.stageIdx === 1 && a.thumbDown && b.thumbDown);
  raw.midX = (a.cx + b.cx) / 2;
  raw.fist = fistNow;
  if (fistNow){
    statusChip.classList.add("live");
    statusText.textContent = "摄像头双手 · 双手握拳，已暂停塑形（握住 0.8 秒会切视角，左上角有进度提示；只是攥一下不会切）";
  }
  /* ===== 固定视角手势（用户定的新方案）：任意一只手握拳保持 0.8 秒 → 视角切到下一个方位，
     方位角每次步进 45°、共 8 个方位循环。保持期间左上角有进度提示，攒满才切；
     触发一次后必须先松开拳头才能再切，避免保持着不动连切好几下。
     拉坯攥紧手确实可能握成拳，所以门槛拉到 0.8 秒：短暂攥一下只会暂停塑形，不切视角。
     装饰阶段不启用（捏指/张掌是笔和橡皮，握拳不该顺带把视角转走）；
     开洞的拇指朝下姿势已被 isFistPose 排除 */
  stepViewFist(!exploreOn && state.phase !== "decorate" && (isFistPose(a) || isFistPose(b)));
  /* 摄像头横向间距主导映射（不再用 dy 混入导致高低手时拉不细；[0.17, 0.50] 完整覆盖 [R_MIN, R_MAX]） */
  var spanX = Math.abs(a.cx - b.cx);
  raw.spacing = mapHandSpanToSpacing(spanX);
  var midY = (a.cy + b.cy) / 2;
  raw.mid = midY;
  raw.bandT = clamp((0.92 - midY) / 0.80, 0.02, 0.99);
  raw.handDiff = Math.abs(a.cy - b.cy);
  var curls = [0,1,2,3].map(function(f){ return (a.curls[f] + b.curls[f]) / 2; });
  var avg = (curls[0]+curls[1]+curls[2]+curls[3]) / 4;
  raw.curlAvg = avg;
  var eitherPinch = a.tool === "pinch" || b.tool === "pinch";
  raw.toolClass = eitherPinch ? "pinch"
    : (curls[0] > 0.72 && avg < 0.52) ? "hook"
    : avg < 0.25 ? "flat" : avg < 0.58 ? "cup" : "tips";
  /* ===== 开洞手势（用户录视频定的动作，替代旧的双手捏尖）=====
     双手各握成拳、四指蜷紧，只有大拇指伸直朝下（handMetrics 的 thumbDown，两只手都要），
     然后双手一起往下压——下压这个动作本身就是开洞：下压深度由双手中点高度换算
     （bandT：手在高位 ≈ 0.85、压到低位 ≈ 0.5；pressDepth = (0.74 - bandT)/0.20，
     抬着不动 = 0、压到底 = 1）。shapeStep 里 openPose 且 pressDepth 够深才真正压洞：
     只摆姿势不下压、或光把手举高，都不算开洞，门控状态在状态条和读数里写明 */
  raw.openPose = !!(a.thumbDown && b.thumbDown);
  raw.pressDepth = clamp((0.74 - raw.bandT) / 0.20, 0, 1);
  raw.both = true;
  /* 摄像头模式没有“按下”动作：双手入画即接触，与真实双手扶坯一致；
     但握拳时不算接触——双手攥死时先暂停，不能同时把坯捏变形；
     停手手势下同样不算接触：手还在画面里随便动，也不会再碰陶。
     停手有两层：一层是投票锁定的 handGesture=stopped；一层是掌心拦截——
     本帧检出手心朝上 / 朝镜头、或还在 450ms 保持期内，就算投票还没锁定也先断开，
     免得陶在投票攒满之前、或掌心读数抖动的空档里跟着手走 */
  var palmVetoNow = palmStopNow || performance.now() < palmVetoUntil;
  var stoppedNow = state.handGesture === "stopped" || palmVetoNow;
  raw.engaged = !fistNow && !stoppedNow;
  if (stoppedNow){
    statusChip.classList.add("live");
    statusText.textContent = palmVetoNow && state.handGesture !== "stopped"
      ? "摄像头双手 · 手心朝上 / 朝镜头，已暂停塑形（陶不跟手走）"
      : "摄像头双手 · 已停手（手背朝上、手心朝里捧陶恢复操作）";
  } else if (!fistNow){
    statusChip.classList.add("live");
    if (state.phase === "shape" && state.stageIdx === 1){
      /* 开洞阶段把门控状态直接写在状态条上：做没做对开洞手势一眼可见，
         不会再把「没做对动作」误会成「代码坏了」 */
      statusText.textContent = !raw.openPose
        ? "摄像头双手 · 开洞手势：双手握拳、只伸大拇指朝下，再一起往下压（摆好姿势不压不算）"
        : raw.pressDepth > 0.30
          ? "摄像头双手 · 开洞 ✓ 拇指朝下、正在下压，压洞中 " + Math.round(state.openDepth*100) + "%"
          : "摄像头双手 · 姿势对了 ✓ 现在双手一起往下压，压下去才开洞";
    } else {
      statusText.textContent = "摄像头双手 · 双手塑形中（" + TOOLS[effTool()].name + "）";
    }
  }
  updateGestureChip();
}

/* ================= 探索模式：退出工作模式，在小屋里逛逛 =================
   小陶匠由场景块建好（explorerRig），走动/相机/提示在 cottageTickFn 里逐帧跑；
   这里管进出模式、键盘、摇杆、轻点拾取和互动触发 */
var interactRay = (typeof THREE !== "undefined") ? new THREE.Raycaster() : null;
function walkPlayerTo(x, z, face, outbound){
  var arch = window.__cottageArch;
  if (!arch || titleOpen || carryAnim || !Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (!exploreOn) enterExplore();
  if (!exploreOn) return false;
  var route = arch.beginWalk(exPos, { x: x, z: z });
  if (!route) {
    showStagePop("暂时走不到", "挪开一点再试，或自己走过去。");
    return false;
  }
  var guideView = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  potterAutoTarget = { route: route, face: face, guideView: guideView, outbound: !!outbound };
  return true;
}
function enterExplore(){
  if (!threeOK || exploreOn) return;
  if (state.firing >= 0) { showStagePop("正在烧制", "等这一窑烧完，再去屋里逛逛。"); return; }
  if (state.viewing) exitView();
  if (state.mode === "hand") setMode("mouse");
  if (state.drawerOpen) setDrawer(false);
  $("collectionSection").classList.remove("open");
  hideGuide();
  $("stagePop").classList.remove("show");
  $("menuCard").classList.remove("show");
  exploreOn = true;
  applyCameraLens();
  document.body.classList.add("exploring");
  exVel.x = 0; exVel.z = 0; exCamPos = null;
  if (explorerRig){
    explorerRig.group.visible = true;
    explorerRig.group.position.set(exPos.x, -2.6, exPos.z);
    explorerRig.group.rotation.y = exFace;
  }
  if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) $("joyBase").classList.add("on");
  showStagePop("起身逛逛", window.matchMedia?.("(pointer: coarse)").matches
    ? "用左下角摇杆走动，拖动画面转身。走近门口就能去小院。"
    : "WASD 或方向键走动，拖动转身，靠近物件按 E。两扇门都通往小院。");
}
function exitExplore(){
  if (!exploreOn) return;
  exploreOn = false;
  applyCameraLens();
  if (exPos.z > 14) {
    exPos.x = 0; exPos.z = 5.8; exFace = Math.PI;
    exYaw = 0; exCamPos = null;
  }
  window.__cottageArch?.updateYardOcclusion(null);
  potterAutoTarget = null;
  document.body.classList.remove("exploring");
  exKeys = {}; joyVec.x = 0; joyVec.y = 0;
  exploreDrag = null; currentInteract = null;
  $("interactBtn").classList.remove("show");
  $("joyBase").classList.remove("on");
  if (explorerRig) explorerRig.group.visible = false;
}
$("exploreBtn").addEventListener("click", enterExplore);
$("exitExploreBtn").addEventListener("click", exitExplore);
/* 重置小人：用户只说「小人出问题了」没指明是哪种（走不动 / 卡住 / 消失都可能），
   这里给一条确定的恢复路径：位置、速度、朝向、相机全部回到出生点，抱着的陶不丢 */
$("exResetBtn").addEventListener("click", function(){
  potterAutoTarget = null; exYaw = 0; exPitch = 0.33; exDist = 10.5;
  exPos.x = 0; exPos.z = 5.8; exVel.x = 0; exVel.z = 0; exFace = Math.PI; exCamPos = null; exMoveK = 0;
  if (explorerRig){
    explorerRig.group.visible = true;
    explorerRig.group.position.set(exPos.x, -2.6, exPos.z);
    explorerRig.group.rotation.y = exFace;
    explorerRig.legL.rotation.x = 0; explorerRig.legR.rotation.x = 0;
  }
  showStagePop("小陶匠已复位", "人回到小屋中间了。WASD / 方向键（手机用摇杆）继续走；抱着陶的话，陶还在手里。");
});
function useExploreInteraction(){
  if (exploreOn && currentInteract && !carryAnim) currentInteract.action();
}
$("interactBtn").addEventListener("click", useExploreInteraction);
/* 轻点拾取：射线打中哪个可交互物件（或展示架上的作品）就触发哪个。
   探索模式下要走得够近（4.2 内）才算数，工作模式轻点不限距离 */
function pickInteractAt(clientX, clientY){
  if (!interactRay || !camera) return null;
  var rect = stageEl.getBoundingClientRect();
  var ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1));
  interactRay.setFromCamera(ndc, camera);
  /* 展示架上的作品先判：点中哪只就报哪只的名字（不然会被展示架整体那条先抢走） */
  if (shelfGroup && (!exploreOn || exPos.z <= 15)){
    var placed = shelfPlacedPieces();
    var meshes = placed.map(function(p){ return p.mesh; }).filter(Boolean);
    if (meshes.length){
      var hitsP = interactRay.intersectObjects(meshes, false);
      if (hitsP.length){
        var piece = placed[meshes.indexOf(hitsP[0].object)];
        if (piece){
          showStagePop(piece.name, "可在收藏架里旋转查看、改名和拍照。");
          return "piece";
        }
      }
    }
  }
  var objs = [];
  interactives.forEach(function(it){
    if (it.obj && (exploreOn ? isExploreItemAccessible(it, exPos) : !it.exploreOnly)) objs.push(it.obj);
  });
  var hits = interactRay.intersectObjects(objs, true);
  if (hits.length){
    var hitObj = hits[0].object;
    for (var i = 0; i < interactives.length; i++){
      var it2 = interactives[i];
      if (!it2.obj) continue;
      var o = hitObj, found = false;
      while (o){ if (o === it2.obj){ found = true; break; } o = o.parent; }
      if (found){
        if (exploreOn && Math.hypot(exPos.x - it2.x, exPos.z - it2.z) > 4.2){
          showStagePop("有点远", "走近一点再试——小陶匠的手够不着那么远。");
          return "far";
        }
        return it2;
      }
    }
  }
  return null;
}
function handleTapInteract(e){
  if (carryAnim) return;
  var picked = pickInteractAt(e.clientX, e.clientY);
  if (picked && picked !== "far" && picked !== "piece") picked.action();
}
/* 探索键盘：WASD / 方向键走动，E 互动，Esc 回拉坯台 */
window.addEventListener("keydown", function(e){
  if (!exploreOn || carryAnim || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  var tag = (document.activeElement && document.activeElement.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) return;
  if (document.querySelector("dialog[open],.metaModal.show,.guidecard.show,.casual-modal.show,.tycoon-drawer.open,.tycoon-result-modal.show,.drawer.open")) return;
  var k = (e.key || "").toLowerCase();
  if (k === "e"){ if (!e.repeat) useExploreInteraction(); return; }
  if (k === "escape"){ exitExplore(); return; }
  if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].indexOf(k) >= 0){
    exKeys[k] = true;
    if (k.indexOf("arrow") === 0) e.preventDefault();
  }
});
window.addEventListener("keyup", function(e){
  if (!exploreOn) return;
  exKeys[(e.key || "").toLowerCase()] = false;
});
/* 触屏摇杆：按住底座拖，knob 跟手，向量喂给 cottageTickFn 的走动 */
(function(){
  var base = $("joyBase"), knob = $("joyKnob"), joyId = null;
  function setKnob(dx, dy){
    knob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
  }
  function joyMove(e){
    var rect = base.getBoundingClientRect();
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var len = Math.hypot(dx, dy), max = 36;
    if (len > max){ dx = dx / len * max; dy = dy / len * max; }
    setKnob(dx, dy);
    joyVec.x = dx / max; joyVec.y = dy / max;
  }
  base.addEventListener("pointerdown", function(e){
    joyId = e.pointerId;
    try { base.setPointerCapture(e.pointerId); } catch (err) {}
    joyMove(e);
    e.preventDefault();
  });
  base.addEventListener("pointermove", function(e){ if (e.pointerId === joyId) joyMove(e); });
  function joyEnd(e){
    if (e.pointerId !== joyId) return;
    joyId = null; joyVec.x = 0; joyVec.y = 0; setKnob(0, 0);
  }
  base.addEventListener("pointerup", joyEnd);
  base.addEventListener("pointercancel", joyEnd);
  base.addEventListener("lostpointercapture", joyEnd);
  window.addEventListener("blur", function(){
    exKeys = {};
    exploreDrag = null;
    joyEnd({pointerId: joyId});
  });
})();

/* ================= 主循环（含帧率节流 + 低帧率自动降档保护 + 房间级渲染裁剪） ================= */
var lastT = performance.now();
var renderDue = createFramePacer();
var shadowDue = createShadowPacer();
document.addEventListener("visibilitychange", function(){
  lastT = performance.now();
  renderDue(lastT, 0);
  if (fpsWatchdog) fpsWatchdog.reset();
});
function syncQualityUI(){
  if (!threeOK || typeof perfState === "undefined") return;
  var pref = perfState.preference;
  var eff = perfState.preset;
  ["qualitySeg", "titleQualitySeg"].forEach(function(segId){
    var seg = $(segId);
    if (!seg) return;
    seg.querySelectorAll("[data-quality]").forEach(function(b){
      b.classList.toggle("on", b.getAttribute("data-quality") === pref);
    });
  });
  var qn = $("qualityNow");
  if (qn) qn.textContent = pref === "auto" ? ("自动（当前：" + eff.label + "）") : eff.label;
  var qh = $("qualityHint");
  if (qh){
    var statText = "";
    if (typeof renderer !== "undefined" && renderer && renderer.info && renderer.info.render){
      var calls = renderer.info.render.calls || 0;
      var tris = renderer.info.render.triangles || 0;
      var texs = (renderer.info.memory && renderer.info.memory.textures) || 0;
      statText = "｜当前渲染：" + calls + " Draw Calls · " + (tris / 10000).toFixed(1) + " 万面 · " + texs + " 张贴图";
    }
    qh.textContent = eff.desc + statText;
  }
  var tn = $("titleQualityNote");
  if (tn) tn.textContent = "当前：" + (pref === "auto" ? ("自动 → " + eff.label) : eff.label) + " · 低配电脑建议选「流畅」";
}
function applyQualityPreference(pref, opts){
  if (!threeOK || typeof perfState === "undefined") return;
  opts = opts || {};
  perfState = resolveActivePreset(pref, perfEnv);
  if (opts.automatic) perfState.preference = "auto";
  else writeSavedQualityPreference(perfState.preference);
  if (fpsWatchdog) fpsWatchdog.reset();
  reducedPixels = false;
  var p = perfState.preset;
  resizeStage();
  renderer.shadowMap.type = p.id === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.enabled = !!p.shadows;
  key.castShadow = !!p.shadows;
  if (key.shadow.mapSize.x !== p.shadowMapSize){
    key.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
    if (key.shadow.map){ key.shadow.map.dispose(); key.shadow.map = null; }
  }
  ambLight.intensity = (duskOn ? 0.30 : 0.42) + (p.ambientBoost || 0);
  if (typeof fill !== "undefined" && fill) fill.visible = !!p.roomLights;
  if (typeof lampParts !== "undefined"){
    lampParts.forEach(function(lp){
      if (lp && lp.light) lp.light.visible = !!p.roomLights && lampMode !== 2;
    });
  }
  if (window.__cottageArch && typeof window.__cottageArch.applyQualityPreset === "function"){
    window.__cottageArch.applyQualityPreset(p);
  }
  if (typeof window.__reloadCharacterTier === "function"){
    window.__reloadCharacterTier(p.characterTier);
  }
  syncQualityUI();
}
["qualitySeg", "titleQualitySeg"].forEach(function(segId){
  var seg = $(segId);
  if (!seg) return;
  seg.querySelectorAll("[data-quality]").forEach(function(btn){
    btn.addEventListener("click", function(){
      var nextPref = btn.getAttribute("data-quality") || "auto";
      applyQualityPreference(nextPref);
      if (typeof showStagePop === "function"){
        showStagePop("画质已切换 · " + perfState.preset.label, perfState.preset.desc);
      }
    });
  });
});
syncQualityUI();
var fpsWatchdog = threeOK ? createFpsWatchdog({
  thresholdFps: 38,
  lowSecondsRequired: 4,
  onDowngrade: function(fps){
    if (!perfState || perfState.preference !== "auto") return;
    // Cut fill rate first. Keep the original character and lighting unless
    // play remains severely frame-limited even with the smaller buffer.
    if (!reducedPixels) {
      reducedPixels = true;
      resizeStage();
      return;
    }
    if (fps >= 27) return;
    if (perfState.effectiveId === "high"){
      applyQualityPreference("balanced", { automatic: true });
      if (typeof showStagePop === "function") showStagePop("已自动切至「均衡」画质", "检测到帧率偏低（" + fps + " FPS），已自动降低像素比与阴影开销让画面更顺滑。");
    } else if (perfState.effectiveId === "balanced"){
      applyQualityPreference("fast", { automatic: true });
      if (typeof showStagePop === "function") showStagePop("已自动切至「极速流畅」", "已自动关闭实时阴影并启用 30 帧节能稳帧模式，可在设置随时调回。");
    }
  }
}) : null;

var drawCottage;
function renderCottage(warmUp){
  if (!drawCottage) drawCottage = createCottageLighting(THREE, scene, camera);
  drawCottage(renderer, exploreOn ? exPos : camera.position, perfState.effectiveId === "fast", warmUp);
}

function tick(now){
  requestAnimationFrame(tick);
  if (!threeOK) return;
  var sleeping = document.hidden;
  var capFps = sleeping ? 0 : titleCam.mode === "title" ? 30 : perfState.preset.frameCapFps;
  if (!renderDue(now, capFps)) {
    if (sleeping) {
      lastT = now;
      fpsWatchdog.reset();
    }
    return;
  }
  var frame = measureFrame((now - lastT) / 1000, false); lastT = now;
  var dt = Math.min(0.05, frame.elapsed);
  fpsWatchdog.sample(frame.sample, titleCam.mode !== "off" || capFps <= 30 || perfState.preference !== "auto");
  frameNo++;

  /* 摄像头模式下画面断流超时：宽限放到 2 秒，短暂抖动/丢帧不中断 */
  if (state.mode === "hand" && raw.both && now - raw.lastUpdate > 2000){
    raw.both = false; raw.engaged = false; raw.present = false;
  }

  /* 三个量的阻尼平滑 + 相对运动（速度）计算 */
  if (prevRaw && raw.both){
    var idt = Math.max(1/240, dt);
    sm.midVel = sm.midVel*0.75 + ((prevRaw.mid - raw.mid) / idt) * 0.25;         // 中点上升为正
    sm.spacingVel = sm.spacingVel*0.75 + ((raw.spacing - prevRaw.spacing) / idt) * 0.25;
  } else { sm.midVel *= 0.8; sm.spacingVel *= 0.8; }
  prevRaw = { mid:raw.mid, spacing:raw.spacing };
  var ks = 1 - Math.exp(-dt * (state.mode === "hand" ? 15 : 10)), kb = 1 - Math.exp(-dt * 14);
  sm.spacing += (raw.spacing - sm.spacing) * ks;
  sm.bandT += (raw.bandT - sm.bandT) * kb;
  sm.handDiff += (raw.handDiff - sm.handDiff) * ks;
  sm.curl += (raw.curlAvg - sm.curl) * ks;

  if (state.anim){
    state.anim.t += dt / 0.7;
    var u = Math.min(1, state.anim.t);
    var e = 1 - Math.pow(1 - u, 3);
    for (var i=0;i<SEG;i++) state.profile[i] = state.anim.from[i] + (state.anim.to[i] - state.anim.from[i]) * e;
    if (u >= 1) state.anim = null;
    refreshStats();
  }

  /* 探索模式下工作流程整体暂停：手势/鼠标输入不再改陶，角色走动在 cottageTickFn 里跑 */
  if (!exploreOn){
    pullStep(dt);
    stageStep(dt);
    shapeStep(dt);
    // A thin film of water catches the light as the hands touch the spinning clay.
    if (mat && !state.viewing && state.phase === "shape"){
      var wetness = raw.engaged && raw.both && !state.drawerOpen ? 1 : 0;
      var blend = 1 - Math.exp(-dt * (wetness ? 7 : 2));
      mat.clearcoat += (0.16 + wetness * 0.21 - mat.clearcoat) * blend;
      mat.roughness += (0.49 - wetness * 0.12 - mat.roughness) * blend;
      innerWallMat.clearcoat = mat.clearcoat;
      innerWallMat.roughness = mat.roughness;
    }
  }
  enforceSlope();   // 每帧兜底：无论哪条路径改了轮廓，过陡的台阶当帧就被压回去

  /* 转盘绝不因长按停转（用户对照视频明确要求）：上一版「落笔就冻结转盘」的做法改掉——
     按住塑形也好、按住画笔也好，只要「暂停转盘」没被手动关掉，转盘就一直以设定转速转。
     笔尖按住不动时陶从笔尖下转过去、画出一整圈环线，是真实拉坯/陶轮绘画本来的效果
     （视频里就是这样），不是 bug；真正的 bug 是笔碰到贴图接缝时落点乱跳画出的假圈，
     那条已在几何层根治（接缝重复顶点，见建网格处）+ 笔触记录层做了跨缝 unwrap（见 paintFrame），
     所以现在只有「真的按住不动让陶转过去」才会成圈，笔正常移动时不会再无故画满一圈 */
  if (spinning) spinning.rotation.y += (state.wheelOn && !state.viewing && !exploreOn) ? dt * (state.speed / 100) * 5.2 : 0;

  /* 视角：平滑趋近目标方位/俯仰；查看模式下没人拖动时缓慢自转，方便 360° 看 */
  if (state.viewing && !orbitDrag && !raw.fist) orbit.azT += dt * 10;
  var ko = 1 - Math.exp(-dt * 7);
  orbit.az += (orbit.azT - orbit.az) * ko;
  orbit.el += (orbit.elT - orbit.el) * ko;
  var azR = orbit.az * Math.PI / 180, elR = orbit.el * Math.PI / 180;
  /* 取景随坯长高自动调整：注视点 = 盘面 + 坯体世界高度的一半，拉成长颈瓶时顶部也不会出画 */
  var targetY = WHEEL_TOP_Y + state.heightFactor * H * POT_SCALE * 0.52;
  orbit.dist += (orbit.distT - orbit.dist) * ko;   // 滚轮改的是目标距离，这里平滑趋近
  var distEff = orbit.dist * (1 + (state.heightFactor - 1) * 0.35);
  var desX = Math.sin(azR) * Math.cos(elR) * distEff;
  var desY = targetY + Math.sin(elR) * distEff;
  var desZ = POT_Z + Math.cos(azR) * Math.cos(elR) * distEff;
  /* 相机活动盒（同步方案 A 西扩至 -12.6 / 南扩至 +15.0） */
  var camBehind = desZ < -6.4;
  camera.position.set(clamp(desX, -11.9, 10.2), clamp(desY, 0.3, 6.6), clamp(desZ, -7.0, 14.4));
  camera.lookAt(0, targetY, POT_Z);
  /* 变淡只作极端情况的保险，且只作用于后墙本身：浅绿/浅蓝材质现在被侧墙和前墙的装饰板共用，
     一起变淡会让正对着看的那面墙也变透明，所以从变淡名单里拿掉 */
  var wallOp = camBehind ? 0.10 : 1;
  [wallMat].forEach(function(m){ if (m) m.opacity = wallOp; });
  if (shelfGroup) shelfGroup.traverse(function(o){
    if (o.isMesh && o.material){ o.material.transparent = true; o.material.opacity = camBehind ? 0.14 : 1; }
  });

  /* 上架展示过场接管镜头（在工作相机算完之后覆盖，和探索模式同理）：
     对准新作所在的架格，镜头在架前约 3.6 处缓缓左右环绕，先 1.2 秒平滑推近再一直慢慢看；
     减少动态设置下不环绕、只固定正对着展示 */
  if (showcase.active && showcase.piece && !exploreOn){
    showcase.t += dt;
    var sl2 = shelfSlots[showcase.slotIdx] || { x: 0, y: 1.35 };
    var scx = sl2.x, scy = sl2.y + 0.42, scz = -7.22;
    var easeIn = Math.min(1, showcase.t / 1.2); easeIn = easeIn * easeIn * (3 - 2 * easeIn);
    var sway = (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) ? 0 : Math.sin(showcase.t * 0.38) * 0.5;
    var sdist = 4.6 - easeIn * 1.1;
    camera.position.set(scx + Math.sin(sway) * sdist, scy + 0.5, scz + Math.cos(sway) * sdist);
    camera.lookAt(scx, scy, scz);
  }

  /* 鼠标模式的操作反馈（影子手已删）：只剩指尖小点 + 细圈贴在坯体两侧，跟着间距和高度走，不遮陶；
     摄像头模式陶上同样不叠任何假手 */
  var tool = TOOLS[effTool()];
  var bandR = profileAt(sm.bandT);
  var bandY = sm.bandT * H * state.heightFactor;
  /* 指尖点活在世界坐标里：bandR / bandY 是坯体本地量，先换成世界量
     （半径 × POT_SCALE、高度 = 盘面高 + 本地高 × POT_SCALE）再喂进去 */
  var dotsOn = state.mode === "mouse" && raw.both && state.phase === "shape" && state.firing < 0 && !state.viewing && !exploreOn;
  [cursorDotL, cursorDotR].forEach(function(cd){
    if (!cd) return;
    cd.group.visible = dotsOn;
    if (dotsOn){
      cd.group.position.set(cd.side * (bandR * POT_SCALE + 0.02), WHEEL_TOP_Y + bandY * POT_SCALE, POT_Z + bandR * POT_SCALE * 0.62);
      cd.group.lookAt(camera.position);
      var ds = raw.engaged ? 0.82 : 1.0;
      cd.group.scale.setScalar(ds);
    }
  });
  /* 画笔：笔尖点住不动时，转盘转动让陶面 UV 每帧变化，paintFrame 逐帧补点，线就绕陶一圈；
     摄像头模式下先由 handPaintStep 把捏指的手位移变成落笔/抬笔和笔尖位置 */
  handPaintStep();
  if (paintHeld) paintFrame();
  /* 绘画虚影：摄像头模式下跟着食指尖走（捏不捏都先预览落点）；离开装饰阶段自动隐藏 */
  if (paintGhost){
    if (state.phase !== "decorate") paintGhost.visible = false;
    else if (state.mode === "hand"){
      /* 虚影跟着手走、捏不捏都先预览落点：掌心橡皮擦时跟掌心（红色橡皮圈），
         否则跟捏指点；手离开画面就藏起来。装饰阶段不再用停手状态挡虚影——
         掌心在这一阶段是橡皮擦，不是停手。
         手位先过一层平滑再喂射线：原始捏指点逐帧抖动，射线在陶身边缘进进出出，
         虚影跟着一闪一闪；平滑后落点稳住，配合 updatePaintGhost 的落空宽限，虚影常驻可见 */
      var gSrc = eraseHand.present ? eraseHand : (paintHand.present ? paintHand : null);
      if (gSrc){
        var gx = (1 - gSrc.x) * 2 - 1, gy = -(gSrc.y * 2 - 1);
        if (!ghostSmNdc) ghostSmNdc = new THREE.Vector2(gx, gy);
        else { ghostSmNdc.x += (gx - ghostSmNdc.x) * 0.5; ghostSmNdc.y += (gy - ghostSmNdc.y) * 0.5; }
        updatePaintGhost(ghostSmNdc);
      } else { ghostSmNdc = null; paintGhost.visible = false; }
    }
  }

  if (bandRing){
    var active = dotsOn && raw.engaged && !state.drawerOpen;
    bandRing.material.opacity += ((active ? 0.85 : 0) - bandRing.material.opacity) * (1 - Math.exp(-dt*10));
    bandRing.position.x = potGroup ? potGroup.position.x : 0;
    bandRing.position.y = WHEEL_TOP_Y + bandY * POT_SCALE;
    bandRing.position.z = POT_Z;
    var br = (bandR + 0.05) * POT_SCALE;
    bandRing.scale.set(br, br, 1);
  }

  if (state.firing >= 0){
    state.firing += frame.elapsed / (firingManual ? 6 : 4.4);   // 手动入窑约 6 秒；旧过场时长只剩兜底
    var f = Math.min(1, state.firing);
    var heat = kilnProgress(f);
    var glow = heat.glow;
    if (firingManual){
      /* 手动烧制没有过场画面：窑炉本体的火光 + 顶部窑温条就是进度 */
      if (kilnGlowMat) kilnGlowMat.opacity = glow * (0.88 + 0.055 * Math.sin(56 * f) + 0.025 * Math.sin(92 * f));
      var ftv = $("fireTempVal");
      if (ftv){
        ftv.textContent = heat.temperature + "°C";
        var sub = ftv.parentElement.nextElementSibling;
        var percent = Math.round(f * 100);
        var description = "· " + heat.stage + " " + percent + "%";
        if (sub && sub.textContent !== description) sub.textContent = description;
        $("fireChip").style.setProperty("--kiln-progress", percent + "%");
      }
    } else {
      if (mat) mat.emissive.setRGB(glow * 0.85, glow * 0.28, glow * 0.05);
      if (innerWallMat) innerWallMat.emissive.setRGB(glow * 0.85, glow * 0.28, glow * 0.05);
    }
    if (f >= 1){ state.firing = -1; finishFiring(); }
  }
  /* 抱着陶时不在探索模式就把陶藏起来，不让它悬空浮在工作台画面里；
     跟随位置和抱姿的覆盖在 cottageTickFn 之后做（见下方），因为 cottageTickFn 里的
     走动摆臂会把手臂角度整个覆写——以前抱姿写在它前面，每帧都被走动动画盖掉，
     手臂根本没抱住，陶又离身体太近，才会嵌进身体里 */

  /* 定中心的可视化：泥团没定中时整团偏着转（potGroup 偏离转盘心，跟着转盘绕圈），
     定中心进度越满偏得越少，归零时正好回到正中、转得笔直 */
  if (potGroup) potGroup.position.x = (state.centerOff || 0) * 0.06;
  var wobbleAmp = state.stability < 20 ? (20 - state.stability) / 20 * 0.035 : 0;
  if (state.stageIdx === 0 && state.phase === "shape") wobbleAmp += (state.centerOff || 0) * 0.045;
  if (potGroup) potGroup.rotation.z = wobbleAmp ? Math.sin(now * 0.011) * 0.02 : 0;
  if (titleCam.mode !== "title" && !(exploreOn && yardScene.exteriorOnly)) {
    if (updatePotGeometry) updatePotGeometry(exploreOn ? 0 : wobbleAmp, now);
    if (!exploreOn && frameNo % 5 === 0) refreshReadout();
  }
  if (state.drawerOpen && frameNo % 30 === 0) syncQualityUI();
  /* 小动画队列（开门、拨时钟、窑火、摸猫……）：工作和探索模式都跑 */
  for (var fxi = fxList.length - 1; fxi >= 0; fxi--){
    var fx = fxList[fxi];
    fx.t += frame.elapsed;
    var fk = Math.min(1, fx.t / fx.dur);
    fx.step(fk);
    if (fk >= 1){ fxList.splice(fxi, 1); if (fx.done) fx.done(); }
  }
  /* 小屋逐帧钩子：猫呼吸常开；探索时接管相机（在 orbit 相机算完之后覆盖） */
  if (cottageTickFn) {
    for (var tickIndex = 0; tickIndex < frame.steps; tickIndex++){
      cottageTickFn(frame.step, now - 1000 * frame.step * (frame.steps - tickIndex - 1));
    }
  }
  /* GLB 骨骼角色待机动画钩子（呼吸、摆尾、微晃等） */
  if (typeof window.__glbTickFn === "function") window.__glbTickFn(dt, now);
  /* 标题镜头钩子（所有相机覆盖的最后一棒）：开始界面时停在门外，进店/回菜单时沿路径穿门 */
  if (titleCamFn) titleCamFn(now);
  /* 端着托盘时（必须在 cottageTickFn 之后覆盖，它刚按走动摆过手臂）：
     托盘跟在身前 CARRY_DIST 处、双手前伸向内托住托盘——手臂角度每帧钉死成托举姿势，
     走路时也不摆臂、不垂手。过场动画进行中位置由动画控制，这里只管姿势不管位置 */
  if (carryMesh) carryMesh.visible = exploreOn;
  if (carryMesh && explorerRig && exploreOn){
    if (!carryAnim){
      var cf = exFace;
      var anchor = window.__potterHandAnchor;
      var liftK = Math.min(1, Math.max(0, (now - carryPickupStartAt) / 360));
      var liftEase = 1 - Math.pow(1 - liftK, 3);
      var liftDrop = (1 - liftEase) * 0.45;
      if (explorerRig.hasSkeletalAnim && anchor && anchor.valid){
        // 精确托在玩家双掌骨骼中点正上方，告别悬空与错位
        carryMesh.position.set(anchor.x, anchor.y - liftDrop, anchor.z);
      } else {
        carryMesh.position.set(exPos.x + Math.sin(cf) * CARRY_DIST, CARRY_Y - liftDrop, exPos.z + Math.cos(cf) * CARRY_DIST);
      }
      carryMesh.rotation.y = cf;
    }
    /* 旧积木小人兜底手臂托举 */
    if (!explorerRig.glbRoot){
      explorerRig.armL.rotation.x = -1.24; explorerRig.armL.rotation.z = 0.34;
      explorerRig.armR.rotation.x = -1.24; explorerRig.armR.rotation.z = -0.34;
    }
  } else if (explorerRig && !explorerRig.glbRoot){
    explorerRig.armL.rotation.z = 0;
    explorerRig.armR.rotation.z = 0;
  }
  /* 房间级渲染与灯光休眠裁剪：拉坯工作态隐藏二/三期大厅与室外庭院，省掉无用 Draw Call 与点光源 */
  if (window.__cottageArch && typeof window.__cottageArch.updateRoomCulling === "function"){
    window.__cottageArch.updateRoomCulling(!!exploreOn, exPos, titleCam.mode !== "off" || yardScene.exteriorOnly);
  }
  var shadowView = titleCam.mode !== "off" ? titleCam.mode :
    !exploreOn ? "wheel" : yardScene.exteriorOnly ? "yard" : "room";
  renderer.shadowMap.autoUpdate = shadowDue(now, perfState, shadowView);
  // Draw the exterior first, then allow local characters to join the shader
  // warm-up. Never hold the menu for a missing or slow network asset.
  if (!titleLiveMarked && warmDeadline && (explorerRig.glbRoot || now >= warmDeadline)) {
    renderCottage(true);
    titleLiveMarked = true;
    var tsEl = $("titleScreen");
    if (tsEl && !tsEl.classList.contains("boot-error")) tsEl.classList.add("ts-live");
  } else {
    renderCottage();
    if (!warmDeadline) warmDeadline = performance.now() + 550;
  }
}
feedVirtual();
if (mat) refreshPotTexture();   // 一进页面陶面就带拉坯纹理贴图，转动看得见
onStageChange();
refreshStats();
renderCollection();
updateCamViewUI();
setCamPipSize(state.camPipW);

/* ---- 「手里这只」的判定与引导（防残留状态误拦 / 真抱陶时一键带去窑炉或展示架）---- */
function playerCarrying(){
  if (carryState !== "toKiln" && carryState !== "toShelf") return false;
  if (carryAnim) return true;
  return !!carryMesh;
}
function clearStaleCarry(){
  if (carryState === "done") carryState = "";
  else if ((carryState === "toKiln" || carryState === "toShelf") && !carryMesh && !carryAnim) carryState = "";
}
function showCarryBlockPop(nextLabel){
  var dest = carryState === "toKiln" ? "窑炉" : "展示架";
  var btnLabel = carryState === "toKiln" ? "🔥 去窑炉处理手里这只" : "🏺 去展示架处理手里这只";
  showStagePopAction(
    "先忙完手里这只",
    "你正端着一只陶——先把它送到<b>" + dest + "</b>处理完，再来" + nextLabel + "。点下面的按钮，小陶匠会带你过去。",
    btnLabel,
    guideToCarryTarget
  );
}
function guideToCarryTarget(){
  if (!exploreOn) enterExplore();
  if (!exploreOn) return;
  var tx, tz, sx, sz, popTitle, popNext;
  if (carryState === "toKiln"){
    tx = KILN_STATION.x; tz = KILN_STATION.z; sx = KILN_STATION.approach.x; sz = KILN_STATION.approach.z;
    popTitle = "去窑炉";
    popNext = "跟着小陶匠走——到窑炉前按 <b>E</b>，把手里这只送进窑里烧。";
  } else {
    tx = 0; tz = -7.1; sx = 0; sz = -4.55;
    popTitle = "去展示架";
    popNext = "跟着小陶匠走——到展示架前按 <b>E</b>，把手里这只摆上架。";
  }
  if (walkPlayerTo(sx, sz, Math.atan2(tx - sx, tz - sz))) showStagePop(popTitle, popNext);
}

/* ================= 开始界面 · 本地存档（3 槽）· 成就系统 =================
   存档与成就记在浏览器 localStorage 里（本机保存）：槽位记收藏架成品（完整轮廓与笔触，可复原上架）、
   自定义釉色、摸猫次数与成就；菜单「💾 存档」随时手动存。成就解锁时右上角飘小卡片，不打断游玩。 */
var META_LS_SLOTS = "xiaotaowu_slots_v1";
var META_LS_META = "xiaotaowu_meta_v1";
function metaKey(base){ return scopedStorageKey(base); }
var KILN_CHANGE_GLAZES = { langyao: 1, qiepi: 1, chayemo: 1, tenmoku: 1, peacock: 1 };
var ACHIEVEMENTS = [
  { id: "firstKiln",  icon: "🔥", name: "初窑",        desc: "第一次把陶送进窑里，烧成出窑" },
  { id: "firstPaint", icon: "🎨", name: "初落一笔",    desc: "第一次在陶坯外壁彩绘或盖章，并烧成出窑" },
  { id: "kilnChange", icon: "✨", name: "意外的惊喜",  desc: "用窑变釉烧出一件成品（郎窑红 / 茄皮紫 / 茶叶末 / 天目黑 / 孔雀蓝）" },
  { id: "cat10",      icon: "🐾", name: "猫的认可",    desc: "摸猫 10 次" },
  { id: "shelf3",     icon: "🪴", name: "小有陈列",    desc: "收藏架摆上 3 件作品" },
  { id: "shelfFull",  icon: "🏺", name: "小小展览馆",  desc: "收藏架摆满 6 件作品" }
];
var metaStore = { ach: {}, catPets: 0, firedOnce: false, activeSlot: 0 };
var saveSlots = [null, null, null];
var titleOpen = true;
var hasStartedSession = false;
function lsGet(k){ try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function lsSet(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function metaLoadStore(){
  metaStore = { ach: {}, catPets: 0, firedOnce: false, activeSlot: 0 };
  saveSlots = [null, null, null];
  var m = lsGet(metaKey(META_LS_META));
  if (m){ metaStore.ach = m.ach || {}; metaStore.catPets = m.catPets || 0; metaStore.firedOnce = !!m.firedOnce; metaStore.activeSlot = m.activeSlot || 0; }
  var s = lsGet(metaKey(META_LS_SLOTS));
  if (s && s.length) saveSlots = [s[0] || null, s[1] || null, s[2] || null];
}
function metaPersist(){ lsSet(metaKey(META_LS_META), metaStore); }
function changeSlot(index, next){
  try {
    if (persistSlots(localStorage, metaKey(META_LS_SLOTS), saveSlots, index, next)) {
      if (!hasStartedSession) emitEngineEvent("collection", { saved: true });
      return true;
    }
  } catch (_) { /* Access to localStorage can itself be disabled. */ }
  metaToast("没有写入本机存档", "请检查浏览器存储权限和可用空间，原存档仍保留。", "!", true);
  return false;
}
function displayedArt(options){
  return selectDisplayedArt({
    activeAccount: "local", account: "local",
    started: hasStartedSession, includeSaved: options?.includeSaved,
    saved: saveSlots[mostRecentSlot() - 1], collection, catalog: GLAZES, limit: SHELF_MAX
  });
}
function achDef(id){ for (var i = 0; i < ACHIEVEMENTS.length; i++) if (ACHIEVEMENTS[i].id === id) return ACHIEVEMENTS[i]; return null; }
function achCount(){ return ACHIEVEMENTS.filter(function(a){ return !!metaStore.ach[a.id]; }).length; }
function metaToast(title, desc, icon, info){
  var box = $("achToastBox"); if (!box) return;
  var el = document.createElement("div");
  el.className = "achtoast" + (info ? " info" : "");
  el.innerHTML = "<span class=\"at-ico\"></span><span><p class=\"at-t\"></p><p class=\"at-d\"></p></span>";
  el.querySelector(".at-ico").textContent = icon || "🏆";
  el.querySelector(".at-t").textContent = title;
  el.querySelector(".at-d").textContent = desc || "";
  box.appendChild(el);
  setTimeout(function(){ el.classList.add("out"); setTimeout(function(){ if (el.parentNode) el.parentNode.removeChild(el); }, 450); }, 4600);
  while (box.children.length > 3) box.removeChild(box.firstChild);
}
function unlockAch(id){
  if (metaStore.ach[id]) return;
  metaStore.ach[id] = Date.now(); metaPersist();
  var a = achDef(id);
  if (a) metaToast("成就解锁 · " + a.name, a.desc, a.icon, false);
  renderAchWall(); refreshTitle();
}
function metaOnCatPet(){
  metaStore.catPets++; metaPersist();
  if (metaStore.catPets >= 10) unlockAch("cat10");
}
function metaOnFired(piece){
  if (!metaStore.firedOnce){ metaStore.firedOnce = true; metaPersist(); }
  unlockAch("firstKiln");
  if (piece && KILN_CHANGE_GLAZES[piece.glaze]) unlockAch("kilnChange");
  if (piece && ((piece.decorLayers && piece.decorLayers.length) || (piece.paintStrokes && piece.paintStrokes.length))) unlockAch("firstPaint");
}
function checkMetaPoll(){
  if (typeof shelfPlacedPieces === "function"){
    var sc = shelfPlacedPieces().length;
    if (sc >= 3) unlockAch("shelf3");
    if (sc >= 6) unlockAch("shelfFull");
  }
}
setInterval(checkMetaPoll, 1200);
/* ---- 存档读写 ---- */
function buildSave(){
  var pieces = [], idxById = {};
  function addPiece(p, isCur){
    if (!p) return;
    if (idxById[p.id] != null){ if (isCur) pieces[idxById[p.id]].isCurrent = true; return; }
    idxById[p.id] = pieces.length;
    pieces.push(writeArtwork(p, isCur));
  }
  collection.forEach(function(p){ addPiece(p, false); });
  addPiece(currentPiece, true);
  return {
    v: 3, savedAt: Date.now(),
    pieces: pieces,
    customGlaze: GLAZES.custom ? { name: GLAZES.custom.name, wet: GLAZES.custom.wet, fired: GLAZES.custom.fired, rough: GLAZES.custom.rough } : null,
    ach: Object.keys(metaStore.ach).filter(function(id){ return !!achDef(id); }),
    catPets: metaStore.catPets
  };
}
function writeSlot(n, silent){
  if (!hasStartedSession) return;
  if (!changeSlot(n - 1, buildSave())) return;
  metaStore.activeSlot = n; metaPersist();
  renderSlots(); refreshTitle();
  if (!silent) metaToast("已保存到存档 " + n, slotSummary(saveSlots[n - 1]), "💾", true);
}
function mostRecentSlot(){
  var best = 0, bt = -1;
  saveSlots.forEach(function(s, i){ if (s && s.savedAt > bt){ bt = s.savedAt; best = i + 1; } });
  return best;
}
function slotBriefLabel(sv){
  if (!sv) return "空存档";
  var total = (sv.pieces || []).length;
  var onShelf = Math.min(SHELF_MAX, (sv.pieces || []).filter(function(p){ return p.onShelf; }).length);
  return "成品 " + total + " 件（架上 " + onShelf + "）";
}
function slotSummary(sv){
  if (!sv) return "空的";
  var onShelf = Math.min(SHELF_MAX, (sv.pieces || []).filter(function(p){ return p.onShelf; }).length);
  var validAch = (sv.ach || []).filter(function(id){ return !!achDef(id); }).length;
  return "成品 " + (sv.pieces || []).length + " 件（架上 " + onShelf + "）· 摸猫 " + (sv.catPets || 0) + " 次 · 成就 " + validAch + " / " + ACHIEVEMENTS.length;
}
function clearShelfMeshes(){
  if (!(threeOK && shelfGroup)) return;
  var placed = shelfPlacedPieces();
  placed.forEach(function(p){
    if (!p.mesh) return;
    shelfGroup.remove(p.mesh);
    releasePieceMesh(p.mesh);
    p.mesh = null;
  });
}
function applySave(sv){
  if (showcase.active) endShowcase(false);
  if (storyDoorSet) storyDoorSet(false, true);
  clearShelfMeshes();
  resetClay();
  var savedArt = restoreArtworkSet(sv, GLAZES, SHELF_MAX);
  collection = savedArt.collection; currentPiece = savedArt.currentPiece; viewingPiece = null;
  if (sv.customGlaze) GLAZES.custom = { name: sv.customGlaze.name, wet: sv.customGlaze.wet, fired: sv.customGlaze.fired, rough: sv.customGlaze.rough };
  collection.forEach(function(p){
    if (p.onShelf){
      if (threeOK && shelfGroup){ p.mesh = makeShelfMesh(p); shelfGroup.add(p.mesh); }
    }
  });
  if (sv.ach) sv.ach.forEach(function(id){ if (achDef(id) && !metaStore.ach[id]) metaStore.ach[id] = sv.savedAt || Date.now(); });
  if (sv.catPets && sv.catPets > metaStore.catPets) metaStore.catPets = sv.catPets;
  metaPersist();
  renderCollection();
  $("resultCard").classList.remove("show");
  renderAchWall();
  checkMetaPoll();
}
function resetProgress(){
  if (showcase.active) endShowcase(false);
  if (storyDoorSet) storyDoorSet(false, true);
  clearShelfMeshes();
  collection = []; currentPiece = null; viewingPiece = null;
  renderCollection();
  $("resultCard").classList.remove("show");
  clearStaleCarry();
  try { if (state.firing < 0 && !playerCarrying()) $("resetBtn").click(); } catch (e) {}
}
function canSwitchSave(){
  clearStaleCarry();
  if (carryAnim){ metaToast("陶器还在移动", "稍等一下，再切换存档。", "!", true); return false; }
  if (carryState === "toPickup"){ metaToast("新作还在窑里", "先取出作品，收藏好再切换存档。", "!", true); return false; }
  if (state.firing >= 0){ metaToast("窑里正烧着陶", "等这一窑烧完，再切换存档", "🔥", true); return false; }
  if (playerCarrying()){ metaToast("手里还抱着陶", "先把抱着的陶入窑或摆上架，再切换存档", "🏺", true); return false; }
  return true;
}
function loadSlot(n){
  var sv = saveSlots[n - 1];
  if (!sv) return;
  if (!canSwitchSave()) return;
  applySave(sv);
  metaStore.activeSlot = n; metaPersist();
  closeMetaModal("slotsModal"); refreshTitle();
  if (titleOpen) enterGame();
  else metaToast("已读取存档 " + n, slotSummary(sv), "📖", true);
}
/* ---- 面板与渲染 ---- */
function openMetaModal(id){ var m = $(id); if (m) m.classList.add("show"); }
function closeMetaModal(id){ var m = $(id); if (m) m.classList.remove("show"); }
function fmtTime(ts){
  try { return new Date(ts).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }); }
  catch (e) { return ""; }
}
function renderSlots(){
  var list = $("slotList"); if (!list) return;
  list.innerHTML = "";
  saveSlots.forEach(function(sv, i){
    var n = i + 1;
    var card = document.createElement("div");
    card.className = "slotcard" + (metaStore.activeSlot === n && sv ? " active" : "");
    var head = document.createElement("div"); head.className = "sl-head";
    var nm = document.createElement("span"); nm.className = "sl-name";
    nm.textContent = "存档 " + n + (metaStore.activeSlot === n && sv ? " · 当前" : "");
    var tm = document.createElement("span"); tm.className = "sl-time";
    tm.textContent = sv ? fmtTime(sv.savedAt) : "";
    head.appendChild(nm); head.appendChild(tm); card.appendChild(head);
    var meta = document.createElement("div"); meta.className = "sl-meta";
    meta.textContent = sv ? slotSummary(sv) : "空的 · 还没有记录";
    card.appendChild(meta);
    var btns = document.createElement("div"); btns.className = "sl-btns";
    function armable(btn, label, fn){
      btn.addEventListener("click", function(){
        if (btn.dataset.armed){
          btn.dataset.armed = ""; btn.textContent = label; btn.classList.remove("armed"); fn();
        } else {
          btn.dataset.armed = "1"; btn.textContent = "再点一次确认"; btn.classList.add("armed");
          setTimeout(function(){ btn.dataset.armed = ""; btn.textContent = label; btn.classList.remove("armed"); }, 3000);
        }
      });
    }
    if (sv){
      var loadB = document.createElement("button"); loadB.type = "button"; loadB.className = "btn small primary"; loadB.textContent = "读取";
      loadB.addEventListener("click", function(){ loadSlot(n); });
      btns.appendChild(loadB);
      if (hasStartedSession){
        var saveB = document.createElement("button"); saveB.type = "button"; saveB.className = "btn small"; saveB.textContent = "保存（覆盖）";
        armable(saveB, "保存（覆盖）", function(){ writeSlot(n); });
        btns.appendChild(saveB);
      }
      var delB = document.createElement("button"); delB.type = "button"; delB.className = "btn small ghost"; delB.textContent = "删除";
      armable(delB, "删除", function(){
        if (!changeSlot(n - 1, null)) return;
        if (metaStore.activeSlot === n){ metaStore.activeSlot = 0; metaPersist(); }
        renderSlots(); refreshTitle();
        metaToast("存档 " + n + " 已删除", "这个位置空出来了", "🗑", true);
      });
      btns.appendChild(delB);
    } else if (hasStartedSession){
      var saveB2 = document.createElement("button"); saveB2.type = "button"; saveB2.className = "btn small primary"; saveB2.textContent = "把当前进度存到这里";
      saveB2.addEventListener("click", function(){ writeSlot(n); });
      btns.appendChild(saveB2);
    }
    card.appendChild(btns);
    list.appendChild(card);
  });
}
function renderAchWall(){
  var grid = $("achGrid"); if (!grid) return;
  grid.innerHTML = "";
  ACHIEVEMENTS.forEach(function(a){
    var t = metaStore.ach[a.id];
    var card = document.createElement("div");
    card.className = "achcard " + (t ? "got" : "locked");
    var ico = document.createElement("span"); ico.className = "ac-ico"; var badge = {firstKiln:"fire",firstPaint:"pen",kilnChange:"star",cat10:"paw",shelf3:"pot",shelfFull:"shelf"};
    ico.innerHTML = atelierIcon(badge[a.id] || "medal");
    ico.setAttribute("role","img"); ico.setAttribute("aria-label", t ? "已达成" : "待解锁");
    var main = document.createElement("div");
    var nm = document.createElement("p"); nm.className = "ac-name"; nm.textContent = a.name;
    var ds = document.createElement("p"); ds.className = "ac-desc";
    var extra = "";
    if (!t && a.id === "cat10") extra = "（已摸 " + Math.min(metaStore.catPets, 10) + " / 10 次）";
    if (!t && a.id === "shelf3" && typeof shelfPlacedPieces === "function") extra = "（架上 " + shelfPlacedPieces().length + " / 3 件）";
    if (!t && a.id === "shelfFull" && typeof shelfPlacedPieces === "function") extra = "（架上 " + shelfPlacedPieces().length + " / 6 件）";
    ds.textContent = a.desc + extra;
    main.appendChild(nm); main.appendChild(ds);
    if (t){
      var dt = document.createElement("p"); dt.className = "ac-date";
      dt.textContent = "已解锁 · " + fmtTime(t);
      main.appendChild(dt);
    }
    card.appendChild(ico); card.appendChild(main);
    grid.appendChild(card);
  });
  var sub = $("achWallSub");
  if (sub) sub.textContent = "已解锁 " + achCount() + " / " + ACHIEVEMENTS.length + " · 摸猫 " + metaStore.catPets + " 次";
}
function refreshTitle(){
  var slot = mostRecentSlot();
  var canContinue = hasStartedSession || Boolean(slot);
  $("tsContinue").hidden = !canContinue;
  $("tsNew").classList.toggle("primary", !canContinue);
  $("tsNew").querySelector(".tb-t").textContent = canContinue ? "开始新局" : "开始做陶";
  $("tsContinueSub").textContent = hasStartedSession ? "回到当前作品"
    : slot ? "存档 " + slot + " · " + slotBriefLabel(saveSlots[slot - 1]) : "";
  $("tsAchSub").textContent = achCount() + "/" + ACHIEVEMENTS.length;
}
/* ---- 进店 / 回门口 ---- */
function finishEnter(ts){
  if (!titleOpen) return;
  ts.classList.add("gone"); ts.classList.remove("entering");
  ts.style.opacity = ""; ts.style.transition = "";
  titleOpen = false; titleCam.mode = "off";
  hasStartedSession = true;
  emitEngineEvent("collection", { count: collection.length, shelfCount: shelfPlacedPieces().length });
  emitEngineEvent("title", { open: false });
  if (carryState === "toPickup") guideToPickup();
  else if (playerCarrying() && !carryAnim) enterExplore();
  document.body.classList.remove("at-title");
  document.querySelector(".wrap").inert = false;
  $("metaHomeBtn").focus({ preventScroll: true });
}
function enterGame(){
  var ts = $("titleScreen");
  if (!titleOpen || !ts.classList.contains("ts-live") || ts.classList.contains("entering") || ts.classList.contains("uiwait")) return;
  var rm = false;
  try { rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  /* 有 3D 场景时不淡入切换：菜单先退场，镜头从门外推进、穿过店门进屋，
     镜头到位（titleCam.onDone）后才撤下标题层 */
  if (threeOK && titleCamFn && !rm){
    ts.classList.add("entering");
    titleCam.mode = "enter"; titleCam.startedAt = performance.now(); titleCam.doorStartAngle = doorAngle;
    titleCam.onDone = function(){ finishEnter(ts); };
    return;
  }
  /* 无 3D / 减少动态：退回短淡出，别卡住进不去 */
  ts.classList.add("entering");
  ts.style.transition = "opacity .3s ease"; ts.style.opacity = "0";
  setTimeout(function(){ finishEnter(ts); }, rm ? 60 : 320);
}
function showTitle(){
  if (titleOpen) return;
  var ts = $("titleScreen");
  setDrawer(false);
  hideGuide();
  $("collectionSection").classList.remove("open");
  if (state.viewing) exitView();
  if (state.mode === "hand") setMode("mouse");
  if (exploreOn) exitExplore();
  ["stagePop", "shapePanel", "menuCard"].forEach(function(id){
    var el = $(id); if (el) el.classList.remove("show");
  });
  ts.classList.remove("gone"); ts.style.opacity = ""; ts.style.transition = ""; titleOpen = true;
  document.body.classList.add("at-title");
  document.querySelector(".wrap").inert = true;
  emitEngineEvent("title", { open: true });
  refreshTitle(); renderAchWall(); renderSlots();
  var rm = false;
  try { rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  if (threeOK && titleCamFn && !rm){
    /* 镜头倒着出门：先藏菜单，飞到门外停稳了再亮出来 */
    ts.classList.add("uiwait");
    titleCam.mode = "exit"; titleCam.startedAt = performance.now(); titleCam.doorStartAngle = doorAngle;
    titleCam.onDone = function(){ ts.classList.remove("uiwait"); $("tsContinue").focus({ preventScroll: true }); };
  } else {
    titleCam.mode = "title";
    if (storyDoorSet) storyDoorSet(false, true);
    $("tsContinue").focus({ preventScroll: true });
  }
}
/* ---- 开始界面接线 ---- */
metaLoadStore();
$("titleScreen").after($("guideBackdrop"), $("guideCard"));
$("guideCard").classList.remove("show");
$("guideBackdrop").classList.remove("show");
document.body.classList.add("at-title");   // 开场就是标题镜头：先藏店内 HUD，只留门外 3D 画面
refreshTitle(); renderAchWall(); renderSlots();
$("tsContinue").addEventListener("click", function(){
  if (hasStartedSession){ enterGame(); return; }
  var n = mostRecentSlot();
  if (n) loadSlot(n);
});
$("tsNew").addEventListener("click", function(){
  if (!hasStartedSession){ enterGame(); return; }
  var hasProgress = collection.length > 0 || !!currentPiece;
  $("confirmText").textContent = hasProgress
    ? "现在的收藏架进度会被清空，重新开一局。成就和摸猫次数会保留；已经存进存档位的记录不会动，想留住现在这局，先去存个档。"
    : "推门进小陶屋，从一团新泥开始自由拉坯、上釉、烧窑。成就和摸猫次数会保留。";
  openMetaModal("confirmModal");
});
$("confirmNo").addEventListener("click", function(){ closeMetaModal("confirmModal"); });
$("confirmYes").addEventListener("click", function(){
  closeMetaModal("confirmModal");
  if (!canSwitchSave()) return;
  resetProgress();
  metaStore.activeSlot = 0; metaPersist();
  refreshTitle();
  enterGame();
});
$("tsLoad").addEventListener("click", function(){ renderSlots(); openMetaModal("slotsModal"); });
$("tsAch").addEventListener("click", function(){ renderAchWall(); openMetaModal("achModal"); });
$("tsSettings").addEventListener("click", function(){ syncSettingsModal(); openMetaModal("settingsModal"); });
$("slotsClose").addEventListener("click", function(){ closeMetaModal("slotsModal"); });
$("achClose").addEventListener("click", function(){ closeMetaModal("achModal"); });
$("settingsClose").addEventListener("click", function(){ closeMetaModal("settingsModal"); });
["slotsModal", "achModal", "settingsModal", "confirmModal"].forEach(function(id){
  $(id).addEventListener("click", function(e){ if (e.target === $(id)) closeMetaModal(id); });
});
document.addEventListener("keydown", function(e){
  if (e.key === "Escape") ["slotsModal", "achModal", "settingsModal", "confirmModal"].forEach(closeMetaModal);
});
/* 菜单里的这几项点完就关抽屉，免得抽屉挡住要去的地方或叠在弹窗后面 */
["exploreBtn", "metaSaveBtn", "metaAchBtn", "shelfBtn", "casualModeBtn", "guideBtn", "shapePanelBtn", "fsBtn"].forEach(function(id){
  $(id).addEventListener("click", function(){ setDrawer(false); });
});
/* ---- 游戏内入口 ---- */
$("metaSaveBtn").addEventListener("click", function(){ renderSlots(); openMetaModal("slotsModal"); });
$("metaAchBtn").addEventListener("click", function(){ renderAchWall(); openMetaModal("achModal"); });
$("metaHomeBtn").addEventListener("click", function(){ showTitle(); });
$("exploreHomeBtn").addEventListener("click", function(){ showTitle(); });
/* ---- 设置（与店内同一套） ---- */
function syncSettingsModal(){
  $("setSoundBtn").textContent = soundOn ? "🔊 声音：开" : "🔇 声音：关";
  $("setSpeedRange").value = state.speed;
  $("setSpeedOut").textContent = state.speed;
  if (typeof syncQualityUI === "function") syncQualityUI();
}
$("setSoundBtn").addEventListener("click", function(){
  $("soundBtn").click();
  $("setSoundBtn").textContent = soundOn ? "🔊 声音：开" : "🔇 声音：关";
});
$("setSpeedRange").addEventListener("input", function(e){
  setWheelSpeed(+e.target.value);
  $("setSpeedOut").textContent = state.speed;
});
$("setGuideBtn").addEventListener("click", function(){
  closeMetaModal("settingsModal");
  showGuidePanel();
});


var engineListeners = [];
function emitEngineEvent(kind, detail){
  engineListeners.forEach(function(fn){ try { fn(kind, detail); } catch (e) {} });
}

var origMetaOnFired = metaOnFired;
metaOnFired = function(piece){
  origMetaOnFired(piece);
  emitEngineEvent("fired", { pieceId: piece && piece.id, name: piece && piece.name });
};

var origRenderCollection = renderCollection;
renderCollection = function(){
  origRenderCollection();
  emitEngineEvent("collection", { count: collection.length, shelfCount: shelfPlacedPieces().length });
};

function getStateSnapshot(){
  var maxR = 0;
  for (var i = 0; i < SEG; i++) maxR = Math.max(maxR, state.profile[i]);
  var glazeList = {};
  for (var gk in GLAZES){
    if (GLAZES[gk]) glazeList[gk] = GLAZES[gk].name;
  }
  return {
    inTitle: !!titleOpen,
    exploreOn: !!exploreOn,
    player: {
      x: +exPos.x.toFixed(2),
      z: +exPos.z.toFixed(2),
      room: roomLabelFor(exPos),
      exploring: !!exploreOn
    },
    mode: state.mode,
    phase: state.phase,
    stageIdx: state.stageIdx,
    stageName: STAGE_NAME[state.stageIdx] || "成型",
    shapeConfirmed: !!state.shapeConfirmed,
    shapeLocked: !!state.shapeLocked,
    carryState: carryState || "",
    firing: state.firing,
    wheelOn: !!state.wheelOn,
    speed: state.speed,
    piece: {
      kind: KIND_NAME[classify()] || "坯体",
      heightCm: +(H * state.heightFactor * CM).toFixed(1),
      heightFactor: +state.heightFactor.toFixed(3),
      baseCm: +(state.profile[0] * 2 * CM).toFixed(1),
      bellyCm: +(maxR * 2 * CM).toFixed(1),
      rimCm: +(state.profile[SEG - 1] * 2 * CM).toFixed(1),
      openDepth: +state.openDepth.toFixed(3),
      centerOff: +state.centerOff.toFixed(3),
      stability: Math.round(clamp(state.stability, 0, 100)),
      glaze: state.glaze || null,
      glazeName: (state.glaze && GLAZES[state.glaze]) ? GLAZES[state.glaze].name : null,
      glazeHex: (state.glaze && GLAZES[state.glaze]) ? hexCss(GLAZES[state.glaze].wet) : null,
      decorCount: state.decorLayers.length,
      strokeCount: state.paintStrokes.length,
      profile: state.profile.map(function(v){ return +v.toFixed(3); })
    },
    ambiance: {
      lampMode: typeof lampMode !== "undefined" ? lampMode : 0,
      lampName: (typeof LAMP_MODES !== "undefined" && typeof lampMode !== "undefined" && LAMP_MODES[lampMode]) ? LAMP_MODES[lampMode].name : "暖光",
      stringOn: typeof stringOn !== "undefined" ? !!stringOn : true,
      duskOn: typeof duskOn !== "undefined" ? !!duskOn : false,
      soundOn: !!soundOn
    },
    blackboard: {
      title: menuData.title,
      items: menuData.items.map(function(it){ return it.slice(); }),
      note: menuData.note
    },
    collection: collection.map(function(p){
      return {
        id: p.id, name: p.name, glaze: p.glaze,
        glazeName: p.finish.name,
        kind: p.kind, top: p.top, belly: p.belly,
        onShelf: !!p.onShelf, dedication: p.dedication || ""
      };
    }),
    currentPieceId: currentPiece ? currentPiece.id : null,
    shelfCount: shelfPlacedPieces().length,
    shelfMax: SHELF_MAX,
    glazeCatalog: glazeList,
    patterns: ["dots", "wave", "stripes", "mountain", "flower", "diamond", "spiral", "incise"],
    orbit: {
      azDeg: Math.round(orbit.azT * 180 / Math.PI),
      elDeg: Math.round(orbit.elT)
    }
  };
}

function capturePotteryImage(angleDeg){
  if (!threeOK || !renderer || !scene || !camera) return null;
  var prevAz = orbit.az, prevAzT = orbit.azT;
  var changedAngle = false;
  if (typeof angleDeg === "number" && !exploreOn && !titleOpen){
    var rad = angleDeg * Math.PI / 180;
    orbit.az = rad; orbit.azT = rad;
    var r2 = orbit.dist * Math.cos(orbit.el * Math.PI / 180);
    camera.position.set(Math.sin(rad) * r2, 1.35 + orbit.dist * Math.sin(orbit.el * Math.PI / 180), 1.2 + Math.cos(rad) * r2);
    camera.lookAt(0, 0.9, 1.2);
    changedAngle = true;
  }
  renderCottage();
  var src = renderer.domElement;
  var maxSide = 512;
  var scale = Math.min(1, maxSide / Math.max(src.width || 1, src.height || 1));
  var tw = Math.max(64, Math.round((src.width || 512) * scale));
  var th = Math.max(64, Math.round((src.height || 512) * scale));
  var off = document.createElement("canvas");
  off.width = tw; off.height = th;
  var octx = off.getContext("2d");
  octx.fillStyle = "#dcecdf";
  octx.fillRect(0, 0, tw, th);
  octx.drawImage(src, 0, 0, tw, th);
  var dataUrl = off.toDataURL("image/jpeg", 0.72);
  if (changedAngle){
    orbit.az = prevAz; orbit.azT = prevAzT;
  }
  return { dataUrl: dataUrl, width: tw, height: th, mimeType: "image/jpeg" };
}

window.__ceramicsEngine = {
  getStateSnapshot: getStateSnapshot,
  capturePotteryImage: capturePotteryImage,
  onEvent: function(cb){ engineListeners.push(cb); return function(){ engineListeners = engineListeners.filter(function(x){ return x !== cb; }); }; },
  namePiece: function(pieceId, title, dedication){
    var target = null;
    if (pieceId){
      for (var i = 0; i < collection.length; i++){ if (String(collection[i].id) === String(pieceId)) target = collection[i]; }
      if (!target && currentPiece && String(currentPiece.id) === String(pieceId)) target = currentPiece;
    } else {
      target = currentPiece || (collection.length ? collection[collection.length - 1] : null);
    }
    if (!target) return { ok: false, error: "找不到可命名的成品，请先烧成一只陶" };
    if (title && String(title).trim()) target.name = String(title).trim().slice(0, 24);
    if (typeof dedication === "string") target.dedication = dedication.trim().slice(0, 100);
    if (target === currentPiece) syncResultButtons();
    if (showcase.piece === target) $("showcaseName").textContent = target.name;
    if (viewingPiece === target) $("viewName").textContent = target.name;
    renderCollection();
    return { ok: true, piece: { id: target.id, name: target.name, dedication: target.dedication || "" } };
  },
  onFiredPiece: function(fn){
    if (typeof fn === "function") firedListeners.push(fn);
    return function(){
      var idx = firedListeners.indexOf(fn);
      if (idx >= 0) firedListeners.splice(idx, 1);
    };
  },
  getCollection: function(){
    var list = collection.slice();
    if (currentPiece && list.indexOf(currentPiece) < 0) list.push(currentPiece);
    return list;
  },
  getCurrentPiece: function(){ return currentPiece; },
  openYardMail: function(){
    if (!window.__shopTycoon?.openDrawer) return false;
    window.__shopTycoon.openDrawer("orders");
    return true;
  },
  getCollectionArtwork: function(options){ return displayedArt(options).map(describeArtwork); },
  makeDisplayMesh: function(pieceId, options){
    var piece = displayedArt(options).find(function(p){ return String(p.id) === String(pieceId); });
    return threeOK && piece ? makeShelfMesh(piece) : null;
  },
  releasePieceMesh,
  createShowcasePotMesh: function(pieceData){
    if (!threeOK) return null;
    try {
      var artwork = readArtwork(pieceData, GLAZES);
      return artwork ? makeShelfMesh(artwork) : null;
    } catch (_e) { return null; }
  },
  getCarryInfo: function(){
    return {
      carryState: carryState,
      animating: !!carryAnim,
      carrying: !!(carryMesh && (carryState === "toKiln" || carryState === "toShelf")),
      currentPiece: currentPiece,
      exploreOn: !!exploreOn
    };
  },
  consumeCarryForDelivery: function(){
    if (!currentPiece || carryAnim || carryState !== "toShelf") return null;
    var delivered = currentPiece;
    if (carryState === "toShelf"){
      detachCarry();
      carryAnim = false;
      carryState = "done";
    }
    if (!delivered.collected){
      delivered.collected = true;
      if (collection.indexOf(delivered) < 0) collection.push(delivered);
    }
    renderCollection();
    syncResultButtons();
    carryUpdated();
    return delivered;
  },
  finishDeliveredPiece: function(delivered){
    if (!shouldReturnToWheel({
      currentPiece, delivered, phase: state.phase, carrying: carryAnim || playerCarrying(),
      viewing: state.viewing
    })) return;
    if (showcase.active) endShowcase(false);
    if (!currentPiece.collected) {
      currentPiece.collected = true;
      collection.push(currentPiece);
      renderCollection();
    }
    resetClay();
    carryUpdated();
  },
  enterExplore: function(){ if (typeof enterExplore === "function") enterExplore(); },
  exitExplore: function(){ if (typeof exitExplore === "function") exitExplore(); },
  playShopChime: function(){
    if (!soundOn || !ensureAudio() || !audioCtx) return;
    var tt = audioCtx.currentTime + 0.02;
    bgmPluck(880.0, tt, 0.24, 1.2);
    bgmPluck(1174.66, tt + 0.11, 0.20, 1.4);
    bgmPluck(1318.51, tt + 0.24, 0.16, 1.6);
  },
  setOrderTarget: function(target){
    var next = TEMPLATES[target] ? target : null;
    if (orderTarget === next) return;
    orderTarget = next;
    lastGuideState = "";
    drawProfile();
  },
  setShopUnlockChecker: function(fn){ shopUnlockChecker = typeof fn === "function" ? fn : null; },
  getGlazeCatalog: function(){
    var out = {};
    Object.keys(GLAZES).forEach(function(k){
      out[k] = {
        name: GLAZES[k].name,
        wet: hexCss(GLAZES[k].wet),
        fired: hexCss(GLAZES[k].fired),
        unlockable: !!GLAZES[k].unlockable
      };
    });
    return out;
  },
  getPerformancePreset: function(){
    if (typeof perfState === "undefined") return QUALITY_PRESETS.balanced;
    return perfState.preset;
  },
  getPerformanceInfo: function(){
    return {
      preference: typeof perfState !== "undefined" ? perfState.preference : "auto",
      effectiveId: typeof perfState !== "undefined" ? perfState.effectiveId : "balanced",
      gpuRenderer: typeof detectedGpuRenderer !== "undefined" ? detectedGpuRenderer : "",
      preset: typeof perfState !== "undefined" ? perfState.preset : QUALITY_PRESETS.balanced
    };
  },
  setQualityPreference: function(pref){
    if (typeof applyQualityPreference === "function") applyQualityPreference(pref);
  },
  getRenderStats: function(){
    if (!threeOK || typeof renderer === "undefined" || !renderer) return null;
    return {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      dpr: renderer.getPixelRatio(),
      quality: typeof perfState !== "undefined" ? perfState.effectiveId : "balanced",
      gpuRenderer: typeof detectedGpuRenderer !== "undefined" ? detectedGpuRenderer : ""
    };
  },
  getThreeContext: function(){
    return {
      threeOK: threeOK,
      THREE: typeof THREE !== "undefined" ? THREE : null,
      scene: typeof scene !== "undefined" ? scene : null,
      camera: typeof camera !== "undefined" ? camera : null,
      renderer: typeof renderer !== "undefined" ? renderer : null,
      explorerRig: explorerRig,
      POT_SCALE: POT_SCALE,
      cottageAnchors: {
        kiln: typeof kilnGroup !== "undefined" ? { group: kilnGroup, doorPivot: kilnDoorPivot, bodyOld: kilnBodyOld, doorOld: kilnDoorOld } : null,
        workbench: typeof workbenchSlotGroup !== "undefined" ? { slotGroup: workbenchSlotGroup, oldParts: workbenchOldParts } : null,
        displayShelf: typeof shelfGroup !== "undefined" ? { group: shelfGroup, oldParts: shelfOldParts } : null,
        cat: typeof catGroup !== "undefined" ? { group: catGroup, rig: catRig, oldParts: catGroup.children.slice() } : null,
        blackboard: typeof chalkGroup !== "undefined" ? { group: chalkGroup, oldParts: chalkOldParts } : null,
        lamps: typeof lampParts !== "undefined" ? lampParts : [],
        plants: typeof plantGroups !== "undefined" ? plantGroups : [],
        dryingRack: typeof rackGroup !== "undefined" ? { group: rackGroup, oldParts: rackGroup.children.slice() } : null,
        clayCrate: typeof crateGroup !== "undefined" ? { group: crateGroup, oldParts: crateGroup.children.slice() } : null,
        expansionSlot: typeof expansionSlot !== "undefined" ? expansionSlot : null
      },
      archAnchors: {
        oldArchParts: typeof archOldParts !== "undefined" ? archOldParts : [],
        oldFrontDoorParts: typeof oldFrontDoorParts !== "undefined" ? oldFrontDoorParts : [],
        wallMeshes: typeof backWall !== "undefined" ? [backWall, leftWall, rightWall, frontWall] : [],
        rightWallMesh: typeof rightWall !== "undefined" ? rightWall : null,
        frontWallMesh: typeof frontWall !== "undefined" ? frontWall : null,
        studioDoor: typeof frontDoor !== "undefined" ? frontDoor : null,
        walkPlayerTo: walkPlayerTo,
        floorMat: typeof floorMat !== "undefined" ? floorMat : null,
        backWinGroup: typeof winGroup !== "undefined" ? winGroup : null,
        paneMats: typeof paneMats !== "undefined" ? paneMats : [],
        decorPots: typeof decorPots !== "undefined" ? decorPots : null,
        artFrames: typeof artFrames !== "undefined" ? artFrames : [],
        exColliders: exColliders,
        interactives: interactives,
        regInteractive: regInteractive,
        showStagePop: showStagePop
      }
    };
  }
};

requestAnimationFrame(tick);
}

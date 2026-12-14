export const GAMES = [
  {
    id: "ceramics",
    num: "01",
    title: "小陶屋 3D",
    tagline: "SOLO POTTERY STUDIO",
    accent: "#f08a4b",
    slides: [
      "./assets/screens/ceramics_1.png?v=public-1213r2",
      "./assets/screens/ceramics_2.png?v=public-1213r2",
      "./assets/screens/ceramics_3.png?v=public-1213r2"
    ]
  },
  {
    id: "draw",
    num: "02",
    title: "你画我猜",
    tagline: "MULTIPLAYER DRAW & RELAY",
    accent: "#d4f542",
    slides: [
      "./assets/screens/draw_room.png",
      "./assets/screens/draw_lobby.png",
      "./assets/screens/draw_1.png?v=public-1213r2"
    ]
  },
  {
    id: "hana",
    num: "03",
    title: "拾花 · HANA",
    tagline: "3D BOTANICAL IKEBANA",
    accent: "#f472b6",
    slides: [
      "./assets/screens/hana_1.webp",
      "./assets/screens/hana_2.png",
      "./assets/screens/hana_3.png"
    ]
  },
  {
    id: "tidal",
    num: "04",
    title: "潮汐试验场",
    tagline: "SECTOR 07 · 3D FPS",
    accent: "#ffca36",
    slides: [
      "./assets/screens/tidal_1.webp",
      "./assets/screens/tidal_play_1.png",
      "./assets/screens/tidal_play_2.png"
    ]
  }
];

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h) {
  if (!img || !img.complete || !img.naturalWidth) return false;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  return true;
}

export class FlagshipOLEDDisplay {
  constructor(initialGameId = "draw") {
    this.width = 1280;
    this.height = 720;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext("2d");

    this.insertedGameId = GAMES.some((g) => g.id === initialGameId) ? initialGameId : "draw";
    this.slideIndex = 0;
    this.prevSlideIndex = 0;
    this.slideBlend = 1;
    this.slideDir = 1;

    this.bootProgress = 1;
    this.asleep = false;
    this.powerAnim = 1; // 1 = 全亮, 0 = 完全息屏
    this.launchFlash = 0;

    // 瞬态主机 OSD（如按音量键/换壳键时闪现 1.3s 自动消失）
    this.osdTimer = 0;
    this.osdType = ""; // 'volume' | 'banner'
    this.osdText = "";
    this.sfxEnabled = true;
    this.liveRoomCount = 0;


    this.imageCache = new Map();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.dirty = true;
    this.preload();
  }

  invalidate() {
    this.dirty = true;
    this.onDirty?.();
  }

  preload() {
    const current = GAMES.find(g=>g.id === this.insertedGameId);
    for (const src of current?.slides ?? []) {
      if (this.imageCache.has(src)) continue;
      const img = new Image();
      img.onload = img.onerror = () => {
        if (this.insertedGameId === current.id) this.invalidate();
      };
      this.imageCache.set(src, img);
      img.src = src;
    }
  }

  get moving() {
    return this.powerAnim !== Number(!this.asleep) || this.bootProgress < 1 ||
      this.slideBlend < 1 || this.launchFlash > 0 || this.osdTimer > 0;
  }

  setSfxEnabled(on) {
    this.sfxEnabled = Boolean(on);
  }

  setLiveRoomCount(n) {
    this.liveRoomCount = Number(n) || 0;
    this.invalidate();
  }

  triggerLoaded(gameId, instant = false) {
    this.insertedGameId = gameId;
    this.slideIndex = 0;
    this.prevSlideIndex = 0;
    this.slideBlend = 1;
    this.bootProgress = instant ? 1 : 0;
    this.preload();
    if (this.asleep) this.setSleep(false);
    this.invalidate();
  }

  triggerEjected() {
    this.insertedGameId = null;
    this.invalidate();
    this.slideIndex = 0;
    this.bootProgress = 1;
  }

  setSleep(sleep) {
    this.asleep = Boolean(sleep);
    this.invalidate();
  }

  triggerLaunchFlash() {
    this.launchFlash = 1;
    this.invalidate();
  }

  showVolumeOSD(enabled) {
    this.sfxEnabled = Boolean(enabled);
    this.osdType = "volume";
    this.osdTimer = 1.4;
    this.invalidate();
  }

  showBannerOSD(text) {
    this.osdType = "banner";
    this.osdText = text;
    this.osdTimer = 1.4;
    this.invalidate();
  }

  stepSlide(delta) {
    const g = GAMES.find((x) => x.id === this.insertedGameId);
    if (!g || g.slides.length <= 1) return false;
    this.prevSlideIndex = this.slideIndex;
    this.slideIndex = (this.slideIndex + delta + g.slides.length) % g.slides.length;
    this.slideDir = delta >= 0 ? 1 : -1;
    this.slideBlend = 0;
    this.invalidate();
    return true;
  }

  render(dt, elapsed) {
    this.dirty = false;
    if (this.reduced.matches) {
      this.bootProgress = this.slideBlend = 1;
      this.launchFlash = 0;
      this.powerAnim = Number(!this.asleep);
    }
    const ctx = this.ctx;

    // 1. 电源开关机平滑过渡
    const targetPower = this.asleep ? 0 : 1;
    this.powerAnim += (targetPower - this.powerAnim) * Math.min(1, dt * 11);
    if (Math.abs(targetPower - this.powerAnim) < 0.002) this.powerAnim = targetPower;

    if (this.bootProgress < 1) this.bootProgress = Math.min(1, this.bootProgress + dt * 2.6);
    if (this.slideBlend < 1) this.slideBlend = Math.min(1, this.slideBlend + dt * 4.5);
    if (this.osdTimer > 0) this.osdTimer = Math.max(0, this.osdTimer - dt);
    if (this.launchFlash > 0) this.launchFlash = Math.max(0, this.launchFlash - dt * 2.5);

    ctx.fillStyle = "#06080c";
    ctx.fillRect(0, 0, this.width, this.height);

    // 息屏完毕直接保持深邃纯黑 OLED
    if (this.powerAnim <= 0.01) {
      return;
    }

    ctx.save();
    // 经典 OLED 息屏/唤醒横向光束收束动画
    if (this.powerAnim < 0.99) {
      const sy = Math.max(0.015, Math.pow(this.powerAnim, 1.8));
      const sx = this.powerAnim < 0.35 ? this.powerAnim / 0.35 : 1;
      ctx.translate(this.width / 2, this.height / 2);
      ctx.scale(sx, sy);
      ctx.translate(-this.width / 2, -this.height / 2);
    }

    if (!this.insertedGameId) {
      this._renderEmptyStandby(ctx, elapsed);
    } else {
      this._renderRealGameScreen(ctx, elapsed);
    }

    // 插卡开机过场
    if (this.bootProgress < 1 && this.insertedGameId) {
      this._renderBootFlash(ctx, this.bootProgress);
    }

    // 启动脉冲白光
    if (this.launchFlash > 0.01) {
      ctx.fillStyle = `rgba(212, 245, 66, ${this.launchFlash * 0.45})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 瞬态原生主机 OSD（音量条 / 换壳反馈）
    if (this.osdTimer > 0) {
      this._renderOSD(ctx);
    }

    // 唤醒收束高亮横线
    if (this.powerAnim < 0.65) {
      ctx.fillStyle = `rgba(212, 245, 66, ${(1 - this.powerAnim / 0.65) * 0.85})`;
      ctx.fillRect(0, this.height / 2 - 4, this.width, 8);
    }

    ctx.restore();
  }

  _renderRealGameScreen(ctx, elapsed) {
    const game = GAMES.find((g) => g.id === this.insertedGameId);
    if (!game) return;

    const curImg = this.imageCache.get(game.slides[this.slideIndex]);
    const prevImg = this.imageCache.get(game.slides[this.prevSlideIndex]);

    // 丝滑滑动 + 淡入切换真实实机截图
    if (this.slideBlend < 1 && prevImg) {
      const ease = 1 - Math.pow(1 - this.slideBlend, 3);
      ctx.save();
      ctx.globalAlpha = 1 - ease * 0.4;
      drawCoverImage(ctx, prevImg, -this.slideDir * ease * 90, 0, this.width, this.height);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = ease;
      drawCoverImage(ctx, curImg, this.slideDir * (1 - ease) * 90, 0, this.width, this.height);
      ctx.restore();
    } else {
      const ok = drawCoverImage(ctx, curImg, 0, 0, this.width, this.height);
      if (!ok) {
        ctx.fillStyle = "#111622";
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }


    // Keep the illustration clear. Only show real, nonzero room counts.
    if (game.id === 'draw' && this.liveRoomCount > 0) {
      ctx.save();
      ctx.fillStyle = '#10161eeb';
      roundRect(ctx, 24, this.height-76, 212, 54, 27);
      ctx.fill();
      ctx.fillStyle = game.accent;
      ctx.font = 'bold 24px "Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.liveRoomCount+' 个开放房间',130,this.height-40);
      ctx.restore();
    }
  }

  /** 退卡后的空槽暗调待机画面 */
  _renderEmptyStandby(ctx, elapsed) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, 520);
    bg.addColorStop(0, "#151a24");
    bg.addColorStop(1, "#090b10");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(cx, cy - 76);
    ctx.scale(1.36,1.36);
    ctx.strokeStyle = "rgba(212, 245, 66, 0.78)";
    ctx.lineWidth = 3;
    roundRect(ctx, -44, -56, 88, 108, 12);
    ctx.stroke();
    ctx.fillStyle = "rgba(212, 245, 66, 0.14)";
    roundRect(ctx, -32, -32, 64, 62, 6);
    ctx.fill();
    ctx.restore();

    ctx.textAlign = "center";
    ctx.fillStyle = "#e2e8f0";
    ctx.font = '700 48px "Microsoft YaHei",sans-serif';
    ctx.fillText("未插入卡带", cx, cy + 88);

    ctx.fillStyle = "#d4f542";
    ctx.font = "600 32px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText("点击顶部游戏卡带或按 X 选择", cx, cy + 153);
    ctx.textAlign = "left";
  }

  _renderBootFlash(ctx, p) {
    const game = GAMES.find((g) => g.id === this.insertedGameId) || GAMES[0];
    const alpha = 1 - Math.max(0,(p-.45)/.55)**2;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = "rgba(8,10,15,.90)";
    ctx.fillRect(0, 0, this.width, this.height);

    // 扫光横线
    const scanY = p * this.height;
    const scanGrad = ctx.createLinearGradient(0, scanY - 40, 0, scanY + 40);
    scanGrad.addColorStop(0, game.accent+"00");
    scanGrad.addColorStop(0.5, game.accent+"40");
    scanGrad.addColorStop(1, game.accent+"00");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, scanY - 40, this.width, 80);

    ctx.textAlign = "center";
    ctx.fillStyle = game.accent;
    ctx.font = "900 54px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(game.num, this.width / 2, this.height / 2 - 14);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 32px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText(game.title, this.width / 2, this.height / 2 + 38);

    ctx.fillStyle = "rgba(255,255,255,0.48)";
    ctx.font = "700 14px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("CARTRIDGE LOCKED // READY", this.width / 2, this.height / 2 + 74);
    ctx.restore();
  }

  _renderOSD(ctx) {
    const alpha = Math.min(1, this.osdTimer * 2.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (this.osdType === "volume") {
      // 仿 Switch 原生左上侧短时音量条
      ctx.fillStyle = "rgba(10, 12, 18, 0.88)";
      roundRect(ctx, 28, 30, 224, 44, 22);
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 245, 66, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = this.sfxEnabled ? "#d4f542" : "#94a3b8";
      ctx.font = "800 15px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(this.sfxEnabled ? "SFX ON" : "MUTED", 48, 57);

      // 进度格
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = this.sfxEnabled && i < 6 ? "#d4f542" : "rgba(255,255,255,0.16)";
        roundRect(ctx, 126 + i * 13, 44, 8, 16, 2);
        ctx.fill();
      }
    } else if (this.osdType === "banner" && this.osdText) {
      ctx.fillStyle = "rgba(10, 12, 18, 0.88)";
      roundRect(ctx, this.width / 2 - 170, 26, 340, 42, 21);
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 245, 66, 0.5)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 15px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(this.osdText, this.width / 2, 52);
      ctx.textAlign = "left";
    }
    ctx.restore();
  }
}

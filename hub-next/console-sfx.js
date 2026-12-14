/**
 * REINA DECK · 分层物理掌机 Web Audio 音效引擎
 * - 零外部音频文件依赖，纯浏览器端实时合成拟真微动开关、肩键、滑轨弹架、插卡锁定、休眠唤醒与开机和弦
 */

const PREF_KEY = "reina_public_hub_sfx_v1";

class FlagshipConsoleSfx {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;
    this.cartridge = null;
    this.enabled = true;
    try {
      const saved = window.localStorage.getItem(PREF_KEY);
      if (saved === "0") this.enabled = false;
    } catch {
      // ignore
    }
  }

  _ensure() {
    if (!this.enabled || typeof window === "undefined") return null;
    try {
      if (!this.ctx || this.ctx.state === "closed") {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      const ctx = this.ctx;
      if (ctx.state === "suspended" && !ctx.startRendering) {
        ctx.resume().catch(() => {});
      }
      if (!this.noiseBuf || this.noiseBuf.sampleRate !== ctx.sampleRate) {
        const len = Math.floor(ctx.sampleRate * 0.25);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
      }
      return ctx;
    } catch {
      // A browser can expose AudioContext while denying audio output.
      return null;
    }
  }

  _noiseBurst(ctx, t, duration, freq, q, gainPeak, {out = ctx.destination, endHz, attack = 0} = {}) {
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, t);
    if (endHz) filter.frequency.exponentialRampToValueAtTime(endHz, t + duration);
    filter.Q.setValueAtTime(q, t);
    const gain = ctx.createGain();
    if (attack) {
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(gainPeak, t + attack);
    } else gain.gain.setValueAtTime(gainPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    src.connect(filter).connect(gain).connect(out);
    src.start(t);
    src.stop(t + duration + 0.01);
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(next) {
    this.enabled = Boolean(next);
    try {
      window.localStorage.setItem(PREF_KEY, this.enabled ? "1" : "0");
    } catch {
      // ignore
    }
    if (this.enabled) this.playButtonPress();
    else if (this.cartridge) this._releaseCartridge(this.ctx.currentTime);
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  /** 两段式实体 ABXY 微动按键音（按下低沉哒 + 回弹清脆嗒） */
  playButtonPress() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(92, t + 0.032);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.042);

    this._noiseBurst(ctx, t, 0.018, 2800, 2.2, 0.055);
    this._noiseBurst(ctx, t + 0.048, 0.016, 4200, 3.0, 0.035);
  }

  /** L / R 肩键沉稳厚实机械微动音 */
  playShoulderClick() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.048);
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);

    this._noiseBurst(ctx, t, 0.025, 1900, 1.8, 0.07);
  }

  /** 十字键 / 摇杆轻快刻度音 */
  playDpadTick() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(560, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.024);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.032);
    this._noiseBurst(ctx, t, 0.012, 3400, 2.6, 0.03);
  }

  /** 游戏 UI 卡带弹架滑出 / 收起气动滑轨声 */
  playDrawer(open = true) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;

    this._noiseBurst(ctx, t, 0.14, open ? 1200 : 880, 1.4, 0.045);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(open ? 320 : 540, t);
    osc.frequency.exponentialRampToValueAtTime(open ? 640 : 280, t + 0.11);
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  /** 悬停卡带微弱玻璃拨片声 */
  playHoverCard() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.022);
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  // 只收掉上一段卡带声的尾音，保留独立的按键声。
  _releaseCartridge(t) {
    const {out} = this.cartridge;
    out.gain.setValueAtTime(1, t);
    out.gain.linearRampToValueAtTime(0, t + .006);
    this.cartridge = null;
  }

  // 默认与当前动画帧同步，离线渲染可指定音频时间轴上的秒数。
  _cartridgeCue(kind, when, play) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = Number.isFinite(when) ? Math.max(ctx.currentTime, when) : ctx.currentTime;
    if (this.cartridge?.out.context === ctx) {
      if (this.cartridge.kind === kind && t - this.cartridge.time < .04) return;
      this._releaseCartridge(t);
    }
    const out = ctx.createGain();
    out.connect(ctx.destination);
    this.cartridge = {out, kind, time: t};
    const noise = (offset, duration, freq, q, peak, endHz, attack) =>
      this._noiseBurst(ctx, t + offset, duration, freq, q, peak, {out, endHz, attack});
    const tone = (offset, duration, freq, endHz, peak, type = "triangle") => {
      const start = t + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(endHz, start + duration * .76);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(peak, start + .0015);
      g.gain.exponentialRampToValueAtTime(.0001, start + duration);
      osc.connect(g).connect(out);
      osc.start(start);
      osc.stop(start + duration);
    };
    play(noise, tone);
  }

  playCartridgeEject(when) {
    this._cartridgeCue("eject", when, (noise, tone) => {
      // 卡扣脱离，弹簧回升并带出短促的滑轨摩擦。
      noise(0, .023, 2150, 1.1, .22);
      tone(0, .045, 340, 145, .12);
      noise(.014, .022, 3300, 2, .14);
      tone(.016, .145, 240, 620, .091);
      tone(.021, .116, 1070, 956, .019, "sine");
      noise(.018, .116, 980, 1.1, .066, 2900, .018);
    });
  }

  playCartridgeSlide(when) {
    this._cartridgeCue("slide", when, (noise) => {
      // 接近槽口时渐强，卡入前高频变暗。
      noise(0, .12, 2700, .85, .072, 760, .082);
      noise(.084, .029, 1390, 1.5, .093);
    });
  }

  playCartridgeInsert(when) {
    this._cartridgeCue("insert", when, (noise, tone) => {
      // 机身先吃力，紧接着锁舌扣合，最后才亮起通电双音。
      tone(0, .096, 210, 64, .225);
      noise(0, .034, 1390, .9, .195);
      noise(.029, .028, 2880, 1.35, .19);
      tone(.029, .04, 508, 305, .072);
      tone(.067, .18, 587.33, 587.33, .052, "sine");
      tone(.117, .18, 880, 880, .046, "sine");
    });
  }

  /** 启动游戏主机和弦 */
  playLaunchChord() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      const st = t + i * 0.05;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.06, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
      osc.connect(g).connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  /** 电源休眠 / 唤醒提示音 */
  playPower(wake = true) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = wake ? [392, 587.33, 783.99] : [659.25, 392, 220];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      const st = t + i * 0.048;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.05, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.13);
      osc.connect(g).connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.14);
    });
  }

  /** 空槽按 A 礼貌拒绝轻震提示音 */
  playErrorBuzz() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 0.08].forEach((offset) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(145, t + offset);
      osc.frequency.exponentialRampToValueAtTime(110, t + offset + 0.055);
      g.gain.setValueAtTime(0.05, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.06);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.065);
    });
  }
}

export const flagshipSfx = new FlagshipConsoleSfx();

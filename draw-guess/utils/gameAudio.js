const KEY = 'draw_guess_audio_v1';
const MUSIC = 'sketchbook';
const EFFECTS = ['turn', 'correct', 'tick', 'finish'];

// #ifdef H5
// 单局只建一个上下文。浏览器限制自动播放时由下一次真实操作解锁。
function webPlayer() {
  const Context = window.AudioContext || window.webkitAudioContext;
  const ctx = new Context();
  const sources = new Map();
  const buffers = new Map();
  const gestures = ['pointerdown', 'touchend', 'keydown'];
  let disposed = false;
  let musicEnabled = false;
  let previewUntil = 0;
  let active = true;
  function stop(name) {
    const node = sources.get(name);
    if (node) {
      sources.delete(name);
      node.stop();
      node.disconnect();
    }
  }
  function play(name) {
    if (disposed || !active || ctx.state !== 'running') return;
    const music = name === MUSIC;
    const buffer = buffers.get(name);
    if (!buffer || (music && (!musicEnabled || sources.has(name)))) return;
    stop(name);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = music;
    const gain = ctx.createGain();
    gain.gain.value = music ? 0.27 : 0.48;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      if (sources.get(name) === source) sources.delete(name);
      source.disconnect();
      gain.disconnect();
    };
    sources.set(name, source);
    source.start();
  }
  async function load(name) {
    if (buffers.has(name) || disposed) return;
    buffers.set(name, null);
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'static/sounds/' + name + '.mp3');
      if (!response.ok) throw new Error('missing audio');
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (disposed) return;
      buffers.set(name, buffer);
      // 只延后放音乐，已过时的提示音不能在下一步补响。
      if (name === MUSIC) play(MUSIC);
      if (name === 'turn' && previewUntil > Date.now()) {
        previewUntil = 0;
        play('turn');
      }
    } catch {
      buffers.delete(name);
    }
  }
  function unlock() {
    if (!active || disposed || ctx.state === 'running') return;
    ctx.resume().catch(() => {});
  }
  ctx.onstatechange = () => {
    if (ctx.state === 'running') play(MUSIC);
  };
  gestures.forEach(type => document.addEventListener(type, unlock, true));
  return {
    sync(prefs, visible) {
      active = visible;
      musicEnabled = prefs.music;
      if (!active || !musicEnabled) stop(MUSIC);
      if (!active || !prefs.effects) {
        previewUntil = 0;
        EFFECTS.forEach(stop);
      }
      if (!active) return;
      if (prefs.effects) EFFECTS.forEach(load);
      if (musicEnabled) {
        load(MUSIC);
        play(MUSIC);
      }
      if (musicEnabled || prefs.effects) unlock();
    },
    play(name) {
      if (name === 'turn' && !buffers.get(name)) previewUntil = Date.now() + 350;
      else play(name);
    },
    destroy() {
      disposed = true;
      ctx.onstatechange = null;
      gestures.forEach(type => document.removeEventListener(type, unlock, true));
      sources.forEach((_, name) => stop(name));
      buffers.clear();
      ctx.close().catch(() => {});
    }
  };
}
// #endif

function nativePlayer(host) {
  const channels = new Map();
  let musicPlaying = false;
  function channel(name) {
    if (!channels.has(name)) {
      const player = host.createInnerAudioContext();
      player.loop = name === MUSIC;
      player.volume = player.loop ? 0.27 : 0.48;
      player.onError(() => {
        if (channels.get(name) !== player) return;
        channels.delete(name);
        if (name === MUSIC) musicPlaying = false;
        player.destroy();
      });
      channels.set(name, player);
      player.src = '/static/sounds/' + name + '.mp3';
    }
    return channels.get(name);
  }
  return {
    sync(prefs, visible) {
      const wanted = visible && prefs.music;
      if (!visible || !prefs.effects) EFFECTS.forEach(key => channels.get(key)?.stop());
      if (wanted !== musicPlaying) {
        if (wanted) channel(MUSIC).play();
        else channels.get(MUSIC)?.pause();
        musicPlaying = wanted;
      }
    },
    play(name) {
      const fx = channel(name);
      fx.stop();
      fx.play();
    },
    destroy() {
      for (const player of channels.values()) {
        player.stop();
        player.destroy();
      }
      channels.clear();
    }
  };
}

export function createGameAudio(host) {
  let stored;
  try { stored = host.getStorageSync(KEY); } catch {}
  const prefs = { music: stored?.music !== false, effects: stored?.effects !== false };
  let player = null;
  let visible = true;
  function sync() {
    try { player?.sync(prefs, visible); } catch {}
  }
  function effect(name) {
    if (visible && prefs.effects && EFFECTS.includes(name)) {
      try { player?.play(name); } catch {}
    }
  }
  // #ifdef H5
  function visibility() {
    visible = !document.hidden;
    sync();
  }
  // #endif
  return {
    preferences: () => ({ ...prefs }),
    set(key, value) {
      if (key !== 'music' && key !== 'effects') return;
      prefs[key] = !!value;
      try { host.setStorageSync(KEY, { ...prefs }); } catch {}
      sync();
      if (key === 'effects' && value) effect('turn');
    },
    enter() {
      if (player) return;
      try {
        // #ifdef H5
        if (typeof window !== 'undefined') {
          player = webPlayer();
          document.addEventListener('visibilitychange', visibility);
          visibility();
          return;
        }
        // #endif
        player = nativePlayer(host);
        sync();
      } catch { /* 音频不可用时不影响玩家进入对局 */ }
    },
    hide() { visible = false; sync(); },
    show() { visible = true; sync(); },
    effect,
    leave() {
      // #ifdef H5
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility);
      // #endif
      try { player?.destroy(); } catch {}
      player = null;
    }
  };
}

export const soundMixin = {
  data() {
    // H5 构建按调用点导入 uni API，直接透传整个 uni 对象会丢失存储方法。
    const audio = createGameAudio({
      getStorageSync: key => uni.getStorageSync(key),
      setStorageSync: (key, value) => uni.setStorageSync(key, value),
      // #ifndef H5
      createInnerAudioContext: () => uni.createInnerAudioContext()
      // #endif
    });
    return { audio, sound: audio.preferences() };
  },
  onLoad() { this.audio.enter(); },
  onShow() { this.audio.show(); },
  onHide() { this.audio.hide(); },
  onUnload() { this.audio.leave(); },
  methods: {
    changeSound(key, event) {
      this.audio.set(key, event.detail.value);
      this.sound = this.audio.preferences();
    }
  }
};

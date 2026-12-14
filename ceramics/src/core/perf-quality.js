/**
 * 小陶屋自适应性能与画质分级模块（第 2 层核心）：
 * - 三档画质：fast（极速流畅 · 老电脑/软件渲染）| balanced（均衡 · 集显/轻薄本）| high（精致 · 独显）
 * - 自动读取 WebGL 显卡型号 / 设备内存 / CPU 核数给出最稳初始档位
 * - 支持用户手动切换并持久化（localStorage），自动模式下连续低帧自动降档兜底
 */

export const PERF_STORAGE_KEY = "xiaotaowu_perf_quality_v1";

export const QUALITY_PRESETS = {
  fast: {
    id: "fast",
    label: "极速流畅",
    desc: "低显存与核显/老笔记本推荐：关实时阴影、改脚底柔影、轻量人物模型、上限 30 帧",
    maxDpr: 0.9,
    shadows: false,
    shadowMapSize: 512,
    roomLights: false,
    ambientBoost: 0.24,
    characterTier: "lite",
    characterCastShadow: false,
    propBatching: true,
    propAnisotropy: 1,
    frameCapFps: 30,
    lazyPotter: true
  },
  balanced: {
    id: "balanced",
    label: "均衡",
    desc: "轻薄本与集显默认：最高 1 倍渲染比例、512 阴影、轻量人物模型、房间按需亮灯",
    maxDpr: 1.0,
    shadows: true,
    shadowMapSize: 512,
    roomLights: true,
    ambientBoost: 0.08,
    characterTier: "lite",
    characterCastShadow: false,
    propBatching: true,
    propAnisotropy: 2,
    frameCapFps: 60,
    lazyPotter: true
  },
  high: {
    id: "high",
    label: "精致",
    desc: "独显推荐：高分渲染、1024 柔和阴影、高清原版角色模型与全房间暖光",
    maxDpr: 1.75,
    shadows: true,
    shadowMapSize: 1024,
    roomLights: true,
    ambientBoost: 0,
    characterTier: "hd",
    characterCastShadow: false,
    propBatching: true,
    propAnisotropy: 4,
    frameCapFps: 60,
    lazyPotter: false
  }
};

const SOFTWARE_GPU_RE = /(swiftshader|llvmpipe|softpipe|microsoft basic render|warp|mesa offscreen|subzero)/i;
const DISCRETE_GPU_RE = /(nvidia|geforce|rtx|gtx|quadro|radeon\s+rx|radeon\s+pro|rx\s*\d{3,4}|arc\s+a\d{3}|apple\s+m[1-9])/i;
const INTEGRATED_GPU_RE = /(intel.*(hd|uhd|iris|graphics)|radeon\(tm\)\s+graphics|vega\s*[3-9]|adreno|mali|powervr|apple\s+gpu)/i;

export function detectGpuRenderer(glContext = null) {
  if (!glContext) return "";
  try {
    const ext = glContext.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      const val = glContext.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (val) return String(val);
    }
    const fallback = glContext.getParameter(glContext.RENDERER);
    return fallback ? String(fallback) : "";
  } catch {
    return "";
  }
}

/**
 * 纯函数显卡/硬件分级侦测，供浏览器与单元测试共用
 */
export function detectRecommendedQuality(env = {}) {
  const gpu = String(env.gpuRenderer || "");
  const deviceMemory = Number(env.deviceMemory || 0);
  const cores = Number(env.hardwareConcurrency || 0);
  const isMobile = !!env.isMobile;

  if (SOFTWARE_GPU_RE.test(gpu)) {
    return "fast";
  }
  if (deviceMemory > 0 && deviceMemory <= 4) {
    return "fast";
  }
  if (DISCRETE_GPU_RE.test(gpu)) {
    return isMobile ? "balanced" : "high";
  }
  if (INTEGRATED_GPU_RE.test(gpu)) {
    if (isMobile || (cores > 0 && cores <= 4)) return "fast";
    return "balanced";
  }
  if (isMobile) return "balanced";
  if (cores > 0 && cores <= 4) return "balanced";
  return "balanced";
}

export function readSavedQualityPreference() {
  try {
    const raw = localStorage.getItem(PERF_STORAGE_KEY);
    if (raw === "auto" || raw === "fast" || raw === "balanced" || raw === "high") return raw;
  } catch {
    // ignore storage errors
  }
  return "auto";
}

export function writeSavedQualityPreference(pref) {
  if (pref !== "auto" && !QUALITY_PRESETS[pref]) return;
  try {
    localStorage.setItem(PERF_STORAGE_KEY, pref);
  } catch {
    // ignore storage errors
  }
}

export function resolveActivePreset(pref, env = {}) {
  const effectiveId = (pref && QUALITY_PRESETS[pref]) ? pref : detectRecommendedQuality(env);
  return {
    preference: (pref && (pref === "auto" || QUALITY_PRESETS[pref])) ? pref : "auto",
    effectiveId,
    preset: QUALITY_PRESETS[effectiveId] || QUALITY_PRESETS.balanced
  };
}

// Preserve the remainder across refreshes (e.g. 2/3 refresh intervals on
// 144 Hz). A stall or a mode change must not generate catch-up frames.
export function createFramePacer() {
  let next = 0;
  let lastCap = 0;
  return (now, cap) => {
    if (!cap) {
      lastCap = 0;
      return false;
    }
    const period = 1000 / cap;
    if (cap !== lastCap || now >= next + period) next = now;
    lastCap = cap;
    if (now + 0.5 < next) return false;
    next += period;
    return true;
  };
}

// Shadow maps depend on the sun and objects, not each camera movement.
// Keep the current map between refreshes and redraw immediately on a cut.
export function createShadowPacer() {
  const due = createFramePacer();
  let previousView, previousQuality;
  return (now, quality, view) => {
    if (previousView !== view || previousQuality !== quality) {
      due(now, 0);
      previousView = view;
      previousQuality = quality;
    }
    if (!quality.preset.shadows) return false;
    if (quality.preference === "high" || view === "enter" || view === "exit") return true;
    return due(now, view === "title" ? 15 : view === "room" ? 20 : 30);
  };
}

const PIXELS = { fast: 1280 * 720, balanced: 1600 * 900, high: 2560 * 1440 };

// Budget just the 3D drawing buffer. Supersampling the entire window on
// Retina / Windows scaling also multiplies the cost of MSAA and depth.
export function scenePixelRatio(w, h, dpr, active, reduced = false) {
  const { preference, preset } = active;
  let pixels = PIXELS[preset.id];
  if (preference === "auto" && preset.id === "high") {
    pixels = reduced ? PIXELS.balanced : 1920 * 1080;
  } else if (preference === "auto" && reduced && preset.id === "balanced") {
    pixels = PIXELS.fast;
  }
  return Math.min(dpr || 1, preset.maxDpr, Math.sqrt(pixels / Math.max(1, w * h)));
}

export function createFpsWatchdog({ onDowngrade, thresholdFps = 18, lowSecondsRequired = 4 }) {
  let frames = 0;
  let windowSec = 0;
  let lowStreak = 0;
  let stopped = false;

  return {
    sample(dt, isHidden = false) {
      if (stopped) return;
      if (isHidden) {
        frames = windowSec = lowStreak = 0;
        return;
      }
      if (!Number.isFinite(dt) || dt <= 0) return;
      frames += 1;
      windowSec += dt;
      if (windowSec >= 0.999) {
        const fps = frames / windowSec;
        frames = 0;
        windowSec = 0;
        if (fps < thresholdFps) {
          lowStreak += 1;
          if (lowStreak >= lowSecondsRequired) {
            lowStreak = 0;
            if (typeof onDowngrade === "function") onDowngrade(Math.round(fps));
          }
        } else {
          lowStreak = 0;
        }
      }
    },
    reset() {
      frames = 0;
      windowSec = 0;
      lowStreak = 0;
    },
    stop() {
      stopped = true;
    }
  };
}

/**
 * 轻量脚底柔和圆形投影贴片（替代高面骨骼角色的实时 ShadowMap 渲染，降 50% 角色 GPU 耗时）
 */
export function createContactShadowDisc(THREE, radius = 1.05, opacity = 0.26) {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const c = cv.getContext("2d");
  const grad = c.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, `rgba(42, 30, 18, ${opacity})`);
  grad.addColorStop(0.55, `rgba(42, 30, 18, ${(opacity * 0.45).toFixed(3)})`);
  grad.addColorStop(1, "rgba(42, 30, 18, 0)");
  c.fillStyle = grad;
  c.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  mesh.name = "CharacterContactShadow";
  return mesh;
}

// Report frame time independently of the physics step. On a slow GPU we still
// recheck collision at most every 50 ms, with no long catch-up after tab sleep.
export function measureFrame(delta, hidden) {
  const sample = !hidden && Number.isFinite(delta) ? Math.max(0, delta) : 0;
  const elapsed = Math.min(.25, sample);
  const steps = Math.max(1, Math.ceil(elapsed / .05));
  return {sample, elapsed, steps, step: elapsed / steps};
}

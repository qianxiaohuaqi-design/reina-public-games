/**
 * 画作笔迹时间轴回放引擎 (PaintReplayEngine)
 *
 * 特性：
 * - 自动兼容 [0, 1] 归一化矢量笔迹（来自后端 SQLite 持久化）与绝对像素笔迹；
 * - 完整支持 播放 / 暂停 / 断点续播 / 播放中实时变速 (1x/2x/4x) / 重播；
 * - 按画纸底色重置与 round 笔帽/拐点抗锯齿，提供进度百分比回调 (0~100)。
 */
import { fromNormalizedPayload } from './strokeStack.js';

export function artworkBackground(strokes, fallback = '#ffffff') {
  const color = strokes && strokes[0] && strokes[0].bgColor;
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
}

function normalizeStrokeList(strokes, width, height, bgColor) {
  return (Array.isArray(strokes) ? strokes : [])
    .filter(s => s && Array.isArray(s.paths || s.points) && (s.paths || s.points).length)
    .map(stroke => {
      const s = fromNormalizedPayload(stroke, width, height, bgColor);
      return { color: s.color, width: s.width, points: s.paths };
    });
}

/**
 * 静态一次性完整绘制作品缩略图（用于画廊卡片与轮次结算预览）
 */
export function renderStaticArtwork(ctx, strokes, width, height, bgColor = '#ffffff', onDraw) {
  if (!ctx) return;
  const w = Math.max(1, Number(width) || 300);
  const h = Math.max(1, Number(height) || 200);

  bgColor = artworkBackground(strokes, bgColor);
  const list = normalizeStrokeList(strokes, w, h, bgColor);
  drawArtwork(ctx, list, w, h, bgColor, onDraw);
}

function drawArtwork(ctx, list, w, h, bgColor, onDraw) {
  ctx.setFillStyle(bgColor);
  ctx.fillRect(0, 0, w, h);

  list.forEach(s => {
    ctx.beginPath();
    ctx.setStrokeStyle(s.color);
    ctx.setLineWidth(s.width);
    ctx.setLineCap('round');
    ctx.setLineJoin('round');

    if (s.points.length === 1) {
      const p = s.points[0];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 0.5, p.y + 0.5);
    } else {
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
    }
    ctx.stroke();
  });

  ctx.draw(false, onDraw);
}

export class PaintReplayEngine {
  constructor(canvasContext, canvasWidth, canvasHeight, options = {}) {
    this.ctx = canvasContext;
    this.width = Math.max(1, Number(canvasWidth) || 300);
    this.height = Math.max(1, Number(canvasHeight) || 240);
    this.defaultBackground = options.bgColor || '#ffffff';
    this.bgColor = this.defaultBackground;
    this.baseIntervalMs = options.baseIntervalMs || 45;
    this.strokes = [];
    this.totalPoints = 0;
    this.drawnPoints = 0;
    this.isPlaying = false;
    this.isFinished = false;
    this.speed = 1;
    this.currentStrokeIdx = 0;
    this.currentPointIdx = 0;
    this.timer = null;
    this.onProgress = null;
    this.onFinish = null;
  }

  loadStrokes(rawStrokes) {
    this.stop();
    this.bgColor = artworkBackground(rawStrokes, this.defaultBackground);
    this.strokes = normalizeStrokeList(rawStrokes, this.width, this.height, this.bgColor);
    this.totalPoints = this.strokes.reduce((acc, s) => acc + s.points.length, 0);
    this.resetCanvas();
  }

  // 只重画已播放的笔迹，换屏时保留播放位置、暂停状态与倍速。
  resize(rawStrokes, width, height) {
    if (!this.ctx || !width || !height) return;
    this.width = width;
    this.height = height;
    this.strokes = normalizeStrokeList(rawStrokes, width, height, this.bgColor);
    const visible = this.strokes.slice(0, this.currentStrokeIdx);
    const active = this.strokes[this.currentStrokeIdx];
    if (active && this.currentPointIdx > 0) {
      visible.push({ ...active, points: active.points.slice(0, this.currentPointIdx) });
    }
    drawArtwork(this.ctx, visible, width, height, this.bgColor);
  }

  resetCanvas() {
    this.pause();
    this.currentStrokeIdx = 0;
    this.currentPointIdx = 0;
    this.drawnPoints = 0;
    this.isFinished = false;
    if (this.ctx) {
      this.ctx.setFillStyle(this.bgColor);
      this.ctx.fillRect(0, 0, this.width, this.height);
      this.ctx.draw();
    }
    if (this.onProgress) this.onProgress(0);
  }

  _startTimer() {
    if (this.timer) clearInterval(this.timer);
    const intervalMs = Math.max(10, Math.floor(this.baseIntervalMs / Math.max(0.25, this.speed)));
    this.timer = setInterval(() => this.step(), intervalMs);
  }

  /**
   * 开始播放（若已完成则从头播；若为暂停中则断点续播）
   */
  play(onProgress, onFinish) {
    if (onProgress) this.onProgress = onProgress;
    if (onFinish) this.onFinish = onFinish;
    if (!this.strokes.length) {
      this.isFinished = true;
      if (this.onProgress) this.onProgress(100);
      if (this.onFinish) this.onFinish();
      return;
    }

    if (this.isFinished) {
      this.resetCanvas();
    }

    this.isPlaying = true;
    this._startTimer();
  }

  resume() {
    if (this.isPlaying) return;
    if (this.isFinished) {
      this.restart();
      return;
    }
    this.isPlaying = true;
    this._startTimer();
  }

  restart() {
    this.resetCanvas();
    this.play();
  }

  setSpeed(speedMultiplier) {
    this.speed = Number(speedMultiplier) || 1;
    if (this.isPlaying) {
      this._startTimer();
    }
  }

  step() {
    if (this.currentStrokeIdx >= this.strokes.length) {
      this.pause();
      this.isFinished = true;
      if (this.onProgress) this.onProgress(100);
      if (this.onFinish) this.onFinish();
      return;
    }

    const stroke = this.strokes[this.currentStrokeIdx];
    const pts = stroke.points;

    if (this.currentPointIdx < pts.length) {
      this.drawSegment(stroke, this.currentPointIdx);
      this.currentPointIdx++;
      this.drawnPoints++;

      if (this.currentPointIdx >= pts.length) {
        this.currentStrokeIdx++;
        this.currentPointIdx = 0;
      }
    } else {
      this.currentStrokeIdx++;
      this.currentPointIdx = 0;
    }

    const progress = this.totalPoints > 0
      ? Math.min(100, Math.floor((this.drawnPoints / this.totalPoints) * 100))
      : 100;
    if (this.onProgress) this.onProgress(progress);

    if (this.currentStrokeIdx >= this.strokes.length) {
      this.pause();
      this.isFinished = true;
      if (this.onProgress) this.onProgress(100);
      if (this.onFinish) this.onFinish();
    }
  }

  drawSegment(stroke, ptIdx) {
    if (!this.ctx) return;
    const pts = stroke.points;
    const pt = pts[ptIdx];
    if (!pt) return;

    this.ctx.beginPath();
    this.ctx.setStrokeStyle(stroke.color);
    this.ctx.setLineWidth(stroke.width);
    this.ctx.setLineCap('round');
    this.ctx.setLineJoin('round');

    if (ptIdx === 0) {
      this.ctx.moveTo(pt.x, pt.y);
      this.ctx.lineTo(pt.x + 0.5, pt.y + 0.5);
    } else {
      const prev = pts[ptIdx - 1];
      this.ctx.moveTo(prev.x, prev.y);
      this.ctx.lineTo(pt.x, pt.y);
    }
    this.ctx.stroke();
    this.ctx.draw(true);
  }

  pause() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isPlaying = false;
  }

  stop() {
    this.pause();
    this.currentStrokeIdx = 0;
    this.currentPointIdx = 0;
    this.drawnPoints = 0;
    this.isFinished = false;
  }

  getState() {
    return {
      isPlaying: this.isPlaying,
      isFinished: this.isFinished,
      speed: this.speed,
      currentStrokeIdx: this.currentStrokeIdx,
      currentPointIdx: this.currentPointIdx,
      drawnPoints: this.drawnPoints,
      totalPoints: this.totalPoints
    };
  }
}

/**
 * 画板笔迹命令历史栈引擎 (Stroke Command Stack)
 *
 * 设计亮点：
 * 1. 将全屏清空抽象为原子操作帧 { type: 'CLEAR_ALL' }，重绘时从栈中最后一个 CLEAR_ALL 之后切片渲染，
 *    彻底根除“清屏后再画/撤销/重做时旧画作幽灵复活”的状态机漏洞。
 * 2. 支持最小欧氏距离点抽稀 (minDistance)，有效降低高频触控产生的冗余点数与 WebSocket 带宽。
 * 3. 内置像素坐标 ⇄ [0, 1] 归一化坐标双向转换，确保不同分辨率手机与桌面浏览器 1:1 比例同步。
 */

const CLEAR_TYPE = 'CLEAR_ALL';

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return Number(v.toFixed(5));
}

/**
 * 按最小欧氏距离对点列抽稀，始终保留起点与终点
 * @param {Array<{x:number,y:number}>} points
 * @param {number} minDistance
 */
export function simplifyPoints(points, minDistance = 1.5) {
  if (!Array.isArray(points) || points.length <= 2) {
    return Array.isArray(points) ? points.map(p => ({ x: p.x, y: p.y })) : [];
  }
  const minSq = minDistance * minDistance;
  const result = [{ x: points[0].x, y: points[0].y }];
  let last = result[0];

  for (let i = 1; i < points.length - 1; i++) {
    const pt = points[i];
    const dx = pt.x - last.x;
    const dy = pt.y - last.y;
    if (dx * dx + dy * dy >= minSq) {
      const copy = { x: pt.x, y: pt.y };
      result.push(copy);
      last = copy;
    }
  }

  const end = points[points.length - 1];
  const endCopy = { x: end.x, y: end.y };
  if (endCopy.x !== last.x || endCopy.y !== last.y || result.length === 1) {
    result.push(endCopy);
  }
  return result;
}

// 纸张尺寸由首笔确定。设备旋转与缩略图只改变视口，落笔与回放使用互逆的变换。
export function fitPaper(canvasW, canvasH, aspect) {
  const w = Math.max(1, Number(canvasW) || 300);
  const h = Math.max(1, Number(canvasH) || 300);
  const ratio = Math.min(10, Math.max(0.0001, Number(aspect) || w / h));
  const width = Math.min(w, h * ratio);
  const height = Math.min(h, w / ratio);
  return { x: (w - width) / 2, y: (h - height) / 2, width, height, aspect: ratio };
}

// 旋转后纸张可能有留边。起笔必须在纸内，移动到边界时将笔尖约束在纸上。
export function paperPoint(point, paper, starting) {
  const x = Math.max(paper.x, Math.min(paper.x + paper.width, point.x));
  const y = Math.max(paper.y, Math.min(paper.y + paper.height, point.y));
  if (starting && (Math.abs(x - point.x) > 0.5 || Math.abs(y - point.y) > 0.5)) return null;
  return { x, y };
}

export function paperMarginStyle(paper) {
  if (paper.x < 1 && paper.y < 1) return null;
  return {
    position: 'absolute', left: 0, top: 0, width: '100%', height: '100%',
    boxSizing: 'border-box', pointerEvents: 'none', borderStyle: 'solid',
    borderWidth: `${paper.y}px ${paper.x}px`, borderColor: 'rgba(38,65,64,0.1)'
  };
}

/** 将本地像素笔触转换为协议第 10.3 节标准归一化 DRAW_PATH 载荷 */
export function toNormalizedPayload(stroke, canvasW, canvasH) {
  const paper = fitPaper(canvasW, canvasH, stroke.aspect);
  const rawPts = stroke.paths || stroke.points || [];
  const simplified = simplifyPoints(rawPts, 1.5);
  const paths = simplified.map(pt => ({
    x: clamp01((pt.x - paper.x) / paper.width),
    y: clamp01((pt.y - paper.y) / paper.height)
  }));
  const normWidth = Math.max(0.00001, Math.min(1, Number(((stroke.width || 6) / paper.width).toFixed(5))));
  return {
    tool: stroke.tool || 'pen',
    strokeId: stroke.strokeId || `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    paths,
    color: stroke.color || '#252525',
    width: normWidth,
    aspect: Number(paper.aspect.toFixed(4)),
    isEnd: stroke.isEnd !== false
  };
}

/**
 * 将协议归一化 DRAW_PATH 载荷还原为当前画布像素笔触
 */
export function fromNormalizedPayload(payload, canvasW, canvasH, bgColor = '#ffffff') {
  const paper = fitPaper(canvasW, canvasH, payload.aspect || 1);
  const rawPaths = payload.paths || payload.points || [];
  const isNormalized = rawPaths.every(p => p.x >= 0 && p.x <= 1.001 && p.y >= 0 && p.y <= 1.001);
  const paths = rawPaths.map(pt => ({
    x: isNormalized ? paper.x + pt.x * paper.width : pt.x,
    y: isNormalized ? paper.y + pt.y * paper.height : pt.y
  }));
  const rawW = Number(payload.width) || 0.015;
  const pxWidth = rawW <= 1 ? Math.max(1, rawW * paper.width) : rawW;
  const tool = payload.tool || 'pen';
  const color = tool === 'eraser' ? bgColor : (payload.color || '#252525');
  return {
    strokeId: payload.strokeId || `remote-${Date.now()}`,
    tool,
    color,
    width: pxWidth,
    paths
  };
}

/**
 * 创建画板命令历史栈实例
 */
export function createStrokeStack() {
  let history = [];
  let redo = [];

  function cloneStroke(stroke) {
    const pts = stroke.paths || stroke.points || [];
    return {
      strokeId: stroke.strokeId || `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: stroke.tool || 'pen',
      aspect: stroke.aspect,
      bgColor: stroke.bgColor,
      color: stroke.color || '#252525',
      width: Number(stroke.width) || 6,
      paths: pts.map(p => ({ x: p.x, y: p.y }))
    };
  }

  /**
   * 计算当前应当渲染在画布上的有效笔触列表：
   * 仅截取历史栈中最后一个 CLEAR_ALL 之后的笔画，保证清屏/撤销/重做严格一致。
   */
  function getVisibleStrokes() {
    let lastClearIdx = -1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i] && history[i].type === CLEAR_TYPE) {
        lastClearIdx = i;
        break;
      }
    }
    return history
      .slice(lastClearIdx + 1)
      .filter(item => item && item.type !== CLEAR_TYPE && Array.isArray(item.paths) && item.paths.length > 0);
  }

  return {
    pushStroke(stroke, minDistance = 1.5) {
      const cloned = cloneStroke(stroke);
      if (cloned.paths.length === 0) return getVisibleStrokes();
      if (minDistance > 0 && cloned.paths.length > 2) {
        cloned.paths = simplifyPoints(cloned.paths, minDistance);
      }
      history.push(cloned);
      redo = [];
      return getVisibleStrokes();
    },

    pushClear() {
      // 若当前画布本就是空的，不再压入冗余 CLEAR_ALL 帧
      if (getVisibleStrokes().length === 0) return [];
      history.push({ type: CLEAR_TYPE });
      redo = [];
      return [];
    },

    undo() {
      if (history.length === 0) return { changed: false, strokes: getVisibleStrokes() };
      const popped = history.pop();
      redo.push(popped);
      return { changed: true, undone: popped, strokes: getVisibleStrokes() };
    },

    redo() {
      if (redo.length === 0) return { changed: false, strokes: getVisibleStrokes() };
      const restored = redo.pop();
      history.push(restored);
      return { changed: true, redone: restored, strokes: getVisibleStrokes() };
    },

    replaceAll(strokes = [], drawHistory = {}) {
      const restore = entries => (Array.isArray(entries) ? entries : [])
        .map(s => s.tool === 'clear' ? { type: CLEAR_TYPE } : cloneStroke(s))
        .filter(s => s.type === CLEAR_TYPE || s.paths.length > 0);
      history = restore(drawHistory.beforeClear).concat(restore(strokes));
      redo = restore(drawHistory.redo);
      return getVisibleStrokes();
    },

    reset() {
      history = [];
      redo = [];
      return [];
    },

    getVisibleStrokes,

    canUndo() {
      return history.length > 0;
    },

    canRedo() {
      return redo.length > 0;
    },

    getCounts() {
      return {
        historyLength: history.length,
        redoLength: redo.length,
        visibleCount: getVisibleStrokes().length
      };
    }
  };
}

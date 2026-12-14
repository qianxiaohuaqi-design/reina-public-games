function samplePiecewiseProfile(segCount, controlPoints) {
  // controlPoints: sorted array of [t in 0..1, radius]
  const pts = controlPoints.slice().sort((a, b) => a[0] - b[0]);
  const out = new Array(segCount);
  for (let i = 0; i < segCount; i++) {
    const t = i / (segCount - 1);
    let idx = 0;
    while (idx < pts.length - 2 && t > pts[idx + 1][0]) idx++;
    const p0 = pts[Math.max(0, idx - 1)];
    const p1 = pts[idx];
    const p2 = pts[Math.min(pts.length - 1, idx + 1)];
    const p3 = pts[Math.min(pts.length - 1, idx + 2)];
    const span = Math.max(1e-5, p2[0] - p1[0]);
    const u = clamp((t - p1[0]) / span, 0, 1);
    // Catmull-Rom 样条，过渡圆润自然
    const u2 = u * u;
    const u3 = u2 * u;
    const val = 0.5 * (
      (2 * p1[1]) +
      (-p0[1] + p2[1]) * u +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3
    );
    out[i] = clamp(val, 0.34, 2.08);
  }
  return out;
}

export const SCULPT_TARGET_BOUNDS = {
  base_r: [0.45, 1.50],
  belly_r: [0.58, 2.02],
  belly_y: [0.22, 0.76],
  neck_r: [0.38, 1.92],
  rim_r: [0.40, 1.95],
  height: [0.85, 1.32]
};

export function sampleSculptProfile(segCount, target) {
  const { base_r: baseR, belly_r: bellyR, belly_y: bellyY, neck_r: neckR, rim_r: rimR } = target;
  const lowerY = Math.max(0.14, bellyY * 0.45);
  const lowerR = baseR + (bellyR - baseR) * 0.52;
  const neckY = Math.min(0.88, Math.max(bellyY + 0.16, 0.78));
  return samplePiecewiseProfile(segCount, [
    [0, baseR], [lowerY, lowerR], [bellyY, bellyR], [neckY, neckR], [1, rimR]
  ]);
}

const HEX_COLOR = /^#[\da-f]{6}$/i;
const isColor = (value) => typeof value === "string" && value.length === 7 && HEX_COLOR.test(value);
const coordinate = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const cleanText = (value) => typeof value === "string" ? value.trim() : "";

function isBrushStroke(stroke) {
  return isColor(stroke?.color)
    && Number.isFinite(stroke.width) && stroke.width > 0 && stroke.width <= 0.08
    && Array.isArray(stroke.points) && stroke.points.length >= 1 && stroke.points.length <= 96
    && stroke.points.every((point) => Array.isArray(point) && point.length === 2 && point.every(coordinate));
}

function renderChallengeDrawing({ target, hex, strokes }) {
  const profile = sampleSculptProfile(64, target);
  const footY = 282;
  const potHeight = 176 * target.height;
  const rimY = footY - potHeight;
  const horizontalScale = 59;
  const centerX = 160;
  const position = (x, y) => {
    const heightIndex = (1 - y) * (profile.length - 1);
    const lowerIndex = Math.floor(heightIndex);
    const fraction = heightIndex - lowerIndex;
    const radius = profile[lowerIndex] + fraction * (profile[Math.ceil(heightIndex)] - profile[lowerIndex]);
    return `${(centerX + (2 * x - 1) * radius * horizontalScale).toFixed(2)} ${(rimY + y * potHeight).toFixed(2)}`;
  };
  const left = profile.map((_, i) => position(0, i / (profile.length - 1)));
  const right = profile.map((_, i) => position(1, 1 - i / (profile.length - 1)));
  const outline = `M${[...left, ...right].join("L")}Z`;
  const ink = strokes.map(({ color, width, points }) => {
    const vertices = points.map(([x, y]) => position(x, y));
    const strokeWidth = Math.max(0.2, potHeight * width);
    if (vertices.every((vertex) => vertex === vertices[0])) {
      const [cx, cy] = vertices[0].split(" ");
      return `<circle cx="${cx}" cy="${cy}" r="${(strokeWidth / 2).toFixed(2)}" fill="${color}"/>`;
    }
    return `<path d="M${vertices.join("L")}" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}"/>`;
  }).join("");
  const rimWidth = (profile.at(-1) * horizontalScale).toFixed(2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
    <defs><clipPath id="body"><path d="${outline}"/></clipPath></defs>
    <rect width="320" height="320" fill="#fbf7ef"/>
    <path d="${outline}" fill="${hex}" stroke="#5b4b3e" stroke-width="2"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#body)">${ink}</g>
    <ellipse cx="${centerX}" cy="${rimY.toFixed(2)}" rx="${rimWidth}" ry="6" fill="${hex}" stroke="#5b4b3e" stroke-width="2"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function readPotteryChallenge(order) {
  const title = cleanText(order?.title);
  const desc = cleanText(order?.shape_desc);
  if (!title || !desc || !isColor(order.glaze_hex)) return null;

  const target = {};
  for (const [key, [min, max]] of Object.entries(SCULPT_TARGET_BOUNDS)) {
    const value = order.target?.[key];
    if (!Number.isFinite(value) || value < min || value > max) return null;
    target[key] = value;
  }
  const { strokes } = order;
  if (!Array.isArray(strokes) || !strokes.length || strokes.length > 64 || !strokes.every(isBrushStroke)
    || strokes.reduce((total, stroke) => total + stroke.points.length, 0) > 4096) return null;

  const challenge = {
    title, desc, target, strokes,
    hex: order.glaze_hex,
    glazeHint: cleanText(order.glaze_hint),
    patternHint: cleanText(order.decor_hint),
    story: cleanText(order.story)
  };
  return {
    ...challenge,
    image: renderChallengeDrawing(challenge),
    sampleProfile: (count) => sampleSculptProfile(count, target)
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "");
  if (clean.length !== 6) return [150, 150, 150];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0
  ];
}
export function evaluatePotteryAgainstPrompt(snapshot, prompt, sampleTargetProfile) {
  const piece = snapshot?.piece || {};
  const profile = Array.isArray(piece.profile) && piece.profile.length >= 6 ? piece.profile : null;
  const t = prompt?.target || { height: 1.1, base_r: 0.78, belly_r: 1.4, belly_y: 0.48, neck_r: 0.9, rim_r: 1.0 };

  // 1. 造型贴合度 (0..45)
  let shapeScore = 30;
  if (profile && sampleTargetProfile) {
    const expected = sampleTargetProfile(profile.length);
    const radialError = profile.reduce((sum, radius, index) => sum + Math.abs(radius - expected[index]), 0) / profile.length;
    const heightError = Math.abs(Number(piece.heightFactor || 1) - t.height);
    shapeScore = Math.round(clamp(45 - (radialError * 5 + heightError * 1.4) * 12.5, 16, 45));
  } else if (profile) {
    const n = profile.length;
    const actualBase = profile[0];
    const actualRim = profile[n - 1];
    const actualNeck = profile[Math.round((n - 1) * 0.80)];
    let actualBelly = 0;
    let actualBellyIdx = 0;
    for (let i = 2; i < n - 2; i++) {
      if (profile[i] > actualBelly) {
        actualBelly = profile[i];
        actualBellyIdx = i;
      }
    }
    const actualBellyY = actualBellyIdx / (n - 1);
    const actualH = Number(piece.heightFactor || 1.0);

    const err =
      Math.abs(actualBase - t.base_r) * 0.85 +
      Math.abs(actualBelly - t.belly_r) * 1.15 +
      Math.abs(actualNeck - t.neck_r) * 1.0 +
      Math.abs(actualRim - t.rim_r) * 0.95 +
      Math.abs(actualBellyY - t.belly_y) * 0.9 +
      Math.abs(actualH - t.height) * 1.4;
    shapeScore = Math.round(clamp(45 - err * 12.5, 16, 45));
  }

  // 2. 釉色匹配度 (0..30)
  let glazeScore = 10;
  const curGlaze = String(piece.glaze || "").toLowerCase();
  if (curGlaze) {
    glazeScore = 22;
    if (Array.isArray(prompt?.preferredGlazes) && prompt.preferredGlazes.includes(curGlaze)) {
      glazeScore = 30;
    } else if (/^#[\da-f]{6}$/i.test(piece.glazeHex || "") && /^#[\da-f]{6}$/i.test(prompt?.hex || "")) {
      const [red, green, blue] = hexToRgb(piece.glazeHex);
      const [refRed, refGreen, refBlue] = hexToRgb(prompt.hex);
      const distance = Math.hypot(red - refRed, green - refGreen, blue - refBlue) / Math.hypot(255, 255, 255);
      glazeScore = Math.round(clamp(30 - 20 * distance, 10, 30));
    }
  }

  // 3. 工艺与装饰分 (0..25)
  const stability = Number(piece.stability ?? 80);
  const decorCount = Number(piece.decorCount || 0) + Number(piece.strokeCount || 0);
  const firedBonus = snapshot?.phase === "fired" || snapshot?.phase === "done" ? 6 : (snapshot?.shapeConfirmed ? 3 : 0);
  const craftScore = Math.round(
    clamp((stability / 100) * 13 + Math.min(6, decorCount * 2.5) + firedBonus, 8, 25)
  );

  const total = clamp(shapeScore + glazeScore + craftScore, 35, 100);
  const grade = total >= 90 ? "S" : total >= 80 ? "A" : total >= 68 ? "B" : "C";

  return {
    total,
    grade,
    shapeScore,
    glazeScore,
    craftScore,
    summary: sampleTargetProfile
      ? "基础工艺分看稳定度、完成阶段和装饰数量。调整纹样后，可以再来打分。"
      : total >= 90
        ? "器型弧度、釉色和细节几乎完美契合题目意境，完全是展馆级手作！"
        : total >= 80
          ? "整体比例和釉色非常到位，带着很温暖的手作灵魂，超棒！"
          : total >= 68
            ? "已经很有味道啦！再稍微微调一下颈口比例或加一圈纹样会更惊艳。"
            : "很有个性的自由发挥版本！下次可以多对照轮廓线条，或者给它刷层釉再入窑试试～"
  };
}

export const CLASSIC_PRACTICE_CHALLENGES = [
  {
    title: "【经典练习】青瓷晴波茶碗",
    shape_desc: "敞口收足的温润小茶碗，腹壁圆鼓、碗口微撇",
    story: "经典练习 · 适合熟悉敞口碗型、青瓷底釉与简约波浪纹。",
    glaze_hex: "#5a9a7d",
    glaze_hint: "青瓷绿",
    decor_hint: "外壁中段一圈白色细波纹",
    target: { height: 0.88, base_r: 0.68, belly_r: 1.24, belly_y: 0.56, neck_r: 1.30, rim_r: 1.38 },
    strokes: [
      {
        color: "#f7f3e8",
        width: 0.024,
        points: [[0.14, 0.50], [0.26, 0.44], [0.38, 0.52], [0.50, 0.44], [0.62, 0.52], [0.74, 0.44], [0.86, 0.50]]
      }
    ]
  },
  {
    title: "【经典练习】霁蓝星月梅瓶",
    shape_desc: "丰肩细颈小口的优雅梅瓶，下腹收窄显亭亭玉立",
    story: "经典练习 · 考验收颈控型与深蓝釉面上的暖金星点。",
    glaze_hex: "#4361a8",
    glaze_hint: "霁蓝",
    decor_hint: "肩部暖金色星点与弧月",
    target: { height: 1.18, base_r: 0.64, belly_r: 1.30, belly_y: 0.66, neck_r: 0.56, rim_r: 0.66 },
    strokes: [
      { color: "#e6c36a", width: 0.032, points: [[0.42, 0.36], [0.46, 0.43], [0.54, 0.45]] },
      { color: "#f7e7b4", width: 0.030, points: [[0.28, 0.38]] },
      { color: "#f7e7b4", width: 0.026, points: [[0.68, 0.34]] },
      { color: "#f7e7b4", width: 0.024, points: [[0.62, 0.50]] }
    ]
  },
  {
    title: "【经典练习】柔雾粉花苞小瓶",
    shape_desc: "圆润饱满的花苞腹身配微收花口，甜美柔和",
    story: "经典练习 · 练习饱满圆腹塑形与粉白小花瓣点缀。",
    glaze_hex: "#e091a3",
    glaze_hint: "柔雾粉",
    decor_hint: "正面三枚白色花瓣点与嫩绿枝叶",
    target: { height: 1.02, base_r: 0.66, belly_r: 1.28, belly_y: 0.48, neck_r: 0.72, rim_r: 0.86 },
    strokes: [
      { color: "#5a9a7d", width: 0.022, points: [[0.50, 0.72], [0.50, 0.52]] },
      { color: "#5a9a7d", width: 0.020, points: [[0.50, 0.62], [0.40, 0.56]] },
      { color: "#5a9a7d", width: 0.020, points: [[0.50, 0.60], [0.60, 0.54]] },
      { color: "#fff8f2", width: 0.040, points: [[0.50, 0.44]] },
      { color: "#f3c75c", width: 0.024, points: [[0.50, 0.44]] }
    ]
  }
];

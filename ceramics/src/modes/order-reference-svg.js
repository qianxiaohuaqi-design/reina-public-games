/**
 * NPC 定制委托的参考图 SVG 生成器：
 * 支持三种任务派遣形式：
 * - "text"：纯文字口述（不附参考图，自由发挥）
 * - "image"：纯参考图草稿（如插画系小满的速写卡，仅看图理解器型/釉色/纹样）
 * - "both"：图文并茂（故事描述 + 手绘参考器物图）
 */

export const DISPATCH_MODE_META = {
  text: {
    code: "text",
    badge: "📝 纯文字委托",
    hint: "客人只口述了心愿，凭你的理解自由拉坯上釉吧"
  },
  image: {
    code: "image",
    badge: "🖼️ 纯参考图委托",
    hint: "客人递来了一张参考草图，请对照画面还原器型、釉色与纹样"
  },
  both: {
    code: "both",
    badge: "🖼️+📝 图文委托",
    hint: "既有故事描述也有手绘参考图，可边看图边创作"
  }
};

export function getOrderDispatchMode(order) {
  const mode = order?.dispatchMode;
  if (mode === "text" || mode === "image" || mode === "both") return mode;
  return order?.referenceImage ? "both" : "text";
}

function escAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function vesselPathForShape(shape) {
  if (shape === "bowl") {
    return {
      body: "M 82 152 Q 66 126 56 82 Q 130 92 204 82 Q 194 126 178 152 Q 130 162 82 152 Z",
      rim: `<ellipse cx="130" cy="82" rx="74" ry="12" fill="rgba(255,255,255,0.28)" stroke="#4c3a2b" stroke-width="2"/>`,
      foot: `<path d="M 96 155 Q 130 165 164 155" fill="none" stroke="#4c3a2b" stroke-width="2.5"/>`,
      motifBox: { cx: 130, cy: 118, w: 96, h: 36 }
    };
  }
  if (shape === "cup") {
    return {
      body: "M 92 156 L 86 64 Q 130 72 174 64 L 168 156 Q 130 164 92 156 Z",
      rim: `<ellipse cx="130" cy="64" rx="44" ry="9" fill="rgba(255,255,255,0.28)" stroke="#4c3a2b" stroke-width="2"/>`,
      foot: `<path d="M 96 158 Q 130 166 164 158" fill="none" stroke="#4c3a2b" stroke-width="2.5"/>`,
      motifBox: { cx: 130, cy: 112, w: 72, h: 48 }
    };
  }
  // vase
  return {
    body: "M 98 158 Q 76 132 82 102 Q 90 80 108 66 L 106 46 Q 130 52 154 46 L 152 66 Q 170 80 178 102 Q 184 132 162 158 Q 130 166 98 158 Z",
    rim: `<ellipse cx="130" cy="46" rx="24" ry="6" fill="rgba(255,255,255,0.3)" stroke="#4c3a2b" stroke-width="2"/>`,
    foot: `<path d="M 102 159 Q 130 167 158 159" fill="none" stroke="#4c3a2b" stroke-width="2.5"/>`,
    motifBox: { cx: 130, cy: 114, w: 80, h: 42 }
  };
}

function renderMotifOverlay(pattern, color, box) {
  const col = escAttr(color || "#ffffff");
  const { cx, cy, w } = box;
  if (!pattern || pattern === "minimal") return "";

  if (pattern === "wave") {
    const x0 = cx - w * 0.44;
    const x1 = cx + w * 0.44;
    return `
      <path d="M ${x0} ${cy - 6} Q ${cx - w * 0.22} ${cy - 16} ${cx} ${cy - 6} T ${x1} ${cy - 6}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" opacity="0.9"/>
      <path d="M ${x0 + 4} ${cy + 8} Q ${cx - w * 0.22} ${cy - 2} ${cx} ${cy + 8} T ${x1 - 4} ${cy + 8}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/>
    `;
  }
  if (pattern === "flower" || pattern === "plum") {
    const drawFlower = (fx, fy, r) => {
      let petals = "";
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        petals += `<circle cx="${(fx + Math.cos(a) * r).toFixed(1)}" cy="${(fy + Math.sin(a) * r).toFixed(1)}" r="${(r * 0.62).toFixed(1)}" fill="${col}" opacity="0.92"/>`;
      }
      return `${petals}<circle cx="${fx}" cy="${fy}" r="${(r * 0.42).toFixed(1)}" fill="#fff8e0"/>`;
    };
    return `
      <path d="M ${cx - 32} ${cy + 14} Q ${cx} ${cy - 4} ${cx + 30} ${cy - 12}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" opacity="0.7"/>
      ${drawFlower(cx - 14, cy + 2, 6.5)}
      ${drawFlower(cx + 16, cy - 6, 5.5)}
    `;
  }
  if (pattern === "dots") {
    return [-26, -13, 0, 13, 26].map((dx, i) =>
      `<circle cx="${cx + dx}" cy="${cy + (i % 2 ? -6 : 6)}" r="4.2" fill="${col}" opacity="0.9"/>`
    ).join("");
  }
  if (pattern === "mountain") {
    return `<path d="M ${cx - 38} ${cy + 12} L ${cx - 16} ${cy - 12} L ${cx + 2} ${cy + 4} L ${cx + 18} ${cy - 10} L ${cx + 38} ${cy + 12}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`;
  }
  if (pattern === "crane") {
    return `
      <path d="M ${cx - 24} ${cy + 2} Q ${cx - 10} ${cy - 14} ${cx} ${cy - 2} Q ${cx + 10} ${cy - 14} ${cx + 24} ${cy + 2}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M ${cx} ${cy - 2} L ${cx + 8} ${cy - 14} L ${cx + 14} ${cy - 12}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  }
  if (pattern === "whale_seal") {
    return `
      <ellipse cx="${cx - 2}" cy="${cy + 3}" rx="15" ry="9" fill="none" stroke="${col}" stroke-width="2.6"/>
      <path d="M ${cx + 13} ${cy + 3} L ${cx + 22} ${cy - 4} M ${cx + 13} ${cy + 3} L ${cx + 22} ${cy + 9}" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M ${cx - 5} ${cy - 7} Q ${cx - 10} ${cy - 17} ${cx - 15} ${cy - 14} M ${cx - 5} ${cy - 7} Q ${cx} ${cy - 17} ${cx + 5} ${cy - 14}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round"/>
    `;
  }
  return "";
}

/**
 * 为含参考图的委托生成暖系手绘风格 SVG 字符串（若为纯文字委托则返回空字符串）
 */
export function renderOrderReferenceSvg(order) {
  const mode = getOrderDispatchMode(order);
  if (mode === "text") return "";

  const ref = order?.referenceImage || {};
  const shape = ref.targetShape || order?.requirements?.targetShape || "vase";
  const glazeHex = escAttr(ref.glazeHex || order?.requirements?.preferredHexes?.[0] || "#7fa08b");
  const secondaryHex = escAttr(ref.secondaryHex || "#f3ead6");
  const motifColor = escAttr(ref.motifColor || "#fff9ec");
  const pattern = ref.pattern || "minimal";
  const caption = escAttr(ref.caption || `${order?.requirements?.shapeLabel || "器物"}参考草图`);
  const uid = escAttr(String(order?.id || "ref").replace(/[^a-zA-Z0-9_-]/g, ""));

  const v = vesselPathForShape(shape);
  const motifSvg = renderMotifOverlay(pattern, motifColor, v.motifBox);

  return `
<svg class="tycoon-ref-svg" viewBox="0 0 260 206" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${caption}">
  <defs>
    <linearGradient id="glaze_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${glazeHex}" stop-opacity="0.92"/>
      <stop offset="55%" stop-color="${glazeHex}" stop-opacity="1"/>
      <stop offset="100%" stop-color="#261e18" stop-opacity="0.72"/>
    </linearGradient>
    <radialGradient id="shine_${uid}" cx="32%" cy="28%" r="58%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.42"/>
      <stop offset="65%" stop-color="#ffffff" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- 暖纸卡背景 + 手绘格纹 -->
  <rect x="4" y="4" width="252" height="198" rx="14" fill="#fbf5e7" stroke="#d8c6a6" stroke-width="2"/>
  <rect x="14" y="14" width="232" height="156" rx="10" fill="${secondaryHex}" opacity="0.45"/>
  <path d="M 28 32 H 232 M 28 72 H 232 M 28 112 H 232 M 28 152 H 232" stroke="#c8b79a" stroke-width="0.8" stroke-dasharray="3 4" opacity="0.5"/>
  <!-- 纸胶带装饰角 -->
  <rect x="96" y="0" width="68" height="14" rx="3" fill="#e6cfa4" opacity="0.82"/>
  <!-- 柔和地面投影 -->
  <ellipse cx="130" cy="161" rx="52" ry="9" fill="rgba(78, 56, 36, 0.16)"/>
  <!-- 器型轮廓 + 釉色质感 -->
  <path d="${v.body}" fill="url(#glaze_${uid})" stroke="#4c3a2b" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="${v.body}" fill="url(#shine_${uid})"/>
  ${v.rim}
  ${v.foot}
  <!-- 纹样参考层 -->
  ${motifSvg}
  <!-- 右上角色卡小圆点 -->
  <circle cx="226" cy="34" r="9" fill="${glazeHex}" stroke="#fffdf7" stroke-width="2"/>
  ${pattern !== "minimal" ? `<circle cx="226" cy="56" r="6" fill="${motifColor}" stroke="#4c3a2b" stroke-width="1.2"/>` : ""}
  <!-- 底部手写风小字说明 -->
  <text x="130" y="191" text-anchor="middle" font-size="12" font-weight="700" fill="#5e4935" font-family="'Noto Sans SC', sans-serif">${caption}</text>
</svg>`.trim();
}

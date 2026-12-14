import "../styles/pieces.css";

export function dateOfPiece(piece) {
  return piece.createdAt
    ? new Date(piece.createdAt).toLocaleDateString("zh-CN", { year: "numeric", month: "short", day: "numeric" })
    : "早期作品";
}

// Each copy owns its geometry/material/colour map. Bump and environment maps
// belong to the workshop and must remain alive after closing the portrait.
export function releasePieceMesh(root) {
  const materials = new Set();
  root?.traverse((object) => {
    object.geometry?.dispose();
    for (const material of [].concat(object.material || [])) materials.add(material);
  });
  for (const material of materials) {
    material.map?.dispose();
    material.dispose();
  }
}

// Render just the actual piece through the workshop's renderer. Read pixels only
// when turning the piece or taking a photo, never on the game's animation loop.
function buildStudio(T, renderer, mesh, piece) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(28, 1, 0.01, 12);
  const size = new T.Box3().setFromObject(mesh).getSize(new T.Vector3());
  const width = Math.max(size.x, size.z);
  const span = Math.max(width, size.y + width * 0.19);
  const distance = span * 2.57;
  const pivot = size.y * 0.48;
  camera.position.set(0, pivot + distance * 0.31, distance);
  camera.lookAt(0, pivot, 0);
  const light = (rgb, power, x, y, z) => {
    const source = new T.DirectionalLight(rgb, power);
    source.position.set(x, y, z);
    scene.add(source);
  };
  scene.add(new T.HemisphereLight(0xfffbec, 0xa99178, 0.8));
  light(0xfff6df, 1.02, -3, 4, 4);
  light(0xffe5be, 1.55, 2, 1.4, -2);
  light(0xc5ecff, 0.34, 4, 1, 3);
  scene.add(mesh);
  const initialMark = piece.paintStrokes?.[0];
  const initialU = initialMark?.u ?? initialMark?.pts?.[0]?.u ?? 0.06;
  mesh.rotation.y = -initialU * 2 * Math.PI;

  const target = new T.WebGLRenderTarget(1, 1, { encoding: T.sRGBEncoding });
  const layer = document.createElement("canvas");
  let pixels;
  function render(canvas, edge) {
    const previous = renderer.getRenderTarget();
    const oldColor = renderer.getClearColor(new T.Color());
    const oldAlpha = renderer.getClearAlpha();
    if (target.width !== edge) {
      target.setSize(edge, edge);
      layer.width = layer.height = edge;
      pixels = new Uint8Array(edge * edge * 4);
    }
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, edge, edge, pixels);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(oldColor, oldAlpha);
    }
    const data = new ImageData(new Uint8ClampedArray(pixels.buffer), edge, edge);
    layer.getContext("2d").putImageData(data, 0, 0);
    if (canvas.width !== edge) canvas.width = canvas.height = edge;
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(edge, edge);
    const wash = ctx.createRadialGradient(0.27, 0.15, 0.07, 0.44, 0.43, 0.83);
    wash.addColorStop(0, "#fff9e5");
    wash.addColorStop(0.68, "#eee4cb");
    wash.addColorStop(1, "#c8b899");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 1, 1);
    // Project the base onto the same plane as the lathed mesh.
    const floor = new T.Vector3(0, 0, 0).project(camera);
    const base = (1 - floor.y) / 2;
    const radius = Math.max(0.14, (piece.profile[0] / Math.max(...piece.profile)) * width / span * 0.42);
    ctx.save();
    ctx.translate(0.5, base);
    ctx.scale(radius * 1.45, radius * 0.38);
    const shadow = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    shadow.addColorStop(0, "#39200fd9");
    shadow.addColorStop(0.55, "#65432788");
    shadow.addColorStop(1, "#6f462000");
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    ctx.translate(0, 1);
    ctx.scale(1, -1);
    ctx.drawImage(layer, 0, 0, 1, 1);
    ctx.restore();
  }
  return {
    render,
    turn(radians) { mesh.rotation.y += radians; },
    dispose() { target.dispose(); releasePieceMesh(mesh); }
  };
}

function savePhoto(canvas, piece, feedback) {
  const filename = piece.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim() || "手作陶器";
  canvas.toBlob((blob) => {
    if (!blob) { feedback.textContent = "照片生成失败，请重试。"; return; }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "小陶屋-" + filename + ".png";
    // A modal dialog makes the rest of the page inert, including its links.
    (feedback.closest("dialog[open]") || document.body).appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    feedback.textContent = "照片已生成，请查看浏览器下载。";
  }, "image/png");
}

function openDialog(label, className) {
  const dialog = document.createElement("dialog");
  dialog.className = className;
  dialog.setAttribute("aria-label", label);
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.appendChild(dialog);
  return dialog;
}

export function showPiecePortrait({ piece, THREE, renderer, makeMesh, rename, delivery, onChoose, fallback }) {
  const pickup = !!onChoose;
  const title = pickup ? "新作出窑" : "作品留影";
  const dialog = openDialog(title, "piece-portrait");
  dialog.id = "piecePortrait";
  dialog.innerHTML = `
    <div class="piece-picture">
      <canvas width="640" height="640" tabindex="0" aria-label="拖动或用方向键旋转作品"></canvas>
      <button type="button" class="piece-turn previous" aria-label="向左转">‹</button>
      <button type="button" class="piece-turn next" aria-label="向右转">›</button>
      <button type="button" class="piece-photo" aria-label="拍照下载">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M4 6h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/>
        </svg>拍照下载
      </button>
    </div>
    <div class="piece-copy">
      <div class="piece-kicker"></div>
      <h2></h2>
      <label>作品名<input type="text" maxlength="24" autocomplete="off"></label>
      <p class="piece-meta"></p>
      <div class="piece-choices"></div>
      <div class="piece-caption" role="status"></div>
    </div>
    <button type="button" class="piece-close" aria-label="关闭">×</button>`;
  const find = (s) => dialog.querySelector(s);
  const canvas = find("canvas");
  const name = find("input");
  const feedback = find(".piece-caption");
  find(".piece-kicker").textContent = dateOfPiece(piece);
  find("h2").textContent = title;
  name.value = piece.name;
  find(".piece-meta").textContent = piece.finish.name + " · " + piece.kind + " · 口径 " + piece.top;
  feedback.textContent = pickup ? "可拖动作品选角度。关闭后可自己端着走。" : "拖动作品，选一个喜欢的角度。";
  if (delivery && (pickup || delivery.delivered)) {
    const hint = document.createElement("p");
    hint.className = "commission-verdict";
    hint.textContent = delivery.allowed
      ? "符合委托 · 预计 " + delivery.grade + " 级，" + delivery.coinsEarned + " 陶币、" + delivery.repEarned + " 声望"
      : delivery.reason;
    find(".piece-meta").after(hint);
  }
  function applyName() {
    if (name.value.trim() && name.value.trim() !== piece.name) rename(name.value.trim());
    name.value = piece.name;
  }
  name.addEventListener("change", applyName);
  name.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      applyName();
      name.blur();
    }
  });
  function close(action) {
    applyName();
    dialog.close();
    if (action) onChoose(action);
  }
  const action = (label, key, primary) => {
    const button = document.createElement("button");
    button.className = "btn" + (primary ? " primary" : "");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => close(key);
    find(".piece-choices").appendChild(button);
  };
  if (pickup) {
    if (delivery?.allowed) action("去前台交付", "counter", true);
    action("端去展示架", "shelf", !delivery?.allowed);
    action("收入收藏", "collect", false);
  } else action("保存名字", null, true);
  find(".piece-close").onclick = () => close(null);
  let studio;
  let frame;
  dialog.addEventListener("close", () => {
    if (frame) cancelAnimationFrame(frame);
    studio?.dispose();
  }, { once: true });
  dialog.showModal();
  try {
    studio = buildStudio(THREE, renderer, makeMesh(piece), piece);
    studio.render(canvas, 640);
  } catch {
    studio?.dispose();
    studio = null;
    canvas.height = canvas.width / 2;
    fallback(canvas, piece);
    find(".piece-photo").hidden = true;
    for (const button of dialog.querySelectorAll(".piece-turn")) button.hidden = true;
    feedback.textContent = "当前设备暂时无法生成 3D 照片，已显示作品轮廓。";
    return;
  }
  const turn = (delta) => {
    studio.turn(delta);
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = null; studio.render(canvas, 640); });
  };
  let start = null;
  canvas.onpointerdown = (e) => { start = e.clientX; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => {
    if (start == null) return;
    turn((e.clientX - start) / canvas.clientWidth * 5);
    start = e.clientX;
  };
  canvas.onlostpointercapture = () => { start = null; };
  canvas.onkeydown = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      turn(e.key === "ArrowLeft" ? -0.32 : 0.32);
    }
  };
  find(".previous").onclick = () => turn(-Math.PI / 6);
  find(".next").onclick = () => turn(Math.PI / 6);
  find(".piece-photo").onclick = () => {
    applyName();
    feedback.textContent = "正在生成照片…";
    const photo = document.createElement("canvas");
    try {
      studio.render(photo, 1536);
      savePhoto(photo, piece, feedback);
    } catch {
      savePhoto(canvas, piece, feedback);
    }
  };
}

export function showShelfChooser({ shelf, replace, collect }) {
  const dialog = openDialog("选择要收回的作品", "shelf-chooser");
  dialog.innerHTML = `
    <h2>六格展示架已满</h2>
    <p>选一件收回收藏，给新作腾出位置。</p>
    <select aria-label="收回哪件作品"></select>
    <button class="btn primary" type="button" data-replace>替换展示</button>
    <button class="btn" type="button" data-cancel>取消</button>`;
  const select = dialog.querySelector("select");
  shelf.forEach((p, i) => select.add(new Option((i + 1) + " · " + p.name, String(p.id))));
  dialog.querySelector("[data-replace]").onclick = () => { dialog.close(); replace(select.value); };
  const cancel = dialog.querySelector("[data-cancel]");
  if (collect) cancel.textContent = "只收藏新作";
  cancel.onclick = () => { dialog.close(); collect?.(); };
  dialog.showModal();
}

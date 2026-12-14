// Work in CSS pixels. Use a camera frustum offset so the canvas, hand tracking
// and the raycaster all agree even when the emulated lens moves off centre.
export function frameWheel(width, height, tools) {
  if (!tools || width < 1 || height < 1) return null;
  const side = tools.left > width * .45;
  const availableWidth = side ? tools.left - 12 : width;
  const availableHeight = side ? height - (height < 500 ? 60 : 94) : tools.top - 12;
  const top = Math.min(72, Math.max(50, availableHeight * .14));
  const diameter = Math.min(width * .86, height * .58);
  const scale = Math.max(.45, Math.min(1, (availableHeight - top) / diameter, (availableWidth - 12) / diameter));
  return {
    x: side ? Math.min(width / 2, availableWidth * .55, availableWidth - diameter * scale / 2) : width / 2,
    y: (top + availableHeight) / 2,
    scale
  };
}

export function watchWheel(engine) {
  const camera = engine.getThreeContext().camera;
  const el = id => document.getElementById(id);
  const card = el('decorCard');
  const stage = el('stage');
  let framed = false;
  function fit() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const visible = card.classList.contains('show') && card.offsetWidth &&
      !document.body.matches('.at-title,.exploring') && !el('viewBanner').classList.contains('show');
    const anchor = visible && { left: card.offsetLeft, top: card.offsetTop };
    const view = frameWheel(w, h, anchor);
    if (view) {
      const {x,y,scale} = view;
      camera.setViewOffset(w,h,w/2-x/scale,h/2-y/scale,w/scale,h/scale);
      framed = true;
    } else if (framed) {
      camera.clearViewOffset();
      framed = false;
    }
  }
  // The observed elements and render loop live for the lifetime of this single game.
  const resize = new ResizeObserver(fit);
  [card,stage,el('brushBar')].forEach(target=>resize.observe(target));
  const mode = new MutationObserver(fit);
  [card,el('brushDock'),el('viewBanner'),document.body].forEach(target=>
    mode.observe(target,{attributes:true,attributeFilter:['class']}));
  fit();
}

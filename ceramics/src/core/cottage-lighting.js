// Three r128 compiles a separate program for each light count. Moving across
// the threshold used to invalidate almost every material in the room.
// The architectural lights are all installed before the first frame.
export function createCottageLighting(T, scene, camera) {
  const fixtures = [], active = [];
  scene.traverse(lamp => {
    if (lamp.isPointLight && !lamp.castShadow) {
      fixtures.push({lamp, position: new T.Vector3(), intensity: 0, score: 0});
    }
  });
  const blanks = Array.from({length:4}, () => {
    const light = new T.PointLight(0, 0);
    light.visible = false;
    light.layers.enableAll();
    scene.add(light);
    return light;
  });

  return function draw(renderer, focus, fast, warmUp = false) {
    const limit = fast ? 1 : blanks.length;
    active.length = 0;
    for (const item of fixtures) {
      const lamp = item.lamp;
      if (!lamp.visible || !lamp.layers.test(camera.layers)) continue;
      let parent = lamp.parent;
      while (parent && parent.visible && parent !== scene) parent = parent.parent;
      if (parent !== scene) continue;
      item.intensity = lamp.intensity;
      lamp.getWorldPosition(item.position);
      const d = Math.hypot(item.position.x - focus.x, item.position.z - focus.z);
      const falloff = lamp.distance ? Math.max(0, 1 - d / lamp.distance) : 1;
      item.score = lamp.intensity * falloff ** lamp.decay;
      active.push(item);
    }

    if (active.length > limit) {
      active.sort((a,b) => b.score - a.score);
      // Ease out the weakest lights near a tie instead of popping between them.
      const cutoff = active[limit].score;
      for (let i = 0; i < active.length; i++) {
        const item = active[i];
        if (i >= limit) item.lamp.visible = false;
        else if (cutoff > 0) item.lamp.intensity *= Math.min(1, 4 * (item.score - cutoff) / cutoff);
      }
    }
    for (let i = active.length; i < limit; i++) blanks[i].visible = true;
    try {
      // Compile with exactly the light layout the player will use. This does
      // not upload all the textures or render any hidden geometry.
      if (warmUp) {
        try { renderer.compile(scene, camera); }
        catch { /* Fall back to compiling visible materials on demand. */ }
      }
      renderer.render(scene, camera);
    } finally {
      for (const item of active) {
        item.lamp.visible = true;
        item.lamp.intensity = item.intensity;
      }
      for (const blank of blanks) blank.visible = false;
    }
  };
}

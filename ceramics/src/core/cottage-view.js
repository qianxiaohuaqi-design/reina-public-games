import { ROOM_BOUNDS } from "./cottage-layout.js";

// Three r128. Separate the static scenery from the moving actors so we can
// show the same exterior on the title screen without showing the player there.
export function createCourtyardView(camera) {
  const original = camera.layers.mask;
  const exterior = 27, actor = 26;
  const markExterior = node => node.layers.enable(exterior);
  const markActor = node => node.layers.enable(actor);
  return {
    includeOutside(root) { root?.traverse(markExterior); },
    select({mode, exploring, z, doorsClosed, actors}) {
      // Both the camera and the player must have cleared the wall. During door
      // motion and the two cinematic transitions the full room stays visible.
      const outdoor = mode === "off" && exploring && z > 16 && camera.position.z > 16 && doorsClosed;
      if (mode === "title" || outdoor) camera.layers.set(exterior);
      else camera.layers.mask = original;
      if (outdoor) {
        camera.layers.enable(actor);
        // A carried object can be swapped while already outside.
        for (const root of actors) root?.traverse(markActor);
      }
      return outdoor;
    }
  };
}

// The gallery's glass pane shows the real yard even while the door is closed.
// Reject sight lines blocked by either internal partition before testing the
// glass in the current camera frustum. No scene traversal or per-frame meshes.
export function createGlassDoorView(T, camera) {
  const {archDoor, room3Door, shopDoor, room2, floorY} = ROOM_BOUNDS;
  const z = room2.maxZ, left = shopDoor.x - 1.6, right = shopDoor.x + 1.6;
  const pane = new T.Box3(new T.Vector3(left, floorY, z-.2), new T.Vector3(right, 2.7, z+.2));
  const clip = new T.Matrix4(), frustum = new T.Frustum();
  return () => {
    const eye = camera.position;
    if (eye.x < archDoor.x) {
      const d = archDoor.x - eye.x;
      const nearZ = eye.z + d * (pane.min.z - eye.z)/(right - eye.x);
      const farZ = eye.z + d * (pane.max.z - eye.z)/(left - eye.x);
      if (nearZ > archDoor.maxZ+.2 || farZ < archDoor.minZ-.2) return false;
    } else if (eye.z < room3Door.z) {
      const fraction = (room3Door.z - eye.z)/(z - eye.z);
      if (eye.x+(left-eye.x)*fraction > room3Door.maxX+.3 ||
          eye.x+(right-eye.x)*fraction < room3Door.minX-.3) return false;
    }
    // The explore camera just called lookAt. Its inverse matrix otherwise
    // describes the previous frame until the renderer starts.
    camera.updateMatrixWorld();
    return frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,
      camera.matrixWorldInverse)).intersectsBox(pane);
  };
}

// A padded cone extends from the camera through each real opening. Sphere
// tests against its four sides are conservative, including at oblique angles.
function opening(T, axis, wall, min, max, top) {
  const side = axis === "z" ? "x" : "z";
  const near = new T.Vector3(), far = new T.Vector3();
  const bottom = ROOM_BOUNDS.floorY - 0.2;
  near[axis] = wall - 0.25;
  far[axis] = wall + 0.25;
  near[side] = min;
  far[side] = max;
  near.y = bottom;
  far.y = top;
  const bounds = new T.Box3(near, far);
  let inView, eye, left, right, lower, upper, l, r, lo, hi;
  return {
    update(camera, frustum) {
      inView = frustum.intersectsBox(bounds);
      eye = camera.position;
      const length = Math.max(.01, Math.abs(wall - eye[axis]));
      left = (min - eye[side])/length;
      right = (max - eye[side])/length;
      lower = (bottom - eye.y)/length;
      upper = (top - eye.y)/length;
      l = Math.hypot(1,left);
      r = Math.hypot(1,right);
      lo = Math.hypot(1,lower);
      hi = Math.hypot(1,upper);
      return inView;
    },
    intersects(p, radius) {
      if (!inView) return false;
      const depth = Math.abs(p[axis] - eye[axis]);
      const u = p[side] - eye[side], v = p.y - eye.y;
      return u >= left*depth - radius*l && u <= right*depth + radius*r &&
        v >= lower*depth - radius*lo && v <= upper*depth + radius*hi;
    }
  };
}

// WebGLRenderer r128 calls the scene hooks after updating world matrices and
// before gathering draw calls. Restore the exact visible set before input,
// raycasts, other cameras, or any game logic can observe a temporary cut.
export function installInteriorCulling(T, scene, camera, studioDoor) {
  const {room1, room2, archDoor, room3Door, shopDoor} = ROOM_BOUNDS;
  const frontZ = room1.maxZ;
  const middleX = archDoor.x;
  const studioX = ROOM_BOUNDS.studioDoor.x;
  const studio = opening(T, "z", frontZ, studioX-1.8, studioX+1.8, 4.65);
  const shop = opening(T, "z", frontZ, shopDoor.x-1.8, shopDoor.x+1.8, 2.85);
  const arch = opening(T, "x", middleX, archDoor.minZ-.22, archDoor.maxZ+.22, 3.6);
  const privateHall = opening(T, "z", room3Door.z, room3Door.minX-.2, room3Door.maxX+.2, 3.55);
  const yard = scene.getObjectByName("WorkshopCourtyard");
  const clip = new T.Matrix4(), frustum = new T.Frustum(), sphere = new T.Sphere();
  const hidden = [];
  const eye = camera.position;
  let enabled = false, shadows, outdoors, indoors;

  function filter(node) {
    // Instanced and skinned objects have no reliable local sphere in r128.
    // Keep shadow casters even behind a wall: their shadows may remain visible.
    if (!node.isMesh || node.children.length || !node.frustumCulled || node.isSkinnedMesh || node.isInstancedMesh ||
        (shadows && node.castShadow) || !camera.layers.test(node.layers)) return;
    const geo = node.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    sphere.copy(geo.boundingSphere).applyMatrix4(node.matrixWorld);
    const p = sphere.center, r = sphere.radius + .08;
    if ((outdoors && p.z+r < frontZ) || (indoors && p.z-r > frontZ)) {
      if (studio.intersects(p,r) || shop.intersects(p,r)) return;
    } else if (indoors && p.z+r < frontZ && (
        (eye.x < middleX-.3 && p.x-r > middleX) ||
        (eye.x > middleX+.3 && p.x+r < middleX))) {
      if (arch.intersects(p,r)) return;
    } else if (indoors && eye.x > middleX && p.x-r > middleX &&
        ((eye.z < room3Door.z-.3 && p.z-r > room3Door.z) ||
         (eye.z > room3Door.z+.3 && p.z+r < room3Door.z))) {
      if (privateHall.intersects(p,r)) return;
    } else return;
    hidden.push(node);
    node.visible = false;
  }
  function restore() {
    for (const node of hidden) node.visible = true;
    hidden.length = 0;
  }
  const before = scene.onBeforeRender, after = scene.onAfterRender;
  scene.onBeforeRender = function(renderer, world, view, ...args) {
    before.call(this,renderer,world,view,...args);
    if (view !== camera || !enabled) return;
    restore();
    if (eye.x < room1.minX || eye.x > room2.maxX || eye.y > ROOM_BOUNDS.ceilY) return;
    outdoors = eye.z > frontZ+.3;
    indoors = eye.z < frontZ-.3;
    if (!indoors && !outdoors) return;
    shadows = !!renderer.shadowMap?.enabled;
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const greenVisible = studio.update(camera,frustum) && (!studioDoor || Math.abs(studioDoor.rotation.y) > .001);
    const glassVisible = shop.update(camera,frustum);
    arch.update(camera,frustum);
    privateHall.update(camera,frustum);
    if (indoors && yard?.visible && !shadows && !greenVisible && !glassVisible) {
      hidden.push(yard);
      yard.visible = false;
    }
    scene.traverseVisible(filter);
  };
  scene.onAfterRender = function(renderer, world, view) {
    if (view === camera) restore();
    after.call(this,renderer,world,view);
  };
  return active => { enabled = !!active; };
}

// r128 tests an InstancedMesh against its single source shape, without the
// instance matrices. Give each static batch a local bound for both the camera
// and shadow frusta. Vertex and index buffers remain shared with the source.
export function prepareOutdoorInstances(T, owner) {
  const transform = new T.Matrix4(), part = new T.Box3();
  for (const batch of owner.children) {
    if (!batch.isInstancedMesh || batch.frustumCulled || !batch.count) continue;
    const source = batch.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    const proxy = new T.BufferGeometry();
    proxy.setIndex(source.index);
    for (const [name, attribute] of Object.entries(source.attributes)) proxy.setAttribute(name, attribute);
    const bounds = new T.Box3();
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, transform);
      bounds.union(part.copy(source.boundingBox).applyMatrix4(transform));
    }
    proxy.boundingBox = bounds;
    proxy.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
    batch.geometry = proxy;
    batch.frustumCulled = true;

    // Picking transforms the ray per instance, so it needs the original local
    // bounds. The hit object, instance id and material must stay unchanged.
    const pick = batch.raycast;
    batch.raycast = function(ray, hits) {
      this.geometry = source;
      try { pick.call(this,ray,hits); }
      finally { this.geometry = proxy; }
    };
  }
}

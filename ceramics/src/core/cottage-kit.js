import { makeWorkshopFinishes } from "./cottage-finishes.js";

// One ten-triangle leaf shared by flower petals, low foliage and cat ears.
// Smooth normals around a raised vein soften the silhouette at close range.
function leafShape(T) {
  const geo = new T.BufferGeometry();
  const rim = [0,1,.08, -.83,.31,-.1, -.69,-.39,0, 0,-1,.17, .69,-.39,0, .83,.31,-.1];
  const uv = [.5,1,0,.7,.1,.3,.5,0,.9,.3,1,.7];
  // Separate back vertices keep the top normals from cancelling at the rim.
  geo.setAttribute("position",new T.Float32BufferAttribute([...rim,0,.05,.66,...rim],3));
  geo.setIndex([0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6, 7,12,8,8,12,11,8,11,9,9,11,10]);
  geo.setAttribute("uv",new T.Float32BufferAttribute([...uv,.5,.5,...uv],2));
  geo.computeVertexNormals();
  return geo;
}

// r128 WebGLRenderer. Group repeated shapes by geometry, material and owner so
// a complete flower bed or a roof full of tiles is a handful of draw calls.
export function makeCourtyardKit(T, parent) {
  const dark = 0x7e5334, wood = 0xcfa06a, honey = 0xe0b982, cream = 0xf1e8d7, teal = 0x47877d;
  const { timber, panels, pane, cloth } = makeWorkshopFinishes(T);
  let seed = 71964;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const choose = list => list[Math.floor(random() * list.length)];
  const colour = hex => new T.Color(hex).convertSRGBToLinear();
  function group(owner, x = 0, y = 0, z = 0, name = "") {
    const obj = new T.Group();
    obj.position.set(x, y, z);
    obj.name = name;
    owner.add(obj);
    return obj;
  }
  function mesh(owner, geometry, material, x, y, z) {
    const obj = new T.Mesh(geometry, material);
    obj.position.set(x, y, z);
    obj.receiveShadow = true;
    owner.add(obj);
    return obj;
  }
  const cube = new T.BoxGeometry(1, 1, 1);
  const globe = new T.SphereGeometry(1, 10, 7);
  const crown = new T.IcosahedronGeometry(1, 1);
  const cylinder = new T.CylinderGeometry(1, 1, 1, 12);
  const stalk = new T.CylinderGeometry(0.65, 1, 1, 7);
  const leaf = leafShape(T);
  const pot = new T.CylinderGeometry(1, 0.68, 1, 20);
  const ring = new T.TorusGeometry(1, 0.085, 6, 18);
  const roofTile = new T.CylinderGeometry(0.48, 0.54, 1, 7, 1, true, -Math.PI / 2, Math.PI);
  const clay = new T.MeshStandardMaterial({ roughness: 0.36, side: T.DoubleSide });
  // Subtle pigment variation on stone, leaves and distant details.
  const speckles=document.createElement("canvas");
  speckles.width=speckles.height=128;
  const brush=speckles.getContext("2d");
  brush.fillStyle="#f7f3eb";brush.fillRect(0,0,128,128);
  let fleck=48017;
  const noise=()=>((fleck=Math.imul(fleck,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<2800;i++){
    brush.fillStyle=i%2?"rgba(255,255,245,.53)":"rgba(140,90,60,.114)";
    brush.fillRect(noise()*128,noise()*128,noise()*3+.24,noise()*1.42+.24);
  }
  const pigment=new T.CanvasTexture(speckles);
  pigment.wrapS=pigment.wrapT=T.RepeatWrapping;
  const paint = new T.MeshLambertMaterial({map:pigment});
  const roofing = new T.MeshLambertMaterial({ map:pigment, side:T.DoubleSide });
  const glass = new T.MeshStandardMaterial({ roughness: 0.31, emissive: 0xff983e, emissiveIntensity: 0.24 });
  const lamp = new T.MeshBasicMaterial({ toneMapped: false });

  const lite = group(parent, 0, 0, 0, "Summer garden accents");
  const transform = new T.Object3D();
  const batches = new Map();
  function stamp(owner, geo, tint, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, mat = paint, shadow = true, align) {
    const id = [owner.id, geo.id, mat.id, shadow].join("/");
    if (!batches.has(id)) batches.set(id, { owner, geo, mat, shadow, matrices: [], colours: [] });
    const batch = batches.get(id);
    transform.position.set(x, y, z);
    transform.rotation.set(rx, ry, rz, "YXZ");
    if (align) transform.quaternion.multiply(align);
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    batch.matrices.push(transform.matrix.clone());
    batch.colours.push(colour(tint));
  }
  function finish() {
    for (const { owner, geo, mat, shadow, matrices, colours } of batches.values()) {
      const m = new T.InstancedMesh(geo, mat, matrices.length);
      matrices.forEach((matrix, i) => { m.setMatrixAt(i, matrix); m.setColorAt(i, colours[i]); });
      m.castShadow = shadow;
      m.receiveShadow = mat !== lamp;
      // THREE r128 frustum tests the untransformed base geometry for instances.
      m.frustumCulled = false;
      owner.add(m);
    }
    batches.clear();
  }
  // Grain runs along the shared cube's X axis. Rotate the local frame and
  // swap extents together, preserving the authored pose in the parent.
  const alongY = new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI/2);
  const alongZ = new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
  function box(o,c,x,y,z,w,h,d,rx=0,ry=0,rz=0,mat=timber,shadow=true) {
    if (mat===timber && h>w && h>=d)
      stamp(o,cube,c,x,y,z,h,w,d,rx,ry,rz,mat,shadow,alongY);
    else if (mat===timber && d>w)
      stamp(o,cube,c,x,y,z,d,h,w,rx,ry,rz,mat,shadow,alongZ);
    else stamp(o,cube,c,x,y,z,w,h,d,rx,ry,rz,mat,shadow);
  }
  const ball = (o, c, ...args) => stamp(o, globe, c, ...args);
  const tuft = (o, c, ...args) => stamp(o, crown, c, ...args);
  const disc = (o, c, x, y, z, r, h, mat = paint) => stamp(o, cylinder, c, x, y, z, r, h, r, 0, 0, 0, mat);
  const hoop = (o, c, x, y, z, r, mat = clay) => stamp(o, ring, c, x, y, z, r, r, r, Math.PI / 2, 0, 0, mat);
  const up = new T.Vector3(0, 1, 0);
  const rot = new T.Euler(0, 0, 0, "YXZ");
  function stem(o, c, from, to, radius, tapered = false) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to);
    const d = b.clone().sub(a), p = b.add(a).multiplyScalar(0.5);
    const length = d.length();
    rot.setFromQuaternion(new T.Quaternion().setFromUnitVectors(up, d.normalize()));
    stamp(o, tapered ? stalk : cylinder, c, p.x, p.y, p.z, radius, length, radius, rot.x, rot.y, rot.z);
  }
  function label(o, text, x, y, z, w, h, bg = "#673628", fg = "#fff2cc", motif = false) {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = Math.round(canvas.width * h / w);
    const ctx = canvas.getContext("2d"), W = canvas.width, H = canvas.height;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 5;
    ctx.strokeRect(15, 15, W - 30, H - 30);
    ctx.fillStyle = fg;
    ctx.font = "900 " + Math.floor(Math.min(H * 0.71, (motif ? 490 : 655) / text.length)) + "px 'STKaiti','KaiTi','Noto Serif SC','Microsoft YaHei',serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, motif ? 466 : 384, H * 0.53);
    if (motif) {
      ctx.beginPath();
      ctx.moveTo(87, H * 0.3);
      ctx.bezierCurveTo(150, H * 0.36, 30, H * 0.53, 104, H * 0.76);
      ctx.lineTo(171, H * 0.76);
      ctx.bezierCurveTo(245, H * 0.53, 125, H * 0.36, 188, H * 0.3);
      ctx.fill();
      ctx.strokeStyle = bg;
      ctx.beginPath();
      ctx.moveTo(82, H * 0.56);
      ctx.quadraticCurveTo(135, H * 0.68, 194, H * 0.56);
      ctx.stroke();
    }
    const texture = new T.CanvasTexture(canvas);
    texture.encoding = T.sRGBEncoding;
    texture.anisotropy = 2;
    const face = mesh(o, new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: texture }), x, y, z);
    return face;
  }

  // One glaze for the display pieces. Colour follows the clay around each
  // rolled lip and into the hollow bowl, without a separate floating ring.
  const glaze = new T.MeshPhysicalMaterial({
    vertexColors:true, roughness:.31, clearcoat:.46, clearcoatRoughness:.28
  });
  const forms = [
    [[0,0],[.21,0],[.23,.045],[.22,.08],[.32,.16],[.39,.3],[.40,.46],[.36,.6],[.22,.76],[.17,.85],[.17,.94],[.20,.98],[.19,1],[.154,1],[.134,.93],[.14,.82],[0,.70]],
    [[0,0],[.24,0],[.27,.035],[.26,.09],[.40,.16],[.51,.28],[.59,.45],[.62,.6],[.627,.64],[.61,.66],[.59,.65],[.56,.49],[.45,.3],[.26,.17],[0,.135]],
    [[0,0],[.265,0],[.29,.04],[.30,.1],[.39,.21],[.44,.38],[.408,.55],[.32,.66],[.32,.69],[.37,.72],[.37,.754],[.35,.77],[.316,.77],[.29,.70],[.34,.60],[0,.5]]
  ].map(profile => {
    const geo = new T.LatheGeometry(profile.map(p => new T.Vector2(...p)), 22);
    const tint = new T.BufferAttribute(new Float32Array(geo.attributes.position.count*3),3);
    const top = Math.max(...profile.map(p => p[1]));
    const rim = profile.findIndex(p => p[1] === top);
    for(let i=0;i<tint.count;i++) {
      const j=i%profile.length;
      const value=j<3 ? .68 : j===rim ? 1.28 : j>rim ? 1-.72*(j-rim)/(profile.length-1-rim) : 1;
      tint.setXYZ(i,value,value,value);
    }
    geo.setAttribute("color",tint);
    return geo;
  });
  function vessel(o, kind, c, x, y, z, s) {
    stamp(o, forms[kind], c, x, y, z, s, s, s, 0, 0, 0, glaze);
  }
  function planter(o, c, x, y, z, s) {
    stamp(o, pot, c, x, y + 0.39 * s, z, 0.49 * s, 0.78 * s, 0.49 * s, 0, 0, 0, clay);
    hoop(o, c, x, y + 0.75 * s, z, 0.49 * s);
    disc(o, 0x503828, x, y + 0.79 * s, z, 0.44 * s, 0.03);
  }
  function bloom(o, c, x, y, z, s = 1) {
    for (let k = 0; k < 5; k++) {
      const a = k * Math.PI * .4;
      stamp(o, leaf, c, x + Math.cos(a) * s * .109, y + Math.sin(a) * s * .106, z, s * .094, s * .125, s * .073, .24, 0, a-Math.PI/2, paint, false);
    }
    stamp(o, leaf, 0xe9ae4b, x, y, z + .07 * s, .088 * s, .076 * s, .072 * s, 0, 0, 0, paint, false);
  }
  function flowers(o, x, y, z, s, count = 9, palette = [0xf5b298,0xf4c18a,0xfff6df,0xe9acaa]) {
    for (let k = 0; k < count; k++) {
      const a = k * 2.4, dx = Math.cos(a) * .42 * s, dz = Math.sin(a) * .39 * s;
      const h = s * (.25 + random() * .23);
      stamp(o, leaf, choose([0x749566,0x9cb675,0x618975]), x + dx * .75, y + h * .33, z + dz, s * .17, h * 1.07, s * .12, dz, a, -.64, paint, false);
      if (k % 2 === 0) bloom(o, choose(palette), x + dx, y + h, z + dz, s * .92);
    }
  }
  return { T, parent, group, mesh, box, ball, disc, hoop, tuft, stem, stamp, label, finish, vessel, planter, bloom, flowers, random, choose, colour,
    dark, wood, honey, cream, teal, lite, cube, globe, crown, cylinder, stalk, leaf, pot, ring, roofTile, clay, paint, timber, panels, pane, cloth, roofing, glass, lamp };
}

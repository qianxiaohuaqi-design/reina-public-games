import { batchStaticPropGroup } from "./mesh-batcher.js";

const TAU = Math.PI * 2;
const TOP = -0.1; // Matches both workbench.glb and the fallback table.

function texture(T, width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let seed = 2761;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  draw(canvas.getContext("2d"), random);
  const map = new T.CanvasTexture(canvas);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 2;
  return map;
}

function mesh(T, parent, geometry, material, x, y, z) {
  const item = new T.Mesh(geometry, material);
  item.position.set(x, y, z);
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

// Map the flat face radially and reserve the last few rings for a rounded
// walnut edge and brass trim. One material keeps the entire spinning head in one draw.
function makeWheel(T, scene, spinning, topY) {
  const map = texture(T, 512, 512, (c, random) => {
    c.translate(256, 256);
    const grad = c.createRadialGradient(0, 0, 0, 0, 0, 218);
    grad.addColorStop(0, "#ae673b");
    grad.addColorStop(0.55, "#c1824e");
    grad.addColorStop(1, "#da9e63");
    c.fillStyle = grad;
    c.fillRect(-256, -256, 512, 512);
    function ring(radius, width, stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.beginPath();
      c.arc(0, 0, radius, 0, TAU);
      c.stroke();
    }
    for (let i = 0; i < 72; i++) {
      const radius = random() * 218;
      c.beginPath();
      c.ellipse(2, -1, radius * 0.995, radius, 0, random() * TAU, random() * TAU);
      c.lineWidth = 0.6 + random() * 2.4;
      c.strokeStyle = i % 2 ? "rgba(107,53,28,.14)" : "rgba(255,222,163,.21)";
      c.stroke();
    }
    for (const radius of [58, 104, 148, 179, 202, 207]) {
      ring(radius, 2.5, "rgba(97,48,23,.67)");
      ring(radius + 1.8, 1.2, "#efb97a");
    }
    ring(219, 6, "#efb571");
    ring(226, 8, "#945028");
    ring(233, 6, "#b46a37");
    ring(239, 6, "#e9b965");
    ring(245, 6, "#84472c");
    ring(252, 8, "#532a20");
  });
  // [radius, height below the clay foot, radius on the texture]
  const profile = [
    [0, -.16, 253], [.58, -.16, 252], [.606, -.14, 248],
    [.606, -.115, 243], [.606, -.10, 236], [.606, -.03, 225],
    [.598, -.011, 221], [.585, 0, 217], [.565, 0, 210], [0, 0, 0]
  ];
  const segments = 64;
  const geo = new T.LatheGeometry(profile.map(([x,y]) => new T.Vector2(x,y)), segments);
  for (let i = 0; i < geo.attributes.uv.count; i++) {
    const theta = Math.floor(i / profile.length) * TAU / segments;
    const r = profile[i % profile.length][2] / 512;
    geo.attributes.uv.setXY(i, .5 + r * Math.sin(theta), .5 + r * Math.cos(theta));
  }
  const head = mesh(T, spinning, geo, new T.MeshStandardMaterial({ map, roughness: .56 }), 0, topY, 0);
  head.name = "Maple wheel";
  head.castShadow = true;

  // Rounded green enamel pedestal. Vertex colours keep the two trims with the base.
  const rim = 0xd9a057, enamel = 0x397264, dark = 0x204741;
  const foot = [[0, 0, dark], [.42, 0, dark], [.44, .02, dark], [.44, .048, dark],
    [.437, .054, rim], [.428, .07, rim], [.422, .076, enamel], [.39, .12, 0x427e6b],
    [.324, .19, enamel], [.30, .22, dark], [.30, .25, rim], [.30, .265, rim],
    [.294, .27, dark], [.28, .34, dark]];
  const base = new T.LatheGeometry(foot.map(([x,y]) => new T.Vector2(x,y)), 48);
  const colours = new Float32Array(base.attributes.position.count * 3);
  for (let i = 0; i < base.attributes.position.count; i++) {
    new T.Color(foot[i % foot.length][2]).convertSRGBToLinear().toArray(colours, i * 3);
  }
  base.setAttribute("color", new T.BufferAttribute(colours, 3));
  mesh(T, scene, base, new T.MeshStandardMaterial({ vertexColors: true, roughness: .42 }), 0, TOP, spinning.position.z);
  return head;
}

function shade(c, x, z, rx, rz, alpha) {
  c.save();
  c.translate(x, z);
  c.scale(rx, rz);
  const g = c.createRadialGradient(0, 0, .03, 0, 0, 1);
  g.addColorStop(0, "#4a2314");
  g.addColorStop(.6, "rgba(74,35,20,.78)");
  g.addColorStop(1, "rgba(74,35,20,0)");
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

function contact(T, owner, map, x, y, z, w, d) {
  const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  const obj = mesh(T, owner, new T.PlaneGeometry(w, d), mat, x, y, z);
  obj.rotation.x = -Math.PI / 2;
  obj.receiveShadow = false;
  return obj;
}

function tabletop(T, scene) {
  const map = texture(T, 1024, 512, (c, random) => {
    c.scale(1024 / 4.55, 512 / 2.64);
    c.translate(2.275, .12);
    // Sparse end-to-end grain across the existing wooden planks.
    for (let i = 0; i < 270; i++) {
      const x = random() * 5.7 - 3.5, z = random() * 2.64 - .12;
      const width = random() * 1.9 + .12;
      c.strokeStyle = i % 3 ? "rgba(108,53,22,.085)" : "rgba(255,246,190,.30)";
      c.lineWidth = .003 + random() * .009;
      c.beginPath();
      c.moveTo(x,z);
      c.bezierCurveTo(x + .3, z + .013, x + width * .7, z - .025, x + width, z);
      c.stroke();
    }
    shade(c, -.1, 1.12, .94, .82, .22);
    shade(c, 0, 1.2, .6, .6, .56);
    shade(c, 1.94, .35, .36, .30, .37);
    shade(c, -1.92, 1.98, .46, .43, .35);
    shade(c, -1.41, 1.16, .81, .49, .23);
    shade(c, 1.4, 1.02, .88, .36, .23);
    for (const x of [1.04, 1.42, 1.80]) shade(c, x, 1.04, .21, .21, .31);
  });
  contact(T, scene, map, 0, TOP + .002, 1.2, 4.55, 2.64);
}

// A folded piece of striped cotton with shallow creases and a stitched hem.
// The tools lie within its silhouette at every viewing angle.
function linen(T, scene) {
  const map = texture(T, 256, 192, (c, random) => {
    c.fillStyle = "#e3dabe";
    c.fillRect(0,0,256,192);
    c.fillStyle = "#497971";
    for (const k of [0, 1]) {
      const x = k ? 217 : 22;
      c.fillRect(x, 0, 14, 192);
      c.fillRect(x - 6, 0, 3, 192);
      c.fillRect(x + 17, 0, 3, 192);
    }
    c.fillStyle = "rgba(255,255,228,.28)";
    for (let y = 0; y < 192; y += 3) c.fillRect(0, y, 256, 1);
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = i % 2 ? "rgba(126,96,74,.15)" : "rgba(255,253,242,.26)";
      c.fillRect(random() * 256,random() * 192,2,1);
    }
    c.strokeStyle = "#ab8768";
    c.lineWidth = 1.6;
    c.setLineDash([4, 3]);
    c.strokeRect(9, 8, 238, 176);
    shade(c, 128, 73, 117, 23, .44);
    shade(c, 123, 126, 108, 20, .42);
  });
  const geo = new T.BoxGeometry(1.06, .047, .73, 32, 2, 14);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const fold = .005 * Math.sin(x * 37 + z * 4) + .004 * Math.sin(x * 12 + z * 17);
    const edge = Math.max(Math.abs(x) / .53, Math.abs(z) / .365);
    p.setXYZ(i, x + .006 * Math.sin(z * 19),
      y + (y > 0 ? fold - Math.max(0, edge - .94) * .13 : 0), z + .009 * Math.sin(x * 14));
  }
  geo.computeVertexNormals();
  const cloth = mesh(T, scene, geo, new T.MeshStandardMaterial({ map, roughness: .94 }), -1.4, TOP + .025, 1.16);
  cloth.rotation.y = .14;
}

// Static coloured pieces share a single palette texture. The existing batcher
// keeps UVs, so the tools, paints and botanicals only need two meshes.
function accents(T, scene) {
  const tools = new T.Group(), wall = new T.Group();
  tools.name = "Trimming tools and glaze";
  wall.name = "Glaze samples";
  const palette = new Map();
  const material = new T.MeshStandardMaterial({ roughness: .52 });
  function part(group, geo, colour, x, y, z) {
    if (!palette.has(colour)) palette.set(colour, palette.size);
    const index = palette.get(colour);
    const { uv } = geo.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((index % 8) + .5) / 8, (Math.floor(index / 8) + .5) / 8);
    return mesh(T, group, geo, material, x, y, z);
  }
  function box(group, colour, x, y, z, w, h, d) {
    return part(group, new T.BoxGeometry(w,h,d),colour,x,y,z);
  }
  function bead(group, colour, x, y, z, rx, ry, rz) {
    const shape = new T.SphereGeometry(1,10,6).scale(rx,ry,rz);
    return part(group,shape,colour,x,y,z);
  }
  function rod(group, colour, start, end, radius, tip = radius) {
    const a = new T.Vector3(...start), b = new T.Vector3(...end);
    const midpoint = a.clone().lerp(b,.5);
    const geo = new T.CylinderGeometry(tip,radius,a.distanceTo(b),10);
    const obj = part(group,geo,colour,midpoint.x,midpoint.y,midpoint.z);
    obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0), b.sub(a).normalize());
    return obj;
  }
  const brass = 0xe2ad62, cream = 0xffeacf, walnut = 0x825038;
  for (let i = 0; i < 2; i++) {
    const tool = new T.Group();
    tools.add(tool);
    tool.position.set(-1.39, TOP + .085, i ? 1.28 : 1.07);
    tool.rotation.y = i ? .085 : .205;
    rod(tool, i ? walnut : 0xb96a38, [-.37,0,0],[.14,0,0],.036,.029);
    bead(tool, i ? walnut : 0xb96a38,-.37,0,0,.038,.036,.036);
    rod(tool, brass,[.12,0,0],[.19,0,0],.033,.028);
    const end = i ? .036 : .073;
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(.18,0,0), new T.Vector3(.32,0,end),
      new T.Vector3(.41,0,0), new T.Vector3(.32,0,-end), new T.Vector3(.18,0,0)
    ]);
    part(tool,new T.TubeGeometry(curve,20,.009,6),0x636963,0,0,0);
  }

  const glaze = [0x287770, 0xd88434, 0xb04a38];
  const bowl = [[0,0],[.08,0],[.091,.012],[.091,.024],[.128,.048],[.154,.085],
    [.163,.124],[.158,.137],[.146,.137],[.14,.128],[.127,.086],[0,.034]];
  glaze.forEach((colour, i) => {
    const x = 1.04 + i * .38, z = i === 1 ? 1.09 : 1.015;
    part(tools, new T.LatheGeometry(bowl.map(([x,y]) => new T.Vector2(x,y)),24),cream,x,TOP,z);
    const lip = new T.TorusGeometry(.152,.007,5,24).rotateX(Math.PI / 2);
    part(tools, lip, colour,x,TOP + .136,z);
    bead(tools,colour,x,TOP + .118,z,.143,.008,.143);
    bead(tools,0xffdcb2,x + .059,TOP + .125,z - .045,.017,.003,.008);
    bead(tools,colour,x - .042,TOP + .118,z + .15,.014,.025,.009);
  });

  // Samples and dried flowers hang flush against the existing wooden panelling.
  box(wall,0x693f2e,-4.23,-.64,-7.6,2.90,.17,.15);
  box(wall,0xc88c54,-4.23,-.58,-7.51,2.94,.045,.055);
  const chips = [0x39677d, 0x569080, 0x9eae6d, 0xc98b43, 0xb6654a];
  chips.forEach((colour,i) => {
    const x = -4.70 + i * .415, y = -1.17 - (i % 2 ? .077 : 0);
    const chip = new T.Group();
    chip.position.set(x,y,-7.53);
    chip.rotation.z = Math.sin(i * 2.7) * .085;
    wall.add(chip);
    box(chip,0xe6c8a3,0,0,0,.296,.60,.052);
    box(chip,colour,0,-.087,.014,.30,.413,.046);
    bead(chip,colour,.044,.112,.038,.065,.041,.007);
    bead(chip,0x866445,0,.20,.029,.026,.026,.01);
    rod(wall,0x97663d,[x,y + .20,-7.484],[x,-.645,-7.461],.012);
    rod(wall,brass,[x,-.647,-7.53],[x,-.647,-7.44],.036);
  });
  for (let i = -2; i <= 2; i++) {
    const x = -5.24 + i * .11, y = -1.62 + i * i * .061;
    rod(wall,0x847447,[-5.24 - i * .032,-.56,-7.45],[x,y,-7.44],.011);
    for (let j = 0; j < 3; j++) {
      const side = (j + i) % 2 ? 1 : -1;
      const px = x + side * .065 - j * i * .017;
      const leaf = bead(wall,side > 0 ? 0x788350 : 0x9b9e64,px,y + .14 + j * .11,-7.46,.043,.144,.026);
      leaf.rotation.z = side * .76;
    }
    bead(wall,i % 2 ? 0xd18b3b : 0xa95836,x,y,-7.41,.069,.122,.059).rotation.z = i * .22;
  }
  box(wall,0xc29862,-5.24,-.79,-7.42,.193,.07,.06);
  material.map = texture(T,8,8,c => {
    for (const [colour,index] of palette) {
      c.fillStyle = "#" + colour.toString(16).padStart(6,"0");
      c.fillRect(index % 8, 7 - Math.floor(index / 8), 1, 1);
    }
  });
  material.map.anisotropy = 1;
  material.map.minFilter = material.map.magFilter = T.NearestFilter;
  material.map.generateMipmaps = false;
  scene.add(batchStaticPropGroup(tools,T).group, batchStaticPropGroup(wall,T).group);
}

export function buildStudioDetails(T, scene, spinning, pot, topY) {
  const head = makeWheel(T,scene,spinning,topY);
  const shadow = texture(T,128,128,c => shade(c,64,64,64,64,.47));
  const footShadow = contact(T,pot,shadow,0,.005,0,2,2);
  tabletop(T,scene);
  linen(T,scene);
  accents(T,scene);
  return {head, footShadow};
}

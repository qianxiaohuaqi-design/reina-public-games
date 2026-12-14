// Neutral grain is tinted per instance, like the oak, walnut and painted trim
// of the workshop. Painting a texture must never advance the yard's layout RNG.
function canvasMap(T, width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let seed = 19531;
  const random = () => (seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296;
  paint(canvas.getContext("2d"), width, height, random);
  const map = new T.CanvasTexture(canvas);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 2;
  return map;
}

function timberGrain(c, w, h, random) {
  c.fillStyle = "#faf7f0";
  c.fillRect(0,0,w,h);
  for (let i = 0; i < 112; i++) {
    const y = random()*h, bend = (random()-.5)*13;
    c.beginPath();
    c.moveTo(0,y);
    c.bezierCurveTo(w*.29,y+bend,w*.7,y-bend*.7,w,y);
    c.lineWidth = .55 + random()*2;
    c.strokeStyle = i%3 ? "rgba(255,255,255,.64)" : "rgba(112,78,51,.16)";
    c.stroke();
    if (i%4 === 0) {
      c.fillStyle = "rgba(116,72,47,.12)";
      c.fillRect(random()*w,y,9+random()*85,1.4);
    }
  }
  // Light catches the edge of each board even at low shadow settings.
  c.fillStyle = "rgba(255,255,255,.86)"; c.fillRect(0,0,w,3);
  c.fillStyle = "rgba(118,79,46,.27)"; c.fillRect(0,h-5,w,5);
  c.fillStyle = "rgba(118,79,46,.14)"; c.fillRect(0,h-9,w,4);
}

function beadboard(c,w,h,random) {
  c.fillStyle = "#f1e8d7";
  c.fillRect(0,0,w,h);
  for(let x=0; x<w; x+=32) {
    c.fillStyle = random()>.5 ? "#ece2ce" : "#f3ebd9";
    c.fillRect(x,0,32,h);
    c.fillStyle = "rgba(126,94,62,.09)";
    for(let n=0;n<5;n++) c.fillRect(x+2+random()*27,0,1,h);
    c.fillStyle = "#cbb99e"; c.fillRect(x,0,1.2,h);
    c.fillStyle = "#fff7e6"; c.fillRect(x+1.2,0,1.3,h);
  }
  const edge = c.createLinearGradient(0,0,0,h);
  edge.addColorStop(0,"rgba(105,74,52,.22)");
  edge.addColorStop(.23,"rgba(105,74,52,0)");
  c.fillStyle = edge; c.fillRect(0,0,w,h);
}

// Opaque interiors behind the workshop panes keep the menu free to skip
// rendering actual rooms. The separate gallery door remains transparent.
function windowDressings(c,w,h) {
  const sky = c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,"#a7c0c5");
  sky.addColorStop(.48,"#d7d9cb");
  sky.addColorStop(.83,"#f9d9a1");
  sky.addColorStop(1,"#c0966b");
  c.fillStyle = sky;
  c.fillRect(0,0,w,h);
  c.fillStyle = "rgba(255,255,248,.22)";
  for(const [x,width] of [[.36,.057],[.44,.15],[.91,.035]]){
    c.beginPath();
    c.moveTo(w*x,0); c.lineTo(w*(x+width),0);
    c.lineTo(w*(x+width-.42),h); c.lineTo(w*(x-.42),h);
    c.fill();
  }
  for (const side of [0,1]) {
    c.save();
    if(side) { c.translate(w,0); c.scale(-1,1); }
    // The folds gather into a narrow tie just above the lower shelf.
    for (let i=6; i>0; i--) {
      const t = i/6;
      c.beginPath(); c.moveTo(0,0);
      c.lineTo(w*.30*t,0);
      c.bezierCurveTo(w*.29*t,h*.24,w*.23*t,h*.45,w*.132*t,h*.59);
      c.quadraticCurveTo(w*.18*t,h*.73,w*.205*t,h*.954);
      c.quadraticCurveTo(w*.14*t,h*.99,0,h*.956);
      c.fillStyle = i%2 ? "#fdf4df" : "#e7d8be";
      c.fill();
    }
    c.fillStyle = "#b99360"; c.fillRect(0,h*.56,w*.15,h*.045);
    c.fillStyle = "#e8c88a"; c.fillRect(0,h*.564,w*.15,h*.012);
    c.restore();
  }
  const sill = c.createLinearGradient(0,0,0,h);
  sill.addColorStop(0,"rgba(79,58,38,.22)");
  sill.addColorStop(.24,"rgba(79,58,38,0)");
  sill.addColorStop(.84,"rgba(79,58,38,0)");
  sill.addColorStop(1,"rgba(79,58,38,.18)");
  c.fillStyle=sill; c.fillRect(0,0,w,h);
}

function canvasStripes(c,w,h) {
  for (let i=0; i<11; i++) {
    const x=i*w/11, width=w/11;
    c.fillStyle = i%2 ? "#f7ebce" : "#73a294";
    c.fillRect(x,0,width+1,h);
    c.fillStyle = i%2 ? "#d7bf9a" : "#427567";
    c.fillRect(x+3,0,1.8,h);
    c.fillRect(x+width-5,0,1.8,h);
  }
  c.fillStyle="rgba(255,255,248,.22)";
  for(let i=0;i<h;i+=3) c.fillRect(0,i,w,.52);
  c.fillStyle="rgba(92,64,43,.40)";
  c.fillRect(0,h-5,w,1.2);
  for (let i=0;i<w;i+=7) c.fillRect(i,h-9,4,1.2);
}

export function makeWorkshopFinishes(T) {
  const timber = new T.MeshStandardMaterial({map:canvasMap(T,512,128,timberGrain),roughness:.63});
  const panels = new T.MeshStandardMaterial({map:canvasMap(T,512,128,beadboard),roughness:.79});
  const cloth = new T.MeshLambertMaterial({map:canvasMap(T,512,128,canvasStripes),side:T.DoubleSide});
  const curtains = canvasMap(T,256,256,windowDressings);
  const pane = new T.MeshStandardMaterial({
    map:curtains, emissiveMap:curtains, emissive:0xffe8ca, emissiveIntensity:.24, roughness:.36
  });
  return { timber, panels, pane, cloth };
}

// One folded strip of linen for each window in place of 33 intersecting boxes
// and spheres. Its last two rows follow the scalloped hem, including the seam.
export function awningGeometry(T) {
  const rows = [[7.76,15.2],[7.71,15.71],[7.52,16.27],[7.22,16.79],[7.14,16.99],[6.96,17.01],[6.88,17.02]];
  const n = 11*6;
  const geo = new T.PlaneGeometry(1,1,n,rows.length-1);
  for(let j=0;j<rows.length;j++) {
    const [height,z] = rows[j];
    for(let i=0;i<=n;i++) {
      const wave = Math.sin(Math.PI*(i%6)/6);
      geo.attributes.position.setXYZ(j*(n+1)+i,i/n-.5,height-(j>=5 ? .16*wave : 0),z+.014*wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

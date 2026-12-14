// All physical dimensions are expressed in the same local coordinates as the deck.
// Shading is evaluated in display space. Analytic studio strips avoid a cubemap,
// postprocessing or a shadow pass on every orbit frame.
export function machining(T, webgl2) {
  const group = (parent, x=0,y=0,z=0) => {
    const result = new T.Group();
    parent.add(result);
    result.position.set(x,y,z);
    return result;
  };
  const mesh = (parent,geo,mat,x=0,y=0,z=0) => {
    const result = new T.Mesh(geo,mat);
    parent.add(result);
    result.position.set(x,y,z);
    return result;
  };

  function finish(color, specular=.35, grit=.02, satin=0, stippled=false) {
    return new T.ShaderMaterial({
      uniforms:{ink:{value:new T.Color(color)}, spec:{value:specular},
        grain:{value:grit}, brush:{value:satin}, stippled:{value:stippled}},
      vertexShader:`
        varying vec3 pos, n, eye;
        void main() {
          vec4 p = modelViewMatrix * vec4(position,1.);
          n = normalMatrix * normal;
          eye = -p.xyz;
          pos = position;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader:`
        uniform vec3 ink;
        uniform bool stippled;
        uniform float spec, grain, brush;
        varying vec3 pos, n, eye;
        float hash(vec2 p) {
          vec3 v = fract(vec3(p.xyx)*.1031);
          v += dot(v,v.yzx+33.33);
          return fract((v.x+v.y)*v.z);
        }
        void main() {
          vec3 N=normalize(n), V=normalize(eye);
          vec3 R=reflect(-V,N);
          float edge=1.-max(dot(N,V),0.);
          float a=dot(N,normalize(vec3(-.65,1.,.78)));
          float b=dot(N,normalize(vec3(.8,.4,.75)));
          vec3 base=ink*(.35 + .58*max(a,0.) + .21*max(b,0.));
          float top=R.y-.15*R.x;
          // Wide area key reflected by the upper bevel, cool return at the sides.
          float strip=smoothstep(.30,.58,top)*(1.-smoothstep(.68,.87,top));
          float side=smoothstep(.68,.77,abs(R.x))*(1.-smoothstep(.82,.99,abs(R.x)));
          float rim=pow(edge,3.);
          float bulb=max(0.,dot(R,normalize(vec3(-.75,.57,.84))));
          vec3 highlights=vec3(.89,.94,1.)*(.42*strip+.29*side+.52*rim)
            + vec3(1.,.98,.93)*(.7*pow(bulb,18.)+.33*pow(bulb,100.));
          float noise=hash(floor(pos.xy*205.))-.5;
          float satin=hash(vec2(floor(pos.x*4.),floor(pos.y*148.)))-.5;
          float roll=clamp(.5+pos.y*.18+sin(pos.x*.99+.2)*.22,0.,1.);
          base*= 1.+brush*(.38*(roll-.44)+.036*satin);
          base+=noise*grain;
          if(stippled) {
            vec2 tile=vec2(pos.y+pos.x*.32,pos.x-pos.y*.32)*23.;
            vec2 uv=fract(tile)-.5;
            float d=length(uv);
            float aa=.18;
            #if __VERSION__ >= 300
            aa=max(fwidth(d)*.42,.055);
            #endif
            float dents=1.-smoothstep(.27-aa,.27+aa,d);
            base+=dents*(-.028-.085*uv.y);
          }
          base+=spec*(highlights+.054*max(.0,top+.28));
          // Soft rolloff above the diffuse white point protects the metal edge.
          base+=brush*(.095*exp(-abs(pos.x+3.32)*1.39)-.038*exp(-abs(pos.x-3.)*.9));
          vec3 shoulder=max(base-.78,0.);
          base=min(base,vec3(.78))+ .22*(1.-exp(-shoulder*4.2));
          base+=vec3(.72,.83,1.)*smoothstep(.82,1.,edge)*.17;
          gl_FragColor=vec4(base,1.);
        }`
    });
  }

  function basic(hex) {
    return new T.MeshBasicMaterial({color:new T.Color(hex).convertSRGBToLinear()});
  }
  function canvas(w,h,draw) {
    // WebGL 1 requires power-of-two mipmapped textures. Paint directly at the
    // nearest compatible dimensions instead of letting Three shrink the bitmap.
    const c=document.createElement('canvas');
    const pixels=n=>webgl2 ? n : 2**Math.round(Math.log2(n));
    c.width=pixels(w);
    c.height=pixels(h);
    const ctx=c.getContext('2d');
    ctx.scale(c.width/w,c.height/h);
    draw(ctx,w,h);
    const tex=new T.CanvasTexture(c);
    tex.encoding=T.sRGBEncoding;
    tex.anisotropy=4;
    return tex;
  }
  function decal(texture,opacity=1) {
    return new T.MeshBasicMaterial({map:texture,transparent:true,opacity,depthWrite:false});
  }
  function print(parent,x,y,z,w,h,material) {
    return mesh(parent,new T.PlaneGeometry(w,h),material,x,y,z);
  }
  const textCache=new Map();
  function label(parent,text,x,y,z,w,h,color='#fbfdff',weight=700) {
    const key=[text,color,w,h,weight].join('/');
    if(!textCache.has(key)) {
      const tex=canvas(Math.round(128*w/h),128,(c,W,H)=>{
        c.font=weight+' 96px Arial,sans-serif';
        c.textAlign='center'; c.textBaseline='middle'; c.fillStyle=color;
        c.fillText(text,W/2,H*.54,W*.96);
      });
      textCache.set(key,decal(tex));
    }
    return print(parent,x,y,z,w,h,textCache.get(key));
  }

  // Separate bevel loops ensure continuous highlights even at grazing angles.
  function loft(loops) {
    const geo=new T.BufferGeometry(), vertices=[], indices=[], uv=[];
    const count=loops[0].length;
    loops.forEach((points,j)=>{
      for(let i=0;i<count;i++){
        const [x,y,z]=points[i];
        vertices.push(x,y,z);
        uv.push(x,y);
        const k=j*count+i, next=j*count+(i+1)%count;
        if(j>0) indices.push(k-count,next-count,k,k,next-count,next);
      }
    });
    const last=count*(loops.length-1);
    for(let i=1;i<count-1;i++) indices.push(last,last+i,last+i+1,0,i+1,i);
    geo.setIndex(indices);
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.computeVertexNormals();
    return geo;
  }
  function rect(w,h,r,z,steps=14) {
    const points=[];
    r=Math.min(r,w*.4999,h*.4999);
    for(let k=0;k<4;k++){
      const x=(k===0||k===3?1:-1)*(w/2-r);
      const y=(k<2?1:-1)*(h/2-r);
      for(let j=0;j<=steps;j++){
        const a=(k+j/steps)*Math.PI/2;
        points.push([x+Math.cos(a)*r,y+Math.sin(a)*r,z]);
      }
    }
    return points;
  }
  function slab(parent,x,y,z,w,h,r,depth,bevel,material,steps=14) {
    const rings=[];
    const e=Math.min(depth*.485,bevel);
    function add(inset,d){
      rings.push(rect(w-2*inset,h-2*inset,Math.max(.0001,r-inset),d,steps));
    }
    for(let j=0;j<=4;j++) {
      const a=j*Math.PI/8;
      add(bevel*(1-Math.sin(a)),-depth+e*(1-Math.cos(a)));
    }
    for(let j=0;j<=6;j++) {
      const a=j*Math.PI/12;
      add(bevel*(1-Math.cos(a)),-e*(1-Math.sin(a)));
    }
    return mesh(parent,loft(rings),material,x,y,z);
  }
  function screen(parent,w,h,r,z,mat) {
    const points=rect(w,h,r,0,18).map(([x,y])=>new T.Vector2(x,y));
    const geo=new T.ShapeGeometry(new T.Shape(points));
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/w+.5,uv.getY(i)/h+.5);
    return mesh(parent,geo,mat,0,0,z);
  }
  function turn(parent,x,y,z,profile,material,segments=72) {
    const geo=new T.LatheGeometry(profile.map(([r,d])=>new T.Vector2(r,d)),segments);
    geo.rotateX(Math.PI/2);
    return mesh(parent,geo,material,x,y,z);
  }
  function ring(parent,x,y,z,r,t,mat) {
    return mesh(parent,new T.TorusGeometry(r,t,10,80),mat,x,y,z);
  }
  const ao=canvas(256,256,c=>{
    const g=c.createRadialGradient(128,128,0,128,128,128);
    for(const [at,a] of [[0,1],[.53,.97],[.68,.51],[.85,.12],[1,0]])
      g.addColorStop(at,'rgba(0,3,9,'+a+')');
    c.fillStyle=g; c.fillRect(0,0,256,256);
  });
  function shadow(parent,x,y,z,w,h,alpha=.84) {
    return print(parent,x,y,z,w,h,decal(ao,alpha));
  }
  return {group,mesh,finish,basic,canvas,decal,print,label,loft,slab,screen,turn,ring,shadow};
}


import * as T from 'three'
import { captureWater } from './capture.js'

// Metres in the vessel's local XZ plane. The four channels are elevation,
// its two derivatives, and curvature for the irradiance on the floor.
export const waveField = `
  uniform float waterTime;
  uniform int waveCount;
  uniform vec4 waveSources[6];
  vec4 swell(vec2 p, vec2 k, float phase, float amp){
    float a=dot(p,k)+phase;
    float h=sin(a)*amp;
    return vec4(h,cos(a)*amp*k,-dot(k,k)*h);
  }
  vec4 fieldAt(vec2 p){
    float t=waterTime;
    vec4 field=swell(p,vec2(74.,-37.),t*.86,.000135)
      +swell(p,vec2(53.,111.),-t*1.23,.000096)
      +swell(p,vec2(185.,61.),t*1.73,.000048)
      +swell(p,vec2(-86.,231.),t*1.64,.000023)
      +swell(p,vec2(264.,-128.),-t*1.33,.000017);
    for(int i=0;i<6;++i){
      if(i>=waveCount) break;
      vec4 src=waveSources[i];
      vec2 d=p-src.xy;
      float r=length(d);
      float x=r-src.z;
      float width=.017+src.z*.105;
      float g=x/width;
      float a=.00097*src.w*exp(-g*g*.82)/(1.+src.z*5.);
      float phase=x*(288.-src.z*134.)-g*g*.7;
      float k=288.-src.z*134.-1.4*g/width;
      float h=sin(phase)*a;
      float slope=(cos(phase)*a*k-1.64*g*h/width);
      field+=vec4(h,slope*d/max(.003,r),-k*k*h);
    }
    return field;
  }
`

const vertex = `
  varying vec2 sheet;
  varying vec3 tangentU,tangentV;
  uniform vec2 waterEllipse;
  ${waveField}
`
const fragment = `
  varying vec2 sheet;
  varying vec3 tangentU,tangentV;
  uniform vec2 waterEllipse,viewportSize;
  uniform vec4 waterPatch;
  uniform sampler2D under,mirrorPlants;
  uniform float waterDepth,hasPlants,frogOffset,glassWall;
  uniform int contactCount;
  uniform vec2 contacts[8];
  uniform mat4 projectionMatrix;
  ${waveField}
`
const normals = `
  vec2 q=sheet*waterEllipse;
  float radius=length(sheet);
  vec4 field=fieldAt(q);
  float meniscus=exp(-max(0.,1.-radius)*waterEllipse.y/.0026);
  vec2 slope=field.yz+sheet*.48*meniscus;
  for(int i=0;i<8;++i){
    if(i>=contactCount) break;
    vec2 d=q-contacts[i];
    if(dot(d,d)<.000144){
      float r=length(d);
      float tension=exp(-max(r-.0017,0.)/.002);
      slope-=.33*tension*d/max(r,.002);
      meniscus=max(meniscus,tension);
    }
  }
  vec3 flatNormal=normal;
  normal=normalize(flatNormal-tangentU*slope.x-tangentV*slope.y);
`

// The underlay is copied after tone mapping. Combine it only after the PBR
// illumination has been transformed to the same output colour space.
const opticalMix = `
  vec3 viewDir=normalize(vViewPosition);
  float cosTheta=saturate(dot(viewDir,normal));
  vec3 lightDir=reflect(-viewDir,normal);
  vec3 roomRay=transformNormalByInverseViewMatrix(lightDir,viewMatrix);
  float fresnel=.0204+.9796*pow(1.-cosTheta,5.);
  vec2 uv=(gl_FragCoord.xy-waterPatch.xy)/waterPatch.zw;
  float shallow=1.-smoothstep(.72,1.,radius);
  float depth=waterDepth*mix(.07,1.,shallow);
  float mount=1.-smoothstep(.028,.053,length(q-vec2(frogOffset,0.)));
  depth*=1.-.80*mount*smoothstep(.12,.145,waterEllipse.x);
  vec3 ray=refract(-viewDir,normal,1./1.333);
  vec3 travel=ray*(depth/max(.54,-dot(flatNormal,ray)));
  vec4 screen=projectionMatrix*vec4(travel-vViewPosition,1.);
  vec2 exitPixel=(screen.xy/screen.w*.5+.5)*viewportSize;
  vec2 bend=(exitPixel-gl_FragCoord.xy)/waterPatch.zw;
  vec4 bottom=texture2D(under,uv+bend*mix(.65,.043,glassWall));
  vec4 direct=texture2D(under,uv);
  float transmittance=exp(-depth*2.42);
  // Avoid copying a foreground leaf into the water when a refracted texel
  // crosses an occluder. At the submerged support retain some pin distortion.
  vec3 delta=abs(bottom.rgb-direct.rgb);
  float discontinuity=smoothstep(.026,.255,max(max(delta.r,delta.g),delta.b));
  float readable=smoothstep(.48,.99,bottom.a)*(1.-discontinuity*(1.-mount*.32));
  vec3 base=mix(direct.rgb,bottom.rgb,readable);
  base*=mix(vec3(.48,.91,.96),vec3(1.),transmittance);

  // A rough skylight is locked to the studio, not to the camera or dish.
  // Its edges fragment naturally where light meets a capillary wave.
  float frameX=roomRay.x+.12*roomRay.y+.12*roomRay.z;
  float frameY=roomRay.y-.16*roomRay.x;
  float sky=smoothstep(.08,.38,roomRay.y);
  float windowLight=smoothstep(-.43,-.28,frameX)*(1.-smoothstep(-.026,.04,frameX))
    *smoothstep(.13,.36,frameY)*(1.-smoothstep(.75,.91,frameY))*sky;
  float glassBar=1.-smoothstep(.009,.03,abs(frameX+.174));
  windowLight*=1.-glassBar*.73;
  float ribbon=(1.-smoothstep(.004,.037,abs(frameX+.105)))
    *smoothstep(.22,.39,frameY)*(1.-smoothstep(.64,.81,frameY));
  float shine=clamp(dot(gl_FragColor.rgb,vec3(.27,.61,.12)),.06,1.);
  vec3 reflection=mix(vec3(.26,.34,.34),vec3(.86,.92,.95),sky*.53);
  reflection=mix(reflection,vec3(1.,.992,.938),windowLight)*(.54+.78*shine);
  vec2 drift=vec2(dot(normal-flatNormal,vec3(1.,0.,0.)),dot(normal-flatNormal,vec3(0.,1.,0.)));
  vec4 plant=texture2D(mirrorPlants,uv+drift*.24)*hasPlants;
  reflection=reflection*(1.-plant.a)+sqrt(max(vec3(0.),plant.rgb))*(.25+.52*shine);
  float weight=clamp(.042+fresnel*.79+.15*windowLight+.27*plant.a+meniscus*.23,0.,.83);
  vec3 colour=mix(base,reflection,weight);
  colour+=gl_FragColor.rgb*(.018+.075*meniscus);
  colour+=vec3(1.,.98,.93)*shine*(.049*windowLight+.06*meniscus+.126*ribbon)*(1.-.9*plant.a);
  float coverage=mix(1.,.36+.39*meniscus,glassWall);
  gl_FragColor=vec4(colour,coverage*clamp(direct.a+.28+weight,0.,1.));
`

export function makeSurface(group, u, kind) {
  u.glassWall = { value: kind === 'glass' ? 1 : 0 }
  const mat = new T.MeshPhysicalMaterial({
    name: 'Water surface',
    color: 0xbad3d4,
    roughness: 0.055,
    ior: 1.333,
    transparent: true,
    depthWrite: false,
  })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader =
      vertex +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      sheet=vec2(position.x,-position.y);
      tangentU=normalize(modelViewMatrix[0].xyz);
      tangentV=-normalize(modelViewMatrix[1].xyz);
      transformed.z+=fieldAt(sheet*waterEllipse).x*(1.-smoothstep(.91,1.,length(sheet)));
    `,
      )
    s.fragmentShader =
      fragment +
      s.fragmentShader
        .replace('#include <normal_fragment_maps>', normals)
        .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>' + opticalMix)
  }
  mat.customProgramCacheKey = () => 'capillary-water'
  const geometry = new T.RingGeometry(0, 1, 144, 30)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      r = Math.hypot(x, y)
    if (r < 0.001) continue
    // Concentrate the edge loops under the raised contact line.
    const edge = Math.max(0, (r - 0.8) * 5)
    const radius = r + 0.175 * edge * (1 - edge)
    p.setXYZ(i, (x * radius) / r, (y * radius) / r, 0.00145 * Math.exp(-67 * (1 - radius)))
  }
  const m = new T.Mesh(geometry, mat)
  m.name = 'Water'
  m.rotation.x = -Math.PI / 2
  m.receiveShadow = true
  m.renderOrder = 2
  group.add(m)
  captureWater(m, u, kind === 'basin' || kind === 'stone')
  return m
}

import * as T from 'three';

const styles = [
  {top:0x2f688a, haze:0xc3dbe1, cloud:0xf0f5f4, sun:0xffefd8, sea:0x166777, eye:0xfcfdf6,
    sky:0xcce0ef, land:0xa49f96, hemi:1.48, power:2.95, dir:[.62,.86,.44],fog:.0097},
  {top:0x304864, haze:0xc5bbaf, cloud:0x92959c, sun:0xffbd7c, sea:0x30495b, eye:0xffebc2,
    sky:0xb6d2f2,land:0x9a999a,hemi:1.25,power:5.4,dir:[-.39,.207,-.92],fog:.0126},
  {top:0x020b1a, haze:0x35516d, cloud:0x263b56, sun:0xa5d6ff, sea:0x092746,eye:0xd3eaff,
    sky:0x7498bd,land:0x4c7497,hemi:1.08,power:1.14,dir:[.54,.49,-.86],fog:.0127},
];

const vertexShader=`
  varying vec3 wp;
  void main() {
    vec4 p=modelMatrix*vec4(position,1.);
    wp=p.xyz;
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`;
const common=`
  varying vec3 wp;
  uniform vec3 top, haze, cloud, sun, sea, eye, dir;
  uniform float clock, night, dusk;
  uniform sampler2D grain;
  float noise2(vec2 p) {
    return texture2D(grain, (p+.5)/256.).r;
  }
`;
const skyGLSL = common + `
  float cloudField(vec2 p) {
    mat2 spin=mat2(1.72,1.23,-1.23,1.72);
    float total=0., w=.443;
    for(int i=0; i<7; ++i){
      total+=noise2(p)*w;
      w*=.567;
      p=spin*p+13.7;
    }
    return total;
  }
  void main() {
    vec3 ray=normalize(wp-cameraPosition);
    float height=max(ray.y, .0);
    vec3 color=mix(haze,top,1.-exp(-height*(3.8+dusk*1.6)));
    float light=max(dot(ray,dir),0.);
    float aperture=length(ray-dir);
    float rim=pow(light,7.);
    color+=sun*(.13*rim+pow(light,110.)*.26)*(1.-.62*night);
    color+=dusk*vec3(.83,.31,.062)*(.12+.88*rim)*exp(-12.*abs(height-.13));
    vec2 xz=ray.xz/(height+.087);
    vec2 at=xz*vec2(2.4,3.1)+vec2(clock*.027, 52.3);
    float field0=cloudField(at*.98);
    float f=cloudField(at*1.95+field0*.63+vec2(.32,.127*clock*.04))*.43+field0*.57;
    float cover=smoothstep(.468-dusk*.021,.578,f)*smoothstep(.029,.155,height);
    float v=cloudField(at+vec2(.063,.176));
    float scatter=smoothstep(-.054,.154,f-v);
    vec3 fluff=mix(cloud*.43,cloud,scatter);
    fluff=mix(fluff,cloud*.32,smoothstep(.52,.68,f)*.78);
    float fringe=smoothstep(.35,.495,f)*(1.-smoothstep(.501,.57,f));
    fluff+=sun*(.24*rim+.12*scatter+.47*fringe*rim)*(1.-night);
    color=mix(color,fluff,cover);
    color+=dusk*sun*rim*(.16+.32*fringe)*(1.-smoothstep(.14,.48,height));
    color+=eye*(.68*pow(light,164.) + 1.48*pow(light,1110.) + 6.1*(1.-smoothstep(.013,.015,aperture)))*(1.-cover*.72);
    color+=dusk*vec3(1.,.48,.18)*pow(light,52.)*.24;
    vec2 field=vec2(atan(ray.x,ray.z),asin(clamp(ray.y,-1.,1.)))*220.;
    float star=step(.994,noise2(floor(field)))*(1.-smoothstep(.03,.3,length(fract(field)-.5)));
    color+=night*star*smoothstep(.03,.27,height)*(.65-cover*.4);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const seaGLSL = common + `
  void main() {
    vec3 ray=normalize(wp-cameraPosition);
    vec2 xz=wp.xz;
    vec2 uv=xz*vec2(.92,2.3);
    float t=clock*.71;
    float n=noise2(uv*.47+vec2(t*.66,t*.4));
    float m=noise2(uv*1.51-vec2(t,t*1.08));
    float v=noise2(uv*6.92+vec2(-t,t*.59));
    vec3 norm=normalize(vec3((n-.5)*.27,1.,(m-.5)*.38+(v-.5)*.13));
    vec3 r=reflect(ray,norm);
    float glint=pow(max(dot(dir,r),0.),203.);
    float fade=pow(1.-abs(ray.y),5.);
    float ripple=smoothstep(.67,.94,(n+m+v)*.333);
    vec3 c=mix(sea*(.34+n*.38+m*.35),haze,fade*(.13+ripple*.43));
    c+=eye*(glint*1.8+.58*ripple*(1.-night));
    c=mix(c,haze,smoothstep(46.,235.,length(wp-cameraPosition)));
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function horizon(scene,renderer,grain) {
  const uniforms = {grain:{value:grain},clock:{value:0},night:{value:0},dusk:{value:0},dir:{value:new T.Vector3()}};
  renderer.toneMapping=T.NeutralToneMapping;
  renderer.toneMappingExposure=1.19;
  for (const key of ['top','haze','cloud','sun','sea','eye']) uniforms[key] = {value:new T.Color()};
  const sky=new T.Mesh(new T.SphereGeometry(390,40,24),new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader:skyGLSL,side:T.BackSide,depthWrite:false
  }));
  sky.renderOrder=100;
  sky.name='Windward sky';
  const sea=new T.Mesh(new T.PlaneGeometry(680,680),new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader:seaGLSL
  }));
  sea.rotation.x=-Math.PI/2;
  sea.position.y=-3.3;
  sea.name='Wind chop';
  const fill=new T.HemisphereLight(), key=new T.DirectionalLight();
  scene.add(sky,sea,fill,key);
  scene.fog=new T.FogExp2(0xccebf5,.0079);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-40,right:40,top:40,bottom:-40,near:1,far:166});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.autoUpdate=false;
  key.shadow.bias=-.0002;
  key.shadow.normalBias=.026;
  key.shadow.radius=1.32;
  function change(i) {
    const p=styles[i];
    for (const key of ['top','haze','cloud','sun','sea','eye']) uniforms[key].value.set(p[key]);
    uniforms.night.value=i===2?1:0;
    uniforms.dusk.value=i===1?1:0;
    uniforms.dir.value.set(...p.dir).normalize();
    scene.fog.color.set(p.haze);
    scene.fog.density=p.fog;
    fill.color.set(p.sky);
    fill.groundColor.set(p.land);
    fill.intensity=p.hemi;
    key.color.set(p.sun);
    key.intensity=p.power;
    key.position.copy(uniforms.dir.value).multiplyScalar(76);
    key.shadow.needsUpdate=true;
    renderer.shadowMap.needsUpdate=true;
  }
  return {change,tick(t){uniforms.clock.value=t;}};
}

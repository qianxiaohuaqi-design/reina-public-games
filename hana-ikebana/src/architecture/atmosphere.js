import * as T from 'three'
import { surface } from './geometry.js'
import { random } from './material.js'

const weather = {
  sun: [1, 0, 0, 0],
  cloud: [0.7, 0.34, 0, 0],
  overcast: [0.23, 0.79, 0, 0],
  rain: [0.14, 0.8, 0.55, 0],
  storm: [0.06, 0.95, 1, 0],
  snow: [0.38, 0.61, 0, 1],
}
const smooth = T.MathUtils.smoothstep
const lerp = T.MathUtils.lerp

function dome(parent) {
  const uniforms = {
    horizon: { value: new T.Color() },
    zenith: { value: new T.Color() },
    sun: { value: new T.Vector3() },
    time: { value: 0 },
    cloud: { value: 0 },
    day: { value: 1 },
    gold: { value: 0 },
    lake: { value: null },
    ready: { value: 0 },
  }
  if (typeof document !== 'undefined') {
    const atlas = new T.TextureLoader().load(
      globalThis.HANA_FILES?.lake || new URL('./lake.webp', import.meta.url).href,
      () => {
        uniforms.ready.value = 1
      },
    )
    atlas.wrapS = T.MirroredRepeatWrapping
    atlas.colorSpace = T.SRGBColorSpace
    uniforms.lake.value = atlas
  }
  const skyMaterial = new T.ShaderMaterial({
    uniforms,
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 projected=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
        gl_Position=projected.xyww;
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 horizon, zenith, sun;
      uniform float time, cloud,day,gold,ready;
      uniform sampler2D lake;
      float hash(vec2 p){return fract(sin(dot(p,vec2(39.7,46.2)))*8132.434);}
      float noise(vec2 p){
        vec2 ij=floor(p);
        vec2 w=smoothstep(vec2(0.),vec2(1.),fract(p));
        return mix(mix(hash(ij),hash(ij+vec2(1.,0.)),w.x),
                   mix(hash(ij+vec2(0.,1.)),hash(ij+1.),w.x),w.y);
      }
      void main(){
        vec3 d=normalize(direction);
        vec3 c=mix(horizon,zenith,pow(max(0.,d.y),.68));
        vec2 p=(d.xz/(.17+max(0.,d.y)))*2.44 + vec2(.012,-.004)*time;
        float mass=.58*noise(p)+.26*noise(2.91*p)+.16*noise(7.8*p);
        float cover=smoothstep(.53-cloud*.42,.785-cloud*.45,mass);
        c=mix(c,horizon*(.93+.68*mass),cover);
        vec2 coord=vec2(atan(d.z,-d.x)/3.14159265+.52,.47+d.y*.90);
        vec3 farBank=texture2D(lake,coord).rgb;
        float grey=dot(farBank,vec3(.26,.64,.1));
        farBank=mix(farBank,vec3(grey*.86,grey*.94,grey),cloud*.85);
        farBank*=mix(vec3(.035,.06,.12),vec3(1.23,1.18,1.09)*(1.-cloud*.53),day);
        farBank*=mix(vec3(1.),vec3(1.4,.78,.52),gold);
        float distantHaze=cloud*smoothstep(.19,.51,coord.y)*.35;
        float skyline=(1.-smoothstep(.61,.97-cloud*.23,coord.y))*ready;
        c=mix(c,farBank,skyline*(1.-distantHaze));
        float disc=max(dot(d,sun),0.);
        c+=vec3(1.,.9,.75)*day*(1.-cloud*.96)*(pow(disc,1200.)*2.5+pow(disc,45.)*.42);
        float night=(1.-day)*(1.-cover)*(.99-cloud);
        c+=night*vec3(.91,.96,1.)*(pow(disc,3600.)*4.+pow(disc,110.)*.27);
        vec2 star=d.xy*240.+d.z*213.;
        float pin=step(.996,hash(floor(star)))*max(0.,1.-length(fract(star)-.5)*5.);
        c+=vec3(.74,.71,.6)*night*pin*smoothstep(.6,.78,coord.y);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const sky = surface(parent, new T.SphereGeometry(1, 32, 16), skyMaterial)
  sky.frustumCulled = false
  sky.renderOrder = 9
  return uniforms
}

function precipitation(parent, panes) {
  const rng = random(953)
  const count = 2180
  const points = new Float32Array(count * 3)
  for (let i = 0; i < points.length; i++) points[i] = rng()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(points, 3))
  const uniforms = { clock: { value: 0 }, breeze: { value: 0 }, snow: { value: 0 }, brightness: { value: 1 } }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float clock, breeze, snow;
      void main() {
        float speed=mix(1.27,.137,snow)*(.78+position.x*.39);
        float t=fract(position.y+clock*speed);
        vec3 p=vec3(
          -2.85-fract(position.x-clock*.052*breeze)*7.,
          4.7-5.49*t,
          -3.6+position.z*9.74+sin(1.4*clock+position.x*217.)*.28*snow
        );
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(mix(31.,17.,snow)/max(.18,-view.z),1.,32.);
      }`,
    fragmentShader: `
      uniform float brightness,snow,breeze;
      void main() {
        vec2 p=gl_PointCoord-.5;
        p.x+=p.y*.25*breeze;
        float d=length(vec2(p.x*mix(7.8,1.,snow),p.y));
        float a=1.-smoothstep(.035,.49,d);
        gl_FragColor=vec4(brightness*vec3(.87,.94,1.),a*mix(.61,.91,snow));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const rain = new T.Points(geo, mat)
  rain.frustumCulled = false
  parent.add(rain)
  // Condensation on the window is driven by a moving grid of sparse droplets.
  const glass = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform float clock, brightness;
      varying vec2 st;
      float hash(vec2 p){return fract(sin(dot(p,vec2(39.7,46.2)))*1514.11);}
      float rain(vec2 p){
        float speed=.09+hash(vec2(floor(p.x),.32));
        p.y+=clock*speed*.88;
        vec2 id=floor(p);
        float r=hash(id);
        vec2 q=(fract(p)-vec2(.5,.5))-.66*vec2(hash(id+.287)-.5,hash(id+1.42)-.5);
        q.x+=sin(id.y+p.y)*.03;
        vec2 a=q*vec2(1.,.72);
        float d=length(a);
        float drop=(1.-smoothstep(.32,.95,d/(.089*r+.015)))*(.21+(1.-smoothstep(.01,.024,abs(d-.058)))*.36);
        float glint=1.-smoothstep(.003,.021,length(a+vec2(.014,-.028)));
        float trail=(1.-smoothstep(.003,.016,abs(q.x)))*(1.-smoothstep(.055,.49,q.y))*step(.03,q.y);
        return (drop+glint*.8+trail*.39)*step(.45,r);
      }
      void main(){
        float a=rain(st*vec2(19.,54.))+.74*rain(st*vec2(34.,84.)+41.);
        gl_FragColor=vec4(vec3(.78,.9,1.)*brightness,a*.84);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  glass.forceSinglePass = true
  // Attach each layer to its own sash so the open half stays clear.
  const films = panes.map((pane, i) => {
    const geo = pane.geometry.clone()
    const uv = geo.attributes.uv
    for (let v = 0; v < uv.count; v++) uv.setX(v, uv.getX(v) + i)
    const film = surface(pane, geo, glass, 0, 0, 0.002)
    film.name = 'rain on glass'
    return film
  })
  return function rainUpdate(settings, t, intensity, snow, d) {
    rain.visible = !!(intensity || snow)
    for (const film of films) film.visible = !!intensity
    uniforms.snow.value = snow
    uniforms.clock.value = t
    uniforms.breeze.value = settings.wind
    uniforms.brightness.value = 0.31 + d * 0.95 + snow * 0.94
    geo.setDrawRange(0, Math.floor(count * (settings.quality <= 1 ? 0.52 : 1) * (intensity + snow * 0.84)))
  }
}

export function atmosphere(parent, scene, kit, panes) {
  const u = kit.uniforms
  const initialFog = scene.fog
  const initialEnv = scene.environmentIntensity
  const fog = (scene.fog = new T.FogExp2(0xe1e6e7, 0.029))
  const ambient = new T.HemisphereLight(0xfffbf8, 0xd8c6b1, 1.41)
  const sunlight = new T.DirectionalLight(0xfff8eb, 2.21)
  sunlight.name = 'window sun'
  const shadow = sunlight.shadow
  sunlight.castShadow = true
  shadow.radius = 2.54
  shadow.bias = -0.00021
  shadow.normalBias = 0.0014
  shadow.intensity = 0.79
  Object.assign(shadow.camera, { near: 0.1, far: 23, left: -2.56, right: 2.56, top: 2.56, bottom: -2.56 })
  shadow.camera.updateProjectionMatrix()
  const warm = new T.PointLight(0xffc081, 0, 6.5, 1.62)
  warm.position.set(-0.5, 1.5, 1.1)
  parent.add(ambient, sunlight, warm, sunlight.target)
  const sky = dome(parent),
    rain = precipitation(parent, panes)
  const tint = new T.Color()
  const mix = (target, first, second, f) => target.setHex(first).lerp(tint.setHex(second), f)
  const blend = (target, second, f) => target.lerp(tint.setHex(second), f)
  let size
  function update(settings, t) {
    const [sun, cloud, drizzle, snow] = weather[settings.weather] || weather.sun
    const arc = ((settings.hour - 6) / 12) * Math.PI
    const altitude = Math.sin(arc)
    const day = smooth(altitude, -0.14, 0.39)
    const gold = Math.pow(1 - smooth(Math.abs(altitude), 0, 0.52), 1.3)
    const dawn = gold * (1 - cloud)
    const strength = day * (0.54 + Math.max(0, altitude) * 0.46)
    const sMap = settings.quality >= 3 ? 2048 : settings.quality === 0 ? 512 : 1024
    if (sMap !== size) {
      size = sMap
      shadow.mapSize.set(size, size)
      if (shadow.map) {
        shadow.map.dispose()
        shadow.map = null
      }
    }
    u.air.value = settings.wind
    u.shadowClock.value = t
    u.leafStrength.value = sun * strength * 0.65
    u.passage.value = (settings.hour - 10) * 0.09
    sky.cloud.value = cloud
    sky.time.value = t
    sky.day.value = day
    sky.gold.value = dawn
    mix(sky.zenith.value, 0x0f1e33, 0x7db3da, day)
    blend(sky.zenith.value, 0xc3ccd0, day * cloud)
    mix(sky.horizon.value, 0x40506a, 0xf2faff, day)
    blend(sky.horizon.value, 0xffbc87, dawn)
    blend(sky.horizon.value, 0xa7b5c1, cloud * day)
    sky.horizon.value.multiplyScalar(1 + day * 0.71)
    fog.color.copy(sky.horizon.value).multiplyScalar(1 - 0.31 * day)
    fog.density = 0.025 + cloud * 0.043 + snow * 0.067
    // Only the outdoor gravel and topsoil catch snow, leaving the wood and
    // indoor surfaces unaffected. Darken them slightly in heavy rain.
    mix(kit.m.gravel.color, 0xbab59f, 0xe1eaef, snow).multiplyScalar(1 - 0.29 * drizzle)
    mix(kit.m.earth.color, 0x593e2b, 0xbfc8ca, snow * 0.86).multiplyScalar(1 - 0.28 * drizzle)
    scene.environmentIntensity = initialEnv * lerp(0.146, 0.92, day)
    mix(ambient.color, 0x6d89b6, 0xfffdf9, day)
    blend(ambient.color, 0xc8d7e0, cloud * day)
    mix(ambient.groundColor, 0x625374, 0xe1c7ae, day)
    ambient.intensity = 0.295 + day * 1.089 + cloud * day * 0.38
    sunlight.position
      .set(
        -0.47 - 0.72 * Math.cos(arc),
        0.3 + Math.max(0, altitude) * 0.69,
        0.39 - 0.62 * Math.sin(arc - 0.76),
      )
      .normalize()
    sky.sun.value.copy(sunlight.position)
    sunlight.position.multiplyScalar(9.5)
    sunlight.intensity = 0.228 + strength * sun * 2.28
    mix(sunlight.color, 0xaecaff, 0xfff7e9, day)
    blend(sunlight.color, 0xffac66, dawn)
    warm.intensity = lerp(4.04, 0.08, day) + 0.63 * cloud
    kit.m.lamp.emissiveIntensity = lerp(4, 0.18, day)
    rain(settings, t, drizzle, snow, day)
    return strength
  }
  return {
    update,
    dispose() {
      shadow.dispose()
      sky.lake.value?.dispose()
      if (scene.fog === fog) scene.fog = initialFog
      scene.environmentIntensity = initialEnv
    },
  }
}

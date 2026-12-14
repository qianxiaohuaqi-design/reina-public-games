import * as T from 'three'
import {BOXES} from '../layout.js'

// The station and offshore structures share the same few batches. Sample the
// coating in metres so the texture does not stretch over differently sized parts.
export function saltSpray(scene,grain){
  const painted=new Set()
  scene.traverse(node=>{
    const m=node.material
    if(!node.isInstancedMesh||!m?.isMeshStandardMaterial||painted.has(m))return
    painted.add(m)
    m.customProgramCacheKey=()=>'offshore-paint'
    m.onBeforeCompile=shader=>{
      shader.uniforms.uScaleNoise={value:grain}
      shader.vertexShader='varying vec3 vSteel, vTrim, vTrimB;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vSteel=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
          vec3 sizes=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vTrim=(.5-position)*sizes+abs(normal)*2.;
          vTrimB=(.5+position)*sizes+abs(normal)*2.;
        `)
      shader.fragmentShader=`
        varying vec3 vSteel;
        varying vec3 vTrim, vTrimB;
        uniform sampler2D uScaleNoise;
        float saltNoise(vec2 p){return texture2D(uScaleNoise,p/256.).r;}
      `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec2 wall=vec2(vSteel.x+vSteel.z,vSteel.y);
        float ground=1.-smoothstep(.08,1.45,vSteel.y);
        float mineral=saltNoise(wall*vec2(40.,1.8));
        float mineral2=saltNoise(wall*vec2(111.,5.3));
        float grunge=saltNoise(wall*vec2(5.,2.2));
        float chips=saltNoise(wall*143.);
        vec3 dist=min(vTrim,vTrimB);
        float trimDist=min(dist.x,min(dist.y,dist.z));
        float rim=1.-smoothstep(.0,.036,trimDist);
        float corrosion=smoothstep(.58,.81,mineral*.5+mineral2*.2+grunge*.3);
        float chalky=.72+.23*chips+.13*mineral2+.16*grunge;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.46,.28,.19),corrosion*(.41+ground*.4));
        diffuseColor.rgb*=chalky*(1.-.63*ground)*(1.-rim*.21);
        diffuseColor.rgb+=vec3(.20,.19,.16)*smoothstep(.56,.77,chips)*rim;
        roughnessFactor=clamp(roughnessFactor+.19*(chips-.5)+.16*corrosion-.18*ground,.12,.94);
      `)
    }
  })
}

// A shared billboard mesh provides the mist around service lights. The existing
// depth buffer hides bulbs on the far sides of buildings and on the pier.
export function lanterns(scene){
  const position=[],offset=[],tone=[],ids=[]
  function light(x,y,z,w,h,c){
    const n=position.length/3
    for(const s of [-1,1])for(const j of [-1,1]){
      position.push(x,y,z)
      offset.push(j*w,s*h)
      tone.push(...c)
    }
    ids.push(n,n+1,n+2,n+1,n+3,n+2)
  }
  BOXES.forEach(({x,z,w,d,h},i)=>{
    if(h>5){
      const reach=(x>0?1:-1)*w*.32
      light(x+reach,h+1+[3.3,1.7,4.3,2.6][i],z-d*.28,1.37,1.37,[1,.22,.035])
      return
    }
    for(const s of [-1,1])for(const a of [-1,1]){
      const color=h>3?[.21,.61,.62]:[1,.52,.15]
      light(x+a*(w/2-.59),h-.245,z+s*(d/2+.08),.83,.54,color)
      light(x+s*(w/2+.08),h-.245,z+a*(d/2-.59),.83,.54,color)
    }
    if(i===7)light(x-1.1,2.16,z+d/2+.15,1.27,.79,[1,.72,.36])
  })
  const geo=new T.BufferGeometry()
  geo.setIndex(ids)
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geo.setAttribute('spread',new T.Float32BufferAttribute(offset,2))
  geo.setAttribute('tint',new T.Float32BufferAttribute(tone,3))
  const power={value:0}
  const mat=new T.ShaderMaterial({uniforms:{power},
    vertexShader:`
      attribute vec2 spread;
      attribute vec3 tint;
      varying vec3 colour;
      varying vec2 coord;
      void main(){
        vec4 local=modelViewMatrix*vec4(position,1.);
        colour=tint*smoothstep(.6,4.,-local.z);
        local.xy+=spread;
        coord=sign(spread);
        gl_Position=projectionMatrix*local;
      }`,
    fragmentShader:`
      varying vec3 colour;
      varying vec2 coord;
      uniform float power;
      void main(){
        float halo=pow(max(0.,1.-length(coord)),3.);
        float streak=exp(-abs(coord.y)*28.-abs(coord.x)*5.);
        gl_FragColor=vec4(colour,(halo*.23+streak*.36)*power);
      }`,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending
  })
  const glow=new T.Mesh(geo,mat)
  glow.name='Mist around deck lights'
  scene.add(glow)
  return index=>{power.value=[.29,1,1.64][index]}
}

import * as T from 'three';
import {kit, glow, PI, ink, carbon, steel, pearl, alloy} from './kit.js';

const hulls = [], rotors = [];
const eyeGeo = new T.SphereGeometry(.245,24,14);
const target = new T.Color(0xff3724), active = new T.Color(0xffcf53);
const salve = new T.Color(0xffffff);

function buildDrone(type){
  const orange = [0xff461c,0xff9612,0xd51e38][type];
  const {add,box,hoop,drum,panel,group} = kit('Sentinel '+type);
  add(new T.SphereGeometry(.456,20,12),carbon,0,0,-.025,0,0,0,1,1,1,1.13);
  drum(ink,0,0,.31,.39,.16,0,16,PI/2,0,0,.45);
  drum(steel,0,0,.408,.345,.055,1,16);
  drum(ink,0,0,.455,.309,.087);
  hoop(0xff3107,0,0,.505,.287,.011,2);
  hoop(carbon,0,0,.513,.26,.034,0);
  hoop(alloy,0,0,.53,.251,.01);
  hoop(0xff3012,0,0,-.426,.19,.012,2);
  drum(ink,0,0,-.46,.168,.081);
  drum(0xff3d19,0,0,-.506,.10,.012,2,12);
  // Split armour shell. The gaps let the independent turbine remain visible.
  const facets=type===1?3:4;
  for(let i=0;i<facets;i++){
    const a=2*PI*i/facets, c=Math.cos(a), s=Math.sin(a);
    panel(ink,0,0,.107,[[-.208,.251],[-.258,.407],[-.177,.518],[.178,.518],[.258,.407],[.208,.251]],.34,.016,0,a);
    panel(orange,0,0,.183,[[-.188,.25],[-.248,.425],[-.123,.536],[.179,.518],[.245,.418],[.17,.26]],.29,.014,0,a);
    panel(pearl,0,0,.354,[[-.145,.352],[-.155,.432],[-.085,.5],[.081,.485],[.125,.42],[.103,.376]],.018,.007,0,a);
    for(const n of [-1,0,1]){
      const dx=n*.051;
      box(ink,c*dx-.429*s,s*dx+.429*c,.374,.022,.056,.011,0,0,0,a-.34);
    }
    box(0xffdd6d,-.452*s+.19*c,.452*c+.19*s,.337,.047,.03,.01,0,0,0,a,2);
  }
  for(const s of [-1,1]){
    if(type===1){
      panel(pearl,0,0,-.064,[[s*.365,.21],[s*.51,.24],[s*.593,.532],[s*.48,.45]],.106,.012);
      panel(orange,0,0,-.079,[[s*.388,-.14],[s*.535,-.18],[s*.61,-.421],[s*.504,-.334]],.08,.009);
    }
    if(type===2){
      panel(orange,0,0,-.056,[[s*.238,.316],[s*.398,.305],[s*.493,.615],[s*.311,.573]],.18,.017);
      panel(pearl,0,0,.018,[[s*.23,-.303],[s*.458,-.372],[s*.47,-.592],[s*.246,-.506]],.125,.014);
    }
    // Close-range identification stripe on the outside of the chassis.
    box(0xff3815,.505*s,0,.35,.016,.181,.019,.004,0,0,0,2);
    hoop(alloy,0,0,.441,.344,.018,1,0,0,(s>0?.22:PI+.22),PI-.44,14);
  }
  hulls[type] = group();
  const turbine=kit('Turbine');
  turbine.hoop(ink,0,0,0,.575,.056,0);
  turbine.hoop(steel,0,0,.05,.577,.01,1);
  turbine.hoop(orange,0,0,-.039,.581,.024,0);
  for(let i=0;i<12;i++){
    const a=PI*i/6;
    turbine.panel(i%3?carbon:alloy,0,0,0,[[.343,-.046],[.574,.018],[.574,.128],[.343,.014]],.103,.006,0,a);
    if(i%2===0) turbine.hoop(0xff4522,0,0,.06,.579,.021,2,0,0,a,.235,4);
  }
  rotors[type]=turbine.group();
}

// Geometry and base finishes are shared. Only tint, charge and spin belong to each drone.
export function createDrone(type=0){
  if(!hulls[type]) buildDrone(type);
  const root=new T.Group();
  root.name='Sentinel';
  const body=hulls[type].clone(), rotor=rotors[type].clone();
  rotor.position.z=-.147;
  const shell=body.children[0];
  shell.material=shell.material.clone();
  const core=new T.Mesh(eyeGeo,new T.MeshBasicMaterial({color:target,fog:false}));
  core.name='Core';
  core.position.set(0,0,.54);
  const halo=glow(0xff4814,1.2);
  halo.position.z=.801;
  const spark=glow(0xfffee5,.305);
  spark.position.z=.799;
  root.add(body,rotor,core,halo,spark);
  // The glints are camera-facing planes. At an oblique viewing angle, a
  // fixed local Z would intersect the lens. Keep them just outside its
  // visible tangent instead, preserving normal world occlusion.
  const towardCamera=new T.Vector3(), viewAxis=new T.Vector3(), worldInverse=new T.Matrix4();
  core.onBeforeRender=(_renderer,_scene,camera)=>{
    worldInverse.copy(root.matrixWorld).invert();
    towardCamera.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(worldInverse);
    towardCamera.sub(core.position);
    // A billboard faces the camera's image plane even off the optical axis.
    // Offset by the lens radius in view depth, not radial distance.
    viewAxis.setFromMatrixColumn(camera.matrixWorld,2).transformDirection(worldInverse);
    towardCamera.multiplyScalar(.257/Math.max(.257,towardCamera.dot(viewAxis)));
    spark.position.copy(core.position).add(towardCamera);
    halo.position.copy(spark.position);
    spark.updateMatrixWorld();
    halo.updateMatrixWorld();
  };
  function update(time,hit=0,charge=0){
    rotor.rotation.z=(type===1?-1:1)*(time*(1.05+.31*type)+charge*.89);
    shell.material.emissive.copy(salve).multiplyScalar(hit*.86);
    core.material.color.copy(target).lerp(active,charge*charge).lerp(salve,hit);
    const pulse=Math.sin(time*6.25)*.039;
    halo.material.opacity=.35+pulse+charge*.51;
    halo.scale.setScalar(1.08+charge*.43);
    spark.material.opacity=.53+pulse+.44*charge;
    spark.scale.setScalar(.265+charge*.26);
  }
  return {root, update};
}

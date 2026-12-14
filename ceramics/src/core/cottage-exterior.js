import { createGardenJournal } from "./cottage-garden.js";
import { createCourtyardView, createGlassDoorView, prepareOutdoorInstances } from "./cottage-view.js";
import { makeCourtyardKit } from "./cottage-kit.js";
import { buildWorkshop } from "./cottage-workshop.js";
import { buildLandscape } from "./cottage-landscape.js";
import { buildYardProps } from "./cottage-yard-props.js";

export function buildCourtyard({T,scene,camera,brickMat,ambLight,key,toggleDusk,isDusk,show,offer,petCat}) {
  const parent = new T.Group();
  parent.name = "WorkshopCourtyard";
  parent.position.y = -2.6;
  scene.add(parent);
  const k = makeCourtyardKit(T,parent);
  const obstacles = [], actions = [];
  function obstacle(x,z,w,d,label,occluder) {
    obstacles.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,label,occluder});
  }
  function action(obj,x,z,radius,label,run) {
    actions.push([obj,x,z,radius,label,run]);
  }
  let storage,accountId="local";
  try { storage=window.localStorage;  } catch { /* private browsing */ }
  const journal=createGardenJournal({storage,accountId});
  const house = buildWorkshop(k,scene,brickMat);
  const landscape = buildLandscape(k,obstacle);
  const props = buildYardProps(k,{obstacle,action,journal,show,offer,petCat,toggleTime});
  k.finish();
  // Only the immediate, fixed structure in each of these groups. Nested
  // hinges, foliage, moving props, weather and the backdrop keep their own rules.
  const fixed = new Set(["Tree trunk and roots", "Postbox", "Afternoon tea",
    "Riverside bench", "Spring fountain", "Garden wheel", "Drying rack", "Courtyard exhibition"]);
  for (const owner of [parent,house.roof,k.lite,...parent.children.filter(o => fixed.has(o.name))]) {
    prepareOutdoorInstances(T, owner);
  }
  obstacle(-9.48,15.73,5.32,.94,"West windowsill");
  obstacle(3.73,15.73,7.67,.94,"East windowsill");

  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const dayKey = k.colour(0xfff1d8), nightKey = k.colour(0x859ed5);
  const dayFill = k.colour(0xfffaf3), nightFill = k.colour(0xa4b2d0);
  const dayWindow = k.colour(0xfff4de), nightWindow = k.colour(0xffc580);
  const original = { amb:ambLight.color.clone(),sun:key.color.clone(),pos:key.position.clone(),target:key.target.position.clone() };
  const entryLight = new T.PointLight(0xff7e37,0,13);
  // Keep this light independent of temporary geometry culling. Its world
  // position and the number of lights in the shader stay stable while turning.
  entryLight.position.set(-3.6,4.9+parent.position.y,18.6);
  scene.add(entryLight);
  let previousTime=0, out=false, night=journal.read().night ? 1:0;
  let registered=false, started=false;
  function syncTime() {
    const value=isDusk();
    if (journal.read().night!==value) journal.setNight(value);
    window.dispatchEvent(new CustomEvent("cottage:time",{detail:{night:value}}));
    return value;
  }
  function toggleTime() {
    toggleDusk();
    return syncTime();
  }
  // Camera layers leave every indoor object's own visibility intact, including
  // asynchronously loaded assets and the workshop's own toggles.
  const view=createCourtyardView(camera);
  const glassInSight=createGlassDoorView(T,camera);
  let exteriorOnly=false, traveling=false;
  function register() {
    const arch=window.__cottageArch;
    if (!registered && arch?.registerYardInteraction && arch?.addYardObstacle) {
      for (const params of obstacles) arch.addYardObstacle(params);
      for (const args of actions) arch.registerYardInteraction(...args);
      view.includeOutside(parent);
      view.includeOutside(house.door);
      view.includeOutside(scene.getObjectByName("GalleryFrontage"));
      view.includeOutside(key);
      view.includeOutside(entryLight);
      view.includeOutside(ambLight);
      registered=true;
    }
    if (!started && window.__ceramicsEngine) {
      started=true;
      props.connect(window.__ceramicsEngine);
      if (journal.read().night!==isDusk()) toggleDusk();
      syncTime();
    }
  }
  function idlePose(now) {
    const asp = camera.aspect || 1.6, portrait=asp < .84;
    const pan = reduced.matches ? 0 : .24*Math.sin(now*.00024);
    if(portrait) {
      const back=Math.max(0, .56-asp)*19;
      return { pos:new T.Vector3(3.6+pan,5.8,43.25+back),look:new T.Vector3(-2.45,2.61,15.7) };
    }
    const narrow=Math.min(1,Math.max(0,(1.6-asp)/.76));
    return {
      pos:new T.Vector3(11.7+pan-4*narrow,7.95,40.83+3*narrow),
      look:new T.Vector3(-7.86+3.2*narrow,3.87,15.2)
    };
  }
  function tick(now,mode,exploring,z,preset,actors) {
    traveling=mode==="enter" || mode==="exit";
    if (!started || !registered) register();
    if (isDusk()!==journal.read().night) syncTime();
    const dt = Math.min(.15,(now-previousTime)*.001); previousTime=now;
    if (registered) {
      const doorsClosed=Math.abs(house.door.rotation.y)<.001 && !!window.__cottageArch?.shopDoorClosed?.();
      exteriorOnly=view.select({mode,exploring,z,doorsClosed,actors});
    }
    const nearPorch=mode!=="off" || (exploring && (z>7.5 || camera.position.z>13.5));
    const nearYard=nearPorch || (exploring && glassInSight());
    const outside = mode==="title" || (mode!=="off" ? camera.position.z>15.5 : exploring && z>14.65);
    parent.visible=nearYard;
    if (outside!==out) {
      out=outside;
      if(!out) {
        key.position.copy(original.pos);
        key.target.position.copy(original.target);
        key.color.copy(original.sun);
        ambLight.color.copy(original.amb);
      }
    }
    if(!nearYard) {
      entryLight.visible=false;
      return;
    }
    const fast=preset.id==="fast", quiet=reduced.matches, t=quiet ? 0 : now*.001;
    k.lite.visible=!fast;
    const target=isDusk()?1:0;
    night=quiet ? target : night+Math.sign(target-night)*Math.min(Math.abs(target-night),dt*1.18);
    if (out) {
      key.color.lerpColors(dayKey,nightKey,night);
      ambLight.color.lerpColors(dayFill,nightFill,night);
      const cx=mode==="title" ? -2 : Math.max(-4,Math.min(23,camera.position.x));
      key.position.set(cx+8.3,15,26.4);
      key.target.position.set(cx,1.7,16.4);
    }
    entryLight.visible=nearPorch && (!fast || night>.04);
    entryLight.intensity=.27+night*1.35;
    k.pane.emissive.lerpColors(dayWindow,nightWindow,night);
    k.pane.emissiveIntensity=.24+night*.58;
    k.glass.emissiveIntensity=.15+night*.74;
    house.glowMaterial.opacity=.055+night*.46;
    landscape.sky.position.copy(mode==='title'?idlePose(now).pos:camera.position);
    if (landscape.sky.userData.night!==night) {
      landscape.tintSky(night);
      landscape.sky.userData.night=night;
    }
    landscape.animate(t,night>.5,fast,quiet);
    house.sign.rotation.x=Math.sin(t*.91)*.047;
    house.chime.rotation.z=Math.sin(t*1.33)*.149+Math.sin(t*2.47)*.065;
    house.animateSmoke(t,fast);
    props.animate(t,quiet,night);
  }
  return {
    frontDoor:house.door,tick,idlePose,toggleTime,changeDisplay:props.changeDisplay,getState:journal.read,
    get exteriorOnly() { return exteriorOnly; },
    get traveling() { return traveling; }
  };
}

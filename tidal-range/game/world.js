import { deck, noiseTexture } from './scenery/deck.js';
import { horizon } from './scenery/horizon.js';
import { stationDeck } from './scenery/station.js';
import { offshore } from './scenery/rotor.js';
import { saltSpray, lanterns } from './scenery/finish.js';

export function createWorld(scene, renderer) {
  const noise = noiseTexture();
  const sky = horizon(scene,renderer,noise);
  const floor=deck(scene,noise);
  const glass = stationDeck(scene);
  const field = offshore(scene);
  saltSpray(scene,noise);
  const lights=lanterns(scene);
  function setLight(index) {
    sky.change(index);
    field.change(index);
    lights(index);
    glass.emissive.set([0x0b1f2a,0x301f1c,0x1c4551][index]);
  }
  setLight(0);
  return {
    setLight,resize:floor.resize,
    update(dt, elapsed) {
      sky.tick(elapsed);
      floor.tick(elapsed);
      field.tick(dt,elapsed);
    },
  };
}

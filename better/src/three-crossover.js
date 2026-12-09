import * as T from "./three.js";
import { GLTFLoader } from "./chest-stack-asset.js";

const source = await new GLTFLoader().loadAsync(new URL("../assets/gym/cable-crossover.glb",import.meta.url).href);
const clips = { "pec-cable":"CableFly", "cable-rear-delt":"ReverseCableFly" };
const upright = new T.Vector3(0,1,0);

// Each preview has its own moving hardware and mixer. Geometry and rigid
// materials from the offline file are shared across preview openings.
export function crossoverPreview() {
  const group = source.scene.clone(true);
  const mixer = new T.AnimationMixer(group);
  const actions = new Map(source.animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
  const line = new T.CylinderGeometry(.006,.006,1,8);
  const jacket = new T.MeshStandardMaterial({color:0x414844,roughness:.65});
  const sides = ["L","R"].map(side=>{
    const cable = new T.Mesh(line,jacket);
    group.add(cable);
    const follower = group.getObjectByName("Follower"+side);
    return {grip:group.getObjectByName("Grip"+side), outlet:group.getObjectByName("Outlet"+side),
      cable,follower,restHeight:follower.position.y,restLength:0};
  });
  let playing;
  const direction = new T.Vector3();
  function sample(id,amount) {
    const action = actions.get(clips[id]);
    if (playing !== action) {
      playing?.stop();
      playing = action;
      action.reset().setLoop(T.LoopOnce,1).play();
      action.clampWhenFinished = true;
      action.paused = true;
      action.time = 0;
      mixer.update(0);
      for (const {outlet,grip} of sides) outlet.position.y = id === "pec-cable" ? 1.43 : 1.36;
      for (const side of sides) side.restLength = side.grip.position.distanceTo(side.outlet.position);
    }
    action.time = amount * action.getClip().duration;
    mixer.update(0);
    for (const {grip,outlet,cable,follower,restLength,restHeight} of sides) {
      direction.subVectors(outlet.position,grip.position);
      const length = direction.length();
      direction.normalize();
      grip.quaternion.setFromUnitVectors(upright,direction);
      cable.quaternion.copy(grip.quaternion);
      // Start at the D-handle eye. The remaining span ends at the carriage.
      cable.position.copy(grip.position).addScaledVector(direction,(length+.152)/2);
      cable.scale.y = length-.152;
      follower.position.y = restHeight + (length-restLength)/2;
    }
    return sides.map(side=>side.grip.position);
  }
  return {group,sample,dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(group);
    line.dispose();
    jacket.dispose();
  }};
}

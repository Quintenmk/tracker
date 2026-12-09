import { h } from "./dom.js";
import { t } from "./i18n.js";
import { demoFamily } from "./demo-poses.js";
import { gymScene } from "./gym-scene.js";
import { stationForExercise } from "./gym-layout.js";
import { MUSCLES, MUSCLE_PROFILES } from "./muscle-profiles.js";

export function exerciseDemo(exerciseId) {
  const family=demoFamily(exerciseId);
  if (!family) return h("p",{},t("No demonstration is available for this exercise.","此动作暂无示范。"));
  const station=stationForExercise(exerciseId);
  const options={demo:true,demoFamily:family,view:"station",stationId:station.id,exerciseId,phase:"ready",motionCue:null,demoPose:0,demoBack:false};
  const scene=gymScene(options), profile=MUSCLE_PROFILES[exerciseId];
  const names=ids=>ids.filter(id=>MUSCLES[id]).map(id=>t(...MUSCLES[id].name)).join(t(", ","、"));
  const update=change=>{Object.assign(options,change);scene.updateScene(options);};
  const button=(label,action,attrs={})=>h("button",{type:"button",onClick:action,...attrs},label);
  let sequence=0;
  const play=button(t("Play movement","播放动作"),()=>{
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      update({motionCue:++sequence,demoPose:0});
      play.textContent=t("Replay movement","重播动作");
    }
  },{className:"demo-play"});
  const pose=button(t("Show working pose","查看发力姿势"),()=>{
    update({demoPose:options.demoPose?0:1,motionCue:null});
    pose.textContent=options.demoPose?t("Show start pose","查看起始姿势"):t("Show working pose","查看发力姿势");
  });
  const turn=button(t("Rear view","查看背面"),()=>{
    update({demoBack:!options.demoBack});
    turn.textContent=options.demoBack?t("Front view","查看正面"):t("Rear view","查看背面");
  });
  const status=h("p",{className:"demo-unavailable",hidden:true},t("3D preview is unavailable on this device.","当前设备无法显示三维示范。"));
  const controls=h("div",{className:"demo-controls",hidden:true},play,pose,turn);
  scene.addEventListener("gym-renderer-change",()=>{
    const available=["three","three-gym"].includes(scene.dataset.renderer);
    status.hidden=available;
    controls.hidden=!available;
  });
  return h("figure",{className:"exercise-demo","data-exercise-demo":exerciseId},scene,status,controls,
    h("figcaption",{},profile?
      [h("span",{className:"demo-primary"},t("Primary","主要肌群")+" · "+names(profile.primary)),
       profile.secondary?.length>0 && h("span",{className:"demo-support"},t("Supporting","辅助肌群")+" · "+names(profile.secondary))]
      :t("Muscle targets have not been verified for this movement.","此动作的目标肌群尚未核实。")));
}

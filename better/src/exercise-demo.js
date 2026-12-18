import {previewSetting} from "./station-references.js";
import { h } from "./dom.js";
import { t } from "./i18n.js";
import { previewExample } from "./motion-review.js";
import { demoFamily } from "./demo-poses.js";
import { gymScene } from "./gym-scene.js";
import { stationForExercise } from "./gym-layout.js";
import { MUSCLE_PROFILES } from "./muscle-profiles.js";
import { catalogueExerciseName, muscleEvidence, muscleNames } from "./similar-workouts.js";

export function exerciseDemo(exerciseId) {
  const profile=MUSCLE_PROFILES[exerciseId];
  if (!profile) return h("p",{},t("No demonstration is available for this exercise.","此动作暂无示范。"));
  const example=previewExample(exerciseId);
  const family=demoFamily(exerciseId);
  const station=stationForExercise(exerciseId);
  const visual = example && family && station?.id===example.stationId ? illustration(example,family) :
    h("p",{className:"muted","data-text-guide":""},t("Written guide","文字指南"));
  return h("figure",{className:"exercise-demo","data-exercise-demo":exerciseId},visual,guide(exerciseId,profile));
}

function illustration(example,family) {
  const options={...example,demo:true,demoFamily:family,view:"station",phase:"ready",motionCue:null,demoPose:0,demoView:"front"};
  const scene=gymScene(options);
  const update=change=>{Object.assign(options,change);scene.updateScene(options);};
  const button=(label,action,attrs={})=>h("button",{type:"button",onClick:action,...attrs},label);
  let sequence=0;
  const play=button(t("Play movement","播放动作"),()=>{
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if(scene.cueStart!=null) {
        const now=performance.now();
        if(scene.pausedAt==null) scene.pausedAt=now;
        else {
          scene.cueStart+=now-scene.pausedAt;
          scene.pausedAt=null;
        }
        availability();
        scene.redraw();
        return;
      }
      update({motionCue:++sequence,demoPose:0});
      pose.textContent=t("Show working pose","查看发力姿势");
      availability();
    }
  },{className:"demo-play"});
  const speed=h("select",{"aria-label":t("Playback speed","播放速度"),onChange(){
    const now=scene.pausedAt ?? performance.now(),rate=Number(speed.value);
    if(scene.cueStart!=null) scene.cueStart=now-(now-scene.cueStart)*(scene.playRate || 1)/rate;
    scene.playRate=rate;
  }},[1,.5,.25].map(rate=>h("option",{value:rate},rate+"×")));
  const pose=button(t("Show working pose","查看发力姿势"),()=>{
    update({demoPose:options.demoPose?0:1,motionCue:null});
    pose.textContent=options.demoPose?t("Show start pose","查看起始姿势"):t("Show working pose","查看发力姿势");
  });
  const turn=button(t("Rear view","查看背面"),()=>setView(options.demoView==="rear" ? "front" : "rear"));
  const side=button(t("Side view","查看侧面"),()=>setView(options.demoView==="side" ? "front" : "side"));
  function setView(view) {
    scene.orbit=0;
    update({demoView:view});
    turn.textContent=view==="rear" ? t("Front view","查看正面") : t("Rear view","查看背面");
    side.textContent=view==="side" ? t("Front view","查看正面") : t("Side view","查看侧面");
  }
  const status=h("p",{className:"demo-unavailable",hidden:true,tabIndex:-1,role:"status"},t("3D preview is unavailable on this device.","当前设备无法显示三维示范。"));
  const controls=h("div",{className:"demo-controls",hidden:true},play,speed,pose,turn,side);
  function availability() {
    const ready=!!scene.querySelector("canvas[data-demonstrating='"+example.exerciseId+"']") &&
      ["three","three-gym"].includes(scene.dataset.renderer);
    const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lostFocus=!ready && controls.contains(document.activeElement);
    if(reduced && [play,speed].includes(document.activeElement) && ready) pose.focus();
    play.hidden=speed.hidden=reduced;
    const label=scene.cueStart!=null ? (scene.pausedAt==null?t("Pause movement","暂停动作"):t("Resume movement","继续播放")) :
      sequence?t("Replay movement","重播动作"):t("Play movement","播放动作");
    if(play.textContent!==label) play.textContent=label;
    if(reduced) options.motionCue=null;
    status.hidden=ready;
    controls.hidden=!ready;
    if(lostFocus) status.focus();
    scene.style.visibility=ready?"":"hidden";
  }
  scene.addEventListener("gym-renderer-change",availability);
  scene.addEventListener("gym-frame",availability);
  const label=h("strong",{"data-illustration":""},t("Illustration · equipment may vary","示意图 · 实际器械可能不同"));
  const scope=example.exerciseId==="chest-press" ?
    t("Forward pivot only. The illustration does not show convergence or your selected weight.","仅展示向前转动，不表示推臂内收或所选重量。") :
    t("Handle linkage only. Use the written movement instructions.","仅示意握把联动。动作请参考文字说明。");
  return [label,scene,status,controls,h("small",{className:"muted"},scope)];
}

function guide(exerciseId,profile) {
  return h("figcaption",{},h("h3",{},catalogueExerciseName(exerciseId)),
       h("dl",{className:"demo-guidance"},
         h("dt",{},t("Setup","准备")), h("dd",{},t(...(profile.cues?.setup ?? profile.setup))),
         h("dt",{},t("Movement","动作")), h("dd",{},t(...(profile.cues?.movement ?? profile.difference))),
         profile.cues?.return && [h("dt",{},t(...(profile.cues.endLabel ?? ["Return","还原"]))),h("dd",{},t(...profile.cues.return))],
         profile.cues?.record && [h("dt",{},t("What to record","如何记录")),h("dd",{},t(...profile.cues.record))]),
       h("span",{className:"demo-primary"},t("Primary","主要肌群")+" · "+muscleNames(profile.primary)),
       profile.secondary?.length>0 && h("span",{className:"demo-support"},t("Supporting","辅助肌群")+" · "+muscleNames(profile.secondary)),
       previewSetting(exerciseId),muscleEvidence(profile.sources));
}

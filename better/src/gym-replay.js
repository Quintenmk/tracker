import { h } from "./dom.js";
import { activeLanguage, t } from "./i18n.js";
import { effortName, exerciseName, recordedSamples, runLines, setLine } from "./format.js";
import { effectiveExercise, variationPlan } from "./exercise-swaps.js";
import { stationForExercise } from "./gym-layout.js";
import { equipmentSceneSetup } from "./equipment-selection.js";
import { exerciseCatalog } from "./programs.js";
import { snapshotChestStack } from "./chest-press.js";

const catalogByName = new Map(exerciseCatalog({}).map(item => [item.name.toLowerCase(),item.id]));

function savedPose(plan, entry, result, station) {
  const name = result?.exercise ?? plan.name;
  const exerciseId = name === plan.name ? plan.catalogId ?? catalogByName.get(name.toLowerCase()) ?? plan.variableId ?? plan.id :
    catalogByName.get(name.toLowerCase()) ?? null;
  const setup = equipmentSceneSetup(station.id,exerciseId,result?.equipmentSelection);
  const pose = {exerciseId, equipmentSetup:setup, plateIndex:null, plateCount:0, profileId:null, weights:[],
    addOnActive:false, hasAddOn:false, unit:result?.load?.unit, inclinePct:result?.inclinePct ?? null};
  for (const key of ["distanceCm","speedKmh","inclinePct","heightCm"]) {
    if (Number.isFinite(result?.[key])) pose.equipmentSetup = {...pose.equipmentSetup,[key]:result[key]};
  }
  const pin = result?.chestPin;
  if (station.id === "chest-press" && pin && result.load) {
    const profile = [entry.chestStack,plan.chestStack].find(p => p?.id === pin.profileId) ?? snapshotChestStack(plan,pin.profileId);
    if (profile.id === pin.profileId) {
      const weights = profile[result.load.unit];
      Object.assign(pose,{equipmentSetup:null,profileId:profile.id, weights, plateCount:weights.length, plateIndex:pin.row,
        pairedWeights:profile[result.load.unit === "kg" ? "lb" : "kg"], hasAddOn:!!profile.addOn, addOnActive:pin.addOn});
    }
  }
  return pose;
}

export function replaySteps(session, language = activeLanguage()) {
  const steps = [];
  if (session.snapshot.run?.mode && session.snapshot.run.mode !== "none") {
    steps.push({title:t("Run","跑步",language), label:t("Run","跑步",language), station:stationForExercise("run"),
      detail:runLines(session.snapshot.run,session.actual.run,language).join("\n").replaceAll("**",""),
      pose:{exerciseId:null, motionCue:null, plateIndex:null, equipmentSetup:null}});
  }
  for (const plan of session.snapshot.exercises) {
    const entry = session.actual.exercises.find(item => item.exerciseId === plan.id) ?? {sets:[]};
    const sets = entry.sets ?? [];
    const slots = plan.sets ?? Array.from({length:plan.setCount},(_,i) => ({ordinal:i+1}));
    const matches = slots.map(slot => sets.find(s => s.plannedSetId && s.plannedSetId === slot.id)
      ?? sets.find(s => !s.plannedSetId && s.ordinal === slot.ordinal));
    const extra = sets.filter(set => !matches.includes(set));
    for (const [index,result] of [...matches,...extra].entries()) {
      const ordinal = slots[index]?.ordinal ?? result.ordinal;
      const slot=slots[index];
      const performed=result?.actualCatalogId ? variationPlan(plan,result.actualCatalogId) :
        slot?.id ? effectiveExercise(session,plan,slot.id) : plan;
      const station = stationForExercise(performed,result);
      const title = exerciseName(result?.exercise ? {...performed,name:result.exercise} : performed,language);
      const pose = savedPose(performed,entry,result,station);
      if (station.id === "treadmill") pose.effortLabel = effortName(plan,ordinal,language);
      // Playback shows the recorded equipment settings. No simulated reps.
      pose.route = "replay";
      pose.motionCue = null;
      const samples = result?.plannedSetId ? recordedSamples(session.actual,result.plannedSetId,true) : [];
      steps.push({title,originalTitle:exerciseName(plan,language), plannedId:plan.id, label:title + " · " + effortName(plan,ordinal,language), station, pose,
        detail:setLine(ordinal,result,plan,entry,true,language,samples)});
    }
  }
  return steps;
}

export function renderGymReplay(session, index, {pose, move, close}) {
  const steps = replaySteps(session);
  const step = steps[index];
  if (!step) return h("section",{className:"floor-panel"},h("p",{},t("No sets in this workout.","这次训练没有组数记录。")),
    h("button",{type:"button",onClick:close},t("Back to History","返回历史")));
  pose(step.station,step.pose);
  return h("section",{className:"floor-panel gym-replay","data-replay-step":index},
    h("div",{className:"gym-guide-location"},h("span",{className:"floor-session"},t("Workout replay","训练回放")+" · "+(index+1)+"/"+steps.length),
      h("button",{type:"button",onClick:close},t("Back to History","返回历史"))),
    h("h1",{tabIndex:-1,"data-step-title":""},step.title),
    step.originalTitle && step.title!==step.originalTitle && h("small",{},t("Originally planned","原计划")+" · "+step.originalTitle),
    h("p",{className:"replay-result"},step.detail),
    h("label",{className:"field"},h("span",{},t("Go to set","跳转到某一组")),
      h("select",{onChange:e=>move(Number(e.currentTarget.value))},steps.map((item,i)=>h("option",{value:i,selected:i===index},item.label)))),
    h("div",{className:"buttons"},
      h("button",{type:"button",disabled:index===0,onClick:()=>move(index-1)},t("Previous","上一个")),
      h("button",{type:"button",disabled:index===steps.length-1,onClick:()=>move(index+1)},t("Next","下一个"))));
}

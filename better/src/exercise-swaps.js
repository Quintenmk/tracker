import { exerciseCatalog } from "./programs.js";
import { unfinishedChestSet } from "./chest-press.js";
import { pendingSets } from "./pending-sets.js";
import { hasMuscleProfile } from "./muscle-profiles.js";
import { applySessionTarget, storeSessionTarget, validTargetPatch } from "./session-targets.js";

const variants = new Map(exerciseCatalog({}).filter(item => hasMuscleProfile(item.id)).map(item => [item.id, item]));
const identity = plan => plan.catalogId ?? plan.variableId ?? plan.id;

export function effectiveExercise(session, plan, setId) {
  const result = session.actual.exercises.find(item => item.exerciseId === plan.id)?.sets.find(item => item.plannedSetId === setId);
  const intended = session.ui?.setVariations?.[setId] ?? session.setVariations?.[setId];
  if (result?.exercise && result.actualCatalogId !== intended)
    return variationPlan(plan,result.actualCatalogId);
  return applySessionTarget(variationPlan(plan, intended), session.setTargets?.[setId]);
}

export function setSessionTarget(session, exerciseId, setId, patch) {
  const plan = session.snapshot.exercises.find(item => item.id === exerciseId);
  return !!plan && storeSessionTarget(session, effectiveExercise(session,plan,setId), setId, patch);
}

export function validSessionTargets(session) {
  if (session.setTargets === undefined) return true;
  if (!session.setTargets || typeof session.setTargets !== "object" || Array.isArray(session.setTargets)) return false;
  return Object.entries(session.setTargets).every(([setId, patch]) => {
    const plan = session.snapshot.exercises.find(item => item.sets.some(set => set.id === setId));
    const id = session.ui?.setVariations?.[setId] ?? session.setVariations?.[setId];
    return !!plan && validTargetPatch(variationPlan(plan,id), patch) && Object.values(patch).every(value => value != null);
  });
}

export function variationPlan(plan, id) {
  const variant = variants.get(id);
  if (!validVariation(plan,id)) return plan;
  return {...plan, catalogId:id, name:variant.name, equipment:variant.equipment,
    plannedName:plan.name, instruction:variant.instruction, cue:variant.cue,
    kind:variant.kind, sideUnit:variant.sideUnit,
    reps:plan.reps ?? (variant.repsMin == null ? null : {min:variant.repsMin,max:variant.repsMax,aim:variant.repsMin}),
    variableId: variant.load ? plan.id : null, loweringS:variant.loweringS, timeRangeS:variant.timeRangeS,
    target:variant.load ? {value:null, unit:variant.load[0], basis:variant.load[1]} : null};
}

export function validVariation(plan, id) {
  const variant = variants.get(id);
  const repKinds = [undefined,"strength","sided","assisted","strict"];
  const sameEntry = (variant?.kind ?? "strength") === (plan.kind ?? "strength") && variant?.sideUnit === plan.sideUnit;
  return !!variant && variants.has(identity(plan)) && identity(plan) !== id &&
    (sameEntry || plan.catalogId && repKinds.includes(variant.kind) && repKinds.includes(plan.kind)) &&
    variant.testKind === plan.testKind && JSON.stringify(variant.metrics) === JSON.stringify(plan.metrics);
}

export function validDraftVariations(session) {
  if (session.ui?.setVariations !== undefined && session.status !== "draft") return false;
  return [session.ui?.setVariations,session.setVariations].every(choices => choices === undefined ||
    (choices && !Array.isArray(choices) && typeof choices === "object" && Object.entries(choices).every(([setId,id]) =>
      session.snapshot.exercises.some(plan => plan.sets.some(set => set.id === setId) && validVariation(plan,id)))));
}

export function canSwapRemaining(session, plan) {
  if (session.status !== "draft" || !variants.has(identity(plan)) || unfinishedChestSet(session)) return false;
  const effort = session.ui?.liveEffort;
  if (effort && (effort.phase !== "ready" || effort.exerciseId !== plan.id)) return false;
  if (pendingSets(session).some(entry => entry.exerciseId === plan.id)) return false;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  return !!entry && plan.sets.some(slot => !entry.sets.some(set => set.plannedSetId === slot.id));
}

export function swapRemaining(session, exerciseId, id) {
  const plan = session.snapshot.exercises.find(item => item.id === exerciseId);
  if (!plan || id !== identity(plan) && !validVariation(plan,id) || !canSwapRemaining(session,plan)) return false;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  const open = plan.sets.filter(slot => !entry.sets.some(set => set.plannedSetId === slot.id));
  const ui = session.ui ??= {};
  const choices = ui.setVariations ??= {};
  for (const slot of open) {
    if (id === identity(plan)) delete choices[slot.id];
    else choices[slot.id] = id;
    if (ui.chestPress) delete ui.chestPress[slot.id];
    if (session.setTargets) delete session.setTargets[slot.id];
  }
  delete ui.liveEffort;
  session.cursor = {view:"exercise", exerciseId, setIndex:plan.sets.indexOf(open[0])};
  return true;
}

export function lastVariationSession(sessions, current, catalogId) {
  const variant = variants.get(catalogId);
  if (!variant) return null;
  for (const session of [...sessions].sort((a,b) => b.trainingDate.localeCompare(a.trainingDate) || b.number-a.number)) {
    if (session.trainingDate > current.trainingDate ||
        session.trainingDate === current.trainingDate && session.number >= current.number || session.id === current.id) continue;
    const matches = [];
    for (const plan of session.snapshot.exercises) {
      const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
      for (const result of [...(entry?.sets ?? [])].sort((a,b) => a.ordinal-b.ordinal)) {
        if (!["completed","modified"].includes(result.status)) continue;
        const same = result.actualCatalogId ? result.actualCatalogId === catalogId
          : !result.exercise || result.exercise === plan.name ? identity(plan) === catalogId
          : result.exercise === variant.name && result.equipment === variant.equipment;
        if (same) matches.push({plan,entry,result});
      }
    }
    if (matches.length) return {session,matches};
  }
  return null;
}

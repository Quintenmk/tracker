import { exerciseCatalog } from "./programs.js";
import { unfinishedChestSet } from "./chest-press.js";
import { hasMuscleProfile } from "./muscle-profiles.js";

const variants = new Map(exerciseCatalog({}).filter(item => hasMuscleProfile(item.id)).map(item => [item.id, item]));
const identity = plan => plan.catalogId ?? plan.variableId ?? plan.id;

export function effectiveExercise(session, plan, setId) {
  const result = session.actual.exercises.find(item => item.exerciseId === plan.id)?.sets.find(item => item.plannedSetId === setId);
  const id = result ? result.actualCatalogId : session.ui?.setVariations?.[setId];
  return variationPlan(plan, id);
}

export function variationPlan(plan, id) {
  const variant = variants.get(id);
  if (!variant || !variants.has(identity(plan)) || id === identity(plan)) return plan;
  return {...plan, catalogId:id, name:variant.name, equipment:variant.equipment,
    plannedName:plan.name, instruction:variant.instruction, cue:variant.cue,
    target:{value:null, unit:variant.load[0], basis:variant.load[1]}};
}

export function validVariation(plan, id) {
  return variants.has(identity(plan)) && variants.has(id) && identity(plan) !== id;
}

export function validDraftVariations(session) {
  const choices = session.ui?.setVariations;
  if (choices === undefined) return true;
  if (!choices || Array.isArray(choices) || typeof choices !== "object" || session.status !== "draft") return false;
  return Object.entries(choices).every(([setId,id]) => session.snapshot.exercises.some(plan =>
    plan.sets.some(set => set.id === setId) && validVariation(plan,id)));
}

export function canSwapRemaining(session, plan) {
  if (session.status !== "draft" || !variants.has(identity(plan)) || unfinishedChestSet(session)) return false;
  const effort = session.ui?.liveEffort;
  if (effort && (effort.phase !== "ready" || effort.exerciseId !== plan.id)) return false;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  return !!entry && plan.sets.some(slot => !entry.sets.some(set => set.plannedSetId === slot.id));
}

export function swapRemaining(session, exerciseId, id) {
  const plan = session.snapshot.exercises.find(item => item.id === exerciseId);
  if (!plan || !variants.has(id) || !canSwapRemaining(session,plan)) return false;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  const open = plan.sets.filter(slot => !entry.sets.some(set => set.plannedSetId === slot.id));
  const ui = session.ui ??= {};
  const choices = ui.setVariations ??= {};
  for (const slot of open) {
    if (id === identity(plan)) delete choices[slot.id];
    else choices[slot.id] = id;
    if (ui.chestPress) delete ui.chestPress[slot.id];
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

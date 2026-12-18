import { classifyResult } from "./result-quality.js";
import { exerciseCatalog } from "./programs.js";
import { compareSessions, newestFirst } from "./chronology.js";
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
    plannedName:plan.name, instruction:variant.instruction, cue:variant.cue,loadStepKg:null,chestStack:undefined,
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
  if (!entry) return false;
  const open=openSlots(session,plan);
  return !!open.length && !open.some(slot=>Object.entries(session.inputs??{}).some(([key,raw])=>
    key.startsWith("set/"+slot.id+"/") && raw.trim()));
}

// Validate saved variations with their original rules. New choices have a
// stricter gate so an interval series cannot become one continuous effort.
function canReplace(plan,id) {
  if (id===identity(plan)) return true;
  if (!validVariation(plan,id)) return false;
  const variant=variants.get(id);
  // There is no distinct catalogue ID for an equivalent timed protocol.
  // Choosing a different run or test needs an explicit coverage operation.
  if (["cardio","fitness-test"].includes(plan.kind)) return false;
  if (plan.kind==="assisted" || variant.kind==="assisted") return plan.kind===variant.kind;
  return true;
}

function openSlots(session,plan) {
  const entry=session.actual.exercises.find(item=>item.exerciseId===plan.id);
  return plan.sets.filter(slot=>!entry.sets.some(set=>set.plannedSetId===slot.id));
}

function carriedPatch(plan,patch) {
  const carried={};
  if (patch?.reps!=null) carried.reps=patch.reps;
  if (patch?.restSeconds!=null) carried.restSeconds=patch.restSeconds;
  if (!validTargetPatch(plan,carried)) return null;
  return carried;
}

export function previewSwap(session,exerciseId,id) {
  const plan=session.snapshot.exercises.find(item=>item.id===exerciseId);
  if (!plan || !canSwapRemaining(session,plan) || !canReplace(plan,id)) return null;
  const replacement=variationPlan(plan,id);
  const slots=openSlots(session,plan);
  const before=slots.map(({id:setId})=>({setId,choice:session.ui?.setVariations?.[setId]??null,
    patch:session.setTargets?.[setId]??null}));
  if (before.every(({choice})=>(choice??identity(plan))===id)) return null;
  const rows=[];
  for(const [index,slot] of slots.entries()) {
    const current=effectiveExercise(session,plan,slot.id);
    const patch=before[index].patch;
    // Explicit overrides with a different measurement need a separate edit.
    if (patch && (Object.keys(patch).some(key=>!["target","reps","restSeconds"].includes(key)) ||
        patch.reps!=null && current.sideUnit!==replacement.sideUnit)) return null;
    const retained=carriedPatch(replacement,patch);
    if (!retained) return null;
    const next=applySessionTarget(replacement,retained);
    rows.push({slot,retained,next,clearsLoad:current.target?.value!=null || current.loadStepKg!=null ||
      !!current.chestStack || !!session.ui?.chestPress?.[slot.id]});
  }
  const undo={exerciseId,id,before};
  return {rows,undo,key:JSON.stringify(undo)};
}

function assignPatch(session,id,patch) {
  if (patch && Object.keys(patch).length) (session.setTargets??={})[id]=structuredClone(patch);
  else if (session.setTargets) delete session.setTargets[id];
}

export function swapRemaining(session,exerciseId,id,reviewed) {
  const preview=previewSwap(session,exerciseId,id);
  if (!preview || reviewed!==undefined && preview.key!==reviewed) return false;
  const plan=session.snapshot.exercises.find(item=>item.id===exerciseId);
  const ui=session.ui??={};
  const choices=ui.setVariations??={};
  ui.swapUndo=structuredClone(preview.undo);
  for (const {slot,retained} of preview.rows) {
    if (id===identity(plan)) delete choices[slot.id];
    else choices[slot.id]=id;
    if (ui.chestPress) delete ui.chestPress[slot.id];
    assignPatch(session,slot.id,retained);
  }
  delete ui.liveEffort;
  session.cursor={view:"exercise",exerciseId,setIndex:plan.sets.indexOf(preview.rows[0].slot)};
  return true;
}

export function validSwapUndo(session) {
  const undo=session.ui?.swapUndo;
  if (undo===undefined) return true;
  if (!undo || session.status!=="draft" || !Array.isArray(undo.before) || !undo.before.length) return false;
  const plan=session.snapshot.exercises.find(item=>item.id===undo.exerciseId);
  if (!plan || !canReplace(plan,undo.id) || undo.before.length>plan.setCount) return false;
  const distinct=new Set();
  for (const row of undo.before) {
    if (!row || distinct.has(row.setId) || !plan.sets.some(slot=>slot.id===row.setId) ||
        row.choice!==null && !validVariation(plan,row.choice)) return false;
    distinct.add(row.setId);
    if(row.patch!==null && (!validTargetPatch(variationPlan(plan,row.choice),row.patch) ||
        Object.values(row.patch).some(value=>value==null))) return false;
  }
  return true;
}

export function canUndoSwap(session) {
  const undo=session.ui?.swapUndo;
  if (!undo || !validSwapUndo(session)) return false;
  const plan=session.snapshot.exercises.find(item=>item.id===undo.exerciseId);
  if(!canSwapRemaining(session,plan)) return false;
  const slots=openSlots(session,plan);
  return slots.length===undo.before.length && slots.every((slot,i)=>{
    const row=undo.before[i];
    const expected=carriedPatch(variationPlan(plan,undo.id),row.patch);
    const current=session.setTargets?.[slot.id]??{};
    return row.setId===slot.id && (session.ui?.setVariations?.[slot.id]??identity(plan))===undo.id &&
      expected && Object.keys(current).length===Object.keys(expected).length &&
      Object.entries(expected).every(([key,value])=>current[key]===value);
  });
}

export function undoSwap(session) {
  if(!canUndoSwap(session)) return false;
  const {before}=session.ui.swapUndo;
  for (const row of before) {
    if(row.choice) (session.ui.setVariations??={})[row.setId]=row.choice;
    else if(session.ui.setVariations) delete session.ui.setVariations[row.setId];
    assignPatch(session,row.setId,row.patch);
  }
  delete session.ui.swapUndo;
  return true;
}

export function lastVariationSession(sessions, current, catalogId) {
  const variant = variants.get(catalogId);
  if (!variant) return null;
  for (const session of [...sessions].sort(newestFirst)) {
    if (compareSessions(session,current) >= 0 || session.id === current.id) continue;
    const matches = [];
    for (const plan of session.snapshot.exercises) {
      const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
      for (const result of [...(entry?.sets ?? [])].sort((a,b) => a.ordinal-b.ordinal)) {
        if (!["completed","modified"].includes(result.status)) continue;
        const same = result.actualCatalogId ? result.actualCatalogId === catalogId
          : !result.exercise || result.exercise === plan.name ? identity(plan) === catalogId
          : result.exercise === variant.name && result.equipment === variant.equipment;
        if (same && classifyResult(variationPlan(plan,result.actualCatalogId),result).eligible) matches.push({plan,entry,result});
      }
    }
    if (matches.length) return {session,matches};
  }
  return null;
}

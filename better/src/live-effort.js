import { conflictingObservation } from "./result-quality.js";
import { unfinishedChestSet, finishChestSet } from "./chest-press.js";
import { pendingSets, activeClock } from "./pending-sets.js";
import { effectiveExercise, variationPlan } from "./exercise-swaps.js";
import { blockFields, blockResultDiffers, completeMeasuredResult, isMeasuredBlock } from "./format.js";
import { stationForExercise } from "./gym-layout.js";
import { equipmentMeasurement, validEquipmentSelection } from "./equipment-selection.js";
import { clearSetRest, skipTimer, startSetRest } from "./timer.js";

export const liveExerciseId = plan => plan.catalogId ?? plan.variableId ?? plan.id;
export function liveKind(plan) {
  if (!plan) return null;
  if (plan.kind === "hold") return "hang";
  if (plan.kind === "cardio" && stationForExercise(plan).id === "treadmill") return "treadmill";
  if (["calf-raise","seated-calf"].includes(liveExerciseId(plan))) return "calf";
  return plan.kind ?? "strength";
}
export const liveSeconds = effort => effort.uncertain ? null : Math.round((effort.finishedAt - effort.startedAt) / 100) / 10;
const sides = ["left","right"];
const massUnit = unit => unit === "kg" || unit === "lb";

export function liveKeys(plan) {
  if (isMeasuredBlock(plan)) return blockFields(plan).map(field => field.key);
  switch (plan.kind) {
    case "sided": return ["leftLoad","leftReps","rightLoad","rightReps"];
    case "assisted": return ["assistanceKg","reps","qualifyingReps","loweringS"];
    case "hold": return liveExerciseId(plan) === "flexed-hang" ? ["holdS","loweringS"] : ["holdS"];
    case "jumps": return ["heightCm","reps"];
    case "negatives": case "strict": return ["reps"];
    default: return plan.target ? ["load","reps"] : ["reps"];
  }
}

export function liveResultDiffers(plan, result) {
  const target = plan.target;
  const shortHold = plan.kind === "hold" && result.holdS != null && target?.value != null && result.holdS < target.value;
  const differentLoad = load => load?.value != null && target?.value != null &&
    (load.unit !== target.unit || load.value !== target.value || (load.basis ?? null) !== (target.basis ?? null));
  const shortOrExtra = n => plan.catalogId && plan.reps && n != null && (n < plan.reps.min || n > plan.reps.max);
  const differentSide = sides.some(side => differentLoad(result.sides?.[side]?.load) || shortOrExtra(result.sides?.[side]?.reps));
  const stacks = result.equipmentSelection;
  const differentStack = result.equipmentStackCount === 2 && target?.value != null &&
    [stacks?.value,stacks?.secondStack?.value].some(value => value != null && (value !== target.value || stacks.unit !== target.unit));
  return Boolean(result.stoppedEarly || result.formBreakFlag || shortHold || differentStack || differentLoad(result.load) ||
    differentSide || shortOrExtra(result.reps) || blockResultDiffers(plan,result) ||
    (target?.value != null && ((result.assistanceKg != null && result.assistanceKg !== target.value) ||
      (result.heightCm != null && result.heightCm !== target.value))));
}

function validTime(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 253402300799999;
}

function findSlot(session, exerciseId, setId) {
  const plan = session.snapshot.exercises.find(p => p.id === exerciseId);
  const set = plan?.sets.find(s => s.id === setId);
  const entry = session.actual.exercises.find(a => a.exerciseId === exerciseId);
  if (session.status !== "draft" || !liveKind(plan) || !set || !entry || entry.sets.some(s => s.plannedSetId === setId)) return null;
  return {plan:effectiveExercise(session,plan,setId), set, entry};
}

const isBool = x => typeof x === "boolean";
function validRepDetails(plan, effort) {
  const {negatives, landingFlags} = effort;
  if (negatives !== undefined && (plan.kind !== "negatives" || !Array.isArray(negatives) ||
      !negatives.every(rep => rep && typeof rep.lowering === "string" && (rep.clean == null || isBool(rep.clean))))) return false;
  return landingFlags === undefined || plan.kind === "jumps" && Array.isArray(landingFlags) &&
    new Set(landingFlags.map(flag => flag?.jump)).size === landingFlags.length &&
    landingFlags.every(flag => Number.isSafeInteger(flag?.jump) && flag.jump > 0 && ["hard","unstable"].includes(flag.kind));
}

function selectionContext(plan, effort) {
  return [stationForExercise(plan, {venue:effort?.venue}).id, liveExerciseId(plan)];
}

export function validLiveEffort(session) {
  const effort = session.ui?.liveEffort;
  if (effort === undefined) return true;
  if (!effort || typeof effort !== "object") return false;
  const slot = findSlot(session, effort.exerciseId, effort.setId);
  return !!slot && validMeasurements(slot.plan,effort) &&
    (effort.phase==="ready" || !unfinishedChestSet(session));
}

export function validMeasurements(plan,effort) {
  if (effort.uncertain!==undefined && (effort.phase!=="confirm" || effort.uncertain!==true)) return false;
  if (!massUnit(effort.unit) || !effort.fields || typeof effort.fields !== "object" || Array.isArray(effort.fields)) return false;
  if (effort.loadBasis != null && (!liveKeys(plan).includes("load") || typeof effort.loadBasis !== "string")) return false;
  if (effort.sideUnits !== undefined && (plan.kind !== "sided" || !effort.sideUnits || typeof effort.sideUnits !== "object" || Array.isArray(effort.sideUnits) ||
    !Object.entries(effort.sideUnits).every(([key,unit]) => sides.includes(key) && massUnit(unit)))) return false;
  if (effort.valid != null && (plan.kind !== "fitness-test" || !isBool(effort.valid))) return false;
  if (effort.venue != null && (plan.kind !== "fitness-test" || typeof effort.venue !== "string")) return false;
  if (effort.formBreak != null && (plan.kind !== "hold" || !isBool(effort.formBreak))) return false;
  if (effort.equipmentSelection !== undefined) {
    const setup = equipmentMeasurement(...selectionContext(plan,effort),effort.equipmentSelection);
    if (!setup || Object.entries(selectedNumbers(plan,setup)).some(([key,value]) =>
      liveNumber(effort.fields[key],false,key === "inclinePct") !== value)) return false;
    if (selectedNumbers(plan,setup).load != null && effort.unit !== setup.unit) return false;
  }
  if (!validRepDetails(plan,effort)) return false;
  const allowed = liveKeys(plan);
  if (!Object.entries(effort.fields).every(([key, raw]) => (allowed.includes(key) || key === "reason") && typeof raw === "string")) return false;
  if (effort.phase === "ready") return effort.startedAt == null && effort.finishedAt == null && effort.interrupted == null;
  if (!validTime(effort.startedAt)) return false;
  if (effort.phase === "active") return effort.finishedAt == null && effort.interrupted == null;
  return effort.phase === "confirm" && validTime(effort.finishedAt) && effort.finishedAt >= effort.startedAt && isBool(effort.interrupted);
}

export function liveNumber(raw, integer = false, signed = false) {
  const text = String(raw ?? "").normalize("NFKC").trim().replace(",", ".");
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) || !signed && text.startsWith("-")) return null;
  const n = Number(text);
  return Number.isFinite(n) && (!integer || Number.isSafeInteger(n)) ? n : null;
}

export function measuredNumber(key,raw) {
  if (["elapsedS","holdS","loweringS"].includes(key)) {
    const text=String(raw ?? "").normalize("NFKC").trim().replace(",",".");
    const parts=/^(\d+):([0-5]\d(?:\.\d+)?)$/.exec(text);
    if (parts) {
      const seconds=Number(parts[1])*60+Number(parts[2]);
      return seconds<=Number.MAX_SAFE_INTEGER ? seconds : null;
    }
  }
  return liveNumber(raw,key.toLowerCase().endsWith("reps"),key==="inclinePct");
}

function selectedNumbers(plan, setup) {
  if (!setup) return {};
  const values = {};
  const keys = liveKeys(plan);
  for (const key of ["heightCm","inclinePct","speedKmh"]) if (keys.includes(key) && setup[key] != null) values[key] = setup[key];
  if (setup.value != null && massUnit(setup.unit)) {
    if (keys.includes("load") && (!setup.secondStack || setup.value === setup.secondStack.value)) values.load = setup.value;
    if (keys.includes("assistanceKg")) values.assistanceKg = setup.unit === "kg" ? setup.value : Number((setup.value * .45359237).toFixed(6));
  }
  return values;
}

const setupBasis = setup => setup?.supportsSecondStack ? "per stack" : setup?.basis;

export function correctPairedEquipment(plan, result, selection) {
  delete result.load;
  delete result.equipmentSelection;
  delete result.equipmentStackCount;
  delete result.equipmentModel;
  const setup = equipmentMeasurement(...selectionContext(plan,result),selection);
  if (!setup) return;
  result.equipmentSelection = structuredClone(selection);
  result.equipmentModel = setup.model;
  if (setup.supportsSecondStack) result.equipmentStackCount = 2;
  const {load} = selectedNumbers(plan,setup);
  if (load != null) result.load = {value:load,unit:setup.unit,basis:setupBasis(setup)};
}

// Keep the model the user observed. An edited measurement can no longer certify
// the original pin, plate combination or cardio setting.
export function reconcileEditedEquipment(before, record) {
  if (record.exercise !== before?.exercise) delete record.actualCatalogId;
  const selection = before?.equipmentSelection;
  if (!selection) return;
  if (record.exercise !== before.exercise || record.equipment !== before.equipment ||
      record.venue !== before.venue || record.status === "skipped") {
    delete record.equipmentSelection;
    delete record.equipmentModel;
    delete record.equipmentStackCount;
    return;
  }
  const changed = key => JSON.stringify(before[key]) !== JSON.stringify(record[key]);
  if (changed("load") || changed("assistanceKg") || sides.some(side =>
      JSON.stringify(before.sides?.[side]?.load) !== JSON.stringify(record.sides?.[side]?.load))) {
    record.equipmentSelection = {profileId:selection.profileId,unit:selection.unit};
    delete record.equipmentStackCount;
  } else {
    record.equipmentSelection = {...selection};
    for (const key of ["heightCm","speedKmh","inclinePct"]) if (changed(key)) delete record.equipmentSelection[key];
  }
}

export function validRecordedEquipment(plan, record) {
  plan = variationPlan(plan,record.actualCatalogId);
  const selection = record.equipmentSelection;
  if (selection === undefined) return record.equipmentModel === undefined && record.equipmentStackCount === undefined;
  if (typeof record.equipmentModel !== "string" || !record.equipmentModel.trim() ||
      record.status === "skipped" || record.exercise !== plan.name || record.chestPin !== undefined) return false;
  const setup = equipmentMeasurement(...selectionContext(plan,record),selection);
  if (!setup) return false;
  if (record.equipmentStackCount !== undefined && (record.equipmentStackCount !== 2 || !setup.supportsSecondStack)) return false;
  if (setup.secondStack && record.equipmentStackCount !== 2) return false;
  if (record.equipmentStackCount === 2 && selectedNumbers(plan,setup).load == null && record.load != null) return false;
  return Object.entries(selectedNumbers(plan,setup)).every(([key,value]) => key === "load"
    ? record.load?.value === value && record.load.unit === setup.unit &&
      record.load.basis === (record.equipmentStackCount === 2 ? "per stack" : setup.basis)
    : record[key] === value);
}

export function setEquipment(plan, effort, selection) {
  const context = selectionContext(plan,effort);
  if (selection != null && !validEquipmentSelection(...context,selection)) return false;
  const old = effort.equipmentSelection && equipmentMeasurement(...context,effort.equipmentSelection);
  for (const key of Object.keys(selectedNumbers(plan,old))) delete effort.fields[key];
  if ((old || selection) && old?.profileId !== selection?.profileId) {
    for (const key of ["load","leftLoad","rightLoad","assistanceKg","heightCm","inclinePct","speedKmh"]) delete effort.fields[key];
    delete effort.sideUnits;
    delete effort.loadBasis;
  }
  if (!selection) {
    delete effort.equipmentSelection;
    if (old) delete effort.loadBasis;
    return true;
  }
  const measurement = equipmentMeasurement(...context,selection);
  effort.equipmentSelection = structuredClone(selection);
  const nums = selectedNumbers(plan,measurement);
  if (nums.load != null || measurement.supportsSecondStack) effort.unit = measurement.unit;
  if (measurement.supportsSecondStack && nums.load==null) delete effort.fields.load;
  if (liveKeys(plan).includes("load")) effort.loadBasis = setupBasis(measurement) ?? null;
  for (const [key,value] of Object.entries(nums)) effort.fields[key] = String(value);
  return true;
}

function withdrawConflictingSetting(plan, effort, key, value) {
  const sel = effort.equipmentSelection;
  if (!sel) return;
  const setup = equipmentMeasurement(...selectionContext(plan,effort),sel);
  const related = selectedNumbers(plan,setup);
  const changed = setup?.supportsSecondStack && ["load","unit","loadBasis"].includes(key) ||
    related[key] != null && related[key] !== liveNumber(value,false,key === "inclinePct") ||
    key === "unit" && related.load != null && setup.unit !== value ||
    key === "loadBasis" && related.load != null && setupBasis(setup) !== value;
  if (!changed) return;
  if (["speedKmh","inclinePct","heightCm"].includes(key)) delete sel[key];
  else effort.equipmentSelection = {profileId:sel.profileId,unit:sel.unit};
}

export function updateField(plan, effort, key, value) {
  if (key === "unit" && massUnit(value)) {withdrawConflictingSetting(plan,effort,key,value); effort.unit=value;}
  else if (key === "loadBasis" && liveKeys(plan).includes("load") && typeof value === "string") {
    withdrawConflictingSetting(plan,effort,key,value); effort.loadBasis=value || null;
  } else if (sides.includes(key) && plan.kind === "sided" && massUnit(value)) (effort.sideUnits ??= {})[key] = value;
  else if (key === "formBreak" && plan.kind === "hold" && (value==null || isBool(value))) effort.formBreak = value;
  else if (key === "valid" && plan.kind === "fitness-test" && (value == null || isBool(value))) effort.valid = value;
  else if (key === "venue" && plan.kind === "fitness-test" && typeof value === "string") {
    const before = selectionContext(plan,effort)[0];
    const after = stationForExercise(plan,{venue:value}).id;
    if (before !== after) setEquipment(plan,effort,null);
    effort.venue=value;
  } else if (liveKeys(plan).includes(key) || key === "reason") {
    withdrawConflictingSetting(plan,effort,key,value); effort.fields[key]=String(value);
  } else return false;
  return true;
}

export function repDetails(plan, effort, options) {
  const {index, key, value} = options;
  if (!["ready","confirm"].includes(effort.phase) || !Number.isSafeInteger(index) || index < 0 || index >= 1000) return false;
  if (plan.kind === "negatives") {
    if (key !== "lowering" && key !== "clean" || key === "clean" && value != null && !isBool(value)) return false;
    const reps = effort.negatives ??= [];
    while (reps.length <= index) reps.push({lowering:"",clean:null});
    reps[index][key] = key === "lowering" ? String(value) : value;
  } else if (plan.kind === "jumps" && ["hard","unstable",""].includes(value)) {
    effort.landingFlags = (effort.landingFlags ?? []).filter(flag => flag.jump !== index+1);
    if (value) effort.landingFlags.push({jump:index+1,kind:value});
  } else return false;
  return true;
}

export function measuredResult(plan, set, effort, {partial=false}={}) {
  const fields = effort.fields;
  const result = {ordinal:set.ordinal, plannedSetId:set.id, exercise:plan.name, equipment:plan.equipment,
    method:"entered", status:"completed"};
  if (effort.phase==="confirm" && !effort.uncertain) result.timing={source:"device-timer",
    startAt:new Date(effort.startedAt).toISOString(), endAt:new Date(effort.finishedAt).toISOString()};
  if (plan.plannedName) result.actualCatalogId = plan.catalogId;
  const setup = effort.equipmentSelection && equipmentMeasurement(...selectionContext(plan,effort),effort.equipmentSelection);
  if (setup) {
    result.equipmentSelection = structuredClone(effort.equipmentSelection);
    result.equipmentModel = setup.model;
    if (setup.supportsSecondStack && (setup.value != null || setup.secondStack || !fields.load?.trim())) result.equipmentStackCount = 2;
  }
  const basis = "loadBasis" in effort ? effort.loadBasis : setupBasis(setup) ?? plan.target?.basis ?? null;
  for (const key of liveKeys(plan)) {
    if (key === "load" && result.equipmentStackCount === 2 && selectedNumbers(plan,setup).load == null) continue;
    if (!fields[key]?.trim()) continue;
    const value = measuredNumber(key,fields[key]);
    if (value == null) return null;
    if (plan.kind === "sided") {
      const side = key.startsWith("left") ? "left" : "right";
      const part = ((result.sides ??= {})[side] ??= {});
      if (key.endsWith("Load")) part.load = {value,unit:effort.sideUnits?.[side] ?? effort.unit,basis:setup?.basis ?? basis};
      else part.reps = value;
    } else if (key === "load") result.load = {value,unit:effort.unit,basis};
    else result[key] = value;
  }
  if (!effort.interrupted && !partial) {
    if (isMeasuredBlock(plan) && !completeMeasuredResult(plan,result)) return null;
    if (plan.kind === "sided" && !sides.some(side => result.sides?.[side]?.reps != null)) return null;
    if (plan.kind === "hold" && result.holdS == null) return null;
    if (!isMeasuredBlock(plan) && !["hold","sided"].includes(plan.kind) && result.reps == null) return null;
  }
  if (result.qualifyingReps != null && result.reps != null && result.qualifyingReps > result.reps) return null;
  if (effort.negatives?.some(rep => rep.lowering.trim() && measuredNumber("loweringS",rep.lowering) == null)) return null;
  if (effort.negatives?.length) {
    if (result.reps != null && effort.negatives.slice(result.reps).some(rep => rep.lowering.trim() || rep.clean != null)) return null;
    result.negatives = effort.negatives.slice(0,result.reps ?? effort.negatives.length)
      .map(rep => ({loweringS:measuredNumber("loweringS",rep.lowering),formClean:rep.clean ?? null}));
  }
  if (effort.landingFlags?.length) {
    if (result.reps != null && effort.landingFlags.some(flag => flag.jump > result.reps)) return null;
    result.landingFlags = structuredClone(effort.landingFlags);
  }
  if (plan.kind === "hold" && effort.formBreak != null) result.formBreakFlag = effort.formBreak;
  if (effort.valid != null) result.valid = effort.valid;
  if (effort.venue?.trim()) result.venue = effort.venue.trim();
  if (effort.interrupted) result.stoppedEarly = true;
  if (fields.reason?.trim()) result.reason = fields.reason.trim();
  if (plan.plannedName || liveResultDiffers(plan,result)) result.status = "modified";
  return result;
}

export function priorEquipmentChoice(plan,entry,effort) {
  if (effort) return effort.equipmentSelection ?? null;
  const last = entry.sets.at(-1);
  const previous = last?.exercise === plan.name && last.equipmentSelection;
  if (!previous) return null;
  const selection = {profileId:previous.profileId,unit:previous.unit};
  return validEquipmentSelection(...selectionContext(plan,effort),selection) ? selection : null;
}

// A tap starts the device clock. Only the separate Save action creates a set result.
export function changeLiveEffort(session, exerciseId, setId, action, options = {}, now = Date.now()) {
  const slot = findSlot(session, exerciseId, setId);
  if (!slot || !validTime(now)) return false;
  if (action !== "discard" && (session.ui?.setEntries?.[setId] || unfinishedChestSet(session) ||
      pendingSets(session).some(item => item.source === "chest" && item.setId === setId))) return false;
  const {plan,set,entry} = slot;
  const saved = session.ui?.liveEffort;
  if (saved && (saved.exerciseId !== exerciseId || saved.setId !== setId)) return false;
  const draft = saved ?? {exerciseId,setId,phase:"ready",fields:{},unit:options.unit === "lb" ? "lb" : "kg"};
  if (!saved) {
    const selection = priorEquipmentChoice(plan,entry,null);
    if (selection) draft.equipmentSelection = selection;
  }
  if (action === "field" && draft.phase !== "active") {
    if (!updateField(plan,draft,options.key,options.value)) return false;
    if (options.key === "unit" && draft.phase === "ready") draft.unitChosen = true;
  } else if (action === "equipment" && draft.phase !== "active") {
    if (!setEquipment(plan,draft,options.selection)) return false;
  } else if (action === "rep-detail") {
    if (!repDetails(plan,draft,options)) return false;
  } else if (action === "start" && draft.phase === "ready") {
    if (Object.entries(draft.fields).some(([key,raw]) => key !== "reason" && raw.trim() && liveNumber(raw,false,key === "inclinePct") === null)) return false;
    draft.phase = "active";
    draft.startedAt = now;
    if (session.timer?.kind === "rest") session.timer = skipTimer(session.timer, now);
  } else if (["finish","interrupt"].includes(action) && draft.phase === "active") {
    draft.phase = "confirm";
    draft.finishedAt = Math.max(draft.startedAt,now);
    draft.interrupted = action === "interrupt";
    if (now<draft.startedAt) draft.uncertain=true;
    else if (options.autoRest!==false) startSetRest(session,plan,set,draft.finishedAt);
  } else if (action === "use-time" && draft.phase === "confirm") {
    const key = plan.kind === "hold" ? "holdS" : liveKeys(plan).includes("elapsedS") ? "elapsedS" : null;
    if (!key || draft.uncertain) return false;
    draft.fields[key] = String(liveSeconds(draft));
  } else if (action === "discard" && saved) {
    if (draft.phase === "confirm") clearSetRest(session,set);
    delete session.ui.liveEffort;
    return true;
  } else if (action === "save" && draft.phase === "confirm") {
    const result = measuredResult(plan,set,draft);
    if (!result || conflictingObservation(result)) return false;
    if (session.setTargets?.[setId] && liveResultDiffers(session.snapshot.exercises.find(item => item.id === exerciseId),result))
      result.status = "modified";
    if (session.ui.chestPress?.[set.id]?.phase === "ready") delete session.ui.chestPress[set.id];
    if (plan.kind === "hold") entry.formConfirmation = null;
    if (plan.kind === "jumps") entry.landingConfirmation = null;
    entry.sets.push(result);
    session.ui.recentResult={setId:set.id};
    delete session.ui.liveEffort;
    return true;
  } else return false;
  (session.ui ??= {}).liveEffort = draft;
  return true;
}

// Interrupt at the original tap, within the same transaction as the switch.
// The caller retains the confirmation draft until explicit Save or Discard.
export function interruptClock(session,now=Date.now(),settings={}) {
  const active=activeClock(session);
  if (!active) return false;
  const {exerciseId,setId,index,setIndex,source}=active;
  const plan=session.snapshot.exercises[index];
  const ok=source==="live" ? changeLiveEffort(session,exerciseId,setId,"interrupt",{autoRest:settings.autoRest},now)
    : source==="chest" && finishChestSet(session,plan,plan.sets[setIndex],now,{autoRest:settings.autoRest,interrupted:true});
  if (ok) session.cursor={view:"exercise",exerciseId,setIndex};
  return ok;
}

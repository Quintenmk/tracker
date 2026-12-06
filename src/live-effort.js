import { unfinishedChestSet } from "./chest-press.js";
import { blockResultDiffers } from "./format.js";
import { clearSetRest, skipTimer, startSetRest } from "./timer.js";

const kinds = new Map([
  ["treadmill-3x400m", "treadmill"], ["dead-hang", "hang"],
  ["calf-raise", "calf"], ["seated-calf", "calf"]
]);
const keys = {
  treadmill:["speedKmh", "inclinePct", "distanceM", "elapsedS"],
  hang:["holdS"], calf:["load", "reps"]
};
export const liveKind = plan => kinds.get(plan?.catalogId ?? plan?.variableId ?? plan?.id);
export const liveSeconds = effort => Math.round((effort.finishedAt - effort.startedAt) / 100) / 10;

export function liveResultDiffers(plan, result) {
  const kind = liveKind(plan);
  const target = plan.target;
  const shortHold = kind === "hang" && result.holdS != null && target?.value != null && result.holdS < target.value;
  const loadChanged = kind === "calf" && result.load?.value != null && target?.value != null &&
    (result.load.unit !== target.unit || result.load.value !== target.value || (result.load.basis ?? null) !== (target.basis ?? null));
  // Named workouts flag departures from their template. Legacy calf progression evaluates the measured
  // rep count of completed sets at the prescribed load, including reps below or above its range.
  const repsOutside = plan.catalogId && plan.reps && result.reps != null && (result.reps < plan.reps.min || result.reps > plan.reps.max);
  return Boolean(result.stoppedEarly || result.formBreakFlag || shortHold || loadChanged || repsOutside || blockResultDiffers(plan,result));
}

function validTime(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 253402300799999;
}

function findSlot(session, exerciseId, setId) {
  const plan = session.snapshot.exercises.find(p => p.id === exerciseId);
  const set = plan?.sets.find(s => s.id === setId);
  const entry = session.actual.exercises.find(a => a.exerciseId === exerciseId);
  if (session.status !== "draft" || !liveKind(plan) || !set || !entry || entry.sets.some(s => s.plannedSetId === setId)) return null;
  return {plan, set, entry};
}

export function validLiveEffort(session) {
  const effort = session.ui?.liveEffort;
  if (effort === undefined) return true;
  if (!effort || typeof effort !== "object") return false;
  const slot = findSlot(session, effort.exerciseId, effort.setId);
  if (!slot || !["kg","lb"].includes(effort.unit) || !effort.fields || typeof effort.fields !== "object" || Array.isArray(effort.fields)) return false;
  const allowed = keys[liveKind(slot.plan)];
  if (effort.loadBasis != null && (liveKind(slot.plan) !== "calf" || !["machine setting","added plates"].includes(effort.loadBasis))) return false;
  if (!Object.entries(effort.fields).every(([key, raw]) => (allowed.includes(key) || key === "reason") && typeof raw === "string")) return false;
  if (effort.formBreak != null && (liveKind(slot.plan) !== "hang" || typeof effort.formBreak !== "boolean")) return false;
  if (effort.phase === "ready") return effort.startedAt == null && effort.finishedAt == null && effort.interrupted == null;
  if (!validTime(effort.startedAt) || unfinishedChestSet(session)) return false;
  if (effort.phase === "active") return effort.finishedAt == null && effort.interrupted == null;
  return effort.phase === "confirm" && validTime(effort.finishedAt) && effort.finishedAt >= effort.startedAt && typeof effort.interrupted === "boolean";
}

function number(raw, integer = false) {
  const text = String(raw ?? "").normalize("NFKC").trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && (!integer || Number.isSafeInteger(n)) ? n : null;
}

// Keep input text and device timestamps in the draft; only Save creates an actual set.
export function changeLiveEffort(session, exerciseId, setId, action, options = {}, now = Date.now()) {
  const slot = findSlot(session, exerciseId, setId);
  if (!slot || !validTime(now) || unfinishedChestSet(session)) return false;
  const {plan, set, entry} = slot;
  const kind = liveKind(plan);
  const saved = session.ui?.liveEffort;
  if (saved && (saved.exerciseId !== exerciseId || saved.setId !== setId)) return false;
  const draft = saved ?? {exerciseId, setId, phase:"ready", fields:{}, unit:options.unit === "lb" ? "lb" : "kg"};
  const fields = draft.fields;
  if (action === "field" && draft.phase !== "active") {
    if (options.key === "unit" && kind === "calf" && ["kg","lb"].includes(options.value)) draft.unit = options.value;
    else if (options.key === "loadBasis" && kind === "calf" && ["","machine setting","added plates"].includes(options.value)) {
      draft.loadBasis = options.value || null;
    }
    else if (options.key === "formBreak" && kind === "hang") draft.formBreak = !!options.value;
    else if (keys[kind].includes(options.key) || options.key === "reason") fields[options.key] = String(options.value);
    else return false;
  } else if (action === "start" && draft.phase === "ready") {
    if (Object.entries(fields).some(([key,raw]) => key !== "reason" && raw.trim() && number(raw) === null)) return false;
    draft.phase = "active";
    draft.startedAt = now;
    if (session.timer?.kind === "rest") session.timer = skipTimer(session.timer, now);
  } else if (["finish","interrupt"].includes(action) && draft.phase === "active") {
    draft.phase = "confirm";
    draft.finishedAt = Math.max(draft.startedAt, now);
    draft.interrupted = action === "interrupt";
    startSetRest(session, plan, set, draft.finishedAt);
  } else if (action === "use-time" && draft.phase === "confirm" && kind !== "calf") {
    fields[kind === "hang" ? "holdS" : "elapsedS"] = String(liveSeconds(draft));
  } else if (action === "discard" && saved) {
    if (draft.phase === "confirm") clearSetRest(session, set);
    delete session.ui.liveEffort;
    return true;
  } else if (action === "save" && draft.phase === "confirm") {
    const result = {ordinal:set.ordinal, plannedSetId:set.id, exercise:plan.name, equipment:plan.equipment,
      method:"entered", status:"completed", timing:{source:"device-timer",
        startAt:new Date(draft.startedAt).toISOString(), endAt:new Date(draft.finishedAt).toISOString()}};
    for (const key of keys[kind]) {
      if (!fields[key]?.trim()) continue;
      const value = number(fields[key], key === "reps");
      if (value === null) return false;
      if (key === "load") result.load = {value,unit:draft.unit,
        basis:"loadBasis" in draft ? draft.loadBasis : plan.target?.basis ?? null};
      else result[key] = value;
    }
    if (!draft.interrupted && ((kind === "calf" && result.reps == null) ||
      (kind === "hang" && result.holdS == null) || (kind === "treadmill" && result.distanceM == null))) return false;
    if (draft.interrupted) result.stoppedEarly = true;
    if (fields.reason?.trim()) result.reason = fields.reason.trim();
    if (kind === "hang") {
      result.formBreakFlag = draft.formBreak ?? false;
      entry.formConfirmation = null;
    }
    if (liveResultDiffers(plan,result)) result.status = "modified";
    entry.sets.push(result);
    delete session.ui.liveEffort;
    return true;
  } else return false;
  (session.ui ??= {}).liveEffort = draft;
  return true;
}

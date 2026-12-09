import { clearSetRest, skipTimer, startSetRest } from "./timer.js";

const isUnit = unit => unit === "kg" || unit === "lb";
const lastCalendarTimestamp = Date.parse("9999-12-31T23:59:59.999Z");
const isTime = value => Number.isSafeInteger(value) && value >= 0 && value <= lastCalendarTimestamp;

export function isChestPress(exercise) {
  // Named workouts, legacy custom programs, and the original swappable bench slot.
  return (exercise?.catalogId ?? exercise?.variableId ?? exercise?.id) === "chest-press";
}

// Each pair comes from one printed row. Rounded kg markings vary between Matrix decals.
// Sources: Matrix Versa weight stack assembly guide (D1/D2), and part 006620-D.
const referenceKg = [4.5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 50, 54, 59, 64, 68, 73, 77, 82, 86, 91];
const standardKg = [4.5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 50, 54, 59, 63, 68, 72];
const heavyKg = [4.5, 9, 14, 18, 23, 29, 36, 43, 50, 57, 63, 70, 77, 84, 90, 97, 104];
const addOn = {kg: 2.3, lb: 5};
const stacks = {
  reference: {id: "reference", kg: referenceKg, lb: referenceKg.map((_, i) => (i + 1) * 10), addOn: null},
  "versa-standard": {id: "versa-standard", kg: standardKg, lb: standardKg.map((_, i) => (i + 1) * 10), addOn},
  "versa-heavy": {id: "versa-heavy", kg: heavyKg, lb: [10, 20, 30, 40, 50, 65, 80, 95, 110, 125, 140, 155, 170, 185, 200, 215, 230], addOn},
  manual: {id: "manual", kg: [], lb: [], addOn: null},
};
export const CHEST_STACK_IDS = Object.freeze(Object.keys(stacks));

export function snapshotChestStack(exercise, id) {
  if (CHEST_STACK_IDS.includes(id)) return structuredClone(stacks[id]);
  if (exercise.loadStepKg > 0) return {id: "custom-step", kg: [], lb: [], addOn: null, stepKg: exercise.loadStepKg};
  return structuredClone(stacks.reference);
}

export function chestStackProfile(session, exercise) {
  return session.actual.exercises.find(item => item.exerciseId === exercise.id)?.chestStack ??
    exercise.chestStack ?? snapshotChestStack(exercise);
}

export function chestStackWeights(profile, unit, selected = null) {
  if (!isUnit(unit)) return [];
  if (profile.id !== "custom-step") return profile[unit];
  const step = unit === "lb" ? profile.stepKg / 0.45359237 : profile.stepKg;
  const anchor = selected ?? step;
  const below = Math.min(20, Math.max(0, Math.ceil(anchor / step - 1e-8) - 1));
  return Array.from({length: 24}, (_, i) => i === below ? anchor :
    Number((anchor + (i - below) * step).toFixed(unit === "kg" ? 4 : 2)));
}

export function canChooseChestStack(session, exercise) {
  const actual = session.actual.exercises.find(row => row.exerciseId === exercise?.id);
  return session.status === "draft" && isChestPress(exercise) && actual?.sets.length === 0 &&
    exercise.sets.every(set => (session.ui?.chestPress?.[set.id]?.phase ?? "ready") === "ready");
}

export function chooseChestStack(state, exerciseId, id) {
  const session = state.draft;
  const exercise = session?.snapshot.exercises.find(item => item.id === exerciseId);
  if (!exercise || !canChooseChestStack(session, exercise) ||
      !(CHEST_STACK_IDS.includes(id) || id === "custom-step" && exercise.loadStepKg > 0)) return false;
  if (chestStackProfile(session, exercise).id !== id) {
    // A weight chosen against the old labels cannot move to the new stack implicitly.
    for (const set of exercise.sets) {
      const target = session.setTargets?.[set.id];
      if (target && session.ui?.chestPress?.[set.id]?.pinRow != null) {
        delete target.target;
        if (!Object.keys(target).length) delete session.setTargets[set.id];
      }
      if (session.ui?.chestPress) delete session.ui.chestPress[set.id];
    }
  }
  session.actual.exercises.find(item => item.exerciseId === exercise.id).chestStack = snapshotChestStack(exercise, id);
  if (id === "custom-step") delete state.settings.chestStackId;
  else state.settings.chestStackId = id;
  return true;
}

function pinValue(profile, row, useAddOn, unit) {
  if (!isUnit(unit) || !Number.isInteger(row) || typeof useAddOn !== "boolean" ||
      profile[unit][row] === undefined || (useAddOn && !profile.addOn)) return null;
  return Number((profile[unit][row] + (useAddOn ? profile.addOn[unit] : 0)).toFixed(2));
}

export function validChestStack(profile, exercise) {
  if (!profile || !isChestPress(exercise) || !(CHEST_STACK_IDS.includes(profile.id) ||
      profile.id === "custom-step" && exercise.loadStepKg > 0)) return false;
  const expected = snapshotChestStack(exercise, profile.id);
  return ["kg","lb"].every(unit => Array.isArray(profile[unit]) && profile[unit].length === expected[unit].length &&
    profile[unit].every((n, i) => n === expected[unit][i]) && profile.addOn?.[unit] === expected.addOn?.[unit]) &&
    (expected.addOn !== null || profile.addOn === null) && profile.stepKg === expected.stepKg;
}

export function validChestPin(pin, profile, load) {
  const value = pin && load && pinValue(profile, pin.row, pin.addOn, load.unit);
  return value != null && pin.profileId === profile.id && value === load.value;
}

export function chestWeightValue(raw) {
  const normal = String(raw ?? "").normalize("NFKC").trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(normal)) return null;
  const value = Number(normal);
  return Number.isFinite(value) ? value : null;
}

export function chestRepValue(raw) {
  const value = chestWeightValue(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function freshState(weight = "", unit = "kg") {
  return {phase: "ready", weight, unit, reps: "", startedAt: null, finishedAt: null};
}

function actualSets(session, exercise) {
  return session.actual.exercises.find(item => item.exerciseId === exercise.id)?.sets ?? [];
}

export function unfinishedChestSet(session) {
  const entry = Object.entries(session.ui?.chestPress ?? {}).find(([, draft]) =>
    draft.phase === "active" || draft.phase === "confirm");
  if (!entry) return null;
  const [id, draft] = entry;
  for (const exercise of session.snapshot.exercises.filter(isChestPress)) {
    const setIndex = exercise.sets.findIndex(set => set.id === id);
    if (setIndex >= 0 && !actualSets(session, exercise).some(row => row.plannedSetId === id)) {
      return {exerciseId: exercise.id, setIndex, phase: draft.phase};
    }
  }
  return null;
}

export function chestSetState(session, exercise, set, preferredUnit = "kg") {
  const sets = actualSets(session, exercise);
  const actual = sets.find(item => item.plannedSetId === set.id);
  if (actual) {
    return {...freshState(String(actual.load?.value ?? ""), actual.load?.unit ?? preferredUnit),
      ...(actual.chestPin ? {pinRow: actual.chestPin.row, addOn: actual.chestPin.addOn} : {}),
      phase: "saved", reps: String(actual.reps ?? ""),
      startedAt: actual.timing ? Date.parse(actual.timing.startAt) : null,
      finishedAt: actual.timing ? Date.parse(actual.timing.endAt) : null};
  }
  const working = session.ui?.chestPress?.[set.id];
  if (working) return {...working};
  const target = session.setTargets?.[set.id]?.target ?? exercise.target;
  if (target?.value != null && isUnit(target.unit)) return freshState(String(target.value), target.unit);
  // Only an explicitly logged load from this exercise can suggest a pin for the next set.
  const prior = sets.filter(item => item.ordinal < set.ordinal && item.exercise === exercise.name &&
    item.method === "entered" && ["completed", "modified"].includes(item.status) &&
    item.load?.value != null && isUnit(item.load.unit)).sort((a, b) => b.ordinal - a.ordinal)[0];
  return {...freshState(String(prior?.load.value ?? ""), prior?.load.unit ?? preferredUnit),
    ...(prior?.chestPin ? {pinRow: prior.chestPin.row, addOn: prior.chestPin.addOn} : {})};
}

function canWrite(session, exercise, set) {
  return session.status === "draft" && isChestPress(exercise) && session.snapshot.exercises.some(plan =>
    plan.id === exercise.id && isChestPress(plan) && plan.sets.some(row => row.id === set.id && row.ordinal === set.ordinal));
}

function write(session, set, entry) {
  ((session.ui ??= {}).chestPress ??= {})[set.id] = entry;
  return true;
}

export function setChestWeight(session, exercise, set, raw, unit) {
  const entry = chestSetState(session, exercise, set, unit);
  if (!canWrite(session, exercise, set) || !isUnit(unit) || !["ready", "confirm"].includes(entry.phase)) return false;
  delete entry.pinRow;
  delete entry.addOn;
  return write(session, set, {...entry, weight: String(raw ?? ""), unit});
}

export function setChestPin(session, exercise, set, row, addOn, unit) {
  const entry = chestSetState(session, exercise, set, unit);
  if (!canWrite(session, exercise, set) || !["ready", "confirm"].includes(entry.phase)) return false;
  const value = pinValue(chestStackProfile(session, exercise), row, addOn, unit);
  if (value === null) return false;
  return write(session, set, {...entry, pinRow: row, addOn, weight: String(value), unit});
}

export function setChestReps(session, exercise, set, raw) {
  const entry = chestSetState(session, exercise, set);
  if (!canWrite(session, exercise, set) || entry.phase !== "confirm") return false;
  return write(session, set, {...entry, reps: String(raw ?? "")});
}

export function startChestSet(session, exercise, set, preferredUnit = "kg", now = Date.now()) {
  const entry = chestSetState(session, exercise, set, preferredUnit);
  if (["active","confirm"].includes(session.ui?.liveEffort?.phase)) return false;
  if (!canWrite(session, exercise, set) || entry.phase !== "ready" || !isTime(now) ||
      !isUnit(entry.unit) || chestWeightValue(entry.weight) == null) return false;
  for (const [id, draft] of Object.entries(session.ui?.chestPress ?? {})) {
    // The alternate manual logger may already have resolved an old station draft.
    if (session.actual.exercises.some(item => item.sets.some(row => row.plannedSetId === id))) {
      delete session.ui.chestPress[id];
    } else if (draft.phase !== "ready") return false;
  }
  if (session.timer?.kind === "rest") session.timer = skipTimer(session.timer, now);
  if (session.ui?.liveEffort?.setId === set.id && session.ui.liveEffort.phase === "ready") delete session.ui.liveEffort;
  return write(session, set, {...entry, phase: "active", startedAt: now});
}

export function finishChestSet(session, exercise, set, now = Date.now()) {
  const entry = chestSetState(session, exercise, set);
  if (!canWrite(session, exercise, set) || entry.phase !== "active" || !isTime(now)) return false;
  const finishedAt = Math.max(entry.startedAt, now);
  startSetRest(session, exercise, set, finishedAt);
  return write(session, set, {...entry, phase: "confirm", finishedAt});
}

function loadDiffers(load, target) {
  if (target?.value == null) return false;
  if (load.unit === target.unit) return load.value !== target.value;
  const asKg = item => item.unit === "lb" ? item.value * 0.45359237 : item.value;
  const actualKg = asKg(load);
  const targetKg = asKg(target);
  return Math.abs(actualKg - targetKg) > Number.EPSILON * Math.max(actualKg, targetKg, 1) * 4;
}

export function saveChestSet(session, exercise, set) {
  const entry = chestSetState(session, exercise, set);
  const value = chestWeightValue(entry.weight);
  const reps = chestRepValue(entry.reps);
  if (!canWrite(session, exercise, set) || entry.phase !== "confirm" || value == null || reps == null) return false;
  const load = {value, unit: entry.unit, basis: exercise.target?.basis ?? null};
  const original = session.snapshot.exercises.find(item => item.id === exercise.id);
  const differs = plan => (plan.reps && (reps < plan.reps.min || reps > plan.reps.max)) || loadDiffers(load, plan.target);
  actualSets(session, exercise).push({
    plannedSetId: set.id, ordinal: set.ordinal, exercise: exercise.name, equipment: exercise.equipment,
    status: differs(exercise) || differs(original) ? "modified" : "completed",
    method: "entered", reps, load,
    ...(entry.pinRow !== undefined ? {chestPin: {profileId: chestStackProfile(session, exercise).id,
      row: entry.pinRow, addOn: entry.addOn}} : {}),
    timing: {startAt: new Date(entry.startedAt).toISOString(), endAt: new Date(entry.finishedAt).toISOString(),
      source: "device-timer"},
  });
  delete session.ui.chestPress[set.id];
  return true;
}

export function discardChestSet(session, exercise, set) {
  if (!canWrite(session, exercise, set) || !session.ui?.chestPress?.[set.id]) return false;
  if (!actualSets(session, exercise).some(row => row.plannedSetId === set.id)) clearSetRest(session, set);
  delete session.ui.chestPress[set.id];
  return true;
}

// Drafts may contain unfinished typed text. Only Start and Save require valid numbers.
export function validChestDrafts(session) {
  if (session.ui != null && (typeof session.ui !== "object" || Array.isArray(session.ui))) return false;
  const ended = session.ui?.endedExercises;
  if (ended !== undefined && (!Array.isArray(ended) || !ended.every(id => session.snapshot.exercises.some(item => item.id === id)))) return false;
  const drafts = session.ui?.chestPress;
  if (drafts === undefined) return true;
  if (drafts === null || typeof drafts !== "object" || Array.isArray(drafts)) return false;
  const plans = new Map(session.snapshot.exercises.filter(isChestPress).flatMap(exercise => exercise.sets.map(set => [set.id, exercise])));
  let running = 0;
  return Object.entries(drafts).every(([id, draft]) => {
    if (!plans.has(id) || !draft || !isUnit(draft.unit) || typeof draft.weight !== "string" ||
        typeof draft.reps !== "string") return false;
    if (draft.pinRow !== undefined || draft.addOn !== undefined) {
      const value = pinValue(chestStackProfile(session, plans.get(id)), draft.pinRow, draft.addOn, draft.unit);
      if (value === null || value !== chestWeightValue(draft.weight)) return false;
    }
    if (draft.phase === "ready") return draft.startedAt === null && draft.finishedAt === null && draft.reps === "";
    if (++running > 1 || !isTime(draft.startedAt)) return false;
    if (draft.phase === "active") return chestWeightValue(draft.weight) !== null && draft.finishedAt === null && draft.reps === "";
    return draft.phase === "confirm" && isTime(draft.finishedAt) && draft.finishedAt >= draft.startedAt;
  });
}

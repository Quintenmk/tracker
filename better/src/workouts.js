import {closeOrigins} from "./coach-fields.js";
import { exerciseCatalog } from "./programs.js";

const itemId = /^item-[a-zA-Z0-9-]+$/;
const workoutId = /^workout-[a-zA-Z0-9-]+$/;
const metricKeys = new Set(["distanceM", "elapsedS", "speedKmh", "inclinePct", "distanceCm", "strictReps"]);
const isTimed = item => item.kind === "cardio" || item.kind === "fitness-test";
const int = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const measurement = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

export function listWorkouts(state, {includeArchived = false, includeLegacyCopies = false} = {}) {
  return (state.workouts ?? []).filter(workout =>
    (includeArchived || !workout.archived) &&
    (includeLegacyCopies || workout.version > 1 || !workout.id.startsWith("workout-legacy-")));
}

export function workoutById(state, id) {
  return (state.workouts ?? []).find(workout => workout.id === id);
}

function workoutName(name) {
  const title = typeof name === "string" ? name.trim() : "";
  if (!title || title.length > 80) throw new RangeError("Enter a workout name of 1–80 characters.");
  return title;
}

export function createWorkoutItem(entry, overrides = {}) {
  return {
    id: `item-${crypto.randomUUID()}`, catalogId: entry.id, sets: entry.sets ?? 1,
    repsMin: entry.repsMin ?? null, repsMax: entry.repsMax ?? null,
    restS: entry.restMinS ?? 0, loadStepKg: null,
    ...(entry.distanceM == null ? {} : {distanceM: entry.distanceM}),
    ...(entry.durationS == null ? {} : {durationS: entry.durationS}),
    ...(entry.inclinePct == null ? {} : {inclinePct: entry.inclinePct}),
    ...overrides,
  };
}

function itemValues(raw, entry, identity) {
  const {
    sets = entry.sets ?? 1,
    repsMin = entry.repsMin ?? null, repsMax = entry.repsMax ?? null,
    restS = 0, loadStepKg = null, distanceM, durationS, inclinePct,
  } = raw;
  const fields = [distanceM, durationS, inclinePct];
  const load = raw.targetLoad;
  if (load !== undefined && (!load || entry.load?.[0] !== "kg" ||
      !["kg", "lb"].includes(load.unit) || load.basis !== entry.load[1] || (load.basis === "assistance" && load.unit !== "kg") ||
      !measurement(load.value, 0, 100000))) {
    throw new RangeError("Check the target weight, unit and equipment load basis.");
  }
  if (!int(sets, 1, 50)
    || (entry.repsMin == null ? repsMin !== null || repsMax !== null
      : !int(repsMin, 1, 500) || !int(repsMax, repsMin, 500))
    || !int(restS, 0, 3600)
    || (loadStepKg != null && !(entry.load?.[0] === "kg" && measurement(loadStepKg, 0.0001, 1000)))
    || (!isTimed(entry) && fields.some((value, i) => value != null && !(i === 1 && entry.kind === "hold")))
    || (distanceM != null && !measurement(distanceM, 0.001, 1_000_000))
    || (durationS != null && !measurement(durationS, 0.001, 86_400))
    || (inclinePct != null && !measurement(inclinePct, 0, 40))) {
    throw new RangeError("Check the exercise sets, reps, rest, load step, or activity targets.");
  }
  return {
    id: identity, catalogId: entry.id, sets, repsMin, repsMax, restS, loadStepKg,
    ...(distanceM == null ? {} : {distanceM}),
    ...(durationS == null ? {} : {durationS}),
    ...(inclinePct == null ? {} : {inclinePct}),
    ...(load === undefined ? {} : {targetLoad: {value: load.value, unit: load.unit, basis: load.basis}}),
  };
}

export function validateWorkoutItems(items, catalogue, {generateIds = false} = {}) {
  if (!Array.isArray(items) || items.length > 40) throw new RangeError("Use up to 40 exercise or activity items per workout.");
  const choices = new Map(catalogue.map(entry => [entry.id, entry]));
  const ids = new Set();
  return items.map(raw => {
    const entry = choices.get(raw?.catalogId);
    if (!entry || (isTimed(entry) && !entry.metrics?.every(key => metricKeys.has(key)))) {
      throw new RangeError("Choose an existing exercise or activity.");
    }
    const id = raw.id ?? (generateIds ? createWorkoutItem(entry).id : undefined);
    if (typeof id !== "string" || !itemId.test(id) || id.length > 100 || ids.has(id)) {
      throw new RangeError("Each item needs a separate workout item ID.");
    }
    ids.add(id);
    return itemValues(raw, entry, id);
  });
}

export function validateStoredWorkout(workout, catalogue) {
  if (!(typeof workout?.id === "string" && workoutId.test(workout.id) && workout.id.length <= 100
    && int(workout.version, 1, Number.MAX_SAFE_INTEGER)
    && (workout.archived === undefined || typeof workout.archived === "boolean")
    && workout.name === workoutName(workout.name))) throw new RangeError("Check the saved workout details.");
  validateWorkoutItems(workout.items, catalogue);
  return workout;
}

export function createWorkout(state, {name, items}) {
  const title = workoutName(name);
  const contents = validateWorkoutItems(items, exerciseCatalog(state), {generateIds: true});
  const workout = {id: `workout-${crypto.randomUUID()}`, name: title, version: 1, items: contents};
  (state.workouts ??= []).push(workout);
  return workout;
}

export function updateWorkout(state, id, {name, items}, expectedVersion) {
  const workout = workoutById(state, id);
  if (!workout || workout.archived) throw new RangeError("Choose an active workout.");
  if (expectedVersion !== undefined && expectedVersion !== workout.version) {
    throw new RangeError("This workout changed. Reopen it before editing.");
  }
  const title = workoutName(name);
  const contents = validateWorkoutItems(items, exerciseCatalog(state), {generateIds: true});
  if (workout.name !== title || JSON.stringify(workout.items) !== JSON.stringify(contents)) {
    closeOrigins(state,workout,contents);
    Object.assign(workout, {name: title, items: contents, version: workout.version + 1});
  }
  return workout;
}

export function removeWorkout(state, id) {
  const workout = workoutById(state, id);
  if (!workout || workout.archived) return false;
  workout.archived = true;
  return true;
}

export function restoreWorkout(state,id) {
  const plan=workoutById(state,id);
  if (!plan?.archived) return false;
  validateStoredWorkout(plan,exerciseCatalog(state));
  delete plan.archived;
  return true;
}

export function migrateLegacyWorkoutTemplates(state) {
  const catalogue = exerciseCatalog(state);
  const choices = new Map(catalogue.map(entry => [entry.id, entry]));
  const known = new Set((state.workouts ?? []).map(workout => workout.id));
  const additions = [];
  for (const program of state.programs ?? []) {
    const identity = /^[a-zA-Z0-9-]{1,60}$/.test(program.key ?? "") ? program.key : program.id;
    for (const day of ["Push", "Pull", "Legs"]) {
      const source = program.days?.[day];
      if (!source || (!source.run && !source.exercises?.length)) continue;
      const id = `workout-legacy-${identity}-${day.toLowerCase()}`;
      if (known.has(id)) continue;
      const run = ["treadmill-warm-up", "treadmill-4x400m", "treadmill-cool-down"].map(catalogId => ({catalogId}));
      const items = source.run ? [...run, ...source.exercises] : source.exercises;
      if (!items.every(item => choices.has(item.catalogId))) continue;
      const suffix = ` · ${day}`;
      const name = `${program.name.slice(0, 80 - suffix.length)}${suffix}`;
      const moved = items.map((item, index) => {
        const entry = choices.get(item.catalogId);
        const migratedId = `item-legacy-${identity}-${day.toLowerCase()}-${index + 1}`;
        return createWorkoutItem(entry, {
          ...item,
          id: migratedId,
          restS: item.restMinS ?? entry.restMinS ?? 0,
          loadStepKg: null,
        });
      });
      additions.push({id, name, version: 1, items: validateWorkoutItems(moved, catalogue)});
      known.add(id);
    }
  }
  if (additions.length) (state.workouts ??= []).push(...additions);
  return additions.length;
}

export function workoutLoadOptions(currentLoadKg, stepKg) {
  if (!Number.isFinite(currentLoadKg) || currentLoadKg <= 0 || !Number.isFinite(stepKg) || stepKg <= 0) return [];
  const stepsBelow = Math.min(37, Math.max(0, Math.ceil(currentLoadKg / stepKg - 1e-10) - 1));
  return Array.from({length: stepsBelow + 3}, (_, i) =>
    Number((currentLoadKg + (i - stepsBelow) * stepKg).toFixed(8))).filter(value => value > 0);
}

export function namedWorkoutSnapshot(state, workout) {
  const choices = new Map(exerciseCatalog(state).map(entry => [entry.id, entry]));
  const variables = [];
  const exercises = workout.items.map(item => {
    const entry = choices.get(item.catalogId);
    const {name, equipment, load, key} = entry;
    const target = item.targetLoad ?? (load ? {
      value: entry.kind === "hold" ? item.durationS ?? null : null, unit: load[0], basis: load[1],
    } : null);
    if (target) variables.push({id: item.id, name, ...target, step: target.unit === "lb" ? null : item.loadStepKg,
      ...(key ? {catalogKey: key} : {})});
    return {
      id: item.id, catalogId: entry.id, name, equipment, target, variableId: target ? item.id : null,
      ...(key ? {catalogKey: key} : {}),
      setCount: item.sets,
      sets: Array.from({length: item.sets}, (_, index) => ({id: `${item.id}-${index + 1}`, ordinal: index + 1})),
      reps: item.repsMin == null ? null : {min: item.repsMin, max: item.repsMax, aim: item.repsMin},
      restS: {min: item.restS, max: item.restS}, loadStepKg: item.loadStepKg,
      ...Object.fromEntries(["kind", "category", "cue", "instruction", "sideUnit", "timeRangeS", "loweringS", "substitutions", "testKind", "metrics"]
        .filter(field => entry[field] !== undefined).map(field => [field, entry[field]])),
      ...Object.fromEntries(["distanceM", "durationS", "inclinePct"].filter(field => item[field] !== undefined)
        .map(field => [field, item[field]])),
    };
  });
  return structuredClone({
    workout: {id: workout.id, name: workout.name, version: workout.version},
    pullUpPhase: 1, variables, run: {mode: "none", segments: []}, exercises, scheduledTests: [],
  });
}

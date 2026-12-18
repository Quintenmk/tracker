import { classifyResult } from "./result-quality.js";
import { compareSessions, hasRecordedDate, effortValue, validTrainingDate } from "./chronology.js";
import { requireClear, activeClock, recoverPausedClock, PendingSetError } from "./pending-sets.js";
import {
  DEFAULT_PROGRAM_ID, exerciseCatalog, EXERCISE_SPECS, getProgramSettings, isProgramDayConfigured,
  listPrograms, NEGATIVES, PROGRAM_DAYS, selectedProgram, STRICT,
} from "./programs.js";
import { namedWorkoutSnapshot, workoutById } from "./workouts.js";
import { defaultChestStack, isChestPress, snapshotChestStack } from "./chest-press.js";

const PLAN_VERSION = "2026-12-04";
const WORKOUTS = PROGRAM_DAYS;
const TESTS = {
  "run-1000m": {name: "1000 m run", unit: "s", lower: true},
  "pull-ups": {name: "Pull-ups", unit: "reps", lower: false},
  "long-jump": {name: "Standing long jump", unit: "cm", lower: false},
  "sprint-50m": {name: "50 m sprint", unit: "s", lower: true},
};
export const SCORE_ROWS = Object.freeze([
  [100, 197, 19, 273, 6.7], [95, 202, 18, 268, 6.8], [90, 207, 17, 263, 6.9],
  [85, 214, 16, 256, 7.0], [80, 222, 15, 248, 7.1], [78, 227, null, 244, 7.3],
  [76, 232, 14, 240, 7.5], [74, 237, null, 236, 7.7], [72, 242, 13, 232, 7.9],
  [70, 247, null, 228, 8.1], [68, 252, 12, 224, 8.3], [66, 257, null, 220, 8.5],
  [64, 262, 11, 216, 8.7], [62, 267, null, 212, 8.9], [60, 272, 10, 208, 9.1],
  [50, 292, 9, 203, 9.3], [40, 312, 8, 198, 9.5], [30, 332, 7, 193, 9.7],
  [20, 352, 6, 188, 9.9], [10, 372, 5, 183, 10.1],
].map(row => Object.freeze(row)));

export const DAYS = WORKOUTS;
export const SCORE_STANDARD = "Men, years 1–2";

const VARIABLE_SPECS = [
  ["run-speed", "Run speed", "km/h", null, 0.2],
  ["pec-fly", "Pec fly machine", "kg", "machine setting"],
  ["incline-press", "Incline dumbbell press", "kg", "per hand"],
  ["flat-bench", "Flat bench", "kg", "barbell total", 2.5],
  ["chest-press", "Machine chest press", "kg", "machine setting"],
  ["shoulder-press", "Seated dumbbell shoulder press", "kg", "per hand"],
  ["lateral-raise", "Lateral raises", "kg", "per hand"],
  ["pushdown", "Tricep rope pushdown", "kg", "cable stack"],
  ["dead-hang", "Dead hang", "s", null, 1],
  ["flexed-hang", "Flexed-arm hang", "s", null, 1],
  ["pull-up-assistance", "Assisted pull-up machine", "kg", "assistance", 5],
  ["row", "Dumbbell row", "kg", "per hand"],
  ["box", "Box jumps", "cm", null, 5],
  ["back-squat", "Back squat", "kg", "barbell total", 2.5],
  ["goblet-squat", "Goblet squat", "kg", "single dumbbell"],
  ["rdl", "Romanian deadlift", "kg", "barbell total", 2.5],
  ["split-squat", "Bulgarian split squat", "kg", "per hand"],
  ["leg-curl", "Leg curl machine", "kg", "machine setting"],
  ["calf-raise", "Calf raises", "kg", "machine setting"],
];
const EXERCISES_BY_ID = new Map([...Object.values(EXERCISE_SPECS).flat(), NEGATIVES, STRICT]
  .map(spec => [spec[0], spec]));

export function exerciseInstruction(id, name) {
  const spec = EXERCISES_BY_ID.get(id);
  if (!spec) return null;
  const [, defaultName] = spec;
  const {instruction, alternatives = [], substitutions = []} = spec.at(-1);
  const selected = name?.trim().toLowerCase();
  if (!selected || selected === defaultName.toLowerCase()) return instruction;
  const variant = [...alternatives, ...substitutions].find(option => option.name.toLowerCase() === selected);
  return variant?.instruction ?? null;
}

export function createState() {
  return {
    settings: {
      variables: VARIABLE_SPECS.map(([id, name, unit, basis, step = null]) => ({
        id, name, value: null, unit, basis, step,
      })),
      pullUpPhase: 1,
      variants: {chest: "flat-bench", squat: "back-squat"},
      selectedScoreStandard: null,
    },
    draft: null, pausedDrafts: [], sessions: [], painReports: [], weekDecisions: [], suggestionStates: {},
    variableHistory: [], baselineTests: [], independentTests: [], anchorDate: null, nextSessionNumber: 1,
    programs: [], customExercises: [], workouts: [],
  };
}

export function localDate(date = new Date()) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((value, i) => String(value).padStart(i ? 2 : 4, "0")).join("-");
}

const completed = (set) => set?.status === "completed";
const attempted = (set) => completed(set) || set?.status === "modified";
const numeric = (value) => typeof value === "number" && Number.isFinite(value);
const variable = (variables, id) => variables.find((entry) => entry.id === id);
const intervalTargets = (session) => session.snapshot.run.segments.filter(({kind}) => kind === "interval");
const targetSpeed = (session) => session ? intervalTargets(session)[0]?.speedKmh : null;
const openLowerLegPain = (pain) => /shin|knee|calf|calves/i.test(pain?.location ?? "");
const sessionProgram = (session) => session.snapshot.program?.id ?? DEFAULT_PROGRAM_ID;
const selectedId = (state) => state.settings.programId ?? DEFAULT_PROGRAM_ID;
const programAnchor = (state, id) =>
  id === DEFAULT_PROGRAM_ID ? state.anchorDate : getProgramSettings(state, id)?.anchorDate;

function weekOf(anchor, date) {
  const difference = Date.parse(date) - Date.parse(anchor ?? date);
  return Math.max(1, Math.floor(difference / 604_800_000) + 1);
}

export function trainingSchedule(state, now = new Date(), programId = selectedId(state)) {
  const anchor = programAnchor(state, programId);
  const week = weekOf(anchor, localDate(now));
  const program = getProgramSettings(state, programId);
  const hasRuns = programId === DEFAULT_PROGRAM_ID || Object.values(program?.days ?? {}).some(day => day.run);
  const testWeek = hasRuns && week % 4 === 0;
  const inThisWeek = session => sessionProgram(session) === programId && session.snapshot.run.mode !== "none"
    && weekOf(anchor, session.trainingDate) === week;
  const testDue = testWeek && !(state.sessions.some(inThisWeek) || state.pausedDrafts?.some(inThisWeek)
    || (state.draft && inThisWeek(state.draft)));
  return {week, testWeek, testDue};
}

function snapshotExercises(settings, day) {
  const specs = [...EXERCISE_SPECS[day]];
  if (day === "Pull" && settings.pullUpPhase === 2) specs.push(NEGATIVES);
  if (day === "Pull" && settings.pullUpPhase === 3) specs.unshift(STRICT);
  return specs.map(([id, name, equipment, setCount, reps, rest, extra = {}]) => {
    const {alternatives = [], instruction, ...details} = extra;
    const defaultVariant = {name, equipment, variableId: id, instruction};
    if ("variableId" in details) defaultVariant.variableId = details.variableId;
    const variants = [defaultVariant, ...alternatives];
    const selected = variants.find((variant) => variant.variableId === settings.variants[id]) ?? defaultVariant;
    const setting = variable(settings.variables, selected.variableId);
    const target = setting ? {value: setting.value, unit: setting.unit, basis: setting.basis} : null;
    const sets = Array.from({length: setCount}, (_, i) => ({id: `${id}-${i + 1}`, ordinal: i + 1}));
    return {
      id, setCount, reps: reps && {min: reps[0], max: reps.at(-1), aim: reps[0]},
      restS: {min: rest[0], max: rest.at(-1)}, ...details, ...selected,
      equipment: id === "box" && numeric(target?.value) ? `${target.value} cm box` : selected.equipment,
      target, sets,
      ...(variants.length > 1 ? {alternatives: variants.filter((variant) => variant !== selected)} : {}),
    };
  });
}

function snapshotCustomExercises(program, day, catalogue) {
  const byId = new Map(catalogue.map(entry => [entry.id, entry]));
  return program.days[day].exercises.map(slot => {
    const entry = byId.get(slot.catalogId);
    const setting = variable(program.variables, entry.id);
    const target = setting ? {value: setting.value, unit: setting.unit, basis: setting.basis} : null;
    const equipment = entry.id === "box" && numeric(target?.value) ? `${target.value} cm box` : entry.equipment;
    const sets = Array.from({length: slot.sets}, (_, i) => ({id: `${entry.id}-${i + 1}`, ordinal: i + 1}));
    return {
      id: entry.id, setCount: slot.sets, name: entry.name, equipment, target, sets,
      ...(entry.key ? {catalogKey: entry.key} : {}),
      reps: slot.repsMin == null ? null : {min: slot.repsMin, max: slot.repsMax, aim: slot.repsMin},
      restS: {min: slot.restMinS ?? entry.restMinS, max: slot.restMaxS ?? entry.restMaxS},
      variableId: setting?.id ?? null,
      ...Object.fromEntries(["kind", "cue", "instruction", "sideUnit", "timeRangeS", "loweringS", "substitutions"]
        .filter(key => entry[key] !== undefined).map(key => [key, entry[key]])),
    };
  });
}

function snapshotRun(settings, test, enabled = true) {
  if (!enabled) return {mode: "none", segments: []};
  const segments = [{id: "warm-up", kind: "warm-up", durationS: 300, speedRangeKmh: {min: 8, max: 9}, inclinePct: 1}];
  if (test) {
    segments.push({id: "test-1000m", kind: "test", distanceM: 1000, inclinePct: 1});
  } else {
    const speedKmh = variable(settings.variables, "run-speed").value;
    for (let ordinal = 1; ordinal <= 4; ordinal += 1) {
      segments.push({
        id: `interval-${ordinal}`, kind: "interval", ordinal, distanceM: 400, speedKmh,
        inclinePct: 1, stopped: false, slowed: false, heldRails: false,
      });
      if (ordinal !== 4) segments.push({
        id: `recovery-${ordinal}`, kind: "recovery", ordinal, durationS: 120, approxSpeedKmh: 5,
      });
    }
  }
  segments.push({id: "cool-down", kind: "cool-down", durationRangeS: {min: 180, max: 300}});
  return {
    mode: test ? "test" : "intervals", inclinePct: 1,
    cue: "Step onto the side rails while the belt changes speed.", segments,
  };
}

export function startSession(state, day, now = new Date()) {
  if (state.draft) return state.draft;
  if (!WORKOUTS.includes(day)) throw new RangeError("Choose Push, Pull or Legs.");
  const program = selectedProgram(state);
  if (!isProgramDayConfigured(program, day)) throw new RangeError("Set up this workout day before starting it.");
  const settings = getProgramSettings(state, program.id);
  evaluateClosedWeeks(state, now);
  const enabled = program.days[day].run;
  const {testDue} = trainingSchedule(state, now, program.id);
  const test = enabled && testDue;
  const custom = program.id !== DEFAULT_PROGRAM_ID;
  const snapshot = structuredClone({
    pullUpPhase: settings.pullUpPhase,
    variables: settings.variables,
    run: snapshotRun(settings, test, enabled),
    exercises: custom ? snapshotCustomExercises(program, day, exerciseCatalog(state)) : snapshotExercises(settings, day),
    scheduledTests: test ? ["run-1000m"] : [],
    ...(custom ? {program: {
      id: program.id, key: program.key, name: program.name, version: program.version,
      runEnabled: Object.values(program.days).some(item => item.run),
    }} : {}),
  });
  return openDraft(state, day, snapshot, custom ? `program-v${program.version}` : PLAN_VERSION, now);
}

export function startNamedSession(state, workoutId, now = new Date()) {
  if (state.draft) return state.draft;
  const workout = workoutById(state, workoutId);
  if (!workout || workout.archived || !workout.items.length) {
    throw new RangeError("Add at least one exercise or activity to start this workout.");
  }
  const session=openDraft(state, "Workout", namedWorkoutSnapshot(state, workout), `workout-v${workout.version}`, now);
  for(const origin of state.coachOrigins ?? []) {
    if(origin.workoutId!==workout.id || origin.until!==null || origin.from>workout.version) continue;
    const {decisionId,itemId,field}=origin;
    (state.startOrigins??=[]).push({transferId:session.transferId,workoutId:workout.id,version:workout.version,decisionId,itemId,field});
  }
  return session;
}

function openDraft(state, day, snapshot, planVersion, now) {
  for (const exercise of snapshot.exercises.filter(isChestPress)) {
    exercise.chestStack = snapshotChestStack(exercise, defaultChestStack(state));
  }
  const number = state.nextSessionNumber++;
  state.draft = {
    id: `session-${number}`, number, day, trainingDate: localDate(now), startedAt: now.toISOString(),
    transferId: crypto.randomUUID(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    planVersion, status: "draft", revision: 1, editHistory: [], snapshot,
    inputs: {}, cursor: null,
    actual: {
      run: {status: snapshot.run.mode === "none" ? "not-recorded" : "missing", segments: []},
      exercises: snapshot.exercises.map((exercise) => ({exerciseId: exercise.id, sets: []})),
      pain: {reported: null}, notes: null, tests: [], effort: null, bodyweightKg: null,
    },
  };
  return state.draft;
}

export function pauseSession(state) {
  if (!state.draft) return null;
  if (activeClock(state.draft)) throw new PendingSetError();
  const draft = state.draft;
  (state.pausedDrafts ??= []).push(draft);
  state.draft = null;
  return draft;
}

export function resumeSession(state, id) {
  if (state.draft) return null;
  const paused = state.pausedDrafts ?? [];
  const index = paused.findIndex((draft) => draft.id === id);
  if (index < 0) return null;
  [state.draft] = paused.splice(index, 1);
  recoverPausedClock(state.draft);
  return state.draft;
}

export function removePausedSession(state, id) {
  const paused = state.pausedDrafts ?? [];
  const index = paused.findIndex(draft => draft.id === id);
  if (index < 0) return false;
  releaseCalendarSlot(state,paused[index]);
  paused.splice(index, 1);
  return true;
}

function releaseCalendarSlot(state, session) {
  if (!session.transferId) return;
  if(state.startOrigins) state.startOrigins=state.startOrigins.filter(row=>row.transferId!==session.transferId);
  const slot = state.calendarSlots?.find(item => item.sessionTransferId === session.transferId);
  if (slot) delete slot.sessionTransferId;
}

export function discardActiveSession(state, id, transferId) {
  if (!state.draft || state.draft.id !== id || state.draft.transferId !== transferId) return false;
  releaseCalendarSlot(state,state.draft);
  state.draft = null;
  return true;
}

function setRows(session, exerciseId) {
  const plan = session.snapshot.exercises.find((exercise) => exercise.id === exerciseId);
  const entry = session.actual.exercises.find((exercise) => exercise.exerciseId === exerciseId);
  return {plan, entry, sets: plan?.sets.map(({id}) => entry?.sets.find((set) => set.plannedSetId === id)) ?? []};
}

function matchesLoad(actual, target) {
  return numeric(target?.value) && actual?.value === target.value && actual.unit === target.unit && actual.basis === target.basis;
}

const matchesExercise = (set, plan) => set.exercise === plan.name && set.equipment === plan.equipment;

function blockedSet(set, index) {
  const label = `set ${index + 1}`;
  if (!set) return `${label} was not recorded`;
  if (set.status === "skipped") return `${label} was skipped`;
  if (set.status === "modified") return `${label} was modified`;
  return `${label} has missing or incompatible values`;
}

function classifyStrength(session, id) {
  const {plan, sets, entry} = setRows(session, id);
  if (!plan) return {};
  if (plan.kind === "hold") {
    const failed = sets.some((set) => attempted(set) && set.formBreakFlag === true);
    const heldTarget = (set) => completed(set) && numeric(set.holdS) && set.holdS >= plan.target.value;
    const passed = numeric(plan.target.value) && entry?.formConfirmation === true
      && !failed && sets.every(heldTarget);
    const missing = sets.findIndex((set) => !completed(set) || !numeric(set.holdS));
    const qualifiedHold = numeric(plan.target.value) && sets.some(heldTarget);
    const blocked = qualifiedHold && !passed && (
      missing >= 0 ? blockedSet(sets[missing], missing) : failed ? "a form break was flagged"
        : entry?.formConfirmation === false ? "the clean-form confirmation was answered No"
          : entry?.formConfirmation == null ? "the exercise-end form confirmation was unanswered" : null
    );
    return {passed, failed, blocked};
  }
  if (plan.kind === "jumps") {
    const unstable = sets.some((set) => attempted(set) && set.landingFlags?.some((flag) => {
      const height = flag.heightCm ?? set.jumps?.find((jump) => jump.ordinal === flag.jump)?.heightCm ?? set.heightCm;
      return numeric(plan.target.value) && height === plan.target.value && (flag.kind === "unstable" || flag.stability === "unstable");
    }));
    const exact = (set) => completed(set) && numeric(plan.target.value) && set.heightCm === plan.target.value
      && set.reps >= plan.reps.max && !set.jumps?.some((jump) => numeric(jump.heightCm) && jump.heightCm !== plan.target.value);
    const flags = sets.flatMap((set) => set?.landingFlags?.map((flag) => ({...flag, ordinal: set.ordinal})) ?? []);
    const passed = entry?.landingConfirmation === true && !flags.length && sets.every(exact);
    const missing = sets.findIndex((set) => !exact(set));
    const blocked = sets.some(exact) && !passed && !unstable && (
      flags.length ? `set ${flags[0].ordinal}, jump ${flags[0].jump} was flagged ${flags[0].kind}`
        : missing >= 0 ? blockedSet(sets[missing], missing)
        : entry?.landingConfirmation === false ? "the landing confirmation was answered No"
          : "the exercise-end landing confirmation was unanswered"
    );
    return {passed, unstable, blocked};
  }
  if (!plan.target || !plan.reps) return {};
  const reps = sets.map((set) => {
    if (!completed(set) || !matchesExercise(set, plan)) return null;
    if (plan.kind === "assisted") {
      return numeric(plan.target.value) && set.assistanceKg === plan.target.value && numeric(set.qualifyingReps)
        ? set.qualifyingReps : null;
    }
    if (plan.kind === "sided") {
      const {left, right} = set.sides ?? {};
      if (![left, right].every((side) => matchesLoad(side?.load, plan.target) && numeric(side.reps)
        && !["skipped", "modified"].includes(side.status))) return null;
      return Math.min(left.reps, right.reps);
    }
    return matchesLoad(set.load, plan.target) && numeric(set.reps) ? set.reps : null;
  });
  const fullyRecorded = reps.every(numeric);
  const mixed = new Set(sets.filter(attempted).flatMap((set) => {
    const loads = [set.load, set.sides?.left?.load, set.sides?.right?.load].filter((load) => numeric(load?.value));
    return loads.map((load) => `${load.value}:${load.unit}:${load.basis}`);
  })).size > 1;
  const missing = reps.findIndex((count) => count === null);
  const blocked = mixed ? "the sets used mixed loads"
    : missing >= 0 && reps.some((count) => numeric(count) && count >= plan.reps.max)
      ? blockedSet(sets[missing], missing) : null;
  return {
    passed: fullyRecorded && reps.every((count) => count >= plan.reps.max),
    failed: fullyRecorded && reps.some((count) => count < plan.reps.min),
    blocked,
  };
}

function failedInterval(actual, target) {
  if (!attempted(actual)) return false;
  const explicitlyAttempted = completed(actual) || actual.attemptedAsPrescribed === true;
  return explicitlyAttempted && (actual.stopped === true || actual.slowed === true || actual.heldRails === true
    || (numeric(actual.distanceM) && actual.distanceM < target.distanceM)
    || (numeric(actual.speedKmh) && numeric(target.speedKmh) && actual.speedKmh < target.speedKmh));
}

function intervalEvidence(session) {
  const {run} = session.actual;
  const targets = intervalTargets(session);
  const rows = targets.map((target) => run.segments?.find((row) => row.plannedSegmentId === target.id));
  const qualifies = (row, target) => completed(row) && numeric(target.speedKmh)
    && row.speedKmh === target.speedKmh && row.distanceM === target.distanceM && row.inclinePct === target.inclinePct
    && row.stopped === false && row.slowed === false && row.heldRails === false;
  return {
    passed: targets.length === 4 && !run.replacement && rows.every((row, i) => qualifies(row, targets[i])),
    qualifyingCount: rows.filter((row, i) => qualifies(row, targets[i])).length,
    failed: !run.replacement && rows.some((row, i) => failedInterval(row, targets[i])),
  };
}

function priorForExercise(prior, day, plan) {
  const previous = prior.findLast((session) => session.day === day);
  if (!previous) return null;
  const previousPlan = previous.snapshot.exercises.find((exercise) => exercise.id === plan.id);
  if (!previousPlan || plan.variableId !== previousPlan.variableId || plan.equipment !== previousPlan.equipment
    || !matchesLoad(previousPlan.target, plan.target)
    || JSON.stringify(previousPlan.reps) !== JSON.stringify(plan.reps)
    || previousPlan.setCount !== plan.setCount) return null;
  return previous;
}

const SOLID_FIVE = "dead hang, flexed-arm hang, assisted pull-up machine, dumbbell row and scapular pulls";

function phaseEvidence(session) {
  if (session.snapshot.pullUpPhase === 3) return null;
  const {plan, sets, entry} = setRows(session, "dead-hang");
  const hangsReady = plan && entry?.formConfirmation === true && sets.every((set) =>
    completed(set) && numeric(set.holdS) && set.holdS >= 30 && set.formBreakFlag !== true);
  const assisted = setRows(session, "assisted");
  const machineReady = assisted.plan && assisted.sets.every((set) => attempted(set)
    && matchesExercise(set, assisted.plan) && numeric(set.assistanceKg)
    && set.assistanceKg <= 10 && set.assistanceKg >= 0 && set.qualifyingReps >= 8);
  const negatives = setRows(session, "negatives");
  const negativesReady = negatives.plan && negatives.sets.every((set) => completed(set) && set.negatives?.length >= 3
    && set.negatives.slice(0, 3).every((rep) => rep.formClean === true && rep.loweringS >= 6));
  const strictTest = testResults(session).find(({kind}) => kind === "pull-ups");
  if (machineReady || negativesReady || strictTest?.value >= 1) return {
    to: 3,
    evidence: machineReady ? "Three sets of eight clean machine reps met the assistance limit for strict pull-ups."
      : negativesReady ? "All nine negatives met 6 seconds with clean form." : "One or more strict pull-ups were recorded in the test.",
    nextWorkout: `3 × max strict pull-ups first (2–3 min rest), then ${SOLID_FIVE}.`,
  };
  if (hangsReady && session.snapshot.pullUpPhase === 1) return {
    to: 2, evidence: "All four dead hangs reached 30 seconds with clean form.",
    nextWorkout: `Start with ${SOLID_FIVE}, then 3 × 3 negatives (90 s rest).`,
  };
  return null;
}

function propose(id, setting, delta, evidence) {
  if (!numeric(setting?.value) || !numeric(delta) || delta === 0) return null;
  let to = Number((setting.value + delta).toFixed(8));
  if (setting.id === "pull-up-assistance" && to < 0) to = 0;
  const usable = setting.unit === "kg" ? to >= 0 : to > 0;
  const available = !["kg", "cm"].includes(setting.unit) || setting.availableKg?.includes(to)
    || setting.availableCm?.includes(to);
  if (to === setting.value || !usable || !available) return null;
  return {
    id, variableId: setting.id, from: setting.value, to,
    delta: Number((to - setting.value).toFixed(8)), unit: setting.unit, status: "pending", evidence,
  };
}

function sessionDecisions(session, prior, painReports) {
  const recommendations = [];
  const blockedRules = [];
  const note = (setting, message) => blockedRules.push({id: setting.id, text: `${setting.name} — ${message}`});
  for (const plan of session.snapshot.exercises) {
    if (!plan.variableId) continue;
    const setting = variable(session.snapshot.variables, plan.variableId);
    const result = classifyStrength(session, plan.id);
    const previous = priorForExercise(prior, session.day, plan);
    const twoMisses = result.failed && previous && classifyStrength(previous, plan.id).failed;
    const step = setting.step;
    let delta = result.passed ? step : null;
    let evidence = "All prescribed sets met the progression target.";
    if (plan.kind === "assisted" && result.passed) delta = -5;
    if (twoMisses || result.unstable) {
      delta = step === null ? null : plan.kind === "assisted" ? 5 : -step;
      evidence = result.unstable ? "An unstable landing was recorded at the prescribed height."
        : "Two consecutive comparable sessions missed the target.";
    }
    const suggestion = propose(`${session.id}-${setting.id}`, setting, delta, evidence);
    if (suggestion) recommendations.push(suggestion);
    else if (result.blocked) note(setting, `Progression was blocked because ${result.blocked}.`);
    else if (result.passed || twoMisses || result.unstable) {
      if (setting.id !== "pull-up-assistance" || setting.value !== 0 || !result.passed) {
        note(setting, "The rule qualified. Check the starting target and available equipment settings to apply a change.");
      }
    }
  }
  const speed = variable(session.snapshot.variables, "run-speed");
  const previousRun = prior.findLast(entry => entry.snapshot.run.mode !== "none");
  const run = intervalEvidence(session);
  if (previousRun && numeric(speed.value) && targetSpeed(previousRun) === speed.value
    && intervalEvidence(previousRun).failed && run.failed) {
    const suggestion = propose(`${session.id}-run-speed`, speed, -0.3, "A rep failed in two consecutive interval sessions at the same target.");
    if (suggestion) recommendations.push(suggestion);
  }
  if (session.actual.run.status === "skipped") note(speed, "The skipped run blocks the weekly increase.");
  else if (session.actual.run.replacement || (session.actual.pain.reported === true && openLowerLegPain(session.actual.pain))) {
    note(speed, "Weekly speed increase blocked by the recorded replacement or lower-leg pain.");
  } else if (run.qualifyingCount > 0) {
    if (!run.passed) note(speed, `Only ${run.qualifyingCount} of 4 intervals qualified for the weekly increase.`);
    else if (!painCheck(session, painReports)) {
      note(speed, painIntersects(painReports, session.trainingDate, session.trainingDate)
        ? "An open lower-leg pain report blocks the weekly increase."
        : "The pain check was not recorded clearly enough to qualify for the weekly increase.");
    }
  }
  const phase = sessionProgram(session) === DEFAULT_PROGRAM_ID ? phaseEvidence(session) : null;
  if (phase) recommendations.push({
    id: `${session.id}-pull-phase`, variableId: "pull-up-phase", from: session.snapshot.pullUpPhase,
    status: "pending", ...phase,
  });
  return {recommendations, blockedRules};
}

function measuredTest(row, date) {
  if (!row || !TESTS[row.kind]) return null;
  const {kind} = row;
  const quality=classifyResult({kind:"fitness-test",testKind:kind}, row);
  if (!quality.eligible) return null;
  const value = kind==="pull-ups" ? row.strictReps : kind==="long-jump" ? row.distanceCm : row.elapsedS;
  if (!numeric(value)) return null;
  return {kind, name: TESTS[kind].name, date: row.date ?? date, value, unit: TESTS[kind].unit};
}

function testResults(session,includeSource=false) {
  const run = session.actual.run.segments?.find((row) => row.plannedSegmentId === "test-1000m");
  const ordered = session.snapshot.exercises.filter(plan => plan.kind === "fitness-test").flatMap(plan =>
    (session.actual.exercises.find(entry => entry.exerciseId === plan.id)?.sets ?? []).map(set => ({
      ...set, kind: plan.testKind, strictReps: set.strictReps ?? set.reps,
      valid: classifyResult(plan,set).eligible, exerciseId:plan.id,
    })));
  const rows = [...session.actual.tests, ...ordered, ...(run ? [{...run, kind: "run-1000m"}] : [])];
  const valid = rows.flatMap(row=>{
    const measured=measuredTest(row,session.trainingDate);
    if (!measured) return [];
    return [includeSource ? {...measured,sessionId:session.id,number:session.number,exerciseId:row.exerciseId,
      ordinal:row.ordinal,venue:row.venue,distanceM:row.distanceM} : measured];
  });
  return Object.keys(TESTS).flatMap((kind) => {
    const attempts = valid.filter((row) => row.kind === kind);
    if (!attempts.length) return [];
    const best = attempts.reduce((a, b) => TESTS[kind].lower === (a.value <= b.value) ? a : b);
    const attemptCount = rows.filter((row) => row.kind === kind).length;
    return [{...best, attemptCount}];
  });
}

export function listTestResults(state, active = null, includeSource=false) {
  const sessions = active ? [...state.sessions.filter(({id}) => id !== active.id), active] : [...state.sessions];
  const results = [...state.baselineTests, ...sessions.sort(compareSessions).flatMap(session=>testResults(session,includeSource))]
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!state.settings.selectedScoreStandard) return results;
  const kinds = Object.keys(TESTS);
  return results.map((result) => {
    const column = kinds.indexOf(result.kind) + 1;
    const row = SCORE_ROWS.find((score) => score[column] !== null && (TESTS[result.kind].lower
      ? result.value <= score[column] : result.value >= score[column]));
    const score = row?.[0] ?? null;
    const grade = score === null ? "Below listed minimum"
      : score >= 90 ? "Excellent" : score >= 80 ? "Good" : score >= 60 ? "Pass" : "Fail";
    return {...result, score, grade};
  });
}

function latestTestResults(state, session) {
  const sessions = state.sessions.filter((entry) => compareSessions(entry, session) < 0);
  const results = listTestResults({...state, sessions}, session);
  return Object.keys(TESTS).flatMap((kind) =>
    results.filter((result) => result.kind === kind && result.date <= session.trainingDate).slice(-1));
}

export function baselineRunSpeed(elapsedS) {
  return numeric(elapsedS) && elapsedS > 0 ? Math.round((3888 / elapsedS) * 10) / 10 : null;
}

export function recordBaselineTest(state, result, now = new Date()) {
  const validated = measuredTest(result, localDate(now));
  if (!validated) throw new RangeError("Record a valid result to save this test.");
  recordTestAttempts(state, [result], now);
  return validated;
}

export function recordTestAttempts(state, rows, now = new Date()) {
  const date = localDate(now);
  const kind = rows[0]?.kind;
  const limit = {"run-1000m": 1, "pull-ups": 1, "long-jump": 3, "sprint-50m": 2}[kind];
  if (!limit || rows.length > limit || rows.some((row) => row.kind !== kind || !["completed", "modified", "skipped"].includes(row.status))) {
    throw new RangeError("Record attempts from one test within the planned attempt count.");
  }
  const valid = rows.map((row) => measuredTest(row, date)).filter(Boolean);
  const result = valid.length ? valid.reduce((a, b) => TESTS[kind].lower === (a.value <= b.value) ? a : b) : null;
  const summary = result && {...result, attemptCount: rows.length};
  const id = `test-${state.independentTests.length + 1}`;
  const recommendation = result?.kind === "pull-ups" && result.value >= 1 && state.settings.pullUpPhase < 3 ? {
    id: `${id}-pull-phase`, variableId: "pull-up-phase", from: state.settings.pullUpPhase, to: 3, status: "pending",
    evidence: "One or more strict pull-ups were recorded in the test.",
    nextWorkout: `3 × max strict pull-ups first (2–3 min rest), then ${SOLID_FIVE}.`,
  } : null;
  state.independentTests.push({id, date, rows: structuredClone(rows), summary, recommendation});
  if (summary) state.baselineTests.push(summary);
  return summary;
}

function painIntersects(reports, startDate, endDate) {
  return reports.some((report) => !report.supersededAt && openLowerLegPain(report) && report.sourceDate <= endDate
    && (!report.settledDate || report.settledDate >= startDate));
}

function painCheck(session, reports) {
  const pain = session.actual.pain;
  if (pain?.reported !== false && !(pain?.reported === true && pain.location && !openLowerLegPain(pain))) return false;
  return !painIntersects(reports, session.trainingDate, session.trainingDate);
}

function speedAtWeekClose(state, sessions, week, now, previous, programId) {
  const signature = JSON.stringify(sessions.map(({id, revision}) => [id, revision]));
  if (previous?.signature === signature) return null;
  const qualifying = sessions.filter((session) => intervalEvidence(session).passed && painCheck(session, state.painReports));
  const speed = targetSpeed(sessions[0]);
  const testWeek = week % 4 === 0;
  const sharedSpeed = numeric(speed) && qualifying.every((session) => targetSpeed(session) === speed);
  const test = testWeek && sessions.flatMap(session=>testResults(session)).find((row) => row.kind === "run-1000m");
  const snapshotSpeed = variable(sessions.at(-1)?.snapshot.variables ?? [], "run-speed");
  const candidate = test && baselineRunSpeed(test.value);
  const previousValue = snapshotSpeed?.value;
  const canIncreaseFromTest = test && numeric(candidate) && (previousValue === null || candidate > previousValue)
    && sessions.every((session) => painCheck(session, state.painReports));
  const canIncreaseFromIntervals = !testWeek && sessions.length >= 2 && sharedSpeed && qualifying.length === sessions.length;
  const ok = canIncreaseFromTest || canIncreaseFromIntervals;
  const upcoming = canIncreaseFromTest ? candidate : ok ? Math.round((speed + 0.2) * 10) / 10 : null;
  const evidence = ok
    ? canIncreaseFromTest ? "A qualifying 1000 m test produced a higher run speed target." : "All finished interval runs met the shared speed and pain checks."
    : sessions.length === 0 ? "No training sessions were finished in that week."
      : testWeek ? "No qualifying higher test target passed the weekly pain check."
      : sessions.length < 2 ? "Fewer than two training sessions were finished."
      : !sharedSpeed && qualifying.length === sessions.length ? "The interval runs used different speed targets."
      : "At least one finished session did not meet the interval or pain check.";
  if (previous?.recommendation) {
    const old = previous.recommendation;
    if (resolvedStatus(state, old, programId) === "pending") state.suggestionStates[old.id] = {status: "superseded", date: now.toISOString()};
  }
  const last = sessions.at(-1);
  const recommendation = ok ? {
    id: `week-${week}-run-speed-${state.weekDecisions.length + 1}`, variableId: "run-speed",
    from: canIncreaseFromTest ? previousValue : speed, to: upcoming, unit: "km/h", status: "pending",
    ...(numeric(canIncreaseFromTest ? previousValue : speed)
      ? {delta: Number((upcoming - (canIncreaseFromTest ? previousValue : speed)).toFixed(8))} : {}),
    evidence,
  } : null;
  return {
    week, evaluatedAt: now.toISOString(), status: ok ? "qualified" : "blocked",
    finishedSessions: sessions.length, qualifyingSessions: qualifying.length, evidence, signature,
    sessionId: last?.id ?? null, recommendation,
    ...(programId === DEFAULT_PROGRAM_ID ? {} : {programId}),
  };
}

function evaluateProgramWeeks(state, now, programId, sessions) {
  const anchor = programAnchor(state, programId);
  if (!anchor) return 0;
  const currentWeek = weekOf(anchor, localDate(now));
  if (currentWeek === 1) return 0;
  const byWeek = new Map();
  for (const session of sessions) {
    const week = weekOf(anchor, session.trainingDate);
    if (week >= currentWeek) continue;
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(session);
  }
  const previousByWeek = new Map(state.weekDecisions
    .filter(decision => (decision.programId ?? DEFAULT_PROGRAM_ID) === programId)
    .map(decision => [decision.week, decision]));
  let added = 0;
  for (let week = 1; week < currentWeek; week += 1) {
    const sessions = byWeek.get(week) ?? [];
    const decision = speedAtWeekClose(state, sessions, week, now, previousByWeek.get(week), programId);
    if (!decision) continue;
    state.weekDecisions.push(decision);
    const last = sessions.at(-1);
    if (last) {
      const {recommendation, sessionId, signature, ...summary} = decision;
      last.close.weeklyRun.decision = summary;
      if (recommendation) last.close.weeklyRun.recommendation = structuredClone(recommendation);
      else delete last.close.weeklyRun.recommendation;
    }
    added += 1;
  }
  return added;
}

export function evaluateClosedWeeks(state, now = new Date()) {
  const runsByProgram = new Map();
  for (const session of [...state.sessions].sort(compareSessions)) {
    if (session.snapshot.run.mode === "none") continue;
    const programId = sessionProgram(session);
    if (!runsByProgram.has(programId)) runsByProgram.set(programId, []);
    runsByProgram.get(programId).push(session);
  }
  return listPrograms(state).reduce((total, program) => {
    const runs = runsByProgram.get(program.id) ?? [];
    return Object.values(program.days).some(day => day.run) || runs.length
      ? total + evaluateProgramWeeks(state, now, program.id, runs) : total;
  }, 0);
}

function previousSessionView(session) {
  if (!session) return null;
  return {
    sessionId: session.id, revision: session.revision, trainingDate: session.trainingDate,
    number: session.number, runStatus: session.actual.run.status, pain: session.actual.pain,
    intervals: session.actual.run.segments?.filter((row) => row.plannedSegmentId.startsWith("interval-")) ?? [],
    exercises: session.snapshot.exercises.map((plan) => {
      const {sets, entry} = setRows(session, plan.id);
      const extra = entry?.sets.filter((set) => !plan.sets.some(({id}) => id === set.plannedSetId)) ?? [];
      return {
        name: plan.name, kind: plan.kind, variableId: plan.variableId, target: plan.target,
        ...(plan.catalogId && {catalogId:plan.catalogId}), ...(plan.sideUnit && {sideUnit:plan.sideUnit}),
        ...(plan.testKind ? {testKind: plan.testKind} : {}), ...(plan.metrics ? {metrics: plan.metrics} : {}),
        formConfirmation: entry?.formConfirmation,
        landingConfirmation: entry?.landingConfirmation,
        sets: [...sets.map((set, i) => set ?? {ordinal: i + 1, status: "not-recorded"}), ...extra],
      };
    }),
  };
}

function displayedVariables(session) {
  const ids = session.snapshot.exercises.flatMap((exercise) => [
    exercise.variableId, ...(exercise.alternatives?.map((variant) => variant.variableId) ?? []),
  ]);
  return [...(session.snapshot.run.mode === "none" ? [] : ["run-speed"]), ...ids.filter(Boolean)];
}

function currentValue(state, id, programId) {
  const settings = getProgramSettings(state, programId);
  return id === "pull-up-phase" ? settings?.pullUpPhase : variable(settings?.variables ?? [], id)?.value;
}

function resolvedStatus(state, recommendation, programId = DEFAULT_PROGRAM_ID) {
  const saved = state.suggestionStates[recommendation.id]?.status ?? recommendation.status;
  return saved === "pending" && currentValue(state, recommendation.variableId, programId) !== recommendation.from
    ? "superseded" : saved;
}

export function listSuggestions(state, programId = selectedId(state)) {
  const fromSession = (session) => {
    const source = {sourceSessionId: session.id, sourceDate: session.trainingDate, sourceNumber: session.number, day: session.day};
    const revisions = (session.revisions ?? []).flatMap((rev) => rev.close.recommendations);
    const distinct = new Map([...revisions, ...session.close.recommendations].map((entry) => [entry.id, entry]));
    return [...distinct.values()].map((entry) => ({...entry, ...source, status: resolvedStatus(state, entry, programId)}));
  };
  const suggestionFromWeek = ({sessionId, recommendation}) => {
    if (!recommendation) return [];
    const source = state.sessions.find(({id}) => id === sessionId);
    return [{
      ...recommendation, sourceSessionId: source?.id, sourceDate: source?.trainingDate,
      sourceNumber: source?.number, day: source?.day, status: resolvedStatus(state, recommendation, programId),
    }];
  };
  const testSources = programId === DEFAULT_PROGRAM_ID ? state.independentTests?.flatMap(({id, date, recommendation}) =>
    recommendation ? [{
      ...recommendation, sourceTestId: id, sourceDate: date, day: "Pull", status: resolvedStatus(state, recommendation),
    }] : []) ?? [] : [];
  return [
    ...state.sessions.filter(session => sessionProgram(session) === programId).flatMap(fromSession),
    ...state.weekDecisions.filter(decision => (decision.programId ?? DEFAULT_PROGRAM_ID) === programId)
      .flatMap(suggestionFromWeek),
    ...testSources,
  ];
}

export function setVariable(state, id, updates, now = new Date(), programId = selectedId(state)) {
  const setting = variable(getProgramSettings(state, programId)?.variables ?? [], id);
  if (!setting) throw new RangeError("Unknown variable.");
  const prior = structuredClone(setting);
  const mutable = ["value", "step", "availableKg", "availableCm"];
  if ("value" in updates && updates.value !== null
    && (!numeric(updates.value) || updates.value < 0 || (setting.unit !== "kg" && updates.value === 0))) {
    throw new RangeError("Enter a valid target or leave it blank.");
  }
  if ("step" in updates && updates.step !== null && (!numeric(updates.step) || updates.step <= 0)) {
    throw new RangeError("Enter a positive equipment step or leave it blank.");
  }
  for (const key of ["availableKg", "availableCm"]) {
    if (key in updates && (!Array.isArray(updates[key]) || updates[key].some((value) => !numeric(value) || value < 0))) {
      throw new RangeError("Enter numeric available equipment settings.");
    }
  }
  for (const key of mutable) {
    if (Object.hasOwn(updates, key)) setting[key] = structuredClone(updates[key]);
  }
  if (JSON.stringify(prior) !== JSON.stringify(setting)) {
    state.variableHistory.push({
      variableId: id, before: prior, after: structuredClone(setting), date: now.toISOString(),
      ...(programId === DEFAULT_PROGRAM_ID ? {} : {programId}),
    });
  }
  if (prior.value !== setting.value) {
    for (const suggestion of listSuggestions(state, programId)) {
      if (suggestion.variableId === id && suggestion.status === "superseded" && !state.suggestionStates[suggestion.id]) {
        state.suggestionStates[suggestion.id] = {status: "superseded", date: now.toISOString()};
      }
    }
  }
  return setting;
}

export function acceptSuggestion(state, id, now = new Date()) {
  const entry = listSuggestions(state).find((suggestion) => suggestion.id === id);
  if (!entry || entry.status !== "pending") return false;
  state.suggestionStates[id] = {status: "accepted", date: now.toISOString()};
  if (entry.variableId === "pull-up-phase") {
    const old = state.settings.pullUpPhase;
    state.settings.pullUpPhase = entry.to;
    state.variableHistory.push({variableId: "pull-up-phase", before: old, after: entry.to, date: now.toISOString()});
    for (const suggestion of listSuggestions(state)) {
      if (suggestion.variableId === "pull-up-phase" && suggestion.status === "superseded" && !state.suggestionStates[suggestion.id]) {
        state.suggestionStates[suggestion.id] = {status: "superseded", date: now.toISOString()};
      }
    }
  } else setVariable(state, entry.variableId, {value: entry.to}, now);
  return true;
}

export function declineSuggestion(state, id, now = new Date()) {
  const entry = listSuggestions(state).find((suggestion) => suggestion.id === id);
  if (!entry || entry.status !== "pending") return false;
  state.suggestionStates[id] = {status: "declined", date: now.toISOString()};
  return true;
}

export const activeReport = report => Boolean(report && !report.settledDate && !report.supersededAt);
const painLocation = pain => pain.location?.trim() || "Location not recorded";
export function linkedPainIssues(state, session) {
  const events = [...(session.revisions ?? []),session].map(row=>row.actual.pain).filter(pain=>pain.reported===true);
  const locations = new Set(events.map(pain=>painLocation(pain).toLowerCase()));
  return state.painReports.filter(report => activeReport(report) && report.sourceSessionId === session.id
    && report.sourceNumber === session.number && hasRecordedDate(session,report.sourceDate)
    && locations.has(report.location.trim().toLowerCase()));
}

export function settlePain(state, id, date, now = new Date()) {
  const report = state.painReports.find((item) => item.id === id);
  if (!activeReport(report)) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date || date < report.sourceDate || date > localDate(now)) {
    throw new RangeError("Choose a settlement date between the report and today.");
  }
  report.settledDate = date;
  return true;
}

function recordPain(state, session) {
  const pain = session.actual.pain;
  const location = painLocation(pain);
  if (pain.reported !== true
    || state.painReports.some((report) => activeReport(report) && report.location.toLowerCase() === location.toLowerCase())) return;
  const priorReports = state.painReports.filter(({sourceSessionId}) => sourceSessionId === session.id).length;
  state.painReports.push({
    id: `${session.id}-pain${priorReports ? `-${priorReports + 1}` : ""}`, location, sourceSessionId: session.id,
    sourceNumber: session.number, sourceDate: session.trainingDate, settledDate: null,
  });
}

export function reconsiderSession(state, session, before, now = new Date()) {
  const programId = sessionProgram(session);
  const prior = state.sessions.filter((entry) => sessionProgram(entry) === programId
    && compareSessions(entry, session) < 0).sort(compareSessions);
  const painChanged = JSON.stringify(before.actual.pain) !== JSON.stringify(session.actual.pain);
  const moved=before.trainingDate!==undefined && before.trainingDate!==session.trainingDate;
  if (moved) {
    const previous=prior.findLast(row=>session.snapshot.workout
      ? row.snapshot.workout?.id===session.snapshot.workout.id : row.day===session.day && !row.snapshot.workout);
    session.close.previousSession=structuredClone(previousSessionView(previous));
    if (!session.snapshot.workout) {
      const week=weekOf(programAnchor(state,programId),session.trainingDate);
      const oldWeek=session.close.context.weekNumber;
      const runs=!!session.close.weeklyRun;
      if (week!==oldWeek) {
        const previousDecision=state.weekDecisions.filter(row=>row.week<week &&
          (row.programId ?? DEFAULT_PROGRAM_ID)===programId).sort((a,b)=>a.week-b.week).at(-1);
        Object.assign(session.close.context,{weekNumber:week,weekInCycle:(week-1)%4+1,testWeek:runs && week%4===0,
          previousClosedWeekRunDecision:structuredClone(previousDecision ?? null)});
        if (runs) session.close.weeklyRun={week,anchorDate:session.close.weeklyRun.anchorDate,statusAtClose:"pending"};
      }
    }
  }
  const testsChanged = moved || JSON.stringify(before.actual.tests) !== JSON.stringify(session.actual.tests)
    || JSON.stringify(before.actual.run) !== JSON.stringify(session.actual.run)
    || (session.snapshot.workout && JSON.stringify(before.actual.exercises) !== JSON.stringify(session.actual.exercises));
  if (painChanged) {
    // Corrections change the event. Only an explicit supersession can remove a link.
    session.close.context.openPainReports = (session.close.context.openPainReports ?? []).filter(report =>
      !state.painReports.some(item => item.id === report.id && item.supersededAt));
  }
  if (testsChanged) session.close.context.latestTests = structuredClone(latestTestResults(state, session));
  if (session.snapshot.workout) return;
  const {recommendations, blockedRules} = sessionDecisions(session, prior, state.painReports);
  const sameChange = (a, b) => a.variableId === b.variableId && a.from === b.from && a.to === b.to;
  session.close.recommendations = recommendations.map((entry) => {
    const matching = before.close.recommendations.find((old) => sameChange(old, entry));
    return {...entry, id: matching?.id ?? `${entry.id}-r${session.revision}`};
  });
  session.close.blockedRules = blockedRules;
  for (const old of before.close.recommendations) {
    if (!recommendations.some((entry) => sameChange(entry, old)) && resolvedStatus(state, old, programId) === "pending") {
      state.suggestionStates[old.id] = {status: "superseded", date: now.toISOString()};
    }
  }
  const weekly = session.close.weeklyRun;
  if (weekly && session.actual.run.status === "skipped") {
    weekly.knownBlocker = `Session #${session.number} was finished with a skipped run.`;
  } else if (weekly) delete weekly.knownBlocker;
  evaluateClosedWeeks(state, now);
}

export function buildSessionClose(state, session, {historyOnly=false}={}) {
  if (session.snapshot.workout) return closeNamedWorkout(state, session, historyOnly);
  const programId = sessionProgram(session);
  const settings = getProgramSettings(state, programId);
  const prior = state.sessions.filter((entry) => sessionProgram(entry) === programId
    && compareSessions(entry, session) < 0).sort(compareSessions);
  const previous = prior.findLast((entry) => entry.day === session.day);
  const priorIds = new Set(prior.map(({id}) => id));
  const earlierSuggestions = listSuggestions(state, programId).filter((entry) =>
    priorIds.has(entry.sourceSessionId) && entry.day === session.day && ["pending", "declined", "superseded"].includes(entry.status));
  let anchor = programAnchor(state, programId);
  if (!anchor) {
    anchor = session.trainingDate;
    if (programId === DEFAULT_PROGRAM_ID) state.anchorDate = anchor;
    else settings.anchorDate = anchor;
  }
  const week = weekOf(anchor, session.trainingDate);
  const previousClosedWeek = state.weekDecisions.filter((decision) => decision.week < week
    && (decision.programId ?? DEFAULT_PROGRAM_ID) === programId)
    .sort((a, b) => a.week - b.week).at(-1);
  if (!historyOnly) recordPain(state, session);
  const openPainReports = historyOnly ? [] : state.painReports.filter(activeReport);
  const {recommendations, blockedRules} = sessionDecisions(session, prior, state.painReports);
  const hasRuns = programId === DEFAULT_PROGRAM_ID || session.snapshot.program.runEnabled;
  const weeklyRun = {week, anchorDate: anchor, statusAtClose: "pending"};
  if (session.actual.run.status === "skipped") weeklyRun.knownBlocker = `Session #${session.number} was finished with a skipped run.`;
  return structuredClone({
    variables: settings.variables, recommendations, blockedRules, earlierSuggestions,
    displayedVariableIds: displayedVariables(session), previousSession: previousSessionView(previous),
    ...(hasRuns ? {weeklyRun} : {}),
    context: {
      weekNumber: week, weekInCycle: ((week - 1) % 4) + 1, testWeek: hasRuns && week % 4 === 0,
      latestTests: latestTestResults(state, session), selectedScoreStandard: state.settings.selectedScoreStandard,
      previousClosedWeekRunDecision: previousClosedWeek ?? null, openPainReports,
    },
  });
}

function closeNamedWorkout(state, session, historyOnly) {
  const previous = state.sessions.filter(entry => entry.snapshot.workout?.id === session.snapshot.workout.id
    && compareSessions(entry, session) < 0).sort(compareSessions).at(-1);
  if (!historyOnly) recordPain(state, session);
  return structuredClone({
    variables: session.snapshot.variables, recommendations: [], blockedRules: [], earlierSuggestions: [], displayedVariableIds: [],
    previousSession: previousSessionView(previous),
    context: {
      latestTests: latestTestResults(state, session), selectedScoreStandard: state.settings.selectedScoreStandard,
      openPainReports: historyOnly ? [] : state.painReports.filter(activeReport),
    },
  });
}

export function finishSession(state, now = new Date()) {
  const session = state.draft;
  if (!session) return null;
  requireClear(session);
  if (effortValue(session.inputs?.effort)===undefined)
    throw new RangeError("Choose a whole number from 1 to 10 or clear workout effort.");
  if (session.inputs?.trainingDate!==undefined &&
      (session.inputs.trainingDate!==session.trainingDate || !validTrainingDate(session.trainingDate,localDate(now))))
    throw new RangeError("Choose a valid training date no later than today.");
  session.close = buildSessionClose(state, session);
  if (session.ui) {
    delete session.ui.endedExercises;
    delete session.ui.chestPress;
    delete session.ui.liveEffort;
    delete session.ui.setEntries;
    delete session.ui.lastLog;
    delete session.ui.recentResult;
    delete session.ui.positions;
    if (Object.keys(session.ui.setVariations ?? {}).length) session.setVariations = {...session.ui.setVariations};
    delete session.ui.setVariations;
    delete session.ui.swapUndo;
    if (!Object.keys(session.ui).length) delete session.ui;
  }
  session.status = "finished";
  session.finishedAt = now.toISOString();
  state.sessions.push(session);
  state.sessions.sort(compareSessions);
  state.draft = null;
  if (!session.snapshot.workout) evaluateClosedWeeks(state, now);
  return session;
}

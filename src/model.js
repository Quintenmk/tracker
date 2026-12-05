const PLAN_VERSION = "2026-12-04";
const WORKOUTS = Object.freeze(["Push", "Pull", "Legs"]);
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
const EXERCISE_SPECS = {
  Push: [
    ["pec-fly", "Pec fly machine", "Pec fly machine", 3, [8, 10], [90], {
      instruction: "Sit with the handles at chest height, bring your arms together with slightly bent elbows and let them open slowly.",
    }],
    ["incline-press", "Incline dumbbell press", "Dumbbells", 3, [8, 10], [120, 180], {
      instruction: "Lie on an incline bench, lower the dumbbells beside your upper chest and press them back up.",
    }],
    ["chest", "Flat bench", "Barbell", 3, [8, 10], [120, 180], {
      variableId: "flat-bench", planSlot: "Flat bench or machine chest press",
      instruction: "Lie on the flat bench with feet planted, lower the bar toward your lower chest and press it back up.",
      alternatives: [{
        name: "Machine chest press", equipment: "Chest press machine", variableId: "chest-press",
        instruction: "Adjust the seat so the handles line up with your chest, then press them forward and return slowly.",
      }],
    }],
    ["shoulder-press", "Seated dumbbell shoulder press", "Dumbbells", 3, [8, 10], [120], {
      instruction: "Sit upright, press the dumbbells from shoulder height to overhead and lower them back to shoulder height.",
    }],
    ["lateral-raise", "Lateral raises", "Dumbbells", 3, [12, 15], [60, 90], {
      cue: "Lead with elbows, stop at shoulder height, no shrugging.",
      instruction: "With a slight bend in your elbows, lift the dumbbells out to shoulder height and lower them slowly.",
    }],
    ["pushdown", "Tricep rope pushdown", "Rope cable", 3, [10, 12], [60, 90], {
      instruction: "Keep your elbows near your sides, push the rope toward your thighs and let your forearms rise slowly.",
    }],
  ],
  Pull: [
    ["dead-hang", "Dead hang", "Pull-up bar", 4, null, [60], {
      kind: "hold", cue: "Overhand grip, straight arms.",
      instruction: "Grip the bar with your palms facing away and hang still with straight arms and your feet off the floor.",
    }],
    ["flexed-hang", "Flexed-arm hang", "Pull-up bar", 5, null, [60], {
      kind: "hold", cue: "Chin over the bar, lower in 2–3 s.",
      instruction: "Use a step to reach chin height above the bar, hold without swinging and lower under control.",
    }],
    ["assisted", "Assisted pull-up machine", "Assisted pull-up machine", 3, [8], [90], {
      variableId: "pull-up-assistance", kind: "assisted", loweringS: 3,
      cue: "Lower in 3 s. Band or lat pulldown if the machine is unavailable.",
      instruction: "Set the assistance, use the machine’s support pad and pull your chin above the bar before lowering in three seconds.",
      substitutions: [{
        name: "Band-assisted pull-up",
        instruction: "With a securely looped resistance band supporting one knee, pull your chin above the bar and lower under control.",
      }, {
        name: "Lat pulldown",
        instruction: "Sit with your thighs under the pad, pull the bar toward your upper chest and let it rise slowly.",
      }],
    }],
    ["row", "Dumbbell row", "Dumbbells", 3, [8, 10], [60, 90], {
      kind: "sided", sideUnit: "arm",
      instruction: "Brace one hand against a bench and pull the dumbbell toward your hip without twisting, then lower it.",
    }],
    ["scapular", "Scapular pulls", "Pull-up bar", 3, [8], [60], {
      variableId: null, cue: "Straight arms, pull shoulders down and back.",
      instruction: "Hang from the bar and lift your body slightly by drawing your shoulders down and back while keeping your elbows straight.",
    }],
  ],
  Legs: [
    ["box", "Box jumps", "Box", 4, [5], [90], {
      kind: "jumps", cue: "Step down and land softly.",
      instruction: "Jump from both feet, land softly with both feet fully on the box and step back down.",
    }],
    ["squat", "Back squat", "Barbell", 3, [6, 8], [120, 180], {
      variableId: "back-squat", planSlot: "Back squat or goblet squat",
      instruction: "With the bar across your upper back, bend your hips and knees to squat, then stand back up.",
      alternatives: [{
        name: "Goblet squat", equipment: "Dumbbell", variableId: "goblet-squat",
        instruction: "Hold a dumbbell upright against your chest, bend your hips and knees to squat, then stand back up.",
      }],
    }],
    ["rdl", "Romanian deadlift", "Barbell", 3, [8, 10], [120], {
      instruction: "Keep your knees slightly bent, push your hips back to lower the bar close to your legs and stand tall again.",
    }],
    ["split-squat", "Bulgarian split squat", "Dumbbells", 2, [8, 10], [90], {
      kind: "sided", sideUnit: "leg",
      instruction: "Rest the top of your back foot on a bench, bend your front knee to lower yourself and push through the front foot to stand.",
    }],
    ["leg-curl", "Leg curl machine", "Leg curl machine", 3, [10, 12], [60, 90], {
      instruction: "Line up your knees with the machine’s pivot, curl your heels toward you and slowly straighten your legs.",
    }],
    ["calf-raise", "Calf raises", "Calf raise machine", 3, [12, 15], [60], {
      instruction: "Press through the balls of your feet to lift your heels, pause briefly and lower under control.",
    }],
  ],
};
const NEGATIVES = ["negatives", "Negatives", "Pull-up bar", 3, [3], [90], {
  variableId: null, kind: "negatives", timeRangeS: {min: 3, max: 6, aim: 3},
  cue: "Jump to chin over the bar, then lower in 3–6 s.",
  instruction: "Step or jump until your chin is above the bar, then lower for three to six seconds without swinging.",
}];
const STRICT = ["strict", "Strict pull-ups", "Pull-up bar", 3, null, [120, 180], {
  variableId: null, kind: "strict", cue: "Dead hang → chin over the bar → straight arms. No kicking.",
  instruction: "Start with straight arms, pull your chin above the bar and lower to straight arms without kicking.",
}];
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
  };
}

export function localDate(date = new Date()) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((value, i) => String(value).padStart(i ? 2 : 4, "0")).join("-");
}

const compareSessions = (a, b) => a.trainingDate.localeCompare(b.trainingDate)
  || Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.number - b.number;
const completed = (set) => set?.status === "completed";
const attempted = (set) => completed(set) || set?.status === "modified";
const numeric = (value) => typeof value === "number" && Number.isFinite(value);
const variable = (variables, id) => variables.find((entry) => entry.id === id);
const intervalTargets = (session) => session.snapshot.run.segments.filter(({kind}) => kind === "interval");
const targetSpeed = (session) => session ? intervalTargets(session)[0]?.speedKmh : null;
const openLowerLegPain = (pain) => /shin|knee|calf|calves/i.test(pain?.location ?? "");

function weekOf(anchor, date) {
  const difference = Date.parse(date) - Date.parse(anchor ?? date);
  return Math.max(1, Math.floor(difference / 604_800_000) + 1);
}

export function trainingSchedule(state, now = new Date()) {
  const week = weekOf(state.anchorDate, localDate(now));
  const testWeek = week % 4 === 0;
  const inThisWeek = session => weekOf(state.anchorDate, session.trainingDate) === week;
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

function snapshotRun(settings, test) {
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
  const trainingDate = localDate(now);
  evaluateClosedWeeks(state, now);
  const {testDue: test} = trainingSchedule(state, now);
  const number = state.nextSessionNumber++;
  const snapshot = structuredClone({
    pullUpPhase: state.settings.pullUpPhase,
    variables: state.settings.variables,
    run: snapshotRun(state.settings, test),
    exercises: snapshotExercises(state.settings, day),
    scheduledTests: test ? ["run-1000m"] : [],
  });
  state.draft = {
    id: `session-${number}`, number, day, trainingDate, startedAt: now.toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    planVersion: PLAN_VERSION, status: "draft", revision: 1, editHistory: [], snapshot,
    inputs: {}, cursor: null,
    actual: {
      run: {status: "missing", segments: []},
      exercises: snapshot.exercises.map((exercise) => ({exerciseId: exercise.id, sets: []})),
      pain: {reported: null}, notes: null, tests: [], effort: null, bodyweightKg: null,
    },
  };
  return state.draft;
}

export function pauseSession(state) {
  if (!state.draft) return null;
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
  return state.draft;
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
        : entry?.formConfirmation !== true ? "the exercise-end form confirmation was unanswered" : null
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
  const previousRun = prior.at(-1);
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
  const phase = phaseEvidence(session);
  if (phase) recommendations.push({
    id: `${session.id}-pull-phase`, variableId: "pull-up-phase", from: session.snapshot.pullUpPhase,
    status: "pending", ...phase,
  });
  return {recommendations, blockedRules};
}

function measuredTest(row, date) {
  if (!row || !TESTS[row.kind] || row.valid === false || !completed(row)) return null;
  const {kind} = row;
  let value;
  if (kind === "run-1000m") {
    if (row.distanceM !== 1000 || (row.venue !== "track" && !(row.venue === "treadmill" && row.inclinePct === 1))) return null;
    value = row.elapsedS;
  } else if (kind === "pull-ups") {
    value = row.strictReps;
    if (!Number.isInteger(value) || value < 0) return null;
  } else if (kind === "long-jump") value = row.distanceCm;
  else {
    if (row.venue !== "track") return null;
    value = row.elapsedS;
  }
  if (!numeric(value) || (kind !== "pull-ups" && value <= 0)) return null;
  return {kind, name: TESTS[kind].name, date: row.date ?? date, value, unit: TESTS[kind].unit};
}

function testResults(session) {
  const run = session.actual.run.segments?.find((row) => row.plannedSegmentId === "test-1000m");
  const rows = [...session.actual.tests, ...(run ? [{...run, kind: "run-1000m"}] : [])];
  const valid = rows.map((row) => measuredTest(row, session.trainingDate)).filter(Boolean);
  return Object.keys(TESTS).flatMap((kind) => {
    const attempts = valid.filter((row) => row.kind === kind);
    if (!attempts.length) return [];
    const best = attempts.reduce((a, b) => TESTS[kind].lower === (a.value <= b.value) ? a : b);
    const attemptCount = rows.filter((row) => row.kind === kind).length;
    return [{...best, attemptCount}];
  });
}

export function listTestResults(state, active = null) {
  const sessions = active ? [...state.sessions.filter(({id}) => id !== active.id), active] : [...state.sessions];
  const results = [...state.baselineTests, ...sessions.sort(compareSessions).flatMap(testResults)]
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
  return reports.some((report) => openLowerLegPain(report) && report.sourceDate <= endDate
    && (!report.settledDate || report.settledDate >= startDate));
}

function painCheck(session, reports) {
  const pain = session.actual.pain;
  if (pain?.reported !== false && !(pain?.reported === true && pain.location && !openLowerLegPain(pain))) return false;
  return !painIntersects(reports, session.trainingDate, session.trainingDate);
}

function speedAtWeekClose(state, sessions, week, now, previous) {
  const signature = JSON.stringify(sessions.map(({id, revision}) => [id, revision]));
  if (previous?.signature === signature) return null;
  const qualifying = sessions.filter((session) => intervalEvidence(session).passed && painCheck(session, state.painReports));
  const speed = targetSpeed(sessions[0]);
  const testWeek = week % 4 === 0;
  const sharedSpeed = numeric(speed) && qualifying.every((session) => targetSpeed(session) === speed);
  const test = testWeek && sessions.flatMap(testResults).find((row) => row.kind === "run-1000m");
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
    if (resolvedStatus(state, old) === "pending") state.suggestionStates[old.id] = {status: "superseded", date: now.toISOString()};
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
  };
}

export function evaluateClosedWeeks(state, now = new Date()) {
  if (!state.anchorDate) return 0;
  const currentWeek = weekOf(state.anchorDate, localDate(now));
  if (currentWeek === 1) return 0;
  const ordered = [...state.sessions].sort(compareSessions);
  const byWeek = new Map();
  for (const session of ordered) {
    const week = weekOf(state.anchorDate, session.trainingDate);
    if (week >= currentWeek) continue;
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(session);
  }
  const previousByWeek = new Map(state.weekDecisions.map(decision => [decision.week, decision]));
  let added = 0;
  for (let week = 1; week < currentWeek; week += 1) {
    const sessions = byWeek.get(week) ?? [];
    const decision = speedAtWeekClose(state, sessions, week, now, previousByWeek.get(week));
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
        name: plan.name, kind: plan.kind, variableId: plan.variableId, formConfirmation: entry?.formConfirmation,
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
  return ["run-speed", ...ids.filter(Boolean)];
}

function currentValue(state, id) {
  return id === "pull-up-phase" ? state.settings.pullUpPhase : variable(state.settings.variables, id)?.value;
}

function resolvedStatus(state, recommendation) {
  const saved = state.suggestionStates[recommendation.id]?.status ?? recommendation.status;
  return saved === "pending" && currentValue(state, recommendation.variableId) !== recommendation.from
    ? "superseded" : saved;
}

export function listSuggestions(state) {
  const fromSession = (session) => {
    const source = {sourceSessionId: session.id, sourceDate: session.trainingDate, sourceNumber: session.number, day: session.day};
    const revisions = (session.revisions ?? []).flatMap((rev) => rev.close.recommendations);
    const distinct = new Map([...revisions, ...session.close.recommendations].map((entry) => [entry.id, entry]));
    return [...distinct.values()].map((entry) => ({...entry, ...source, status: resolvedStatus(state, entry)}));
  };
  const suggestionFromWeek = ({sessionId, recommendation}) => {
    if (!recommendation) return [];
    const source = state.sessions.find(({id}) => id === sessionId);
    return [{
      ...recommendation, sourceSessionId: source?.id, sourceDate: source?.trainingDate,
      sourceNumber: source?.number, day: source?.day, status: resolvedStatus(state, recommendation),
    }];
  };
  const testSources = state.independentTests?.flatMap(({id, date, recommendation}) =>
    recommendation ? [{
      ...recommendation, sourceTestId: id, sourceDate: date, day: "Pull", status: resolvedStatus(state, recommendation),
    }] : []) ?? [];
  return [...state.sessions.flatMap(fromSession), ...state.weekDecisions.flatMap(suggestionFromWeek), ...testSources];
}

export function setVariable(state, id, updates, now = new Date()) {
  const setting = variable(state.settings.variables, id);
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
    state.variableHistory.push({variableId: id, before: prior, after: structuredClone(setting), date: now.toISOString()});
  }
  if (prior.value !== setting.value) {
    for (const suggestion of listSuggestions(state)) {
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

export function settlePain(state, id, date, now = new Date()) {
  const report = state.painReports.find((item) => item.id === id);
  if (!report || report.settledDate) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date || date < report.sourceDate || date > localDate(now)) {
    throw new RangeError("Choose a settlement date between the report and today.");
  }
  report.settledDate = date;
  return true;
}

function recordPain(state, session) {
  const pain = session.actual.pain;
  const location = pain.location?.trim() || "Location not recorded";
  if (pain.reported !== true
    || state.painReports.some((report) => !report.settledDate && report.location.toLowerCase() === location.toLowerCase())) return;
  const priorReports = state.painReports.filter(({sourceSessionId}) => sourceSessionId === session.id).length;
  state.painReports.push({
    id: `${session.id}-pain${priorReports ? `-${priorReports + 1}` : ""}`, location, sourceSessionId: session.id,
    sourceNumber: session.number, sourceDate: session.trainingDate, settledDate: null,
  });
}

export function reconsiderSession(state, session, before, now = new Date()) {
  const prior = state.sessions.filter((entry) => compareSessions(entry, session) < 0).sort(compareSessions);
  const painChanged = JSON.stringify(before.actual.pain) !== JSON.stringify(session.actual.pain);
  const testsChanged = JSON.stringify(before.actual.tests) !== JSON.stringify(session.actual.tests)
    || JSON.stringify(before.actual.run) !== JSON.stringify(session.actual.run);
  if (painChanged) {
    recordPain(state, session);
    session.close.context.openPainReports = structuredClone(state.painReports.filter(({settledDate, sourceDate}) =>
      !settledDate && sourceDate <= session.trainingDate));
  }
  if (testsChanged) session.close.context.latestTests = structuredClone(latestTestResults(state, session));
  const {recommendations, blockedRules} = sessionDecisions(session, prior, state.painReports);
  const sameChange = (a, b) => a.variableId === b.variableId && a.from === b.from && a.to === b.to;
  session.close.recommendations = recommendations.map((entry) => {
    const matching = before.close.recommendations.find((old) => sameChange(old, entry));
    return {...entry, id: matching?.id ?? `${entry.id}-r${session.revision}`};
  });
  session.close.blockedRules = blockedRules;
  for (const old of before.close.recommendations) {
    if (!recommendations.some((entry) => sameChange(entry, old)) && resolvedStatus(state, old) === "pending") {
      state.suggestionStates[old.id] = {status: "superseded", date: now.toISOString()};
    }
  }
  if (session.actual.run.status === "skipped") {
    session.close.weeklyRun.knownBlocker = `Session #${session.number} was finished with a skipped run.`;
  } else delete session.close.weeklyRun.knownBlocker;
  evaluateClosedWeeks(state, now);
}

export function finishSession(state, now = new Date()) {
  const session = state.draft;
  if (!session) return null;
  const prior = [...state.sessions].filter((entry) => compareSessions(entry, session) < 0).sort(compareSessions);
  const previous = prior.findLast((entry) => entry.day === session.day);
  const priorIds = new Set(prior.map(({id}) => id));
  const earlierSuggestions = listSuggestions(state).filter((entry) =>
    priorIds.has(entry.sourceSessionId) && entry.day === session.day && ["pending", "declined", "superseded"].includes(entry.status));
  if (!state.anchorDate) state.anchorDate = session.trainingDate;
  const week = weekOf(state.anchorDate, session.trainingDate);
  const previousClosedWeek = state.weekDecisions.filter((decision) => decision.week < week)
    .sort((a, b) => a.week - b.week).at(-1);
  recordPain(state, session);
  const openPainReports = state.painReports.filter((report) => !report.settledDate);
  const {recommendations, blockedRules} = sessionDecisions(session, prior, state.painReports);
  const weeklyRun = {week, anchorDate: state.anchorDate, statusAtClose: "pending"};
  if (session.actual.run.status === "skipped") weeklyRun.knownBlocker = `Session #${session.number} was finished with a skipped run.`;
  session.close = structuredClone({
    variables: state.settings.variables, recommendations, blockedRules, earlierSuggestions,
    displayedVariableIds: displayedVariables(session), previousSession: previousSessionView(previous), weeklyRun,
    context: {
      weekNumber: week, weekInCycle: ((week - 1) % 4) + 1, testWeek: week % 4 === 0,
      latestTests: latestTestResults(state, session), selectedScoreStandard: state.settings.selectedScoreStandard,
      previousClosedWeekRunDecision: previousClosedWeek ?? null, openPainReports,
    },
  });
  session.status = "finished";
  session.finishedAt = now.toISOString();
  state.sessions.push(session);
  state.sessions.sort(compareSessions);
  state.draft = null;
  evaluateClosedWeeks(state, now);
  return session;
}

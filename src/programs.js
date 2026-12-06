export const EXERCISE_SPECS = {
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
export const NEGATIVES = ["negatives", "Negatives", "Pull-up bar", 3, [3], [90], {
  variableId: null, kind: "negatives", timeRangeS: {min: 3, max: 6, aim: 3},
  cue: "Jump to chin over the bar, then lower in 3–6 s.",
  instruction: "Step or jump until your chin is above the bar, then lower for three to six seconds without swinging.",
}];
export const STRICT = ["strict", "Strict pull-ups", "Pull-up bar", 3, null, [120, 180], {
  variableId: null, kind: "strict", cue: "Dead hang → chin over the bar → straight arms. No kicking.",
  instruction: "Start with straight arms, pull your chin above the bar and lower to straight arms without kicking.",
}];

export const DEFAULT_PROGRAM_ID = "default";
export const PROGRAM_DAYS = Object.freeze(["Push", "Pull", "Legs"]);

const FREE_WEIGHT = ["kg", "per hand"];
const TOTAL_WEIGHT = ["kg", "barbell total"];
const MACHINE_WEIGHT = ["kg", "machine setting"];
const CABLE_WEIGHT = ["kg", "cable stack"];
const SINGLE_WEIGHT = ["kg", "single dumbbell"];
const knownLoads = {
  "pec-fly": MACHINE_WEIGHT,
  "incline-press": FREE_WEIGHT,
  "flat-bench": TOTAL_WEIGHT,
  "chest-press": MACHINE_WEIGHT,
  "shoulder-press": FREE_WEIGHT,
  "lateral-raise": FREE_WEIGHT,
  "pushdown": CABLE_WEIGHT,
  "dead-hang": ["s", null, 1],
  "flexed-hang": ["s", null, 1],
  "pull-up-assistance": ["kg", "assistance", 5],
  row: FREE_WEIGHT,
  box: ["cm", null, 5],
  "back-squat": TOTAL_WEIGHT,
  "goblet-squat": SINGLE_WEIGHT,
  rdl: TOTAL_WEIGHT,
  "split-squat": FREE_WEIGHT,
  "leg-curl": MACHINE_WEIGHT,
  "calf-raise": MACHINE_WEIGHT,
};

function builtInCatalog() {
  const rows = [...Object.entries(EXERCISE_SPECS), ["Pull", [NEGATIVES, STRICT]]];
  return rows.flatMap(([day, specs]) => specs.flatMap(([id, name, equipment, sets, reps, rest, extra = {}]) => {
    const {variableId, alternatives = [], ...details} = extra;
    return [{name, equipment, variableId: variableId === undefined ? id : variableId}, ...alternatives].map(variant => ({
      ...details, ...variant, id: variant.variableId ?? id, days: [day], sets,
      repsMin: reps?.[0] ?? null, repsMax: reps?.at(-1) ?? null,
      restMinS: rest[0], restMaxS: rest.at(-1), weighted: knownLoads[variant.variableId]?.[0] === "kg",
      load: knownLoads[variant.variableId] ?? null,
    }));
  }));
}

const gymExercises = [
  ["push-up", "Push-up", "Floor", null, "Keep your body straight as you lower your chest toward the floor and push back up.", "Push"],
  ["dip", "Parallel bar dip", "Parallel bars", null, "Bend your elbows to lower yourself between the bars, then press back up.", "Push"],
  ["db-bench", "Dumbbell bench press", "Dumbbells", FREE_WEIGHT, "Lie on a flat bench, lower the dumbbells beside your chest and press them back up.", "Push"],
  ["pec-cable", "Cable fly", "Cable machine", CABLE_WEIGHT, "Bring the handles together in front of your chest with a slight bend in your elbows.", "Push"],
  ["standing-press", "Standing overhead press", "Barbell", TOTAL_WEIGHT, "Stand tall, press the bar from your shoulders to overhead and return to the start.", "Push"],
  ["machine-shoulder", "Machine shoulder press", "Shoulder press machine", MACHINE_WEIGHT, "Press the handles upward from shoulder height and lower them slowly.", "Push"],
  ["overhead-triceps", "Overhead triceps extension", "Dumbbells", SINGLE_WEIGHT, "Hold a dumbbell overhead, bend your elbows to lower it behind your head and straighten them again.", "Push"],
  ["triceps-extension", "Cable triceps extension", "Cable machine", CABLE_WEIGHT, "Keep your elbows still as you straighten your arms against the cable and return slowly.", "Push"],
  ["incline-machine", "Incline chest press machine", "Incline chest press machine", MACHINE_WEIGHT, "Align the handles with your upper chest and press them up and away from you.", "Push"],
  ["chin-up", "Chin-up", "Pull-up bar", null, "Grip the bar with your palms facing you and pull your chin above it before lowering under control.", "Pull"],
  ["lat-pulldown", "Lat pulldown", "Lat pulldown machine", MACHINE_WEIGHT, "Sit with your thighs under the pad, pull the bar toward your upper chest and let it rise slowly.", "Pull"],
  ["seated-row", "Seated cable row", "Cable machine", CABLE_WEIGHT, "Sit tall, draw the cable handle toward your lower ribs and reach forward again without rocking.", "Pull"],
  ["barbell-row", "Barbell row", "Barbell", TOTAL_WEIGHT, "Hinge forward at your hips and draw the bar toward your lower ribs without changing your torso angle.", "Pull"],
  ["chest-row", "Chest-supported dumbbell row", "Dumbbells", FREE_WEIGHT, "Rest your chest against the bench and pull the dumbbells toward your sides, then lower them slowly.", "Pull"],
  ["face-pull", "Cable face pull", "Cable machine", CABLE_WEIGHT, "Pull the rope toward eye level and bring your hands apart as your elbows move back.", "Pull"],
  ["rear-delt", "Reverse pec fly", "Pec fly machine", MACHINE_WEIGHT, "Face the pad and pull the handles outward with slightly bent elbows.", "Pull"],
  ["db-curl", "Dumbbell curl", "Dumbbells", FREE_WEIGHT, "Keep your elbows by your sides as you curl the dumbbells toward your shoulders and lower them.", "Pull"],
  ["hammer-curl", "Hammer curl", "Dumbbells", FREE_WEIGHT, "With palms facing each other, bend your elbows to lift the dumbbells and lower them under control.", "Pull"],
  ["cable-curl", "Cable curl", "Cable machine", CABLE_WEIGHT, "Keep your upper arms still and curl the cable handle toward your shoulders.", "Pull"],
  ["preacher-curl", "Preacher curl", "Preacher curl machine", MACHINE_WEIGHT, "Rest your upper arms on the pad and curl the handles toward you, then straighten your arms slowly.", "Pull"],
  ["shrug", "Dumbbell shrug", "Dumbbells", FREE_WEIGHT, "Hold the dumbbells by your sides, lift your shoulders straight up and lower them slowly.", "Pull"],
  ["front-squat", "Front squat", "Barbell", TOTAL_WEIGHT, "Balance the bar across the front of your shoulders, keep your elbows up and squat down before standing.", "Legs"],
  ["deadlift", "Barbell deadlift", "Barbell", TOTAL_WEIGHT, "Start with the bar close to your shins and stand up by straightening your hips and knees together.", "Legs"],
  ["leg-press", "Leg press", "Leg press machine", MACHINE_WEIGHT, "Plant your feet on the platform and press it away, then lower it with your back against the pad.", "Legs"],
  ["leg-extension", "Leg extension", "Leg extension machine", MACHINE_WEIGHT, "Line your knees up with the machine pivot and straighten your legs before lowering the pad slowly.", "Legs"],
  ["hip-thrust", "Barbell hip thrust", "Barbell", TOTAL_WEIGHT, "Rest your upper back on a bench and press through your feet to lift your hips against the padded bar.", "Legs"],
  ["glute-bridge", "Glute bridge", "Floor", null, "Lie on your back with knees bent and push through your heels to raise your hips.", "Legs"],
  ["walking-lunge", "Walking lunge", "Dumbbells", FREE_WEIGHT, "Take a step forward and bend both knees, then push through the front foot to take the next step.", "Legs"],
  ["reverse-lunge", "Reverse lunge", "Dumbbells", FREE_WEIGHT, "Step backward and bend both knees before pushing through the front foot to return.", "Legs"],
  ["step-up", "Dumbbell step-up", "Dumbbells", FREE_WEIGHT, "Place one foot fully on a stable step and stand up through that leg before stepping down.", "Legs"],
  ["seated-calf", "Seated calf raise", "Calf raise machine", MACHINE_WEIGHT, "Raise your heels by pressing through the balls of your feet, then lower them slowly.", "Legs"],
  ["hip-abduction", "Hip abduction machine", "Hip abduction machine", MACHINE_WEIGHT, "Sit upright and press your knees outward against the pads before returning slowly.", "Legs"],
  ["hanging-knee", "Hanging knee raise", "Pull-up bar", null, "Hang still and draw your knees toward your chest before lowering them without swinging.", "Pull"],
  ["crunch", "Crunch", "Floor", null, "Lie with your knees bent and curl your shoulders a small distance off the floor before lowering.", "Legs"],
];

const CATALOG = [...builtInCatalog(), ...gymExercises.map(([id, name, equipment, load, instruction, day]) => ({
  id, name, equipment, load, instruction, days: [day], weighted: Boolean(load),
  sets: 3, repsMin: 8, repsMax: 12, restMinS: 90, restMaxS: 90,
}))];

export function exerciseCatalog(state, search = "") {
  const query = search.trim().toLowerCase();
  return structuredClone([...CATALOG, ...(state.customExercises ?? [])].filter(exercise => !query
    || [exercise.name, exercise.equipment, ...exercise.days].some(term => term.toLowerCase().includes(query))));
}

function nextId(prefix, rows) {
  return prefix + (1 + Math.max(0, ...rows.map(({id}) => Number(id.slice(prefix.length)) || 0)));
}

function checkedText(value, label, max) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed || trimmed.length > max) throw new RangeError(`Enter ${label} of 1–${max} characters.`);
  return trimmed;
}

export function createCustomExercise(state, {name, instruction = "", weighted = false}) {
  const title = checkedText(name, "an exercise name", 80);
  if (typeof instruction !== "string" || instruction.length > 240) throw new RangeError("Keep the instruction within 240 characters.");
  if (exerciseCatalog(state).some(exercise => exercise.name.toLowerCase() === title.toLowerCase())) {
    throw new RangeError("An exercise already has that name.");
  }
  const rows = state.customExercises ??= [];
  const exercise = {
    id: nextId("custom-", rows), key: crypto.randomUUID(), name: title, equipment: weighted ? "Weights" : "Bodyweight",
    instruction: instruction.trim(), weighted: weighted === true,
    load: weighted === true ? [...FREE_WEIGHT] : null, days: [...PROGRAM_DAYS],
    sets: 3, repsMin: 8, repsMax: 12, restMinS: 90, restMaxS: 90,
  };
  rows.push(exercise);
  return exercise;
}

const blankDays = () => Object.fromEntries(PROGRAM_DAYS.map(day => [day, {run: false, exercises: []}]));
function exerciseDefault(entry) {
  const {id: catalogId, sets, repsMin, repsMax, restMinS, restMaxS} = entry;
  return {catalogId, sets, repsMin, repsMax, restMinS, restMaxS};
}

function builtInProgram(state) {
  const catalogue = new Map(CATALOG.map(entry => [entry.id, entry]));
  const days = Object.fromEntries(PROGRAM_DAYS.map(day => [day, {
    run: true,
    exercises: EXERCISE_SPECS[day].map(([id, , , , , , extra]) => {
      const variant = state.settings.variants?.[id] ?? extra?.variableId ?? id;
      return exerciseDefault(catalogue.get(variant));
    }),
  }]));
  return {id: DEFAULT_PROGRAM_ID, name: "Push / Pull / Legs", version: 1, days, builtIn: true};
}

export function listPrograms(state) {
  return [builtInProgram(state), ...(state.programs ?? [])];
}

export function selectedProgram(state) {
  return (state.programs ?? []).find(program => program.id === state.settings.programId) ?? builtInProgram(state);
}

export function getProgramSettings(state, programId = state.settings.programId ?? DEFAULT_PROGRAM_ID) {
  return programId === DEFAULT_PROGRAM_ID ? state.settings : (state.programs ?? []).find(program => program.id === programId);
}

export function selectProgram(state, id) {
  if (!getProgramSettings(state, id)) throw new RangeError("Choose an existing program.");
  state.settings.programId = id;
  return selectedProgram(state);
}

const runVariable = () => ({id: "run-speed", name: "Run speed", value: null, unit: "km/h", basis: null, step: 0.2});

export function createProgram(state, name, {copyDefault = false} = {}) {
  const title = checkedText(name, "a program name", 80);
  const rows = state.programs ??= [];
  const program = {
    id: nextId("program-", rows), key: crypto.randomUUID(), name: title, version: 1,
    days: copyDefault ? builtInProgram(state).days : blankDays(),
    anchorDate: null, variables: [runVariable()], pullUpPhase: 1,
  };
  addProgramVariables(program, exerciseCatalog(state));
  rows.push(program);
  return program;
}

const validInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

export function validateProgramDays(days, catalogue) {
  const byId = new Map(catalogue.map(item => [item.id, item]));
  if (!days || Object.keys(days).length !== PROGRAM_DAYS.length) throw new RangeError("Set up Push, Pull and Legs days.");
  for (const name of PROGRAM_DAYS) {
    const day = days[name];
    if (!day || typeof day.run !== "boolean" || !Array.isArray(day.exercises) || day.exercises.length > 30) {
      throw new RangeError(`Check the ${name} day.`);
    }
    const ids = new Set();
    for (const slot of day.exercises) {
      const entry = byId.get(slot?.catalogId);
      if (!entry || ids.has(slot.catalogId) || !validInt(slot.sets, 1, 50)
        || (entry.repsMin == null ? slot.repsMin !== null || slot.repsMax !== null
          : !validInt(slot.repsMin, 1, 500) || !validInt(slot.repsMax, slot.repsMin, 500))
        || !validInt(slot.restMinS ?? entry.restMinS, 0, 3600)
        || !validInt(slot.restMaxS ?? entry.restMaxS, slot.restMinS ?? entry.restMinS, 3600)) {
        throw new RangeError(`Check the exercises, sets, reps and rest for ${name} day.`);
      }
      ids.add(slot.catalogId);
    }
  }
}

function addProgramVariables(program, catalogue) {
  const byId = new Map(catalogue.map(exercise => [exercise.id, exercise]));
  const slots = PROGRAM_DAYS.flatMap(day => program.days[day].exercises);
  for (const slot of slots) {
    const entry = byId.get(slot.catalogId);
    if (!entry?.load || program.variables.some(variable => variable.id === entry.id)) continue;
    const [unit, basis, step = null] = entry.load;
    program.variables.push({
      id: entry.id, name: entry.name, unit, basis, step, value: null,
      ...(entry.key ? {catalogKey: entry.key} : {}),
    });
  }
}

export function saveProgram(state, id, {name, days}) {
  if (id === DEFAULT_PROGRAM_ID) throw new RangeError("Create a copy to edit the built-in program.");
  const program = getProgramSettings(state, id);
  if (!program) throw new RangeError("Choose an existing program.");
  const title = checkedText(name, "a program name", 80);
  const catalogue = exerciseCatalog(state);
  validateProgramDays(days, catalogue);
  if (program.name !== title || JSON.stringify(program.days) !== JSON.stringify(days)) {
    Object.assign(program, {name: title, days: structuredClone(days), version: program.version + 1});
    addProgramVariables(program, catalogue);
  }
  return program;
}

export function isProgramDayConfigured(program, day) {
  const workout = program.days[day];
  return Boolean(workout && (workout.run || workout.exercises.length));
}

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
      ...details, ...variant, id: variant.variableId ?? id, days: [day], category: day, sets,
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
  ["db-fly", "Dumbbell chest fly", "Dumbbells", FREE_WEIGHT, "Lie on a flat bench. Keep a slight bend in your elbows as you open your arms, then bring the dumbbells together above your chest.", "Push"],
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
  ["incline-push-up", "Bench incline push-up", "Bench", null, "Place your hands on a stable bench, keep your body straight and lower your chest toward the edge before pressing away.", "Push"],
  ["knee-push-up", "Knee push-up", "Floor", null, "Keep a straight line from your head to your knees, lower your chest and press back up.", "Push"],
  ["decline-push-up", "Decline push-up", "Bench", null, "Rest your feet on a stable bench, keep your body straight and lower your chest before pressing up.", "Push"],
  ["incline-barbell", "Incline barbell bench press", "Barbell", TOTAL_WEIGHT, "Lie on an incline bench, lower the bar toward your upper chest and press it back up.", "Push"],
  ["close-grip-bench", "Close-grip bench press", "Barbell", TOTAL_WEIGHT, "Grip near shoulder width, lower the bar toward your chest with elbows close and press it back up.", "Push"],
  ["db-floor-press", "Dumbbell floor press", "Dumbbells", FREE_WEIGHT, "Lie on the floor, lower the dumbbells until your upper arms touch down lightly and press back up.", "Push"],
  ["arnold-press", "Arnold press", "Dumbbells", FREE_WEIGHT, "Begin with palms facing you, rotate them forward as you press overhead and reverse the motion to lower.", "Push"],
  ["single-cable-lateral", "Single-arm cable lateral raise", "Cable machine", CABLE_WEIGHT, "With a softly bent elbow, raise the handle out to shoulder height and lower slowly. Repeat on the other side.", "Push", {kind: "sided", sideUnit: "arm"}],
  ["lying-triceps", "Lying triceps extension", "EZ bar", TOTAL_WEIGHT, "Lie on a bench, bend your elbows to lower the bar near your forehead and straighten your arms.", "Push"],
  ["neutral-pull-up", "Neutral-grip pull-up", "Pull-up bar", null, "Use handles with your palms facing each other, pull your chin above your hands and lower under control.", "Pull"],
  ["band-assisted", "Band-assisted pull-up", "Resistance band", null, "With a securely looped resistance band supporting one knee, pull your chin above the bar and lower under control.", "Pull"],
  ["inverted-row", "Inverted row", "Rack bar", null, "Hang beneath a securely fixed bar, keep your body straight and pull your chest toward the bar.", "Pull"],
  ["band-pull-apart", "Band pull-apart", "Resistance band", null, "Hold the band at chest height, pull your hands apart with nearly straight arms and return slowly.", "Pull"],
  ["straight-arm-pulldown", "Straight-arm pulldown", "Cable machine", CABLE_WEIGHT, "With elbows slightly bent, sweep the handle from in front of you to your thighs and let it rise slowly.", "Pull"],
  ["single-cable-row", "Single-arm cable row", "Cable machine", CABLE_WEIGHT, "Draw the handle toward your lower ribs without twisting, then reach forward. Repeat on the other side.", "Pull", {kind: "sided", sideUnit: "arm"}],
  ["t-bar-row", "T-bar row", "T-bar row machine", MACHINE_WEIGHT, "Brace your chest or torso as the machine allows, draw the handles toward your ribs and lower slowly.", "Pull"],
  ["cable-rear-delt", "Cable reverse fly", "Cable machine", CABLE_WEIGHT, "Pull the crossed cable handles out to your sides with slightly bent elbows, then return slowly.", "Pull"],
  ["ez-curl", "EZ-bar curl", "EZ bar", TOTAL_WEIGHT, "Keep your elbows near your sides, curl the bar toward your chest and lower it slowly.", "Pull"],
  ["concentration-curl", "Concentration curl", "Dumbbell", SINGLE_WEIGHT, "Sit and brace your upper arm against the inside of your thigh. Curl the dumbbell, lower it and switch sides.", "Pull", {kind: "sided", sideUnit: "arm"}],
  ["bodyweight-squat", "Bodyweight squat", "Floor", null, "Bend your hips and knees to squat with your feet planted, then stand tall.", "Legs"],
  ["sit-to-stand", "Sit to stand", "Bench", null, "Sit on a stable bench, plant your feet and press through them to stand. Sit down under control.", "Legs"],
  ["sumo-deadlift", "Sumo deadlift", "Barbell", TOTAL_WEIGHT, "Take a wide stance, grip the bar inside your knees and straighten your hips and knees to stand.", "Legs"],
  ["trap-bar-deadlift", "Trap-bar deadlift", "Trap bar", TOTAL_WEIGHT, "Stand inside the bar, take both handles and stand by straightening your hips and knees together.", "Legs"],
  ["single-leg-rdl", "Single-leg Romanian deadlift", "Dumbbell", SINGLE_WEIGHT, "Balance on one leg, reach the other leg back as you fold at the hips and stand tall again. Switch sides.", "Legs", {kind: "sided", sideUnit: "leg"}],
  ["prone-leg-curl", "Lying leg curl", "Lying leg curl machine", MACHINE_WEIGHT, "Lie face down, line your knees up with the pivot and curl your heels toward you before lowering.", "Legs"],
  ["seated-leg-curl", "Seated leg curl", "Seated leg curl machine", MACHINE_WEIGHT, "Sit with your knees aligned to the pivot, curl your legs down and let the pad return slowly.", "Legs"],
  ["hip-thrust-machine", "Machine hip thrust", "Hip thrust machine", MACHINE_WEIGHT, "Set the pad across your hips, press through your feet to lift your hips and lower under control.", "Legs"],
  ["cable-kickback", "Cable glute kickback", "Cable machine", CABLE_WEIGHT, "Move one ankle back against the cable without arching your lower back, then return. Switch legs.", "Legs", {kind: "sided", sideUnit: "leg"}],
  ["bodyweight-calf", "Standing bodyweight calf raise", "Floor", null, "Press through the balls of your feet to raise your heels, then lower slowly.", "Legs"],
  ["db-calf", "Dumbbell calf raise", "Dumbbells", FREE_WEIGHT, "Hold dumbbells by your sides, raise your heels and lower them under control.", "Legs"],
  ["front-plank", "Front plank", "Floor", ["s", null], "Support yourself on your forearms and toes, and hold your body in a straight line.", "Legs", {kind: "hold", repsMin: null, repsMax: null}],
  ["ab-wheel", "Ab wheel rollout", "Ab wheel", null, "From your knees, roll the wheel forward while keeping your lower back steady, then pull it back.", "Legs"],
  ["cable-crunch", "Cable crunch", "Cable machine", CABLE_WEIGHT, "Kneel with the rope near your head, curl your rib cage toward your pelvis and return slowly.", "Legs"],
];

const treadmillMetrics = ["distanceM", "elapsedS", "speedKmh", "inclinePct"];
const movementMetrics = ["distanceM", "elapsedS", "speedKmh"];
const intervalRecovery = {restMinS: 120, restMaxS: 120};
const cardioExercises = [
  ["treadmill-warm-up", "Treadmill warm-up", "Treadmill", treadmillMetrics, "Start at an easy pace and gradually build up before the main workout.", {durationS: 300}],
  ["treadmill-400m", "Treadmill 400 m interval", "Treadmill", treadmillMetrics, "Run the 400 m at your chosen pace and record what you completed.", {distanceM: 400, inclinePct: 1}],
  ["treadmill-3x400m", "Treadmill 3 × 400 m", "Treadmill", treadmillMetrics, "Run three 400 m intervals and walk during the recovery between them.", {sets: 3, distanceM: 400, inclinePct: 1, ...intervalRecovery}],
  ["treadmill-4x400m", "Treadmill 4 × 400 m", "Treadmill", treadmillMetrics, "Run four 400 m intervals and walk during the recovery between them.", {sets: 4, distanceM: 400, inclinePct: 1, ...intervalRecovery}],
  ["track-3x400m", "Track 3 × 400 m", "Track", movementMetrics, "Run three 400 m intervals on a measured track and walk during the recovery between them.", {sets: 3, distanceM: 400, ...intervalRecovery}],
  ["track-4x400m", "Track 4 × 400 m", "Track", movementMetrics, "Run four 400 m intervals on a measured track and walk during the recovery between them.", {sets: 4, distanceM: 400, ...intervalRecovery}],
  ["1000m-run", "1000 m run", "Treadmill or track", movementMetrics, "Run 1000 m at your chosen pace and record your actual distance and time.", {distanceM: 1000}],
  ["treadmill-easy-20", "Easy treadmill run (20 min)", "Treadmill", treadmillMetrics, "Run at an easy pace for 20 minutes and record the time you actually ran.", {durationS: 1200}],
  ["outdoor-easy-20", "Easy outdoor run (20 min)", "Outdoors", movementMetrics, "Run outdoors at an easy pace for 20 minutes and record your actual time.", {durationS: 1200}],
  ["treadmill-walk", "Treadmill walk", "Treadmill", treadmillMetrics, "Walk at your chosen pace and record time, distance, speed or incline if available."],
  ["treadmill-cool-down", "Treadmill cool-down walk", "Treadmill", treadmillMetrics, "Slow to a comfortable walk and record the time you actually spent walking."],
  ["treadmill-run", "Treadmill run", "Treadmill", treadmillMetrics, "Run at your chosen pace and record time, distance, speed or incline if available."],
  ["track-run", "Track run", "Track", movementMetrics, "Run on a measured track and record your distance and time."],
  ["outdoor-run", "Outdoor run", "Outdoors", movementMetrics, "Run outdoors and record the distance and elapsed time you measured."],
  ["stationary-bike", "Stationary cycling", "Stationary bike", movementMetrics, "Pedal at your chosen effort and record the elapsed time or the distance shown by the bike."],
  ["outdoor-cycling", "Outdoor cycling", "Bicycle", movementMetrics, "Ride outdoors and record the elapsed time or distance you measured."],
  ["elliptical", "Elliptical", "Elliptical trainer", movementMetrics, "Keep your feet on the pedals and record the elapsed time or distance shown by the machine."],
  ["indoor-rowing", "Indoor rowing", "Rowing machine", movementMetrics, "Drive with your legs before drawing the handle toward your body. Record the time or distance shown."],
  ["stair-climb", "Stair climber", "Stair machine", ["elapsedS"], "Climb at a pace you can maintain and record the elapsed time."],
];

const fitnessExercises = [
  ["fitness-1000m", "1000 m test", "Treadmill or track", "run-1000m", ["distanceM", "elapsedS", "inclinePct"], "Time exactly 1000 m on a track or on a treadmill at 1% incline.", {distanceM: 1000}],
  ["fitness-50m", "50 m sprint", "Track", "sprint-50m", ["distanceM", "elapsedS"], "Time two attempts over exactly 50 m on a track.", {sets: 2, distanceM: 50}],
  ["fitness-long-jump", "Standing long jump", "Open floor or track", "long-jump", ["distanceCm"], "Jump from a standing start and measure to the nearest landing mark. Record three attempts.", {sets: 3}],
  ["fitness-pull-ups", "Strict pull-up test", "Pull-up bar", "pull-ups", ["strictReps"], "Count repetitions that start with straight arms, bring your chin above the bar and return to straight arms without kicking."],
];

// Only these search names were selected from the cited English translations.
// Chinese search terms are local additions. The catalogue IDs remain canonical.
export const SEARCH_NAMES = {
  "pec-cable": {record:323, translation:207, names:["Cable Cross-over"], zh:["龙门架夹胸","绳索夹胸"],
    authors:"wger.de, tuckerm", license:"3.0"},
  row: {record:81, translation:362, names:["One Arm DB Rows","One-Arm Dumbbell Row","Dumbbell Single-Arm Row"],
    zh:["单臂哑铃划船"], authors:"sebk", license:"4.0"},
  "fitness-long-jump": {record:2771, translation:5745, names:["Standing Broad Jump"], zh:["立定跳远"],
    authors:"AlejandroOS", license:"4.0"}
};

const effortDefaults = {sets: 1, repsMin: null, repsMax: null, restMinS: 0, restMaxS: 0, weighted: false, load: null};
const CATALOG = [
  ...builtInCatalog(),
  ...gymExercises.map(([id, name, equipment, load, instruction, day, details]) => ({
    id, name, equipment, load, instruction, days: [day], category: day, weighted: load?.[0] === "kg",
    sets: 3, repsMin: 8, repsMax: 12, restMinS: 90, restMaxS: 90, ...details,
  })),
  ...cardioExercises.map(([id, name, equipment, metrics, instruction, target]) => ({
    ...effortDefaults, id, name, equipment, metrics, instruction, kind: "cardio", category: "Cardio", days: PROGRAM_DAYS, ...target,
  })),
  ...fitnessExercises.map(([id, name, equipment, testKind, metrics, instruction, target]) => ({
    ...effortDefaults, id, name, equipment, testKind, metrics, instruction, kind: "fitness-test", category: "Fitness test", days: PROGRAM_DAYS, ...target,
  })),
].map(entry => {
  const search = SEARCH_NAMES[entry.id];
  return search ? {...entry, keywords:[...search.names,...search.zh]} : entry;
});

const catalogueText = value => value.toLowerCase().replaceAll("×", "x").replace(/[\s-]+/g, "");

export function exerciseCatalog(state, search = "") {
  const query = catalogueText(search);
  return structuredClone([...CATALOG, ...(state.customExercises ?? [])].filter(exercise => !query
    || [exercise.name, exercise.equipment, exercise.category ?? "", ...exercise.days, ...(exercise.keywords ?? [])]
      .some(term => catalogueText(term).includes(query))));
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

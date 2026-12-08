import { exerciseCatalog } from "./programs.js";

// Each built-in belongs to exactly one physical station. Keep similar movements
// on different equipment distinct (a cable row and a dumbbell row, for example).
const roomDefinitions = [
  ["machines", "Upper body machines", "上肢器械区", [
    ["pec-deck", "Pec deck", "蝴蝶机", "pec-fly rear-delt"],
    ["chest-press", "Chest press", "坐姿推胸机", "chest-press"],
    ["incline-press-machine", "Incline chest press", "上斜推胸机", "incline-machine"],
    ["shoulder-press-machine", "Shoulder press", "推肩机", "machine-shoulder"],
    ["lat-pulldown", "Lat pulldown", "高位下拉机", "lat-pulldown"],
    ["seated-row", "Seated cable row", "坐姿绳索划船机", "seated-row single-cable-row"],
    ["preacher-curl", "Preacher curl", "牧师凳弯举机", "preacher-curl"],
    ["t-bar-row", "T-bar row", "T 杠划船机", "t-bar-row"],
  ]],
  ["free-weights", "Free weights", "自由重量区", [
    ["dumbbells", "Dumbbell rack", "哑铃区", "lateral-raise goblet-squat overhead-triceps db-curl hammer-curl shrug walking-lunge reverse-lunge single-leg-rdl db-calf"],
    ["adjustable-bench", "Adjustable bench", "可调式训练凳", "incline-press shoulder-press row split-squat db-bench db-fly chest-row incline-push-up decline-push-up arnold-press concentration-curl sit-to-stand"],
    ["barbell-bench", "Barbell bench", "杠铃卧推凳", "flat-bench incline-barbell close-grip-bench lying-triceps hip-thrust"],
    ["squat-rack", "Squat rack", "深蹲架", "back-squat front-squat standing-press inverted-row"],
    ["lifting-platform", "Lifting platform", "举重台", "rdl barbell-row deadlift ez-curl sumo-deadlift trap-bar-deadlift"],
  ]],
  ["lower-body", "Lower body", "下肢器械区", [
    ["leg-press", "Leg press", "腿举机", "leg-press"],
    ["leg-extension", "Leg extension", "腿屈伸机", "leg-extension"],
    ["leg-curl", "Seated leg curl", "坐姿腿弯举机", "leg-curl seated-leg-curl"],
    ["lying-leg-curl", "Lying leg curl", "俯卧腿弯举机", "prone-leg-curl"],
    ["calf-machine", "Calf raise", "提踵机", "calf-raise seated-calf"],
    ["hip-abduction", "Hip abduction", "髋外展机", "hip-abduction"],
    ["hip-thrust-machine", "Hip thrust", "臀推机", "hip-thrust-machine"],
  ]],
  ["functional", "Functional training", "功能训练区", [
    ["pull-up-bar", "Pull-up rig", "引体向上架", "dead-hang flexed-hang scapular negatives strict chin-up hanging-knee neutral-pull-up band-assisted fitness-pull-ups"],
    ["assisted-pull-up", "Assisted pull-up", "辅助引体向上机", "pull-up-assistance"],
    ["dip-bars", "Parallel bars", "双杠", "dip"],
    ["cable", "Cable crossover", "龙门架", "pushdown pec-cable triceps-extension face-pull cable-curl single-cable-lateral straight-arm-pulldown cable-rear-delt cable-kickback cable-crunch"],
    ["box", "Plyometric box", "跳箱", "box step-up"],
    ["mat", "Open training floor", "垫上训练区", "push-up glute-bridge crunch knee-push-up db-floor-press band-pull-apart bodyweight-squat bodyweight-calf front-plank ab-wheel"],
  ]],
  ["cardio", "Cardio", "有氧器械区", [
    ["treadmill", "Treadmill", "跑步机", "treadmill-warm-up treadmill-400m treadmill-3x400m treadmill-4x400m 1000m-run treadmill-easy-20 treadmill-walk treadmill-cool-down treadmill-run fitness-1000m"],
    ["bike", "Stationary bike", "健身单车", "stationary-bike"],
    ["elliptical", "Elliptical", "椭圆机", "elliptical"],
    ["rower", "Rowing ergometer", "划船测功仪", "indoor-rowing"],
    ["stair-climber", "Stair climber", "爬楼机", "stair-climb"],
  ]],
  ["track", "Track & field", "田径区", [
    ["track", "Running lane", "跑道", "track-3x400m track-4x400m outdoor-easy-20 track-run outdoor-run fitness-50m"],
    ["jump-lane", "Long jump lane", "立定跳远区", "fitness-long-jump"],
    ["outdoor-bike", "Road bike", "公路自行车", "outdoor-cycling"],
  ]],
];

export const GYM_ROOMS = roomDefinitions.map(([id, name, zh, definitions]) => {
  const frontCount = definitions.length <= 3 ? definitions.length : Math.ceil(definitions.length / 2);
  const backCount = definitions.length - frontCount;
  const stations = definitions.map(([model, stationName, stationZh, exercises], index) => {
    const front = index < frontCount;
    const column = front ? index : index - frontCount;
    const columns = front ? frontCount : backCount;
    return {
      id: model, model, room: id, name: stationName, zh: stationZh, exerciseIds: exercises.split(" "),
      x: (column - (columns - 1) / 2) * 3.4, z: backCount === 0 ? 0 : front ? 0.95 : -2.35,
    };
  });
  return {id, name, zh, stations};
});

export const GYM_STATIONS = GYM_ROOMS.flatMap(room => room.stations);
const byStation = new Map(GYM_STATIONS.map(station => [station.id, station]));
const byExercise = new Map(GYM_STATIONS.flatMap(station => station.exerciseIds.map(id => [id, station])));
const catalogueNames = new Map(exerciseCatalog({}).map(entry => [entry.name.toLowerCase(), entry.id]));
const legacyStation = new Map(Object.entries({
  chest: "barbell-bench", squat: "squat-rack", assisted: "assisted-pull-up",
  run: "treadmill", intervals: "treadmill", test: "treadmill", "test-1000m": "treadmill", "run-1000m": "treadmill",
  "warm-up": "treadmill", interval: "treadmill", recovery: "treadmill", "cool-down": "treadmill",
  "sprint-50m": "track", "pull-ups": "pull-up-bar", "long-jump": "jump-lane",
}));

function stationByName(name) {
  return typeof name === "string" ? byExercise.get(catalogueNames.get(name.trim().toLowerCase())) : undefined;
}

function openStation(exercise) {
  // Custom exercises record "Weights" or "Bodyweight", without specifying a machine.
  return byStation.get(exercise?.weighted || exercise?.equipment === "Weights" ? "dumbbells" : "mat");
}

export function stationForExercise(exercise, actualSet) {
  if (exercise?.testKind === "run-1000m" && actualSet?.venue === "track") return byStation.get("track");
  if (actualSet?.exercise && actualSet.exercise !== exercise?.name) {
    return stationByName(actualSet.exercise) ?? openStation(actualSet);
  }
  if (typeof exercise === "string") {
    return byExercise.get(exercise) ?? stationByName(exercise) ?? byStation.get(legacyStation.get(exercise)) ?? openStation();
  }
  // Named workouts use catalogId. Older snapshots can reuse a slot ID for
  // different variants, and store its selected exercise in variableId/name.
  return byExercise.get(exercise?.catalogId) ?? byExercise.get(exercise?.variableId)
    ?? byExercise.get(exercise?.id) ?? stationByName(exercise?.name ?? exercise?.exercise)
    ?? byStation.get(legacyStation.get(exercise?.id) ?? legacyStation.get(exercise?.kind) ?? legacyStation.get(exercise?.mode))
    ?? openStation(exercise);
}

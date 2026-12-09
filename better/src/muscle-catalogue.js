import { translatedInstruction } from "./exercise-zh.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";

// Groups are regions of movement, so the same diagram can represent both muscles
// and broader labels (e.g. "shoulders") when a source does not identify a head.
const muscle = (en, zh, actionEn, actionZh) => ({name: [en, zh], action: [actionEn, actionZh]});
export const additionalMuscles = {
  biceps: muscle("Biceps", "肱二头肌", "Bends the elbow and helps turn the palm upward.", "屈肘，并帮助将手掌转向上方。"),
  forearms: muscle("Forearms", "前臂肌群", "The finger and wrist muscles maintain grip on a bar or handle.", "手指和手腕的肌肉帮助握紧杠或把手。"),
  deltoids: muscle("Shoulders (deltoids)", "肩部（三角肌）", "Different parts of the deltoid lift the upper arm in different directions.", "三角肌的不同部分可将上臂抬向不同方向。"),
  posteriorDeltoid: muscle("Rear shoulder (posterior deltoid)", "肩后侧（三角肌后束）", "Moves the upper arm back or outward behind the body.", "使上臂向后伸或向后侧展开。"),
  lateralDeltoid: muscle("Side shoulder (lateral deltoid)", "肩外侧（三角肌中束）", "Lifts the upper arm out to the side.", "使上臂从身体侧面抬起。"),
  traps: muscle("Trapezius", "斜方肌", "Its fibers help lift, lower, draw together and rotate the shoulder blades.", "不同部分协助肩胛骨上提、下压、内收和旋转。"),
  middleBack: muscle("Mid-back", "中背部肌群", "Muscles between the shoulder blades help draw them toward the spine.", "两侧肩胛骨之间的肌肉使肩胛骨向脊柱靠拢。"),
  lowerBack: muscle("Lower back", "下背部肌群", "The back extensors help extend and steady the spine.", "背部伸肌帮助伸展并稳定脊柱。"),
  lats: muscle("Lats", "背阔肌", "Pulls the upper arm down and toward the torso.", "将上臂向下拉向躯干。"),
  abdominals: muscle("Abdominals", "腹部肌群", "Can bend the trunk or brace it against extension.", "可使躯干屈曲，也可稳定躯干、抵抗过度伸展。"),
  glutes: muscle("Glutes", "臀肌", "The gluteal muscles extend the hip and help stabilize the pelvis.", "臀肌可伸展髋关节，并帮助稳定骨盆。"),
  hipFlexors: muscle("Hip flexors", "髋屈肌群", "Bring the thigh toward the trunk.", "将大腿抬向躯干。"),
  quadriceps: muscle("Quadriceps", "股四头肌", "Straighten the knee.", "使膝关节伸直。"),
  hamstrings: muscle("Hamstrings", "腘绳肌", "Bend the knee and help extend the hip.", "使膝关节屈曲，并协助髋关节伸展。"),
  calves: muscle("Calves", "小腿后侧肌群", "Point the foot down and lift the heel.", "使脚尖向下，并帮助抬起脚跟。"),
  adductors: muscle("Inner thigh (hip adductors)", "大腿内侧（髋内收肌群）", "Draw the thigh inward toward the midline.", "将大腿向身体中线内收。"),
  abductors: muscle("Outer hip (hip abductors)", "髋外侧（髋外展肌群）", "Move the thigh out to the side and stabilize the pelvis on one leg.", "使大腿向外侧展开，并在单腿支撑时稳定骨盆。")
};

// Public-domain Free Exercise DB. Each row points to the exact muscle fields of
// the reviewed movement in a pinned revision. Multiple IDs share a movement
// when only its duration, test protocol, or number of efforts changes.
const datasetUrl = "https://github.com/yuhonas/free-exercise-db/blob/1932bd844ae839ec2d9bcdc95be43f49636ee0d4/dist/exercises.json";
const database = [
  ["pec-fly", "Butterfly", 2866, 2874, "chest", ""],
  ["flat-bench", "Barbell Bench Press - Medium Grip", 1100, 1111, "chest", "deltoids triceps"],
  ["pushdown", "Triceps Pushdown - Rope Attachment", 21548, 21556, "triceps", ""],
  ["row", "One-Arm Dumbbell Row", 12608, 12620, "middleBack", "biceps lats deltoids"],
  ["scapular", "Scapular Pull-Up", 16117, 16128, "traps", "lats middleBack"],
  ["back-squat", "Barbell Squat", 1631, 1644, "quadriceps", "calves glutes hamstrings lowerBack"],
  ["goblet-squat", "Goblet Squat", 7870, 7883, "quadriceps", "calves glutes hamstrings deltoids"],
  ["rdl", "Romanian Deadlift", 15799, 15811, "hamstrings", "calves glutes lowerBack"],
  ["split-squat", "Split Squat with Dumbbells", 19155, 19166, "quadriceps", "glutes hamstrings"],
  ["leg-curl,seated-leg-curl", "Seated Leg Curl", 16814, 16822, "hamstrings", ""],
  ["calf-raise", "Standing Calf Raises", 19665, 19673, "calves", ""],
  ["strict,fitness-pull-ups", "Pullups", 14647, 14658, "lats", "biceps middleBack"],
  ["push-up", "Pushups", 14856, 14867, "chest", "deltoids triceps"],
  ["pec-cable", "Cable Crossover", 2916, 2926, "chest", "deltoids"],
  ["overhead-triceps", "Standing Dumbbell Triceps Extension", 19810, 19818, "triceps", ""],
  ["triceps-extension", "Triceps Pushdown", 21524, 21532, "triceps", ""],
  ["incline-machine", "Leverage Incline Chest Press", 10967, 10978, "chest", "deltoids triceps"],
  ["chin-up", "Chin-Up", 4138, 4150, "lats", "biceps forearms middleBack"],
  ["lat-pulldown", "Wide-Grip Lat Pulldown", 22364, 22376, "lats", "biceps middleBack deltoids"],
  ["seated-row", "Seated Cable Rows", 16367, 16379, "middleBack", "biceps lats deltoids"],
  ["barbell-row", "Bent Over Barbell Row", 2071, 2083, "middleBack", "biceps lats deltoids"],
  ["chest-row", "Dumbbell Incline Row", 5967, 5980, "middleBack", "biceps forearms lats deltoids"],
  ["db-curl", "Dumbbell Bicep Curl", 5861, 5871, "biceps", "forearms"],
  ["hammer-curl", "Hammer Curls", 8049, 8057, "biceps", ""],
  ["cable-curl", "Standing Biceps Cable Curl", 19507, 19515, "biceps", ""],
  ["preacher-curl", "Machine Preacher Curls", 11968, 11976, "biceps", ""],
  ["shrug", "Dumbbell Shrug", 6407, 6415, "traps", ""],
  ["front-squat", "Front Barbell Squat", 7432, 7444, "quadriceps", "calves glutes hamstrings"],
  ["leg-press", "Leg Press", 10816, 10828, "quadriceps", "calves glutes hamstrings"],
  ["leg-extension", "Leg Extensions", 10767, 10775, "quadriceps", ""],
  ["hip-thrust", "Barbell Hip Thrust", 1318, 1329, "glutes", "calves hamstrings"],
  ["glute-bridge", "Butt Lift (Bridge)", 2842, 2852, "glutes", "hamstrings"],
  ["reverse-lunge", "Dumbbell Rear Lunge", 6277, 6289, "quadriceps", "calves glutes hamstrings"],
  ["step-up", "Dumbbell Step Ups", 6511, 6523, "quadriceps", "calves glutes hamstrings"],
  ["seated-calf", "Seated Calf Raise", 16420, 16428, "calves", ""],
  ["hip-abduction", "Thigh Abductor", 21276, 21286, "abductors", "glutes"],
  ["crunch", "Crunches", 4932, 4940, "abdominals", ""],
  ["incline-push-up", "Incline Push-Up Medium", 9114, 9126, "chest", "abdominals deltoids triceps"],
  ["decline-push-up", "Decline Push-Up", 5301, 5312, "chest", "deltoids triceps"],
  ["incline-barbell", "Barbell Incline Bench Press - Medium Grip", 1343, 1354, "chest", "deltoids triceps"],
  ["close-grip-bench", "Close-Grip Barbell Bench Press", 4462, 4473, "triceps", "chest deltoids"],
  ["lying-triceps", "EZ-Bar Skullcrusher", 6629, 6639, "triceps", "forearms"],
  ["neutral-pull-up", "V-Bar Pullup", 21968, 21980, "lats", "biceps middleBack deltoids"],
  ["band-assisted", "Band Assisted Pull-Up", 898, 910, "lats", "abdominals forearms middleBack"],
  ["inverted-row", "Inverted Row", 9264, 9274, "middleBack", "lats"],
  ["straight-arm-pulldown", "Straight-Arm Pulldown", 20737, 20745, "lats", ""],
  ["single-cable-row", "Seated One-arm Cable Pulley Rows", 16911, 16923, "middleBack", "biceps lats traps"],
  ["t-bar-row", "T-Bar Row with Handle", 21198, 21209, "middleBack", "biceps lats"],
  ["ez-curl", "EZ-Bar Curl", 6605, 6613, "biceps", ""],
  ["concentration-curl", "Concentration Curls", 4728, 4738, "biceps", "forearms"],
  ["bodyweight-squat", "Bodyweight Squat", 2470, 2481, "quadriceps", "glutes hamstrings"],
  ["sumo-deadlift", "Sumo Deadlift", 20839, 20855, "hamstrings", "adductors forearms glutes lowerBack middleBack quadriceps traps"],
  ["trap-bar-deadlift", "Trap Bar Deadlift", 21430, 21441, "quadriceps", "glutes hamstrings"],
  ["prone-leg-curl", "Lying Leg Curls", 11717, 11725, "hamstrings", ""],
  ["cable-kickback", "One-Legged Cable Kickback", 13188, 13198, "glutes", "hamstrings"],
  ["db-calf", "Standing Dumbbell Calf Raise", 19714, 19722, "calves", ""],
  ["front-plank", "Plank", 14070, 14078, "abdominals", ""],
  ["ab-wheel", "Ab Roller", 75, 85, "abdominals", "deltoids"],
  ["cable-crunch", "Cable Crunch", 2942, 2950, "abdominals", ""],
  ["treadmill-400m,treadmill-3x400m,treadmill-4x400m,treadmill-easy-20,treadmill-run", "Running, Treadmill", 16032, 16044, "quadriceps", "calves glutes hamstrings"],
  ["track-3x400m,track-4x400m,1000m-run,outdoor-easy-20,track-run,outdoor-run,fitness-1000m", "Trail Running/Walking", 21405, 21417, "quadriceps", "calves glutes hamstrings"],
  ["treadmill-warm-up,treadmill-walk,treadmill-cool-down", "Walking, Treadmill", 22023, 22035, "quadriceps", "calves glutes hamstrings"],
  ["stationary-bike", "Bicycling, Stationary", 2314, 2326, "quadriceps", "calves glutes hamstrings"],
  ["outdoor-cycling", "Bicycling", 2290, 2302, "quadriceps", "calves glutes hamstrings"],
  ["elliptical", "Elliptical Trainer", 6779, 6791, "quadriceps", "calves glutes hamstrings"],
  ["indoor-rowing", "Rowing, Stationary", 15979, 15994, "quadriceps", "biceps calves glutes hamstrings lowerBack middleBack"],
  ["stair-climb", "Step Mill", 20577, 20589, "quadriceps", "calves glutes hamstrings"],
  ["fitness-long-jump", "Standing Long Jump", 20071, 20083, "quadriceps", "calves glutes hamstrings"]
];

const exerciseGuides = [
  ["deadlift", "deadlift", "glutes lowerBack", "quadriceps hamstrings adductors traps forearms"],
  ["shoulder-press", "dumbbell-shoulder-press", "anteriorDeltoid", "triceps lateralDeltoid"],
  ["machine-shoulder", "machine-shoulder-press", "anteriorDeltoid", "triceps lateralDeltoid"],
  ["standing-press", "overhead-press", "anteriorDeltoid", "triceps lateralDeltoid"],
  ["arnold-press", "arnold-press", "anteriorDeltoid", "triceps lateralDeltoid"],
  ["lateral-raise", "dumbbell-lateral-raise", "lateralDeltoid", "anteriorDeltoid"],
  ["single-cable-lateral", "cable-lateral-raise", "lateralDeltoid", "anteriorDeltoid"],
  ["face-pull", "face-pull", "posteriorDeltoid", "traps lateralDeltoid"],
  ["rear-delt", "reverse-machine-fly", "posteriorDeltoid", "traps"],
  ["cable-rear-delt", "reverse-cable-fly", "posteriorDeltoid", "traps"],
  ["band-pull-apart", "band-pull-apart", "posteriorDeltoid", "traps"],
  ["hanging-knee", "hanging-knee-raise", "abdominals hipFlexors", ""],
  ["walking-lunge", "dumbbell-walking-lunge", "quadriceps glutes adductors", ""],
  ["single-leg-rdl", "single-leg-romanian-deadlift", "glutes lowerBack hamstrings", "adductors traps forearms"],
  ["dip", "bar-dip", "chest anteriorDeltoid triceps", ""],
  ["knee-push-up", "kneeling-push-up", "chest anteriorDeltoid", "triceps abdominals"],
  ["db-floor-press", "dumbbell-floor-press", "chest anteriorDeltoid", "triceps"],
  ["negatives", "pull-up", "lats", "biceps forearms posteriorDeltoid"],
  ["pull-up-assistance", "assisted-pull-up", "lats", "biceps forearms posteriorDeltoid"],
  ["hip-thrust-machine", "hip-thrust-machine", "glutes", "adductors quadriceps"],
  ["box", "box-jump", "glutes quadriceps adductors hipFlexors", "calves"]
];

// Protocols can share a movement while their surface, apparatus or test differs.
// Explain that distinction wherever the source describes a related variation.
function familyNote(id, sourceName) {
  if (sourceName === "Trail Running/Walking") return [
    "The source describes lower-limb roles in trail running. This profile uses those broad running groups for this surface and distance. It does not measure effort at the prescribed pace.",
    "来源讨论越野跑的下肢肌群。此处将宽泛的跑步肌群用于该场地和距离，未测量规定配速下的肌肉用力程度。"];
  if (sourceName === "Running, Treadmill" || sourceName === "Walking, Treadmill") return [
    "The source describes the treadmill movement. Its muscle groups are shared across the listed distances and intervals. Warm-up effort may vary with your chosen pace.",
    "来源介绍跑步机上的动作。不同距离和间歇次数沿用相同的基础肌群；热身时的实际负荷取决于所选速度。"];
  if (id === "leg-curl") return [
    "The reference uses a seated leg curl. The general leg-curl station shares resisted knee flexion. A model's seated or lying position can change muscle length.",
    "来源采用坐姿腿弯举。通用腿弯举器同样通过屈膝克服阻力，坐姿或卧姿会影响肌肉长度。"];
  if (id === "t-bar-row") return [
    "The reference uses a T-bar and handle. The machine shares the rowing action, while its chest support and handle path depend on the model.",
    "来源采用 T 形杠和把手。器械版本同样完成划船动作，胸部支撑方式和把手轨迹因型号而异。"];
  if (id === "neutral-pull-up") return [
    "The source uses a close neutral V-grip. This profile transfers the pulling action to neutral handles. Their spacing may differ.",
    "来源使用窄距对握的 V 形把手。此处采用相同的对握拉起动作，而实际把手间距可能不同。"];
  if (id === "fitness-pull-ups") return [
    "This test counts strict pull-ups. The reference covers pull-up mechanics. Test scoring and the number performed belong to the log.",
    "这项测试记录标准引体向上的次数。来源介绍引体向上的动作机制，测试分数和实际次数记录在训练日志中。"];
  return ["This entry records the principal and supporting muscle groups for the named movement.",
    "此条目列出了该动作的主要及辅助肌群。"];
}

const otherSources = [
  ["dead-hang", "forearms", "", "Finger hangs and elbow position", "悬垂与肘部角度", "https://doi.org/10.3389/fspor.2023.1251089",
    "Climbers held an edge with straight or bent elbows. Finger flexors maintained grip in each position.", "研究中，攀岩者以直臂或屈臂悬挂在支点上。手指屈肌在各个角度都参与抓握。"],
  ["flexed-hang", "forearms biceps lats", "traps", "Finger hangs and elbow position", "悬垂与肘部角度", "https://doi.org/10.3389/fspor.2023.1251089",
    "During climbing lock-offs, bending the elbows increased biceps, lat and trapezius activity. Finger flexors continued to work throughout.", "在攀岩悬挂实验中，屈肘时肱二头肌、背阔肌和斜方肌活动增强。手指屈肌在各个角度持续发力。"],
  ["bodyweight-calf", "calves", "", "AAOS · Calf raises, p. 4", "美国骨科医师学会 · 提踵，第 4 页", "https://www.orthoinfo.org/globalassets/pdfs/2022-rehab_foot-and-ankle_final.pdf#page=4",
    "The standing heel raise loads the gastrocnemius and soleus.", "站姿提踵主要锻炼腓肠肌和比目鱼肌。"],
  ["sit-to-stand", "quadriceps glutes", "hamstrings calves", "Biodex · Sit2Stand Trainer, pp. 12–13", "Biodex · 坐站训练器手册，第 12–13 页", "https://www.lifetecinc.com/documents/files/950-560.pdf#page=12",
    "Rising from a chair requires knee and hip extension. The manual also describes the involvement of the hamstrings and calves.", "起立时需要伸膝和伸髋。手册也说明了腘绳肌和小腿后侧肌群的参与。"],
  ["fitness-50m", "hamstrings glutes calves", "quadriceps", "Pandy et al. · Sprint acceleration", "Pandy 等 · 短跑加速", "https://pubmed.ncbi.nlm.nih.gov/34270824/",
    "In simulated accelerating steps, hamstrings, gluteus medius and gastrocnemius contributed to forward acceleration. The vasti provided upward support.", "在加速跑的步态模拟中，腘绳肌、臀中肌和腓肠肌帮助身体向前加速；股四头肌中的股肌主要提供向上的支撑。"]
];

export const equipmentGroups = {
  machine: ["Machine", "器械"], dumbbells: ["Dumbbells", "哑铃"], barbell: ["Barbell", "杠铃"],
  cable: ["Cable", "绳索"], bodyweight: ["Bodyweight", "自重"], band: ["Resistance band", "弹力带"],
  cardio: ["Cardio equipment", "有氧器械"], outdoors: ["Track or outdoors", "跑道或户外"], wheel: ["Ab wheel", "健腹轮"]
};

function equipmentGroup(entry) {
  if (entry.category === "Cardio" || entry.category === "Fitness test" && !entry.equipment.includes("bar")) {
    return /track|outdoor|bicycle/i.test(entry.equipment) ? "outdoors" : "cardio";
  }
  if (/dumbbell/i.test(entry.equipment)) return "dumbbells";
  if (/cable/i.test(entry.equipment)) return "cable";
  if (/barbell|EZ bar|trap bar/i.test(entry.equipment)) return "barbell";
  if (/machine/i.test(entry.equipment)) return "machine";
  if (/band/i.test(entry.equipment)) return "band";
  if (/wheel/i.test(entry.equipment)) return "wheel";
  return "bodyweight";
}

export function buildCatalogueProfiles() {
  const catalogue = new Map(exerciseCatalog({}).map(entry => [entry.id, entry]));
  const profiles = {};
  const evidence = {};
  function add(id, primary, secondary, url, title, finding) {
    const entry = catalogue.get(id);
    const zh = term(entry.name, "zh-CN");
    const source = "movement-" + id;
    profiles[id] = {
      primary: primary.split(" "), secondary: secondary ? secondary.split(" ") : [],
      equipment: equipmentGroup(entry), setup: [entry.equipment, term(entry.equipment, "zh-CN")],
      difference: [entry.instruction, translatedInstruction(entry.instruction, id, entry.name, "zh-CN")],
      sources: [source]
    };
    evidence[source] = {url, title: title ?? ["StrengthLog · " + entry.name, "StrengthLog · " + zh],
      finding: finding ?? ["The exercise guide identifies the muscle groups highlighted here.", "该动作指南列出了图中标记的主要肌群和辅助肌群。"]};
  }
  for (const [ids, name, start, end, primary, secondary] of database) {
    for (const id of ids.split(",")) {
      add(id, primary, secondary, datasetUrl + "#L" + start + "-L" + end,
        ["Free Exercise DB · " + name, "公开动作库 · " + name], familyNote(id, name));
    }
  }
  for (const [id, slug, primary, secondary] of exerciseGuides) {
    const eccentric = id === "negatives";
    add(id, primary, secondary, "https://www.strengthlog.com/" + slug + "/",
      eccentric ? ["StrengthLog · Pull-ups and negative pull-ups", "StrengthLog · 引体向上与离心引体"] : undefined,
      eccentric ? ["The guide describes the negative as the lowering phase of the pull-up. The listed muscles refer to that pulling movement.",
        "该指南将离心引体描述为引体向上的下降阶段。所列肌群对应这一拉起和控制下降动作。"] : undefined);
  }
  for (const [id, primary, secondary, en, zh, url, noteEn, noteZh] of otherSources) {
    add(id, primary, secondary, url, [en, zh], [noteEn, noteZh]);
  }
  return {profiles, evidence};
}

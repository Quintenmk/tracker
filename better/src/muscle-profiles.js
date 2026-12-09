import { additionalMuscles, buildCatalogueProfiles } from "./muscle-catalogue.js";

const catalogue = buildCatalogueProfiles();
// Curated movement roles. IDs are shared across variations and independent of language.
export const MUSCLES = {
  ...additionalMuscles,
  chest: {
    name: ["Chest (pectoralis major)", "胸部（胸大肌）"],
    action: ["Brings the upper arms together in front of the chest.", "使两侧上臂在胸前靠拢。"]
  },
  anteriorDeltoid: {
    name: ["Front shoulder (anterior deltoid)", "肩前侧（三角肌前束）"],
    action: ["Helps move the upper arm forward and across the body.", "协助上臂向前抬起并在身前靠拢。"]
  },
  triceps: {
    name: ["Back of upper arm (triceps)", "上臂后侧（肱三头肌）"],
    action: ["Straightens the elbow during a press.", "在推举时伸直肘关节。"]
  }
};

export const EVIDENCE = {
  ...catalogue.evidence,
  machine: {
    title: ["NASM · Chest press machine", "NASM · 坐姿器械推胸"],
    url: "https://www.nasm.org/resource-center/exercise-library/chest-press-machine",
    finding: ["The handles follow a guided path. The chest brings the upper arms forward, the front shoulder assists and the triceps extend the elbows.",
      "把手沿器械轨迹运动。胸部带动上臂向前，肩前侧协助发力，肱三头肌伸直肘部。"]
  },
  chestModule: {
    title: ["Prewitt, University of Utah (2014) · Chest exercise tables, pp. 132–133", "Prewitt，犹他大学（2014）· 胸部动作表，第 132–133 页"],
    url: "https://collections.lib.utah.edu/dl_files/e2/de/e2deb71af1a6f64644bca9227465df562e06f3df.pdf#page=142",
    finding: ["The tables identify chest as the target in dumbbell presses and flyes. They list the front shoulder for both movements and triceps for the presses.",
      "动作表将胸部列为哑铃卧推和飞鸟的主要目标，将肩前侧列为两种动作的辅助肌群，并将肱三头肌列为卧推的辅助肌群。"]
  },
  incline: {
    title: ["NASM · Two-arm incline dumbbell chest press", "NASM · 双臂上斜哑铃卧推"],
    url: "https://www.nasm.org/resource-center/exercise-library/two-arm-incline-dumbbell-chest-press",
    finding: ["The angled backrest changes the direction of the press and shifts emphasis toward the upper chest. Bench angle affects the front shoulder’s contribution.",
      "倾斜靠背改变推举方向，使发力更偏向上胸。训练凳角度也会影响肩前侧的参与。"]
  },
  fly: {
    title: ["ACE · Lying chest fly", "美国运动委员会（ACE）· 仰卧飞鸟"],
    url: "https://www.acefitness.org/resources/everyone/exercise-library/21/lying-chest-fly/",
    finding: ["On a flat bench, the dumbbells travel in an arc while the elbows keep a slight bend.",
      "平躺在训练凳上，让哑铃沿弧线运动，肘部保持微弯。"]
  }
};

const pressMuscles = ["anteriorDeltoid", "triceps"];
export const MUSCLE_PROFILES = {
  ...catalogue.profiles,
  "chest-press": {
    primary: ["chest"], secondary: pressMuscles, equipment: "machine",
    setup: ["Seated chest press machine", "坐姿推胸机"],
    difference: ["The backrest supports your torso. You push forward along the path of the machine arms.", "靠背支撑躯干，沿器械推臂的轨迹向前推。"],
    sources: ["machine"]
  },
  "db-bench": {
    primary: ["chest"], secondary: pressMuscles, equipment: "dumbbells",
    setup: ["Dumbbells and a flat bench", "哑铃和平板训练凳"],
    difference: ["On a flat bench you guide one dumbbell in each hand and straighten the elbows as you press up.", "平躺在训练凳上，双手各控制一只哑铃，向上推起时伸直肘部。"],
    sources: ["chestModule"]
  },
  "incline-press": {
    primary: ["chest"], secondary: pressMuscles, equipment: "dumbbells",
    setup: ["Dumbbells and an incline bench", "哑铃和上斜训练凳"],
    difference: ["With the bench inclined, the press can emphasize the upper chest. The angle also changes how much the front shoulders contribute.", "训练凳向上倾斜，推举时可更侧重上胸。角度也会改变肩前侧的参与程度。"],
    sources: ["chestModule", "incline"]
  },
  "db-fly": {
    primary: ["chest"], secondary: ["anteriorDeltoid"], equipment: "dumbbells",
    setup: ["Dumbbells and a flat bench", "哑铃和平板训练凳"],
    difference: ["On a flat bench you bring the weights together in a wide arc, keeping the bend in your elbows nearly constant.", "平躺在训练凳上，肘部角度保持基本不变，让哑铃沿宽弧线向中间合拢。"],
    sources: ["chestModule", "fly"]
  }
};

export function hasMuscleProfile(id) {
  return Object.hasOwn(MUSCLE_PROFILES, id);
}

export function rankedAlternatives(id, equipment = "") {
  if (!hasMuscleProfile(id)) return [];
  const origin = MUSCLE_PROFILES[id];
  return Object.entries(MUSCLE_PROFILES)
    .filter(([otherId, other]) => otherId !== id && (!equipment || equipment === other.equipment))
    .map(([otherId, other]) => ({
      id: otherId,
      sharedPrimary: origin.primary.filter(muscle => other.primary.includes(muscle)),
      sharedSecondary: origin.secondary.filter(muscle => other.secondary.includes(muscle))
    }))
    .filter(match => match.sharedPrimary.length)
    .sort((a, b) => b.sharedPrimary.length - a.sharedPrimary.length
      || b.sharedSecondary.length - a.sharedSecondary.length || a.id.localeCompare(b.id, "en"));
}

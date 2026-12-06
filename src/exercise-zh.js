import { t } from "./i18n.js";
import { EXERCISE_SPECS, exerciseCatalog } from "./programs.js";

const instructions = [
  ["pec-fly", "Pec fly machine", "坐好，将把手调到胸口高度。肘部保持微弯，双臂向中间夹紧，再慢慢打开。"],
  ["incline-press", "Incline dumbbell press", "躺在上斜训练凳上，将哑铃下放到上胸两侧，再向上推起。"],
  ["chest", "Flat bench", "平躺在训练凳上，双脚踩稳。将杠铃下放到胸部偏下的位置，再向上推起。"],
  ["chest-press", "Machine chest press", "调整座椅，使把手与胸口齐平。向前推出把手，再缓慢收回。"],
  ["shoulder-press", "Seated dumbbell shoulder press", "坐直，将哑铃从肩部高度推至头顶上方，再下放到肩部高度。"],
  ["lateral-raise", "Lateral raises", "肘部略弯，将哑铃向两侧抬至肩部高度，再缓慢放下。"],
  ["pushdown", "Tricep rope pushdown", "肘部靠近身体两侧，将绳索下压至大腿旁，再让前臂缓慢抬起。"],
  ["dead-hang", "Dead hang", "掌心朝外握住单杠，双臂伸直，双脚离地，保持身体静止。"],
  ["flexed-hang", "Flexed-arm hang", "借助踏台让下巴高过单杠，保持身体不晃动，然后有控制地下降。"],
  ["assisted", "Assisted pull-up machine", "设置辅助重量，利用器械支撑垫将身体拉起至下巴过杠，再用三秒下降。"],
  ["band-assisted", "Band-assisted pull-up", "将弹力带牢固地套在单杠上，用带子托住一侧膝盖。将身体拉起至下巴过杠，再有控制地下降。"],
  ["lat-pulldown", "Lat pulldown", "坐好，将大腿放在压垫下。把横杆下拉至上胸前，再缓慢放回。"],
  ["row", "Dumbbell row", "用一只手撑住训练凳，另一只手将哑铃拉向髋部。保持躯干不扭转，再放下哑铃。"],
  ["scapular", "Scapular pulls", "双臂伸直悬垂，肩胛骨向下、向后收紧，将身体略微抬起。"],
  ["box", "Box jumps", "双脚起跳，双脚完整踩在箱面上轻稳落地，再一步一步下箱。"],
  ["squat", "Back squat", "杠铃置于上背部，屈髋屈膝下蹲，再站直。"],
  ["goblet-squat", "Goblet squat", "双手将一只哑铃竖握在胸前，屈髋屈膝下蹲，再站直。"],
  ["rdl", "Romanian deadlift", "膝盖微屈，臀部向后推，让杠铃贴近双腿下放，再站直。"],
  ["split-squat", "Bulgarian split squat", "后脚脚背搭在训练凳上，弯曲前腿下蹲，再用前脚发力站起。"],
  ["leg-curl", "Leg curl machine", "让膝盖对齐器械转轴，屈膝将脚跟拉近身体，再缓慢伸直双腿。"],
  ["calf-raise", "Calf raises", "以前脚掌发力抬起脚跟，稍作停顿，再有控制地放下。"],
  ["negatives", "Negatives", "借助踏台或轻跳，让下巴高过单杠。保持身体不晃，用三到六秒缓慢下降。"],
  ["strict", "Strict pull-ups", "从双臂伸直开始，将下巴拉过单杠，然后下降至双臂伸直，全程不要蹬腿借力。"],
  ["push-up", "Push-up", "保持身体成一直线，屈肘将胸部降向地面，再撑起身体。"],
  ["dip", "Parallel bar dip", "双手撑住双杠，屈肘让身体在双杠之间下降，再撑起身体。"],
  ["db-bench", "Dumbbell bench press", "平躺在训练凳上，将哑铃下放到胸部两侧，再向上推起。"],
  ["pec-cable", "Cable fly", "肘部保持微弯，将两侧把手拉到胸前合拢。"],
  ["standing-press", "Standing overhead press", "站直，将杠铃从肩部推过头顶，再下放到起始位置。"],
  ["machine-shoulder", "Machine shoulder press", "从肩部高度向上推起把手，再缓慢下放。"],
  ["overhead-triceps", "Overhead triceps extension", "将一只哑铃举过头顶，屈肘把哑铃放到头后，再伸直手臂。"],
  ["triceps-extension", "Cable triceps extension", "保持肘部位置固定，克服绳索阻力伸直手臂，再缓慢回到起始位置。"],
  ["incline-machine", "Incline chest press machine", "将把手调到上胸高度，向斜上方推出。"],
  ["chin-up", "Chin-up", "掌心朝向自己握住单杠，将下巴拉过单杠，再有控制地下降。"],
  ["seated-row", "Seated cable row", "坐直，将把手拉向下侧肋骨，再伸臂送回，躯干保持稳定。"],
  ["barbell-row", "Barbell row", "屈髋俯身，将杠铃拉向肋骨下缘，保持躯干角度不变。"],
  ["chest-row", "Chest-supported dumbbell row", "胸部贴住训练凳，将哑铃拉向身体两侧，再缓慢下放。"],
  ["face-pull", "Cable face pull", "将绳索拉到眼睛高度，肘部向后带动，同时将双手向两侧拉开。"],
  ["rear-delt", "Reverse pec fly", "面向靠垫，肘部保持微弯，将把手向两侧拉开。"],
  ["db-curl", "Dumbbell curl", "肘部靠近身体两侧，屈肘将哑铃举向肩部，再放下。"],
  ["hammer-curl", "Hammer curl", "掌心相对，屈肘举起哑铃，再有控制地放下。"],
  ["cable-curl", "Cable curl", "保持上臂不动，屈肘将绳索把手拉向肩部。"],
  ["preacher-curl", "Preacher curl", "将上臂靠在斜垫上，屈肘把手拉向自己，再缓慢伸直手臂。"],
  ["shrug", "Dumbbell shrug", "双手持哑铃置于身体两侧，双肩向上提起，再缓慢放下。"],
  ["front-squat", "Front squat", "将杠铃放在肩部前侧，抬起肘部，下蹲后站起。"],
  ["deadlift", "Barbell deadlift", "从杠铃贴近小腿的位置开始，同时伸髋伸膝站直。"],
  ["leg-press", "Leg press", "双脚踩稳踏板，将踏板蹬开，再屈膝缓慢回落，背部始终贴住靠垫。"],
  ["leg-extension", "Leg extension", "让膝盖与器械转轴对齐，伸直双腿抬起压垫，再缓慢放下。"],
  ["hip-thrust", "Barbell hip thrust", "上背部靠在训练凳上，双脚踩稳发力，将髋部和垫好护垫的杠铃一起抬起。"],
  ["glute-bridge", "Glute bridge", "仰卧屈膝，用脚跟蹬地抬起髋部。"],
  ["walking-lunge", "Walking lunge", "向前迈一步，弯曲双膝下蹲，再用前脚发力站起并继续迈步。"],
  ["reverse-lunge", "Reverse lunge", "向后撤一步，弯曲双膝下蹲，再用前脚发力回到起始位置。"],
  ["step-up", "Dumbbell step-up", "将一只脚完整踩在稳固的台阶上，用这条腿发力站上去，再走下来。"],
  ["seated-calf", "Seated calf raise", "以前脚掌发力抬起脚跟，再缓慢放下。"],
  ["hip-abduction", "Hip abduction machine", "坐直，双膝向外推开腿垫，再缓慢收回。"],
  ["hanging-knee", "Hanging knee raise", "悬垂时保持身体稳定，将膝盖抬向胸部，再放下双腿，全程避免摆动。"],
  ["crunch", "Crunch", "仰卧屈膝，卷起上身，让双肩轻轻离地，再放下。"],
];

const byName = new Map(instructions.map(([, name, chinese]) => [name.toLowerCase(), chinese]));
const namesById = new Map(instructions.map(([id, name]) => [id, name.toLowerCase()]));
const catalog = [
  ...exerciseCatalog({}),
  ...Object.values(EXERCISE_SPECS).flat().flatMap(spec => spec.at(-1).substitutions ?? []),
];
const sourceInstructions = new Map(catalog.map(({ name, instruction }) => [name.toLowerCase(), instruction]));
const cues = new Map([
  ["Lead with elbows, stop at shoulder height, no shrugging.", "用肘部带动动作，抬到肩部高度即可，不要耸肩。"],
  ["Overhand grip, straight arms.", "正握单杠，双臂伸直。"],
  ["Chin over the bar, lower in 2–3 s.", "下巴高过单杠，用 2–3 秒下降。"],
  ["Lower in 3 s. Band or lat pulldown if the machine is unavailable.", "用 3 秒下降。如果没有辅助器械，可改用弹力带辅助引体向上或高位下拉。"],
  ["Straight arms, pull shoulders down and back.", "保持双臂伸直，肩胛骨向下、向后收紧。"],
  ["Step down and land softly.", "轻稳落地，再走下跳箱。"],
  ["Jump to chin over the bar, then lower in 3–6 s.", "跳起至下巴高过单杠，再用 3–6 秒下降。"],
  ["Dead hang → chin over the bar → straight arms. No kicking.", "从直臂悬垂开始，将下巴拉过单杠，再下降至双臂伸直。不要蹬腿借力。"],
  ["Step onto the side rails while the belt changes speed.", "跑带变速时，双脚站到跑步机两侧的踏板上。"]
]);

export function translatedInstruction(instruction, id, name, language) {
  const normalizedName = name?.trim().toLowerCase() || namesById.get(id);
  if (id?.startsWith("custom-") || instruction !== sourceInstructions.get(normalizedName)) return instruction;
  return t(instruction, byName.get(normalizedName) ?? instruction, language);
}

export function translatedCue(cue) {
  return t(cue, cues.get(cue) ?? cue);
}

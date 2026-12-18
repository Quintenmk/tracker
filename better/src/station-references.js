import { h } from "./dom.js";
import { isBetterEdition, t } from "./i18n.js";
import { chestHowTo } from "./chest-how-to.js";
import { hasMuscleProfile, showSimilarWorkouts } from "./similar-workouts.js";

export function stationReferenceControls(catalogId, actions) {
  if (!isBetterEdition() || !hasMuscleProfile(catalogId)) return [];
  const similar = h("button", {type:"button", "data-action":"similar-workouts",
    onClick:() => showSimilarWorkouts(catalogId, {
      onChoose:actions.swapRemaining,
      preview:actions.previewSwap,
      canChoose:actions.previewSwap,
      actionLabel:t("Use for remaining sets", "在剩余组中使用")
    })}, t("Similar workouts", "相似动作"));
  return catalogId === "chest-press" ? [similar, chestHowTo()] : [similar];
}

export function stationPreviousSets(catalogId, previous) {
  if (!isBetterEdition() || !hasMuscleProfile(catalogId)) return null;
  if (!previous) return h("p", {className:"station-no-history"},
    t("No previous sets for this exercise.", "尚无此动作的历史组记录。"));
  return h("section", {className:"station-history", "data-station-history":""},
    h("h3", {}, t("Last time", "上次记录"), " · ", h("time", {dateTime:previous.date}, previous.date)),
    h("ul", {}, previous.lines.map(line => h("li", {}, line))),
    h("button", {type:"button", "data-action":"source-session", onClick:previous.open}, t("View source session", "查看原始训练记录")));
}

export function settingGuide(plan) {
  const basis=plan.target?.basis;
  const help=plan.kind==="assisted" ?
    t("Record the help supplied by the machine. A pound marking stays attached to the converted kg assistance. More assistance means more help.",
      "记录器械提供的辅助重量。磅数刻度与换算成公斤的辅助重量一起保留。辅助重量越大，帮助越多。") :
    plan.kind==="sided" ? t("Enter weight and reps for each side separately. Leave an unknown side blank or explicitly skip it.",
      "分别填写两侧重量和次数。不确定的一侧请留空或明确跳过。") :
    basis==="per hand" ? t("Enter the marking on one dumbbell. Count reps for the set.","填写单只哑铃的标重和本组次数。") :
    basis==="single dumbbell" ? t("Enter the weight of the one dumbbell used.","填写所用单只哑铃的重量。") :
    basis==="barbell total" ? t("Record the bar and all plates together. Choose added plates if the bar weight is unknown.",
      "记录杠铃杆和所有杠铃片的总重。如果杆重未知，请选择仅记录杠铃片。") :
    basis==="cable stack" ? t("Record each tower separately. Leave an unobserved pin blank. Exact entry clears the pin selection.",
      "分开记录每个配重塔。没有看到的插销位置留空。手动输入会清除插销选择。") :
    basis==="machine setting" ? t("Match the marking on your machine, including the fitted add-on. On a different machine use exact entry. For plates record only the weight you added.",
      "按器械标记记录重量，包括实际安装的附加配重。更换器械时请手动输入。杠铃片请仅记录添加的重量。") : "";
  return help && h("details",{className:"entry-setting-help"},h("summary",{},t("What do I record?","应记录什么？")),
    h("p",{},help),h("small",{className:"muted"},t("Setup changes the draft. Log the set to record a result.","设置会修改草稿。记录本组后才会保存结果。")));
}

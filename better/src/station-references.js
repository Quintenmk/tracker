import {MUSCLE_PROFILES} from "./muscle-profiles.js";
import {exerciseCatalog} from "./programs.js";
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

export function previewSetting(id) {
  const item=exerciseCatalog({}).find(row=>row.id===id);
  if(!item) return null;
  return settingGuide({catalogId:id,kind:item.kind},null,item.load?.[1]);
}

export function settingGuide(plan,dual=false,basis=plan.target?.basis) {
  const id=plan.catalogId ?? plan.variableId ?? plan.id;
  const profile=MUSCLE_PROFILES[id];
  const paired=["pec-cable","cable-rear-delt"].includes(id);
  const marking=id==="chest-press" ? t(
    "Read both units on the fitted scale. On 006620-D, 70 lb pairs with 32 kg and 80 lb with 36 kg. On D2, 65 lb plus the fitted 5 lb add-on gives 70 lb or 31.3 kg.",
    "核对实际配重塔的双单位刻度。006620-D 的 70 磅对应 32 公斤，80 磅对应 36 公斤。D2 的 65 磅加上已启用的 5 磅微调块为 70 磅或 31.3 公斤。") :
    paired && dual===null ? t("Check whether you used one or two towers. Read each used tower separately.","确认使用单塔还是双塔。分别读取每个使用的配重塔。") :
    basis==="per hand" ? t("Use the number on one dumbbell.","看单只哑铃上的数字。") :
    basis==="added plates" ? t("Read each added plate. Omit the starting resistance.","核对每片杠铃片，不计器械初始阻力。") :
    t("Match the equipment and unit you used. If uncertain, leave the value blank.","核对实际使用的器械和单位。不确定时请留空。");
  const help=plan.kind==="assisted" ?
    t("Record the help supplied by the machine. A pound marking stays attached to the converted kg assistance. More assistance means more help.",
      "记录器械提供的辅助重量。磅数刻度与换算成公斤的辅助重量一起保留。辅助重量越大，帮助越多。") :
    plan.kind==="sided" ? t("Enter weight and reps for each side separately. Leave an unknown side blank or explicitly skip it.",
      "分别填写两侧重量和次数。不确定的一侧请留空或明确跳过。") :
    basis==="per hand" ? t("Enter the marking on one dumbbell. Count reps for the set.","填写单只哑铃的标重和本组次数。") :
    basis==="single dumbbell" ? t("Enter the weight of the one dumbbell used.","填写所用单只哑铃的重量。") :
    basis==="barbell total" ? t("Record the bar and all plates together. Choose added plates if the bar weight is unknown.",
      "记录杠铃杆和所有杠铃片的总重。如果杆重未知，请选择仅记录杠铃片。") :
    basis==="added plates" ? t("Record only the plates added.","仅记录添加的杠铃片重量。") :
    paired && dual===null ? t("For two towers enter each pin separately. Leave an unknown tower blank.","双塔请分别填写插销刻度。未知的一侧留空。") :
    basis==="cable stack" && !dual ? t("Record the marking on the stack used. Exact entry clears the pin.","记录所用配重塔的刻度。手动输入会清除插销选择。") :
    dual || basis==="cable stack" ? t("Record each tower separately. Leave an unobserved pin blank. Exact entry clears the pin selection.",
      "分开记录每个配重塔。没有看到的插销位置留空。手动输入会清除插销选择。") :
    basis==="machine setting" ? t("Match the marking on your machine, including the fitted add-on. On a different machine use exact entry. Only record a plate total when the caption says added plates.",
      "按器械标记记录重量，包括实际安装的附加配重。更换器械时请手动输入。仅当标明添加的杠铃片时才记录片重。") : "";
  if(!profile || !help) return null;
  return h("details",{className:"entry-setting-help","data-marking":id},
    h("summary",{},t("Which marking?","看哪个刻度？")),
    h("p",{},marking),h("strong",{},t("What moves?","哪里在动？")),
    h("p",{},t(...profile.difference)),h("strong",{},t("What do I record?","应记录什么？")),
    h("p",{},help),h("small",{className:"muted"},t("Only Log records a result.","只有记录本组才会保存结果。")));
}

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

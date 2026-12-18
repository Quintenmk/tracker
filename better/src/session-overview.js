import { countSummary } from "./today.js";
import { visitSet } from "./set-entry-ui.js";
import { setEvidence } from "./set-entry.js";
import { h } from "./dom.js";
import { pendingSets, requireClear } from "./pending-sets.js";
import { effectiveExercise, setSessionTarget } from "./exercise-swaps.js";
import { canEditSessionTarget } from "./session-targets.js";
import { effortName, exerciseName, isMeasuredBlock, setLine, targetText } from "./format.js";
import { t } from "./i18n.js";
import { term } from "./terms.js";

function targetForm(original, slot, plan, update) {
  const fields = [];
  function number(key, label, initial, whole = false, min = 0) {
    const input = h("input", {type:"number", step:whole ? "1" : "any", min,
      inputMode:whole ? "numeric" : "decimal", value:initial ?? ""});
    fields.push({key, input, initial:input.value});
    return h("label", {className:"field"}, label, input);
  }
  const measured = plan.metrics ?? [];
  const load = plan.target;
  const mass = ["kg","lb"].includes(load?.unit) && plan.kind !== "assisted";
  const unit = mass && h("select", {"aria-label":t("Weight unit","重量单位")},
    ...["kg","lb"].map(id => h("option", {value:id,selected:load.unit === id}, term(id))));
  const weightLabel = plan.kind === "hold" ? t("Target hold","目标保持时间") :
    plan.kind === "assisted" ? t("Target assistance","目标辅助重量") :
    plan.kind === "jumps" ? t("Target box height","目标跳箱高度") : t("Target weight","目标重量");
  return h("form", {className:"session-target-form", onSubmit(event) {
    event.preventDefault();
    const patch = {};
    for (const {key,input,initial} of fields) {
      if (input.value === initial && !(key === "target" && unit && unit.value !== load.unit)) continue;
      const value = input.value === "" ? null : input.valueAsNumber;
      patch[key] = key === "target" && value !== null ? {value,unit:unit?.value || load.unit,basis:load.basis} : value;
    }
    if (!Object.keys(patch).length) return;
    update(draft => {
      requireClear(draft,original.id,slot.id);
      if (!setSessionTarget(draft,original.id,slot.id,patch)) return;
      // An earlier pin choice cannot identify a new exact weight entered here.
      if ("target" in patch && draft.ui?.chestPress?.[slot.id]?.phase === "ready") delete draft.ui.chestPress[slot.id];
      const live = draft.ui?.liveEffort;
      if ("target" in patch && live?.setId === slot.id && live.phase === "ready") {
        delete live.equipmentSelection;
        delete live.loadBasis;
        for (const key of ["load","leftLoad","rightLoad","assistanceKg","heightCm"]) delete live.fields[key];
      }
    });
  }},
  plan.kind !== "hold" && !isMeasuredBlock(plan) && number("reps",t("Target reps","目标次数"),plan.reps?.aim,true,1),
  load && number("target",weightLabel + " (" + [term(load.unit),term(load.basis)].filter(Boolean).join(" · ") + ")",load.value),
  unit,
  measured.includes("distanceM") && number("distanceM",t("Target distance (m)","目标距离（米）"),plan.distanceM),
  measured.includes("elapsedS") && number("durationS",t("Target time (s)","目标用时（秒）"),plan.durationS),
  measured.includes("inclinePct") && number("inclinePct",t("Target incline (%)","目标坡度（%）"),plan.inclinePct,false,-100),
  number("restSeconds",t("Rest (s)","休息（秒）"),plan.restS?.min,true),
  h("button",{type:"submit"},t("Save set targets","保存本组目标")));
}

export function sessionOverview(session, {update, resume, finish, pause, cancel, explain}) {
  const pending = pendingSets(session);
  return h("section",{className:"stack session-overview"},
    h("h1",{},t("Workout overview","训练概览")), h("h2",{},session.snapshot.workout?.name ?? term(session.day)),
    h("p",{className:"muted","data-overview-counts":""},countSummary(session)),
    h("button",{type:"button",className:"primary",onClick:resume},t("Resume workout","继续训练")),
    session.snapshot.run.mode !== "none" && h("details",{className:"card"},h("summary",{},t("Run","跑步")),
      h("button",{type:"button",onClick:() => update(draft => { draft.cursor = {view:"run"}; }, {after:resume})},t("Open run log","打开跑步记录"))),
    session.snapshot.exercises.map((original,position) => {
      const entry = session.actual.exercises.find(item => item.exerciseId === original.id);
      const next = original.sets.find(slot => !entry?.sets.some(set => set.plannedSetId === slot.id)) ?? original.sets.at(-1);
      const current = effectiveExercise(session,original,next?.id);
      return h("details",{className:"card overview-exercise","data-overview-id":"exercise:"+original.id}, h("summary",{},h("small",{},(position+1)+". "),exerciseName(current)),
        h("p",{className:"muted"},t("Original plan","初始计划") + " · " + exerciseName(original) + " · " + targetText(original)),
        explain?.(original),
        original.sets.map(slot => {
          const plan = effectiveExercise(session,original,slot.id);
          const result = entry?.sets.find(set => set.plannedSetId === slot.id);
          const evidence=!result && session.ui?.endedExercises?.includes(original.id)?"deferred":setEvidence(plan,result);
          return h("details",{"data-evidence":evidence,className:"overview-slot","data-overview-id":"set:"+slot.id},h("summary",{},effortName(plan,slot.ordinal) + " · " + exerciseName(plan)),
            h("p",{},t("Today only","仅本次训练")+" · "+targetText({...plan,setCount:1})),
            h("button",{type:"button","data-open-set":slot.id,onClick:()=>update(draft=>visitSet(draft,original.id,slot.id),{after:resume})},
              t("Open set ","打开第 ")+slot.ordinal+t(""," 组")),
            pending.some(item => item.setId === slot.id)
              ? h("button",{type:"button",onClick:finish},t("Review set draft","核对本组草稿"))
              : canEditSessionTarget(session,original,slot) ? targetForm(original,slot,plan,update)
            : h("p",{},result ? setLine(slot.ordinal,result,original,entry,true) : t("Set in progress","本组进行中")));
        }));
    }),
    h("button",{type:"button",onClick:finish},t("Finish workout","结束训练")),
    pause && h("button",{type:"button",onClick:pause},t("Pause workout","暂停训练")),cancel);
}

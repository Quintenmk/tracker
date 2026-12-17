import { h } from "./dom.js";
import { t } from "./i18n.js";
import { requestControls } from "./coach-request.js";
import { newestFirst } from "./chronology.js";
import { compareCoachTargets, existingCoachPlan, parseCoachChoices } from "./coach-plan.js";
import { activeGymInventory } from "./gym-inventory.js";
import { stationForExercise } from "./gym-layout.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";
import { createWorkout } from "./workouts.js";

const button = (label, onClick, attrs = {}) => h("button", {type: "button", onClick, ...attrs}, label);

function targetText(item, key) {
  const value = item[key];
  if (value == null) return t("Unspecified","未填写");
  if (key === "targetLoad") return [value.value, term(value.unit), term(value.basis)].join(" ");
  if (key === "repsMin") return (value === item.repsMax ? value : value + "–" + item.repsMax) + " " + t("reps","次");
  if (key === "sets") return value + " " + t("sets / efforts","组／次");
  if (key === "distanceM") return value + " " + t("m","米");
  if (key === "inclinePct") return t("Incline ","坡度 ") + value + "%";
  return (key === "restS" ? t("Rest ","休息 ") : "") + value + " " + t("s","秒");
}

const targetKeys = ["sets","repsMin","targetLoad","distanceM","durationS","inclinePct","restS"];

export function renderCoachHandoff(state, {save, back, session, isCurrent}) {
  const records = state.sessions.filter(s => s.status === "finished").sort(newestFirst);
  let selected = session ?? records[0];
  const entries = new Map(exerciseCatalog(state).map(e => [e.id, e]));
  const feedback = h("p", {role:"status"});
  const output = h("section", {"aria-live":"polite"});
  const gym=activeGymInventory(state);
  const reply = h("textarea", {id:"llm-reply", rows:5, maxLength:200000, spellcheck:false, onInput:() => {
    output.replaceChildren();
    feedback.textContent = "";
  }});
  const controls = requestControls(state,{session:selected,isCurrent,select(value) {
    selected=value;
    output.replaceChildren();
    feedback.textContent="";
  }});
  function preview() {
    output.replaceChildren();
    let plans;
    try { plans = parseCoachChoices(reply.value, state); }
    catch (error) { feedback.textContent = error.message; return; }
    const chooser=h("select",{onChange:()=>reviewPlan(plans[Number(chooser.value)],choiceField)},
      plans.map((option,i)=>h("option",{value:i},option.name)));
    const choiceField=plans.length===2 ? h("label",{className:"field"},t("Workout option","训练方案选项"),chooser) : null;
    reviewPlan(plans[0],choiceField);
  }
  function reviewPlan(plan,choiceField) {
    feedback.textContent = "";
    const comparison = compareCoachTargets(selected, plan.items, entries);
    const rows = comparison.rows.map(row => ({...row, included:true, chosen:{...row.proposed}}));
    const duplicate = t("A workout with this name and these targets is already saved.", "已保存同名且目标相同的训练计划。");
    const reviewedPlan = () => ({name:plan.name, items:rows.filter(row => row.included).map(row => ({...row.chosen}))});
    const sync = () => {
      const current = reviewedPlan();
      const exists = existingCoachPlan(state,current);
      confirm.disabled = !current.items.length || Boolean(exists);
      feedback.textContent = exists ? duplicate : !current.items.length ? t("Include at least one exercise.","请至少选择一项动作。") : "";
    };
    const confirm = button(t("Save as new workout plan", "保存为新训练计划"), async () => {
      const current = reviewedPlan();
      confirm.disabled = true;
      try { await save(next => {
        if (existingCoachPlan(next,current)) throw new RangeError(duplicate);
        createWorkout(next,current);
      }, {after:back}); }
      finally { sync(); }
    }, {className:"primary full", "data-coach-save":""});
    const heading = h("h3", {tabIndex:-1}, plan.name);
    const list = h("ol", {}, rows.map(row => {
      const name = term(entries.get(row.proposed.catalogId).name);
      const summary = h("p");
      const refreshSummary = () => { summary.textContent = targetKeys.filter(key => row.chosen[key] != null)
        .map(key => targetText(row.chosen,key)).join(" · "); };
      refreshSummary();
      const choices = h("div", {}, row.changes?.map(({keys,reusable}) => {
        const key = keys[0];
        let prior = targetText(row.baseline,key);
        if (key === "restS" && row.original.restS?.max !== row.original.restS?.min)
          prior = t("Rest ","休息 ") + row.original.restS.min + "–" + row.original.restS.max + " " + t("s","秒");
        const label = prior + " → " + targetText(row.proposed,key);
        if (!reusable) return h("p", {}, label);
        return h("label", {className:"checkbox-field"}, h("input", {type:"checkbox",checked:true,"data-coach-change":key,onChange(event) {
          const source = event.target.checked ? row.proposed : row.baseline;
          for (const k of keys) {
            if (source[k] === undefined) delete row.chosen[k];
            else row.chosen[k] = source[k];
          }
          refreshSummary();
          sync();
        }}),label);
      }) ?? []);
      return h("li", {},
        h("label",{className:"checkbox-field"}, h("input",{type:"checkbox",checked:true,"data-coach-include":row.proposed.catalogId,
          onChange(event) {
            row.included = event.target.checked;
            choices.hidden = summary.hidden = !row.included;
            sync();
          }}),h("strong",{},name)),summary,
        gym && !gym.stations.includes(stationForExercise(entries.get(row.proposed.catalogId)).id)
          && h("p",{},t("Station outside current gym","当前健身房清单中没有此训练站")+" · "+gym.name),
        selected && !row.original && h("small",{},t("No matching exercise in the original plan.","原训练计划中无匹配动作。")),choices);
    }));
    output.replaceChildren(...(choiceField ? [choiceField] : []), heading, selected ? h("p",{},t("Compared with original targets","对比原定目标") + " · #" +
      selected.number + " · " + selected.trainingDate) : "",
      h("p",{},rows.some(row => row.changes?.some(c => c.reusable))
        ? t("Choose exercises to include. Uncheck a target change to keep its original value.","选择要保留的动作。取消勾选目标变更即可沿用原值。")
        : t("Choose exercises to include in the new plan.","选择要加入新计划的动作。")),list,
      selected?.snapshot.run?.segments?.length ? h("p",{},t("The original run has its own interval log in the export. Review any proposed running targets separately.",
        "原计划的跑步分段记录已包含在导出内容中。请单独核对新提案中的跑步目标。")) : "",
      comparison.omitted.length ? h("details",{},h("summary",{},t("Original exercises left out","未纳入的原计划动作")),
        h("ul",{},comparison.omitted.map(ex => h("li",{},term(ex.name))))) : "",confirm);
    sync();
    heading.focus();
  }
  return h("section", {className:"coach-handoff"}, button(t("Back", "返回"), back),
    h("h1", {}, t("Plan with an LLM", "用 LLM 制定训练计划")),
    controls,
    h("section", {className:"card"}, h("h2", {}, t("Import next workout", "导入下次训练")),
      h("div", {className:"field"}, h("label", {htmlFor:reply.id}, t("Paste the LLM reply", "粘贴 LLM 回复")), reply),
      button(t("Preview workout", "预览训练计划"), preview), feedback, output));
}

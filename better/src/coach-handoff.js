import { h } from "./dom.js";
import { t } from "./i18n.js";
import { coachSessions, formatCoachRequest, parseCoachPlan } from "./coach-plan.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";
import { createWorkout } from "./workouts.js";

const button = (label, onClick, attrs = {}) => h("button", {type: "button", onClick, ...attrs}, label);

function previewItem(item, entry) {
  const load = item.targetLoad;
  const reps = item.repsMin == null ? "" : " × " + (item.repsMin === item.repsMax ? item.repsMin : item.repsMin + "–" + item.repsMax) + " " + t("reps", "次");
  return h("li", {}, h("strong", {}, term(entry.name)),
    h("p", {}, [
      item.sets + " " + t("sets / efforts", "组／次") + reps,
      load && (load.value + " " + term(load.unit) + " " + term(load.basis)),
      item.distanceM != null && item.distanceM + " " + t("m", "米"),
      item.durationS != null && item.durationS + " " + t("seconds", "秒"),
      item.inclinePct != null && t("Incline ", "坡度 ") + item.inclinePct + "%",
      t("Rest ", "休息 ") + item.restS + " " + t("s", "秒")
    ].filter(Boolean).join(" · ")));
}

export function renderCoachHandoff(state, {save, back, session}) {
  const records = [...state.sessions].filter(s => s.status === "finished").sort((a,b) =>
    b.trainingDate.localeCompare(a.trainingDate) || b.number - a.number);
  let selected = session ?? records[0];
  const entries = new Map(exerciseCatalog(state).map(e => [e.id, e]));
  const message = h("p", {className:"muted", role:"status"});
  const feedback = h("p", {role:"status"});
  const manual = h("div");
  const output = h("section", {"aria-live":"polite"});
  const reply = h("textarea", {id:"llm-reply", rows:5, maxLength:200000, spellcheck:false, onInput:() => {
    output.replaceChildren();
    feedback.textContent = "";
  }});
  const picker = h("select", {id:"llm-session", onChange:event => {
    selected = records.find(s => s.id === event.target.value);
    updateCount();
    manual.replaceChildren();
  }}, records.map(s => h("option", {value:s.id, selected:s.id === selected?.id}, s.trainingDate + " · #" + s.number + " · " +
    (s.snapshot.workout?.name ?? term(s.day)))));
  const context = h("select", {id:"llm-history", onChange:() => { updateCount(); manual.replaceChildren(); }},
    h("option", {value:"same"}, t("Earlier sessions of this workout", "同一计划的以往训练")),
    h("option", {value:"all"}, t("All earlier workouts", "全部以往训练")));
  function updateCount() {
    const n = Math.max(0, coachSessions(state, selected, context.value).length - 1);
    message.textContent = selected ? t("Includes the selected session and " + n + " earlier workouts.",
      "包含选中的训练及之前的 " + n + " 次训练记录。") :
      t("The request includes the exercise catalogue. You can also import a proposal below.", "请求中包含动作目录。你也可以在下方导入训练提案。");
  }
  function fallback(text) {
    const area = h("textarea", {readOnly:true, rows:6, value:text, "aria-label":t("LLM request text", "LLM 请求文本")});
    manual.replaceChildren(area);
    area.focus();
    area.select();
  }
  async function exportRequest(share) {
    const text = formatCoachRequest(state, selected, undefined, context.value);
    try {
      if (share && navigator.share) await navigator.share({text});
      else if (!share && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        message.textContent = t("Workout context and reply format copied.", "训练记录和回复格式已复制。");
      } else fallback(text);
    } catch (error) { if (error.name !== "AbortError") fallback(text); }
  }
  function preview() {
    output.replaceChildren();
    let plan;
    try { plan = parseCoachPlan(reply.value, state); }
    catch (error) { feedback.textContent = error.message; return; }
    feedback.textContent = "";
    const confirm = button(t("Save as new workout plan", "保存为新训练计划"), async () => {
      confirm.disabled = true;
      try { await save(next => createWorkout(next, plan), {after:back}); }
      finally { confirm.disabled = false; }
    }, {className:"primary full", "data-coach-save":""});
    const heading = h("h3", {tabIndex:-1}, plan.name);
    output.replaceChildren(heading, h("ol", {}, plan.items.map(row => previewItem(row, entries.get(row.catalogId)))), confirm);
    heading.focus();
  }
  updateCount();
  return h("section", {className:"coach-handoff"}, button(t("Back", "返回"), back),
    h("h1", {}, t("Plan with an LLM", "用 LLM 制定训练计划")),
    h("section", {className:"card"}, h("h2", {}, t("Export workout context", "导出训练记录")),
      records.length > 0 && h("div", {className:"field"}, h("label", {htmlFor:picker.id}, t("Workout session", "训练场次")), picker),
      records.length > 1 && h("div", {className:"field"}, h("label", {htmlFor:context.id}, t("Include history", "包含历史记录")), context),
      message, h("div", {className:"buttons"}, button(t("Copy for LLM", "复制给 LLM"), () => exportRequest(false)),
        button(t("Share with LLM", "分享给 LLM"), () => exportRequest(true))), manual),
    h("section", {className:"card"}, h("h2", {}, t("Import next workout", "导入下次训练")),
      h("div", {className:"field"}, h("label", {htmlFor:reply.id}, t("Paste the LLM reply", "粘贴 LLM 回复")), reply),
      button(t("Preview workout", "预览训练计划"), preview), feedback, output));
}

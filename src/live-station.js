import { h } from "./dom.js";
import { t } from "./i18n.js";
import { term } from "./terms.js";
import { translatedInstruction } from "./exercise-zh.js";
import { countRange, effortName, exerciseName, targetText, setLine } from "./format.js";
import { clockText, intervalCountdownSeconds, primeTimerAudio } from "./timer.js";
import { changeLiveEffort, liveKind, liveSeconds } from "./live-effort.js";

const fieldLabels = {
  speedKmh:["Speed (km/h)", "速度（公里/小时）"], inclinePct:["Incline (%)","坡度（%）"],
  elapsedS:["Actual time (s)","实际用时（秒）"], distanceM:["Actual distance (m)","实际距离（米）"],
  holdS:["Hold time (s)","悬垂用时（秒）"], reps:["Reps completed","实际次数"], load:["Weight used","实际重量"]
};
const action = (id, label, fn, primary = false) => h("button", {type:"button", "data-live-action":id,
  className:primary ? "primary full" : "", onClick() {primeTimerAudio(); fn();}}, label);

function elapsedClock(start, targetSeconds) {
  const display = h("strong", {className:"target-number", role:"timer", "aria-live":"off"});
  const remaining = h("span", {className:"muted"});
  const clock = h("div", {className:"stack"}, h("span", {className:"muted"}, t("Elapsed", "已用时间")), display, remaining);
  const tick = () => {
    if (!clock.isConnected) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - start) / 1000));
    display.textContent = clockText(elapsed);
    if (targetSeconds > 0) remaining.textContent = t("Planned countdown ", "计划倒计时 ") + clockText(Math.max(0, Math.ceil(targetSeconds) - elapsed));
    setTimeout(tick, 1000);
  };
  requestAnimationFrame(tick);
  return clock;
}

export function renderLiveStation(session, actions, plan, index, navigation) {
  const set = plan.sets[index];
  const kind = liveKind(plan);
  const pending = session.ui?.liveEffort;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  const result = entry.sets.find(item => item.plannedSetId === set.id);
  const phase = result ? "saved" : pending?.phase ?? "ready";
  const panel = h("article", {className:"simple-exercise card logger-stack", "data-live-station":kind, "data-live-phase":phase},
    h("h2", {}, exerciseName(plan)), h("p", {className:"live-position"}, effortName(plan, set.ordinal, undefined, plan.setCount)));
  if (pending && pending.setId !== set.id) {
    panel.append(action("resume", t("Resume unfinished effort", "继续未完成的训练"), navigation.resume, true));
    return panel;
  }
  const target = kind === "treadmill" ? plan.distanceM : kind === "hang" ? plan.target?.value : plan.reps && countRange(plan.reps);
  const targetUnit = kind === "treadmill" ? "m" : kind === "hang" ? "s" : "reps";
  if (phase === "ready" && target != null) {
    panel.append(h("p", {className:"live-target"}, h("span", {className:"muted"}, t("Target", "目标")),
      h("strong", {className:"target-number"}, target, " ", h("small", {}, term(targetUnit)))));
  }
  panel.append(h("details", {className:"live-plan"}, h("summary", {}, t("Set details", "本组计划")),
    h("p", {}, targetText({...plan,setCount:1})),
    plan.instruction && h("p", {}, term(translatedInstruction(plan.instruction, plan.catalogId ?? plan.id, plan.name))),
    session.snapshot.workout && actions.copyExercise && action("copy", t("Copy exercise for Claude", "复制这项训练给 Claude"),
      () => actions.copyExercise(plan.id))));
  const raw = pending?.fields ?? {};
  const unit = pending?.unit ?? actions.preferredLoadUnit ?? "kg";
  const change = (event, options, refresh = true) => actions.update(draft => {
    changeLiveEffort(draft, plan.id, set.id, event, {unit,...options});
  }, {refresh});
  const controls = [];
  function field(key, required = false) {
    const label = t(...fieldLabels[key]);
    const input = h("input", {type:"text", inputMode:key === "reps" ? "numeric" : "decimal",
      "data-live-field":key, "aria-label":label, required, value:raw[key] ?? "",
      onInput() {
        input.setCustomValidity("");
        const raw = input.value;
        if (key === "inclinePct") {
          const value = raw.normalize("NFKC").trim().replace(",",".");
          actions.previewIncline?.(/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? Number(value) : null);
        }
        change("field",{key,value:raw},false);
      }});
    controls.push([key,input]);
    return h("label", {className:"field"}, label, input);
  }
  function unitField() {
    const select = h("select", {"data-live-field":"unit", onChange() {
      change("field",{key:"unit",value:select.value},false);
    }}, ["kg","lb"].map(u => h("option", {value:u,selected:u === unit}, term(u))));
    return h("label", {className:"field"}, t("Unit","单位"),select);
  }
  function loadBasisField() {
    const basis = pending && "loadBasis" in pending ? pending.loadBasis : plan.target?.basis;
    const select = h("select", {"data-live-field":"loadBasis", onChange() {
      change("field",{key:"loadBasis",value:select.value},false);
    }}, [["",t("Not recorded","未记录")],["machine setting",t("Machine setting","器械设定重量")],
      ["added plates",t("Plates added","所加杠铃片重量")]].map(([value,label]) =>
      h("option",{value,selected:value === (basis ?? "")},label)));
    return h("label",{className:"field"},t("Weight refers to","重量指的是"),select);
  }
  function submit(event) {
    for (const [key,input] of controls) {
      const value = input.value.normalize("NFKC").trim().replace(",",".");
      const valid = value === "" ? !input.required : /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && Number.isFinite(+value) &&
        (key !== "reps" || Number.isSafeInteger(+value));
      input.setCustomValidity(valid ? "" : t("Enter a valid number.", "请输入有效数字。"));
      if (!input.reportValidity()) return;
    }
    change(event);
  }
  if (phase === "ready" || phase === "confirm") {
    if (phase === "confirm") panel.append(h("h3", {}, pending.interrupted ? t("Stopped early","提前结束") : t("Confirm result","确认结果")));
    if (kind === "treadmill") panel.append(h("div",{className:"field-grid"}, field("speedKmh"), field("inclinePct")));
    if (kind === "calf") panel.append(h("div",{className:"field-grid"}, field("load"), unitField()),loadBasisField());
    if (phase === "ready") {
      panel.append(action("start",kind === "treadmill" ? t("Start interval","开始间歇跑") :
        kind === "hang" ? t("Start hold","开始悬垂") : t("Start set","开始本组"), () => submit("start"),true));
    } else {
      const required = !pending.interrupted;
      if (kind === "calf") panel.append(field("reps",required));
      else {
        const key = kind === "hang" ? "holdS" : "elapsedS";
        if (kind === "treadmill") panel.append(field("distanceM",required));
        panel.append(field(key,kind === "hang" && required), action("use-time",
          t("Use timer · ","采用计时 · ") + liveSeconds(pending) + " " + term("s"), () => change("use-time")));
      }
      if (kind === "hang") panel.append(h("label", {className:"checkbox-field"}, h("input",{type:"checkbox", checked:pending.formBreak,
        onChange:e => change("field",{key:"formBreak",value:e.currentTarget.checked},false)}), t("Flag form break","标记姿势走样")));
      if (pending.interrupted) panel.append(h("label",{className:"field"},t("Reason (optional)","原因（选填）"),
        h("input",{value:raw.reason ?? "", "data-live-field":"reason", onInput:e => change("field",{key:"reason",value:e.currentTarget.value},false)})));
      panel.append(action("save",t("Save result","保存结果"), () => submit("save"),true));
    }
  } else if (phase === "active") {
    const speed = Number(raw.speedKmh?.normalize("NFKC").replace(",","."));
    const targetSeconds = kind === "treadmill" ? plan.durationS ?? intervalCountdownSeconds(plan.distanceM, speed) :
      kind === "hang" ? plan.target?.value : null;
    panel.append(elapsedClock(pending.startedAt,targetSeconds),
      action("finish",kind === "treadmill" ? t("Finish interval","结束间歇跑") : kind === "hang" ? t("Finish hold","结束悬垂") : t("Finish set","结束本组"),
        () => change("finish"),true),
      action("interrupt",t("Stop early","提前结束"),() => change("interrupt")));
  } else {
    panel.append(h("p",{},setLine(set.ordinal,result,plan,entry,false)));
    const next = plan.sets.findIndex(row => !entry.sets.some(s => s.plannedSetId === row.id));
    if (next === -1 && kind === "hang") panel.append(h("label",{className:"field"},t("All holds clean except flagged?", "除标记的组外，悬垂姿势均标准？"),
      h("select",{onChange:e => {
        const value = e.currentTarget.value;
        actions.update(draft => {draft.actual.exercises.find(x => x.exerciseId === plan.id).formConfirmation =
          value === "" ? null : value === "yes";});
      }}, [["",t("Not recorded","未记录")],["yes",t("Yes","是")],["no",t("No","否")]].map(([v,label]) =>
        h("option",{value:v,selected:v === (entry.formConfirmation == null ? "" : entry.formConfirmation ? "yes":"no")},label)))));
    panel.append(action("next", next < 0 ? t("Workout overview","训练概览") : kind === "treadmill" ? t("Next interval","下一组间歇跑") : t("Next set","下一组"),
      () => navigation.next(next),true));
  }
  if (phase === "ready" || phase === "saved") panel.append(action("manual",t("Edit sets","编辑各组"),navigation.manual));
  if (pending) panel.append(h("details",{},h("summary",{},t("Discard attempt","丢弃本次尝试")),
    action("discard",t("Discard unsaved effort","丢弃未保存的训练记录"),() => change("discard"))));
  return panel;
}

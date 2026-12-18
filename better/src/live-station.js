import { h } from "./dom.js";
import { isBetterEdition, t } from "./i18n.js";
import { term } from "./terms.js";
import { translatedInstruction } from "./exercise-zh.js";
import { blockFields, countRange, effortName, exerciseName, targetText, setLine, testVenueChoices } from "./format.js";
import { clockText, intervalCountdownSeconds, primeTimerAudio } from "./timer.js";
import { changeLiveEffort, liveExerciseId, liveKind, liveKeys, liveNumber, measuredNumber, liveSeconds, priorEquipmentChoice } from "./live-effort.js";
import { stationForExercise } from "./gym-layout.js";
import { renderEquipmentControl } from "./equipment-control.js";
import { equipmentMeasurement, equipmentSceneSetup } from "./equipment-selection.js";
import { stationPreviousSets, stationReferenceControls } from "./station-references.js";
import { previewExerciseButton, repTargetButton, stationDialog, weightTargetButton } from "./station-editors.js";
import { setSessionTarget } from "./exercise-swaps.js";

export const fieldLabels = {
  speedKmh:["Speed (km/h)", "速度（公里/小时）"], inclinePct:["Incline (%)","坡度（%）"],
  elapsedS:["Actual time (s)","实际用时（秒）"], distanceM:["Actual distance (m)","实际距离（米）"],
  holdS:["Hold time (s)","保持用时（秒）"], reps:["Reps completed","实际次数"], load:["Weight used","实际重量"],
  assistanceKg:["Assistance (kg)","辅助重量（公斤）"], qualifyingReps:["Clean reps","标准次数"],
  loweringS:["Lowering time (s)","下放时间（秒）"], heightCm:["Box height (cm)","跳箱高度（厘米）"],
  leftReps:["Left reps","左侧次数"], rightReps:["Right reps","右侧次数"],
  leftLoad:["Left weight","左侧重量"], rightLoad:["Right weight","右侧重量"]
};
const button = (id, label, fn, primary = false) => h("button", {type:"button", "data-live-action":id,
  className:primary ? "primary full" : "", onClick() {primeTimerAudio(); fn();}}, label);

function elapsedClock(start, targetSeconds) {
  const display = h("strong", {className:"target-number", role:"timer", "aria-live":"off"});
  const remaining = h("span", {className:"muted"});
  const clock = h("div", {className:"stack"}, h("span", {className:"muted"}, t("Elapsed", "已用时间")), display, remaining);
  const paint = () => {
    const delta=Date.now()-start;
    if (delta<0) {
      display.textContent="—";
      remaining.textContent=t("Clock changed. Enter the result manually.","时钟已更改。请手动输入结果。");
      return;
    }
    const elapsed = Math.floor(delta/1000);
    display.textContent = clockText(elapsed);
    if (targetSeconds > 0) remaining.textContent = t("Planned countdown ", "计划倒计时 ") + clockText(Math.max(0, Math.ceil(targetSeconds) - elapsed));
  };
  const tick = () => {
    if (!clock.isConnected) return;
    paint();
    setTimeout(tick, 1000);
  };
  paint();
  requestAnimationFrame(tick);
  return clock;
}

function selectField(label,key,options,value,change) {
  const control = h("select", {"data-live-field":key, onChange:event => change(event.currentTarget.value)},
    options.map(([key,text]) => h("option",{value:key},text)));
  control.value = value ?? "";
  return h("label",{className:"field"},label,control);
}
const yesNo = () => [["",t("Not recorded","未记录")],["yes",t("Yes","是")],["no",t("No","否")]];
const triState = value => value == null ? "" : value ? "yes" : "no";
const readBool = value => value === "" ? null : value === "yes";

export function renderLiveStation(session, actions, plan, index, navigation) {
  if (actions.quick) return actions.quick().root;
  const set = plan.sets[index];
  const kind = liveKind(plan);
  const pending = session.ui?.liveEffort;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  const result = entry.sets.find(item => item.plannedSetId === set.id);
  const phase = result ? "saved" : pending?.phase ?? "ready";
  const floating = isBetterEdition() && !actions.compact;
  const panel = h("article", {className:"simple-exercise card logger-stack", "data-live-station":kind, "data-live-phase":phase},
    h("h2", {}, exerciseName(plan)), h("p", {className:"live-position"}, effortName(plan, set.ordinal, undefined, plan.setCount)));
  if (pending && pending.setId !== set.id) {
    panel.append(button("resume", t("Resume unfinished effort", "继续未完成的训练"), navigation.resume, true));
    return panel;
  }
  const station = stationForExercise(plan, result ?? {venue:pending?.venue});
  const context = [station.id,liveExerciseId(plan)];
  const selection = result?.equipmentSelection ?? priorEquipmentChoice(plan,entry,pending);
  const setup = equipmentMeasurement(...context,selection);
  const target = plan.distanceM ?? plan.durationS ?? (kind === "hang" ? plan.target?.value : plan.reps && countRange(plan.reps));
  const targetUnit = plan.distanceM != null ? "m" : plan.durationS != null || kind === "hang" ? "s" : "reps";
  const loadTarget = floating && plan.target && ["kg","lb"].includes(plan.target.unit) && kind !== "assisted";
  if (floating && phase === "ready") {
    panel.append(previewExerciseButton(context[1],{"data-live-action":"preview"}));
  }
  if (floating && phase === "ready" && targetUnit === "reps" && plan.reps && actions.setTargetReps) {
    panel.append(repTargetButton(plan,set,actions));
  } else if (phase === "ready" && target != null) {
    panel.append(h("p", {className:"live-target"}, h("span", {className:"muted"}, t("Target", "目标")),
      h("strong", {className:"target-number"}, target, " ", h("small", {}, term(targetUnit)))));
  }
  if (loadTarget && phase === "ready" && actions.setTargetWeight) panel.append(weightTargetButton(plan,set,actions,actions.preferredLoadUnit));
  if (floating && phase === "ready" && setup?.supportsSecondStack) {
    panel.append(h("p",{className:"live-selected-stacks"},[setup.value,setup.secondStack?.value].map((value,index) =>
      t("Stack " + (index+1),"配重塔 " + (index+1)) + " · " +
      (value == null ? t("Not selected","未选择") : value + " " + term(setup.unit))).join(" / ")));
  }
  panel.append(h("details", {className:"live-plan"}, h("summary", {}, t("Set details", "本组计划")),
    h("p", {}, targetText({...plan,setCount:1})),
    plan.instruction && h("p", {}, term(translatedInstruction(plan.instruction, plan.catalogId ?? plan.id, plan.name)))));
  const raw = pending?.fields ?? {};
  const defaultUnit = floating && plan.target?.value != null && ["lb","kg"].includes(plan.target.unit) ? plan.target.unit : actions.preferredLoadUnit;
  const unit = pending?.unit ?? defaultUnit ?? "kg";
  const change = (event, options, refresh = true) => {
    const time = Date.now();
    return actions.update(draft => {
      const applied = changeLiveEffort(draft,plan.id,set.id,event,{unit,autoRest:actions.entrySettings?.autoRest,...options},time);
      if (!applied && event === "save") {
        throw new RangeError(t("Check the set measurements and rep details before saving.","请检查本组测量值和每次动作详情，再保存。"));
      }
      if (applied && loadTarget && phase === "ready" && event === "equipment") {
        const effort = draft.ui.liveEffort;
        const selected = equipmentMeasurement(...context,effort.equipmentSelection);
        if (selected?.value != null && !selected.supportsSecondStack)
          setSessionTarget(draft,plan.id,set.id,{target:{value:selected.value,unit:selected.unit,basis:selected.basis ?? plan.target.basis}});
      }
    }, {refresh,reconfirm:event==="discard"});
  };
  const keys = liveKeys(plan);
  const measured = blockFields(plan);
  const controls = [];
  function field(key, required = false) {
    const label = t(...(fieldLabels[key] ?? measured.find(item => item.key === key).label));
    const input = h("input", {type:"text", inputMode:key.toLowerCase().endsWith("reps") ? "numeric" : "decimal",
      "data-live-field":key, "aria-label":label, required, value:raw[key] ?? "",
      onInput() {
        input.setCustomValidity("");
        if (key === "inclinePct") actions.previewIncline?.(liveNumber(input.value,false,true));
        if (station.id === "treadmill" && ["speedKmh","inclinePct"].includes(key)) {
          const scene = equipmentSceneSetup(...context,selection) ?? {kind:"cardio"};
          for (const metric of ["speedKmh","inclinePct"]) {
            const control = panel.querySelector('[data-live-field="' + metric + '"]');
            if (control) scene[metric] = liveNumber(control.value,false,metric === "inclinePct");
          }
          actions.previewEquipment?.(scene);
        }
        change("field",{key,value:input.value},false);
      }});
    controls.push([key,input]);
    return h("label", {className:"field"}, label, input);
  }
  function unitField(side) {
    return selectField(t("Unit","单位"), side ? side+"Unit" : "unit", [["kg",term("kg")],["lb",term("lb")]],
      side ? pending?.sideUnits?.[side] ?? unit : unit,
      value => change("field",{key:side ?? "unit",value},false));
  }
  function submit(event) {
    for (const [key,input] of controls) {
      const blank = !input.value.trim();
      const valid = blank ? !input.required : measuredNumber(key,input.value) != null;
      input.setCustomValidity(valid ? "" : t("Enter a valid number.", "请输入有效数字。"));
      if (!input.reportValidity()) return;
    }
    change(event);
  }
  function renderRepDetails() {
    const isJump = kind === "jumps";
    const details = h("details",{},h("summary",{}, isJump ? t("Landing details","落地详情") : t("Lowering details","下放详情")));
    const rows = h("div");
    details.append(rows);
    details.addEventListener("toggle", () => {
      if (!details.open) return;
      const repInput = panel.querySelector('[data-live-field="reps"]');
      const count = liveNumber(repInput?.value,true) ?? plan.reps?.aim ?? 0;
      // Build rows on demand, retaining raw edits when the disclosure closes.
      for (let i=rows.children.length;i<Math.min(count,1000);i++) {
        const label = t("Rep " + (i+1),"第 " + (i+1) + " 次");
        const detail = (key,value) => change("rep-detail",{index:i,key,value},false);
        if (isJump) {
          const flagged = pending?.landingFlags?.find(flag => flag.jump === i+1);
          rows.append(selectField(label,"landing-"+i,[["",t("No flag","未标记")],["hard",t("Hard landing","落地过重")],
            ["unstable",t("Unstable landing","落地不稳")]],flagged?.kind, value => detail("landing",value)));
        } else {
          const rep = pending?.negatives?.[i];
          rows.append(h("fieldset",{},h("legend",{},label),
            h("label",{className:"field"},t("Lowering time (s)","下放时间（秒）"),h("input",{
              type:"text",inputMode:"decimal","data-live-field":"negative-"+i,value:rep?.lowering ?? "",
              onInput:e => detail("lowering",e.currentTarget.value)})),
            selectField(t("Clean lowering?","下放动作是否标准？"),"clean-"+i,yesNo(),triState(rep?.clean),v => detail("clean",readBool(v)))));
        }
      }
    });
    return details;
  }
  const clockKey = keys.includes("holdS") ? "holdS" : keys.includes("elapsedS") ? "elapsedS" : null;
  if (phase === "ready" || phase === "confirm") {
    if (phase === "confirm") panel.append(h("h3", {}, pending.interrupted ? t("Stopped early","提前结束") : t("Confirm result","确认结果")));
    if (plan.kind === "fitness-test") {
      const venues = testVenueChoices(plan,pending?.venue);
      if (venues) panel.append(selectField(t("Test venue","测试场地"),"venue",venues,pending?.venue,value => change("field",{key:"venue",value})));
      else panel.append(h("label",{className:"field"},t("Test venue (optional)","测试场地（选填）"),
        h("input",{"data-live-field":"venue",value:pending?.venue ?? "",onInput:e => change("field",{key:"venue",value:e.currentTarget.value},false)})));
    }
    const equipment = renderEquipmentControl({stationId:station.id,exerciseId:context[1],selection,unit,
      onChange(value) {actions.previewEquipment?.(equipmentSceneSetup(...context,value)); change("equipment",{selection:value});}});
    if (equipment) panel.append(equipment);
    if (keys.includes("load") && !setup?.supportsSecondStack && setup?.value == null && !(loadTarget && phase === "ready")) {
      panel.append(h("div",{className:"field-grid"},field("load"),unitField()));
      if (plan.target?.basis === "per hand") panel.append(h("small", {className:"muted"},
        t("Enter the weight of one dumbbell.", "请输入单只哑铃的重量。")));
      if (kind === "calf" && !setup) {
        const basis = pending && "loadBasis" in pending ? pending.loadBasis : plan.target?.basis;
        panel.append(selectField(t("Weight refers to","重量指的是"),"loadBasis",[
          ["",t("Not recorded","未记录")],["machine setting",t("Machine setting","器械设定重量")],
          ["added plates",t("Plates added","所加杠铃片重量")]],basis,value => change("field",{key:"loadBasis",value},false)));
      }
    }
    const setupKeys = ["speedKmh","inclinePct","heightCm","assistanceKg"].filter(key => keys.includes(key));
    const missingSettings = setupKeys.filter(key => (key === "assistanceKg" ? setup?.value : setup?.[key]) == null);
    if (missingSettings.length) panel.append(h("div",{className:"field-grid"},missingSettings.map(key => field(key))));
    if (phase === "ready") {
      const start=button("start",floating ? t("Start timer","开始计时") : kind === "treadmill" ? t("Start interval","开始间歇跑") :
        kind === "hang" ? t("Start hold","开始悬垂") : t("Start set","开始本组"), () => submit("start"),true);
      if (floating && actions.manualResult) {
        const manual=h("button",{type:"button","data-manual-entry":"",onClick:actions.manualResult},t("Enter result","输入结果"));
        panel.append(h("div",{className:"timed-actions"},clockKey && start,manual));
      } else panel.append(start);
    } else {
      if (kind === "sided") {
        for (const side of ["left","right"]) {
          const apply = () => actions.update(draft => {
            changeLiveEffort(draft,plan.id,set.id,"field",{key:side,value:setup.unit});
            changeLiveEffort(draft,plan.id,set.id,"field",{key:side+"Load",value:String(setup.value)});
          });
          panel.append(h("fieldset",{},h("legend",{},side === "left" ? t("Left","左侧") : t("Right","右侧")),
            h("div",{className:"field-grid"},field(side+"Load"),unitField(side)),
            setup?.value != null && button("apply-"+side,t("Use selected weight","采用已选重量") + " · " + setup.value + " " + term(setup.unit),apply),
            field(side+"Reps")));
        }
      } else {
        const required = key => !pending.interrupted && (["reps","holdS"].includes(key) ||
          measured.some(f => f.key===key) && (plan.kind === "fitness-test" && !["inclinePct","speedKmh"].includes(key) ||
          key === "distanceM" && plan.distanceM != null || key === "elapsedS" && plan.durationS != null));
        for (const key of keys.filter(key => key !== "load" && !setupKeys.includes(key))) panel.append(field(key,required(key)));
      }
      if (pending.uncertain) panel.append(h("p",{className:"warning","data-uncertain":""},
        t("Elapsed time is uncertain. Enter your measured result manually.","用时不确定。请手动输入测量结果。")));
      if (clockKey && !pending.uncertain) panel.append(button("use-time",t("Use timer · ","采用计时 · ") + liveSeconds(pending) + " " + term("s"), () => change("use-time")));
      if (floating && kind==="hang") panel.append(selectField(t("Form broke","动作变形"),"formBreak",yesNo(),triState(pending.formBreak),value=>
        change("field",{key:"formBreak",value:readBool(value)},false)));
      else if (kind === "hang") panel.append(h("label", {className:"checkbox-field"}, h("input",{type:"checkbox", checked:pending.formBreak,
        onChange:e => change("field",{key:"formBreak",value:e.currentTarget.checked},false)}), t("Flag form break","标记姿势走样")));
      if (["jumps","negatives"].includes(kind)) panel.append(renderRepDetails());
      if (kind === "fitness-test") panel.append(selectField(t("Valid attempt?","这次测试有效吗？"),"valid",yesNo(),triState(pending.valid),
        value => change("field",{key:"valid",value:readBool(value)},false)));
      if (pending.interrupted) panel.append(h("label",{className:"field"},t("Reason (optional)","原因（选填）"),
        h("input",{value:raw.reason ?? "", "data-live-field":"reason", onInput:e => change("field",{key:"reason",value:e.currentTarget.value},false)})));
      panel.append(button("save",t("Save result","保存结果"), () => submit("save"),true));
    }
  } else if (phase === "active") {
    const speed = liveNumber(raw.speedKmh);
    const weight = setup?.value ?? liveNumber(raw.load);
    const weightUnit = setup?.value == null ? unit : setup.unit;
    const basis = pending.loadBasis ?? setup?.basis ?? plan.target?.basis;
    const height = setup?.heightCm ?? liveNumber(raw.heightCm);
    const grade = setup?.inclinePct ?? liveNumber(raw.inclinePct,false,true);
    const settings = [
      setup?.supportsSecondStack && [setup.value,setup.secondStack?.value].map((value,index) =>
        t("Stack " + (index+1),"配重塔 " + (index+1)) + " · " + (value == null ? t("Not recorded","未记录") : value+" "+term(setup.unit))).join(" / "),
      !setup?.supportsSecondStack && weight != null && [String(weight),term(weightUnit),basis && term(basis)].filter(Boolean).join(" "),
      weight == null && raw.assistanceKg && raw.assistanceKg + " " + t("kg assistance","公斤辅助"),
      setup?.level != null && t("Level ","阻力等级 ") + setup.level,
      height != null && height + " " + term("cm"),
      speed != null && speed + " " + term("km/h"),
      grade != null && t("Incline ","坡度 ") + grade + "%"
    ].filter(Boolean);
    if (setup || settings.length) panel.append(h("p",{className:"live-equipment-reading","data-live-equipment-reading":""},
      [setup?.model,...settings].filter(Boolean).join(" · ")));
    const targetSeconds = plan.durationS ?? (kind === "treadmill" ? intervalCountdownSeconds(plan.distanceM,speed) :
      kind === "hang" ? plan.target?.value : null);
    panel.append(elapsedClock(pending.startedAt,targetSeconds),
      button("finish",kind === "treadmill" ? t("Finish interval","结束间歇跑") : kind === "hang" ? t("Finish hold","结束悬垂") : t("Finish set","结束本组"),
        () => change("finish"),true), button("interrupt",t("Stop early","提前结束"),() => change("interrupt")));
  } else {
    panel.append(h("p",{},setLine(set.ordinal,result,plan,entry,false)));
    const next = plan.sets.findIndex(row => !entry.sets.some(s => s.plannedSetId === row.id));
    if (next === -1 && ["hang","jumps"].includes(kind)) {
      const key = kind === "hang" ? "formConfirmation" : "landingConfirmation";
      const label = kind === "hang" ? t("All holds clean except flagged?", "除标记的组外，悬垂姿势均标准？") :
        t("All landings soft and stable except flagged?", "除标记的次数外，落地均轻柔稳定？");
      panel.append(selectField(label,key,yesNo(),triState(entry[key]),value =>
        actions.update(draft => {draft.actual.exercises.find(x => x.exerciseId === plan.id)[key] = readBool(value);})));
    }
    panel.append(button("next", next < 0 ? t("Workout overview","训练概览") : kind === "treadmill" ? t("Next interval","下一组间歇跑") : t("Next set","下一组"),
      () => navigation.next(next),true));
  }
  const discard=pending && button("discard",t("Discard unsaved effort","丢弃未保存的训练记录"),()=>{
    if (!floating) return change("discard");
    const confirm=button("confirm-discard",t("Discard this attempt","放弃本次尝试"),()=>{
      dialog.close();change("discard");
    });
    const dialog=stationDialog(discard,t("Discard this attempt?","放弃本次尝试？"),
      h("div",{className:"stack"},h("p",{},exerciseName(plan)+" · "+effortName(plan,set.ordinal)),confirm));
  });
  const options = h("div", {className:"station-option-menu"},
    !floating && stationReferenceControls(context[1], actions),
    !floating && (phase === "ready" || phase === "saved") && !plan.plannedName && button("manual",t("Edit sets","编辑各组"),navigation.manual),
    !floating && session.snapshot.workout && actions.copyExercise && button("copy", t("Copy exercise for Claude", "复制这项训练给 Claude"),
      () => actions.copyExercise(plan.id)),
    discard);
  if (options.childElementCount) panel.append(options);
  const previous = stationPreviousSets(context[1], actions.previousExercise);
  if (floating && previous && actions.previousExercise) {
    const history = button("previous-sets", t("Last time","上次记录"), () => stationDialog(history,t("Last time","上次记录"),previous));
    panel.append(history);
  } else if (!floating && previous) panel.append(previous);
  return panel;
}

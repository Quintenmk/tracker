import {trainingDateEditor,effortEditor,correctionImpact} from "./session-receipt.js";
import { classifyResult, comparisonText } from "./result-quality.js";
import { linkedPainIssues } from "./model.js";
import { h } from "./dom.js";
import { newestFirst } from "./chronology.js";
import { correctPairedEquipment, liveExerciseId, liveKind, liveResultDiffers, reconcileEditedEquipment } from "./live-effort.js";
import { effectiveExercise, variationPlan } from "./exercise-swaps.js";
import { renderEquipmentControl } from "./equipment-control.js";
import { stationForExercise } from "./gym-layout.js";
import {
  painText, blockFields, blockResultDiffers, chestStackLine, effortName, exerciseName, isMeasuredBlock, recordedSamples, sessionTargetText, setLine, targetText, testVenueChoices
} from "./format.js";
import { activeLanguage, isChinese, isBetterEdition, t } from "./i18n.js";
import { term } from "./terms.js";

const missing = () => t("Not recorded", "未记录");
const statuses = [
  ["not-recorded", "Not recorded", "未记录"], ["completed", "Completed", "已完成"],
  ["modified", "Modified", "已调整"], ["skipped", "Skipped", "已跳过"]
];
const field = (label, control) => h("label", { className: "field" }, label, control);

export function workoutHistory(state, selectedId = "", language = activeLanguage()) {
  const sessions = [...state.sessions].sort(newestFirst);
  const templates = new Map((state.workouts ?? []).map(workout => [workout.id, workout]));
  const groups = new Map();
  for (const session of sessions) {
    const snapshot = session.snapshot.workout;
    const id = snapshot?.id ?? "legacy";
    let group = groups.get(id);
    if (!group) {
      const current = templates.get(id);
      group = {id, name: current?.name ?? snapshot?.name ?? t("Earlier workouts", "早期训练", language),
        archived: !!current?.archived, firstNumber: session.number, sessions: []};
      groups.set(id, group);
    }
    group.sessions.push(session);
    group.firstNumber = Math.min(group.firstNumber, session.number);
    if (snapshot && snapshot.name !== group.name) group.formerName ??= snapshot.name;
  }
  const names = new Map();
  for (const group of groups.values()) names.set(group.name, (names.get(group.name) ?? 0) + 1);
  const filters = [...groups.values()].map(group => {
    const details = [group.name];
    if (group.formerName) details.push(t(`formerly ${group.formerName}`, `原名${group.formerName}`, language));
    if (group.archived) details.push(t("Archived", "已归档", language));
    if (names.get(group.name) > 1 || group.name === t("All workouts", "全部训练", language)) {
      details.push(t(`from session #${group.firstNumber}`, `始于第 ${group.firstNumber} 次训练`, language));
    }
    return {id: group.id, label: details.join(" · ")};
  });
  const selected = groups.get(selectedId);
  return {filters, selectedId: selected?.id ?? "", sessions: selected?.sessions ?? sessions};
}

function options(choices, selected) {
  const control = h("select", {}, choices.map(([value, name]) => h("option", { value }, name)));
  control.value = selected;
  return control;
}

function rowsFor(plan, entry) {
  const actual = new Map((entry?.sets ?? []).map(set => [set.ordinal, set]));
  const positions = new Set([...plan.sets.map(set => set.ordinal), ...actual.keys()]);
  return [...positions].sort((a, b) => a - b).map(ordinal => ({
    ordinal, result: actual.get(ordinal), slot: plan.sets.find(set => set.ordinal === ordinal),
  }));
}

function auditValue(value, present = true, fieldKey) {
  if (!present || value == null) return missing();
  if (typeof value === "boolean") return t(String(value), value ? "是" : "否");
  if (typeof value !== "object") {
    if (typeof value === "string" && ["exercise", "equipment", "unit", "basis", "method", "status", "kind", "venue"].includes(fieldKey)) {
      return term(value);
    }
    return String(value);
  }
  if (Array.isArray(value)) return value.length ? value.map(item => auditValue(item)).join(", ") : t("None", "无");
  if ("value" in value && "unit" in value) {
    return value.value == null ? missing() : [value.value, term(value.unit), term(value.basis)].filter(item => item != null).join(" ");
  }
  return Object.entries(value).map(([key, item]) => `${auditField(key)} ${auditValue(item, true, key)}`).join(", ");
}

function auditField(field) {
  const labels = {
    reps: "Reps", holdS: "Hold (s)", loweringS: "Lowering (s)", load: "Load", unit: "Unit",
    assistanceKg: "Assistance (kg)", heightCm: "Height (cm)", qualifyingReps: "Clean reps",
    value: "Amount", exercise: "Exercise", status: "Status", notes: "Notes", reason: "Reason", method: "Entry method",
    distanceM: "Distance (m)", distanceCm: "Distance (cm)", elapsedS: "Time (s)", speedKmh: "Speed (km/h)",
    inclinePct: "Incline (%)", strictReps: "Strict reps", venue: "Venue", valid: "Validity",
    timing: "Effort window", restWindow: "Rest window", source: "Source", startAt: "Start", endAt: "End",
  };
  const chinese = {
    run: "跑步", exercises: "训练动作", sets: "组", segments: "分段", status: "状态", equipment: "器械",
    ordinal: "序号", plannedSetId: "计划组别", plannedSegmentId: "计划分段", method: "记录方式",
    effort: "训练强度", bodyweightKg: "体重（公斤）", pain: "疼痛", reported: "已报告", location: "部位",
    onset: "开始时间", relatedItem: "相关活动", tests: "测试", venue: "场地", valid: "有效",
    reps: "次数", holdS: "保持时长（秒）", loweringS: "下放时间（秒）", load: "重量", unit: "单位",
    assistanceKg: "辅助重量（公斤）", heightCm: "高度（厘米）", qualifyingReps: "动作标准的次数",
    value: "数值", exercise: "动作", notes: "备注", reason: "原因", basis: "计重方式",
    left: "左侧", right: "右侧", sides: "两侧", formBreakFlag: "动作变形", formConfirmation: "动作确认",
    landingFlags: "落地标记", landingConfirmation: "落地确认", distanceM: "距离（米）",
    elapsedS: "用时（秒）", durationS: "时长（秒）", inclinePct: "坡度（%）", speedKmh: "跑速（公里/小时）",
    stopped: "停下或暂停", slowed: "减速", heldRails: "扶扶手", attemptedAsPrescribed: "按计划开始",
    strictReps: "严格动作次数", distanceCm: "距离（厘米）", replacement: "替代训练", activity: "活动",
    kind: "类型", scope: "范围", covers: "涵盖分段", stability: "稳定性", jump: "跳跃",
    timing: "训练时段", restWindow: "休息时段", source: "来源", startAt: "开始", endAt: "结束",
    confirmed: "已确认", asPlannedConfirmation: "按计划完成的确认", plannedSegmentIds: "计划分段列表",
    negatives: "离心训练", formClean: "动作标准", exerciseId: "动作编号",
  };
  const fallback = field.replace(/([a-z])([A-Z])/g, "$1 $2");
  return t(labels[field] ?? fallback, chinese[field] ?? fallback);
}

function auditPath(session, revision, path) {
  if(path==="trainingDate") return t("Training date","训练日期");
  const [category, section, exerciseIndex, collection, setIndex, ...tail] = path.split(".");
  if (category !== "actual" || section !== "exercises") return path.split(".").slice(1).map(auditField).join(" · ");
  const plan = session.snapshot.exercises[Number(exerciseIndex)];
  if (!plan) return path;
  if (collection !== "sets") return [exerciseName(plan), auditField(collection ?? "exercise")].join(" · ");
  const currentActual = session.revision === revision ? session.actual
    : session.revisions?.find(entry => entry.revision === revision)?.actual;
  const previousActual = session.revisions?.find(entry => entry.revision === revision - 1)?.actual;
  const lookup = (actual) => actual?.exercises.find(entry => entry.exerciseId === plan.id)?.sets[Number(setIndex)];
  const ordinal = lookup(currentActual)?.ordinal ?? lookup(previousActual)?.ordinal ?? Number(setIndex) + 1;
  return [exerciseName(plan), effortName(plan, ordinal), ...tail.map(auditField)].join(" · ");
}

function renderAudit(session) {
  if (!session.editHistory?.length) return null;
  const format = new Intl.DateTimeFormat(isChinese() ? activeLanguage() : undefined, {dateStyle: "medium", timeStyle: "short"});
  return h("section", { className: "card" }, h("h3", {}, t("Edit history", "修改记录")),
    [...session.editHistory].reverse().map(edit => {
      const at = edit.editedAt ?? edit.at;
      return h("details", {},
        h("summary", {}, t(`Revision ${edit.revision} · `, `修订版 ${edit.revision} · `), h("time", {dateTime: at}, format.format(new Date(at)))),
        edit.reason ? h("p", {}, edit.reason) : null,
        h("ul", {}, edit.changes.map(change => h("li", {},
          h("strong", {}, auditPath(session, edit.revision, change.path)),
          h("p", {}, t("Before: ", "修改前："), auditValue(change.before, change.hadValue, change.path.split(".").at(-1))),
          h("p", {}, t("After: ", "修改后："), auditValue(change.after, change.hasValue, change.path.split(".").at(-1)))))));
    }));
}

export function renderHistorySets(session,explain) {
  const heading = session.snapshot.workout ? t("Planned and actual results", "计划与实际完成") :
    t("Planned and actual sets", "计划与实际完成");
  return h("section", { className: "history-set-list" }, h("h2", {}, heading),
    session.snapshot.exercises.map(plan => {
      const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
      const stack = chestStackLine(entry);
      return h("article", {className: "card", "data-history-exercise":plan.id}, h("h3", {tabIndex:-1}, exerciseName(plan)),
        isBetterEdition() ? h("details",{},h("summary",{},t("Original target and changes","原始目标与调整")),
          h("p",{},targetText(plan)),explain?.(plan),plan.sets.map(slot=>{
            const override=sessionTargetText(session,plan,slot,true);
            return override && h("p",{},effortName(plan,slot.ordinal)+" · "+override);
          })) : h("p", {className: "muted"}, targetText(plan)),
        stack && h("p", {className: "muted"}, stack),
        h("div", {className: "history-sets"}, rowsFor(plan, entry).map(({ordinal, result, slot}) =>
          h("div", {className: "history-set-row","data-history-set":ordinal,tabIndex:-1},
            !isBetterEdition() && h("div", {}, h("strong", {}, effortName(plan, ordinal)), " · ",
              slot ? targetText({...plan, setCount: 1}) : isMeasuredBlock(plan) ? t("Extra result", "额外结果") : t("Extra set", "额外组")),
            !isBetterEdition() && sessionTargetText(session,plan,slot,true) && h("div", {}, sessionTargetText(session,plan,slot,true)),
            isBetterEdition() && !slot && h("small",{},t("Extra attempt","额外尝试")),
            result && (isMeasuredBlock(plan) || result.stoppedEarly || result.sides) &&
              h("small",{className:"muted"},comparisonText(classifyResult(variationPlan(plan,result.actualCatalogId),result))),
            h("div", {}, setLine(ordinal, result, plan, entry ?? {}, true, undefined,
              result?.plannedSetId ? recordedSamples(session.actual, result.plannedSetId, true) : []))))));
    }),
    renderAudit(session));
}

function numberField(label, initial, whole = false, signed = false) {
  const input = h("input", {type: "number", min: signed ? undefined : "0", step: whole ? "1" : "any", inputMode: whole ? "numeric" : "decimal",
    value: initial ?? ""});
  return {input, view: field(label, input), changed: () => input.value !== String(initial ?? ""),
    value: () => input.value === "" ? null : input.valueAsNumber};
}

function loadFields(label, unitLabel, prior, knownUnit) {
  const value = numberField(label, prior?.value);
  const initialUnit = prior?.unit ?? knownUnit ?? "kg";
  const unit = options([["kg", term("kg")], ["lb", term("lb")]], initialUnit);
  return {
    view: h("div", {className: "entry-fields"}, value.view, field(unitLabel, unit)),
    changed: () => value.changed() || unit.value !== initialUnit,
    setUnit(next) { unit.value = next ?? "kg"; },
    clear() { value.input.value = ""; },
    value: basis => ({value: value.value(), unit: unit.value, basis: basis ?? null}),
    inputs: [value.input, unit],
  };
}

export function reconcileCount(before,updated,removed) {
  if (updated.qualifyingReps!=null && (updated.reps==null || updated.qualifyingReps>updated.reps))
    throw new RangeError(t("Correct the clean rep count too.","请同时更正标准动作次数。"));
  const count=Math.max(before.reps ?? 0,before.negatives?.length ?? 0,...(before.landingFlags ?? []).map(f=>f.jump));
  if (!before.negatives?.length && !before.landingFlags?.length) return;
  if (updated.reps==null || removed.size!==Math.max(0,count-updated.reps))
    throw new RangeError(t("Choose exactly which attempts to remove, or keep the original count.","请勾选要移除的尝试，或保留原次数。"));
  if(before.negatives) updated.negatives=before.negatives.filter((_,i)=>!removed.has(i+1));
  if(before.landingFlags) updated.landingFlags=before.landingFlags.filter(f=>!removed.has(f.jump))
    .map(f=>({...f,jump:f.jump-[...removed].filter(n=>n<f.jump).length}));
}

export function setEditor(session, original, row) {
  const {ordinal, result, slot} = row;
  const plan = slot ? effectiveExercise(session,original,slot.id) : variationPlan(original,result?.actualCatalogId);
  const before = result ?? {};
  const startStatus = statuses.some(([status]) => status === before.status) ? before.status : "not-recorded";
  const status = options(statuses.map(([value, english, chinese]) => [value, t(english, chinese)]), startStatus);
  let statusPicked = false;
  status.addEventListener("change", () => { statusPicked = true; });
  const note = h("input", {type: "text", value: before.reason ?? ""});
  const variants = [plan, ...(plan.alternatives ?? [])];
  if (before.exercise && !variants.some(variant => variant.name === before.exercise)) {
    variants.push({name: before.exercise, equipment: before.equipment, variableId: null});
  }
  const exercise = options(variants.map(variant => [variant.name, term(variant.name)]), before.exercise ?? plan.name);
  const chosen = () => variants.find(variant => variant.name === exercise.value);
  const measures = new Map();
  const metric = (key, label, whole = false) => measures.set(key, numberField(label, before[key], whole, key === "inclinePct"));
  const level = plan.kind;
  const timed = isMeasuredBlock(plan);
  if (timed) {
    for (const {key, label, whole} of blockFields(plan, before)) metric(key, t(...label), whole);
  } else if (level === "hold") {
    metric("holdS", t("Actual hold (s)", "实际保持时长（秒）"));
    if (plan.id === "flexed-hang" || before.loweringS != null) metric("loweringS", t("Actual lowering time (s)", "实际下放时间（秒）"));
  } else if (level !== "sided") metric("reps", t("Actual reps", "实际次数"), true);
  if (level === "assisted" && before.load == null) {
    metric("assistanceKg", t("Actual assistance (kg)", "实际辅助重量（公斤）"));
    metric("qualifyingReps", t("Clean reps at target lowering time", "按计划速度下放且动作标准的次数"), true);
    metric("loweringS", t("Actual lowering time (s)", "实际下放时间（秒）"));
  }
  if (level === "jumps") metric("heightCm", t("Actual box height (cm)", "实际跳箱高度（厘米）"));
  const observations=before.negatives?.length || before.landingFlags?.length;
  const removals=observations ? Array.from({length:Math.min(500,Math.max(before.reps ?? 0,before.negatives?.length ?? 0,
    ...(before.landingFlags ?? []).map(flag=>flag.jump)))},(_,i)=>{
    const rep=before.negatives?.[i],flag=before.landingFlags?.find(f=>f.jump===i+1);
    const input=h("input",{type:"checkbox"});
    const evidence=[rep?.loweringS!=null && rep.loweringS+" s",rep?.formClean!=null && (rep.formClean?t("Clean","标准"):t("Form break","动作变形")),
      flag && term(flag.kind),flag?.stability && term(flag.stability)].filter(Boolean);
    return {input,view:field([t("Remove attempt ","确认移除第 ")+(i+1),...evidence].join(" · "),input)};
  }) : [];
  const venueChoices = testVenueChoices(plan, before.venue);
  const venue = venueChoices ? options(venueChoices, before.venue ?? "") : level === "fitness-test" || before.venue != null
    ? h("input", {type: "text", value: before.venue ?? ""}) : null;
  const valid = level === "fitness-test" ? options([["", missing()], ["yes", t("Yes", "是")], ["no", t("No", "否")]],
    before.valid == null ? "" : before.valid ? "yes" : "no") : null;
  const weighted = level == null && (plan.target || before.load) || level === "assisted" && before.load;
  const paired = before.equipmentStackCount === 2;
  let stackSelection = before.equipmentSelection;
  const stackControl = paired && renderEquipmentControl({stationId:stationForExercise(plan,before).id,
    exerciseId:liveExerciseId(plan),selection:stackSelection,unit:stackSelection.unit,
    onChange(value) {stackSelection=value; markStarted();}});
  const load = weighted && !paired ? loadFields(t("Actual load", "实际重量"), t("Actual load unit", "实际重量单位"), before.load, "kg") : null;
  const sides = level === "sided" ? ["left", "right"].map(side => {
    const previous = before.sides?.[side];
    const name = side === "left" ? "Left" : "Right";
    const sideName = side === "left" ? "左侧" : "右侧";
    const initial=previous?.status==="skipped" ? "skipped" : previous?.reps!=null || previous?.load?.value!=null ? "recorded" : "unknown";
    const outcome=options([["unknown",missing()],["recorded",t("Recorded","已记录")],["skipped",t("Skipped","已跳过")]],initial);
    const reason=h("input",{value:previous?.reason ?? ""});
    const controls=[field(t(name+" status",sideName+"状态"),outcome),
      field(t(name+" skip reason",sideName+"跳过原因"),reason)];
    return {side, previous, initial, outcome, reason, controls, load: loadFields(t(`${name} load`, `${sideName}重量`), t(`${name} load unit`, `${sideName}重量单位`), previous?.load, "kg"),
      reps: numberField(t(`${name} reps`, `${sideName}次数`), previous?.reps, true)};
  }) : [];
  function sideChanged(side) {
    return side.load.changed() || side.reps.changed() || side.outcome.value!==side.initial ||
      side.reason.value!==(side.previous?.reason ?? "");
  }
  for(const side of sides) {
    side.outcome.addEventListener("change",markStarted);
    for(const input of [...side.load.inputs,side.reps.input]) input.addEventListener("input",()=>{
      if(side.initial==="unknown" && side.outcome.value==="unknown") side.outcome.value="recorded";
    });
  }
  function markStarted() {
    if (!statusPicked && ["not-recorded", "skipped"].includes(status.value)) status.value = "completed";
  }
  for (const control of [...measures.values()].map(item => item.input).concat(load?.inputs ?? [],
    sides.flatMap(side => [...side.load.inputs, side.reps.input]))) {
    control.addEventListener("input", markStarted);
  }
  venue?.addEventListener("input", markStarted);
  venue?.addEventListener("change", markStarted);
  valid?.addEventListener("change", markStarted);
  exercise.addEventListener("change", () => {
    load?.clear();
    load?.setUnit("kg");
    status.value = exercise.value === plan.name ? "completed" : "modified";
  });
  const view = h("details", {},
    h("summary", {}, timed ? t(`Edit ${effortName(plan, ordinal, "en").toLowerCase()}`, `编辑${effortName(plan, ordinal)}`)
      : t(`Edit set ${ordinal}`, `编辑第 ${ordinal} 组`)),
    h("p", {className: "muted"}, `${t("Original target", "原始目标")} — ${slot ? targetText({...plan, setCount: 1}) :
      timed ? t("Extra result", "额外结果") : t("Extra set", "额外组")}`),
    field(timed ? t("Result status", "结果状态") : t("Set status", "本组状态"), status),
    variants.length > 1 ? field(t("Exercise performed", "实际动作"), exercise) : null,
    [...measures.values()].map(item => item.view),
    removals.map(row=>row.view),
    venue && field(t("Test venue", "测试场地"), venue),
    valid && field(t("Valid attempt?", "这次测试有效吗？"), valid),
    load?.view,
    stackControl,
    sides.map(({side, controls, load, reps}) => h("fieldset", {}, h("legend", {}, side === "left" ? t("Left", "左侧") : t("Right", "右侧")), controls, load.view, reps.view)),
    field(timed ? t("Reason or note", "原因或备注") : t("Set reason or note", "本组的原因或备注"), note));
  function read() {
    const variantChanged = exercise.value !== (before.exercise ?? plan.name);
    const statusChanged = status.value !== startStatus;
    const noteChanged = note.value !== (before.reason ?? "");
    const venueChanged = venue && venue.value !== (before.venue ?? "");
    const validValue = valid?.value ? valid.value === "yes" : null;
    const validChanged = valid && validValue !== (before.valid ?? null);
    const stackChanged = paired && JSON.stringify(stackSelection) !== JSON.stringify(before.equipmentSelection);
    const removed=new Set(removals.flatMap((row,i)=>row.input.checked?[i+1]:[]));
    const measured = removed.size>0 || stackChanged || [...measures.values()].some(item => item.changed()) || load?.changed()
      || sides.some(sideChanged);
    if (!variantChanged && !statusChanged && !noteChanged && !measured && !venueChanged && !validChanged) return result;
    if (status.value === "not-recorded") return undefined;
    const pick = chosen();
    const identity = {ordinal, plannedSetId: slot?.id ?? before.plannedSetId};
    const reason = note.value.trim();
    if (status.value === "skipped") return {...identity, status: "skipped", ...(reason ? {reason} : {})};
    const updated = {...structuredClone(before), ...identity, exercise: pick.name, equipment: pick.equipment,
      method: measured || statusChanged || variantChanged ? "entered" : before.method, status: status.value};
    if (reason) updated.reason = reason;
    else delete updated.reason;
    for (const [key, measure] of measures) if (measure.changed()) updated[key] = measure.value();
    if (venueChanged) updated.venue = venue.value.trim() || null;
    if (validChanged) updated.valid = validValue;
    const targetUnit = plan.target?.unit ?? "kg";
    const targetValue = plan.target?.value;
    if (load && (load.changed() || variantChanged)) {
      const variant = session.snapshot.variables.find(value => value.id === pick.variableId);
      const priorBasis = variantChanged ? null : before.load?.basis;
      updated.load = load.value(priorBasis ?? variant?.basis ?? variationPlan(plan,variantChanged ? null : before.actualCatalogId).target?.basis);
      delete updated.chestPin;
    }
    for (const side of sides) {
      if (!sideChanged(side)) continue;
      const load=side.load.value(side.previous?.load?.basis ?? plan.target?.basis),reps=side.reps.value();
      const recorded=side.outcome.value==="recorded";
      if (recorded !== (load.value!=null || reps!=null)) throw new RangeError(t(
        "Choose Recorded for a side with measurements, or clear those measurements for Skipped or Not recorded.",
        "有测量值的一侧请选择已记录，跳过或未记录时请清空该侧数值。"));
      const target=updated.sides ??= {};
      if(recorded) {
        const value=side.initial==="recorded" ? {...side.previous} : {};
        if(side.load.changed() || load.value!=null) value.load=load;
        if(side.reps.changed() || reps!=null) value.reps=reps;
        target[side.side]=value;
      } else if(side.outcome.value==="skipped") {
        target[side.side]={status:"skipped",reason:side.reason.value.trim()};
      } else delete target[side.side];
    }
    reconcileEditedEquipment(before,updated);
    if (plan.plannedName && updated.exercise === plan.name) updated.actualCatalogId = plan.catalogId;
    if (stackChanged && !variantChanged) correctPairedEquipment(plan,updated,stackSelection);
    const loadDiffers = value => value?.value != null && targetValue != null
      && (value.value !== targetValue || value.unit !== targetUnit);
    if ((liveKind(plan) && liveResultDiffers(plan, updated)) || (timed && blockResultDiffers(plan, updated)) ||
      updated.exercise !== original.name || loadDiffers(updated.load) ||
      sides.some(side => loadDiffers(updated.sides?.[side.side]?.load))
      || (targetValue != null && ((updated.assistanceKg != null && updated.assistanceKg !== targetValue)
        || (updated.heightCm != null && updated.heightCm !== targetValue)))) updated.status = "modified";
    if (removed.size || measures.get("reps")?.changed() || measures.get("qualifyingReps")?.changed()) reconcileCount(before,updated,removed);
    return updated;
  }
  return { view, read };
}

export function reportSummary(report) {
  const status = report.supersededAt ? t("Corrected","已更正")+" · "+report.supersededAt.slice(0,10)+" · "+report.supersededReason :
    report.settledDate ? t("Settled","已缓解")+" · "+report.settledDate : t("Open","尚未缓解");
  return [report.sourceDate,"#"+report.sourceNumber,report.location,status].join(" · ");
}

export function historicalPain(session, state) {
  const linked = state.painReports.filter(item=>item.sourceSessionId === session.id);
  if (!linked.length && !session.actual.pain.reported && !session.revisions?.some(row=>row.actual.pain.reported)) return null;
  return h("details",{"data-dated-report":""},h("summary",{},t("Pain recorded that day","当天疼痛记录")+" · "+painText(session.actual.pain)),
    h("p",{},t("Issues linked on this device","本机关联记录")),
    linked.length ? linked.map(report=>h("p",{},reportSummary(report))) : h("p",{},t("No linked issues","没有关联记录")));
}

function painEditor(session, state, reason) {
  const prior = session.actual.pain;
  const linked = linkedPainIssues(state,session);
  const answer = h("select",{"data-edit-pain":"",onChange:preview},
    h("option",{value:"unknown"},missing()),h("option",{value:"yes"},t("Yes","有")),h("option",{value:"no"},t("No","无")));
  answer.value = prior.reported === true ? "yes" : prior.reported === false ? "no" : "unknown";
  const location = h("input",{value:prior.reported ? prior.location ?? "" : "", onInput:preview});
  const issue = h("select",{"data-correct-issue":"",onChange:preview},
    h("option",{value:""},t("Keep all current issues unchanged","保留当前所有记录的状态")),
    linked.map(report=>h("option",{value:report.id},t("Correct mistaken issue","更正误报")+" · "+reportSummary(report))));
  const fieldLocation = field(t("Location that day","当天部位"),location);
  const fieldIssue = field(t("Current status on this device","本机当前状态"),issue);
  const summary = h("p",{role:"status"});
  function read() {
    const reported = answer.value === "yes" ? true : answer.value === "no" ? false : null;
    if (reported === (prior.reported ?? null) && (!reported || location.value === (prior.location ?? ""))) return prior;
    return reported ? {...(prior.reported ? prior : {}), reported, location:location.value.trim() || null} : {reported};
  }
  function preview() {
    const pain = read();
    const changed = JSON.stringify(pain)!==JSON.stringify(prior);
    fieldLocation.hidden = !pain.reported;
    const available = linked.filter(report=>!pain.reported || report.location.toLowerCase() !== (pain.location || "Location not recorded").toLowerCase());
    for (const option of [...issue.options].slice(1)) option.disabled = !available.some(report=>report.id===option.value);
    fieldIssue.hidden = !changed || !available.length;
    if (fieldIssue.hidden || issue.selectedOptions[0]?.disabled) issue.value="";
    reason.required = changed;
    reason.setCustomValidity(changed && !reason.value.trim() ? t("Give a reason for this correction.","请填写更正原因。") : "");
    summary.textContent = changed ? [painText(prior)+" → "+painText(pain),
      issue.value ? t("The selected issue will be marked as a mistaken report.","所选记录将标为误报。") :
        t("Current issues stay unchanged.","当前状态保持不变。"),
      t("A reason is required.","需要填写原因。")].join(" · ") : "";
  }
  reason.addEventListener("input",preview);
  preview();
  return {read, issue, view:h("section",{className:"card"},h("h2",{},t("Pain recorded that day","当天疼痛记录")),
    h("p",{},t("Original answer","最初记录")+" · "+painText((session.revisions?.[0] ?? session).actual.pain)),
    field(t("New pain this session","本次新出现的疼痛"),answer),fieldLocation,fieldIssue,summary)};
}

export function renderHistoricalEditor(session, { save, cancel, state={painReports:[]} }) {
  const better=isBetterEdition();
  const edited = structuredClone(session.actual);
  const effort=better && effortEditor(edited.effort);
  const date=better && trainingDateEditor(session,state);
  const weight=numberField(t("Bodyweight (kg)","体重（公斤）"),edited.bodyweightKg);
  weight.input.min="0.001";
  const impact=h("p",{role:"status","data-edit-impact":""});
  const updatePreview=()=>{
    if(!better) return;
    impact.textContent=date.input.validity.valid ? correctionImpact(state,session,date.input.value) : "";
  };
  if(better) {date.input.addEventListener("input",updatePreview);date.input.addEventListener("change",updatePreview);updatePreview();}
  const reason = h("textarea", {rows: 2});
  const pain = painEditor(session,state,reason);
  const notes = h("textarea", {rows: 3, value: edited.notes ?? ""});
  const exercises = session.snapshot.exercises.map(plan => {
    const entry = edited.exercises.find(item => item.exerciseId === plan.id);
    const editors = rowsFor(plan, entry).map(row => setEditor(session, plan, row));
    return { plan, entry, editors };
  });
  const warning=h("p",{role:"alert",tabIndex:-1});
  return h("form", {className: "logger-stack", onSubmit(event) {
    event.preventDefault();
    try {
    for (const {plan, entry, editors} of exercises) {
      const old = entry.sets;
      const byPosition = new Map(editors.map(editor => editor.read()).filter(Boolean).map(set => [set.ordinal, set]));
      const retained = old.flatMap(set => {
        const replacement = byPosition.get(set.ordinal);
        byPosition.delete(set.ordinal);
        return replacement ? [replacement] : [];
      });
      entry.sets = [...retained, ...byPosition.values()];
      const fields = plan.kind === "hold" ? ["status", "holdS", "loweringS"] : ["status", "reps", "heightCm"];
      const values = rows => JSON.stringify(rows.map(item => [item.ordinal, ...fields.map(key => item[key])]));
      if (values(old) !== values(entry.sets)) {
        if (plan.kind === "hold") entry.formConfirmation = null;
        if (plan.kind === "jumps") entry.landingConfirmation = null;
      }
    }
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      warning.textContent=error.message;
      warning.focus();
      return;
    }
    if (notes.value !== (edited.notes ?? "")) edited.notes = notes.value.trim() || null;
    edited.pain=pain.read();
    if (better) {
      if (!date.input.reportValidity() || !effort.input.reportValidity()) return;
      if (effort.read()!==(edited.effort ?? null)) edited.effort=effort.read();
      if (weight.changed()) edited.bodyweightKg=weight.value();
    }
    save(structuredClone(edited),reason.value.trim(),pain.issue.value || null,better ? date.input.value : undefined);
  }},
  h("h1", {}, t("Edit workout", "编辑训练")),
  h("p", {className: "muted"}, `${term(session.day)} · ${session.trainingDate} · ${t(`Session #${session.number}`, `第 ${session.number} 次训练`)}`),
  better && h("section",{className:"card"},h("strong",{},t("Correct this result only","仅更正本次结果")),
    date.view,effort.view,weight.view),
  exercises.map(({plan, editors}) => h("section", {className: "card"}, h("h2", {}, term(plan.name)),
    h("p", {className: "muted"}, `${t("Original target", "原始目标")} — ${targetText(plan)}`), editors.map(editor => editor.view))),
  pain.view,
  h("section", {className: "card"}, field(t("Session notes", "训练备注"), notes), field(t("Reason for edit (optional unless correcting pain)", "修改原因（更正疼痛记录时必填）"), reason)),
  warning,
  better && h("section",{className:"card"},h("h2",{},t("What changes","更正影响")),impact),
  h("div", {className: "buttons"},
    h("button", {type: "button", onClick: cancel}, t("Cancel edit", "取消编辑")),
    h("button", {type: "submit", className: "primary"}, t("Save historical edit", "保存修改"))));
}

import { conflictingObservation } from "./result-quality.js";
import {pinMarkings,isChestPress} from "./chest-press.js";
import { activeLanguage, isChinese, t } from "./i18n.js";
import { chestStackName, term } from "./terms.js";
import { variationPlan } from "./exercise-swaps.js";
import { applySessionTarget } from "./session-targets.js";

const header = "Workout log from my tracker. Please review and advise.";
const missing = "Not recorded";
const separator = " · ";
const smallNumbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const testNames = {
  "1000m": "1000 m run",
  "pull-ups": "Strict pull-ups",
  "long-jump": "Standing long jump",
  "sprint-50m": "50 m sprint"
};

function titleCase(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : missing;
}

function statusText(value, language) {
  const statuses = {
    completed: "已完成", finished: "已结束", modified: "已调整", partial: "部分完成",
    skipped: "已跳过", pending: "待处理", blocked: "未达标", qualified: "已达标",
    accepted: "已接受", declined: "已拒绝", superseded: "已被替代", paused: "已暂停",
    active: "进行中", "in-progress": "进行中", missing: "未记录", "not recorded": "未记录", "not-recorded": "未记录"
  };
  return t(titleCase(value), value ? statuses[value] ?? term(value, language) : "未记录", language);
}

function measure(value, unit, fallback, language) {
  return value == null ? fallback ?? t(missing, "未记录", language) : `${value} ${term(unit, language)}`;
}

function parts(...values) {
  return values.filter(Boolean).join(separator);
}

function list(lines) {
  return lines.map(line => `- ${line}`).join("\n");
}

function words(items, language) {
  if (items.length < 2) return items[0] ?? "";
  if (isChinese(language)) return items.join("、");
  if (items.length === 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function seconds(value, language) {
  if (value == null) return t(missing, "未记录", language);
  return value % 60 === 0 && value > 0
    ? t(`${value / 60} min`, `${value / 60} 分钟`, language)
    : t(`${value} s`, `${value} 秒`, language);
}

function durationRange({ min, max }, language) {
  if (min === max) return seconds(min, language);
  if (min % 60 === 0 && max % 60 === 0) return t(`${min / 60}–${max / 60} min`, `${min / 60}–${max / 60} 分钟`, language);
  return t(`${min}–${max} s`, `${min}–${max} 秒`, language);
}

export function countRange({ min, max }) {
  return min === max ? String(min) : `${min}–${max}`;
}

function loadText(load, fallback, language) {
  if (load?.value == null) return fallback ?? t(missing, "未记录", language);
  return [load.value, term(load.unit, language), term(load.basis, language)]
    .filter(value => value != null && value !== "").join(" ");
}

export function testText(result, selectedScoreStandard, language) {
  const name = result.name ?? result.event ?? testNames[result.kind] ?? "Test";
  const elapsed = result.elapsedS ?? result.durationS;
  const reps = result.strictReps ?? result.reps;
  const measured = result.result ?? (
    elapsed != null ? measure(elapsed, "s", undefined, language) :
    reps != null ? measure(reps, "reps", undefined, language) :
    result.distanceCm != null ? measure(result.distanceCm, "cm", undefined, language) :
    result.value != null ? measure(result.value, result.unit ?? "", undefined, language) : t(missing, "未记录", language)
  );
  const score = selectedScoreStandard && result.score != null ? t(`Score ${result.score}`, `得分 ${result.score}`, language) : null;
  const status = result.status === "skipped" ? statusText("skipped", language) : result.valid === false ? t("Invalid", "无效", language) : null;
  return parts(`${term(name, language)} — ${measured}`, result.date ?? result.trainingDate, term(result.venue, language), status, score, score && term(result.grade, language));
}

function contextLines(session, language) {
  const { actual, close } = session;
  const program = session.snapshot.program;
  const context = close?.context ?? {};
  const week = context.weekInCycle ?? close?.weeklyRun?.week ?? 1;
  const continuous = Number.isInteger(context.weekNumber) && context.weekNumber > 0;
  const named = Boolean(session.snapshot.workout);
  const previous = named ? null : context.previousClosedWeekRunDecision;
  const latestTests = context.latestTests ?? [];
  const lines = [
    !named && (program ? `${t("Program", "训练计划", language)} — ${program.name}` : continuous
      ? t("Program — Push/Pull/Legs, three sessions suggested each week. Regular sessions start with 4 × 400 m at run speed, 1% incline.",
        "训练计划 — 推／拉／腿，建议每周训练三次。平常先以计划跑速完成 4 × 400 米，坡度 1%。", language)
      : t("Program — 3 days/week (Push/Pull/Legs), each starting with 4 × 400 m at run speed, 1% incline.",
        "训练计划 — 每周三天（推／拉／腿）。每次先以计划跑速完成 4 × 400 米，坡度 1%。", language)),
    !named && parts(continuous ? t(`Training week ${context.weekNumber}`, `第 ${context.weekNumber} 个训练周`, language) :
      t(`Week ${week} of the 4-week cycle`, `四周周期的第 ${week} 周`, language),
      context.testWeek ? t("Test week", "测试周", language) : t("Regular week", "常规周", language)),
    ...(!named ? (latestTests.length
      ? latestTests.map(test => `${t("Latest test", "最近一次测试", language)} — ${testText(test, context.selectedScoreStandard, language)}`)
      : [t("Latest tests — No tests recorded yet", "最近测试 — 暂无测试记录", language)]) : []),
    `${t("Session effort", "本次训练强度", language)} — ${actual.effort == null ? t(missing, "未记录", language) : `${actual.effort}/10`}`,
    `${t("Bodyweight", "体重", language)} — ${measure(actual.bodyweightKg, "kg", undefined, language)}`
  ];
  for (const report of context.openPainReports ?? []) {
    if (report.settledDate || report.supersededAt) continue;
    lines.push(t(`Open pain report: ${report.location || "location not recorded"} since session #${report.sourceNumber} (${report.sourceDate}), not marked settled`,
      `尚未标记为缓解的疼痛：${report.location || "部位未记录"}，始于第 ${report.sourceNumber} 次训练（${report.sourceDate}）`, language));
  }
  if (previous) {
    const change = previous.status === "blocked" ? "Increase blocked" : "Increase qualified";
    const qualified = smallNumbers[previous.qualifyingSessions] ?? String(previous.qualifyingSessions);
    const finished = smallNumbers[previous.finishedSessions] ?? String(previous.finishedSessions);
    const tally = t(`${titleCase(qualified)} of ${finished} finished runs qualified.`,
      `${previous.finishedSessions} 次已完成的跑步中，${previous.qualifyingSessions} 次达到要求。`, language);
    const rawEvidence = previous.contextEvidence ?? previous.evidence;
    const evidence = t(previous.contextEvidence ?? previous.evidence?.replace("included a modified run", "had a modified run"),
      term(rawEvidence, language), language);
    const decision = t(`Week ${previous.week} run decision — ${change} on ${previous.evaluatedAt.slice(0, 10)}.`,
      `第 ${previous.week} 周跑速判定 — ${previous.status === "blocked" ? "未达到提速条件" : "达到提速条件"}（${previous.evaluatedAt.slice(0, 10)}）。`, language);
    lines.push([decision, tally, evidence].filter(Boolean).join(" "));
  }
  return list(lines.filter(Boolean));
}

function describeNumbers(numbers, language) {
  const min = numbers[0];
  const max = numbers.at(-1);
  if (numbers.length > 1 && max - min + 1 === numbers.length) return `${min}–${max}`;
  return words(numbers.map(String), language);
}

function segmentScope(segments, lowercase, language) {
  const descriptions = [];
  for (const segment of segments) {
    if (descriptions.some(item => item.kind === segment.kind)) continue;
    const ordinals = segments.filter(item => item.kind === segment.kind).map(item => item.ordinal);
    const labels = {
      "warm-up": "warm-up",
      "cool-down": "cool-down",
      interval: ordinals.length === 1 ? "interval" : "intervals",
      recovery: ordinals.length === 1 ? "recovery" : "recoveries",
      test: "1000 m test"
    };
    const name = labels[segment.kind] ?? segment.kind;
    const chinese = {"warm-up": "热身", "cool-down": "放松走", interval: "间歇跑", recovery: "恢复走", test: "1000 米测试"};
    const number = segment.ordinal == null ? null : describeNumbers(ordinals, language);
    descriptions.push({
      kind: segment.kind,
      label: t(number ? `${name} ${number}` : name,
        `${chinese[segment.kind] ?? term(segment.kind, language)}${number ? `第 ${number} 段` : ""}`, language)
    });
  }
  const result = words(descriptions.map(item => item.label), language);
  return lowercase ? result : titleCase(result);
}

function runPlanText(plan, language) {
  const segments = plan.segments ?? [];
  const intervals = segments.filter(segment => segment.kind === "interval");
  const interval = intervals[0];
  const warmup = segments.find(segment => segment.kind === "warm-up");
  const recovery = segments.find(segment => segment.kind === "recovery");
  const cooldown = segments.find(segment => segment.kind === "cool-down");
  const incline = plan.inclinePct == null ? "" : t(` at ${plan.inclinePct}% incline`, `，坡度 ${plan.inclinePct}%`, language);
  const prescription = interval
    ? t(`${intervals.length} × ${measure(interval.distanceM, "m", undefined, "en")} @ ${measure(interval.speedKmh, "km/h", "speed not set", "en")} on a treadmill${incline}.`,
      `跑步机上完成 ${intervals.length} × ${measure(interval.distanceM, "m", undefined, language)}，跑速 ${measure(interval.speedKmh, "km/h", "未设置", language)}${incline}。`, language)
    : t(`1000 m test on a treadmill${incline} or a track.`, `跑步机${incline}或田径跑道 1000 米测试。`, language);
  const support = [];
  if (warmup) {
    const speed = warmup.speedRangeKmh ? ` @ ${countRange(warmup.speedRangeKmh)} ${term("km/h", language)}` : "";
    support.push(t(`warm up ${seconds(warmup.durationS, language)}${speed}`, `热身 ${seconds(warmup.durationS, language)}${speed}`, language));
  }
  if (recovery) {
    const speed = recovery.approxSpeedKmh == null ? "" :
      t(` @ about ${recovery.approxSpeedKmh} km/h`, `，约 ${measure(recovery.approxSpeedKmh, "km/h", undefined, language)}`, language);
    support.push(t(`walk ${seconds(recovery.durationS, language)}${speed} between intervals`,
      `组间恢复走 ${seconds(recovery.durationS, language)}${speed}`, language));
  }
  if (cooldown) {
    const duration = cooldown.durationRangeS ? durationRange(cooldown.durationRangeS, language) : seconds(cooldown.durationS, language);
    support.push(t(`cool down with a ${duration} walk`, `放松走 ${duration}`, language));
  }
  const instructions = !isChinese(language) && support.length === 3
    ? `${support[0]}, ${support[1]}, and ${support[2]}`
    : words(support, language);
  const details = instructions ? t(` ${titleCase(instructions)}.`, `${instructions}。`, language) : "";
  return `${t("Planned", "计划", language)} — ${prescription}${details}`;
}

function speedText(segment, language) {
  return segment.speedKmh == null ? "" : ` @ ${measure(segment.speedKmh, "km/h", undefined, language)}`;
}

function inclineText(segment, language) {
  return segment.inclinePct == null ? null :
    t(`${segment.inclinePct}% incline`, `坡度 ${segment.inclinePct}%`, language);
}

function intervalObservations(segment, language) {
  const observations = [
    ["stopped", "stop", "stopped", "停下或暂停"],
    ["slowed", "slowdown", "slowed", "减速"],
    ["heldRails", "rail hold", "held the rails", "扶扶手"]
  ];
  const negative = observations.filter(([key]) => segment[key] === false);
  const texts = observations.filter(([key]) => segment[key] === true).map(([, , actual, chinese]) => t(actual, chinese, language));
  if (negative.length === 3) return t("no stop, slowdown or rail hold", "未停下、未减速、未扶扶手", language);
  if (negative.length) texts.push(t(`no ${words(negative.map(([, label]) => label), "en")}`,
    negative.map(([, , , chinese]) => `未${chinese}`).join("、"), language));
  return texts.length ? texts.join(t(", ", "、", language)) : null;
}

function segmentResultText(planned, actual, language) {
  const scope = segmentScope([planned], false, language);
  if (!actual) return parts(scope, t(missing, "未记录", language));
  if (actual.status === "skipped") return `${parts(scope, statusText("skipped", language))}${actual.reason ? ` — ${actual.reason}` : ""}`;
  const isInterval = planned.kind === "interval";
  const isTest = planned.kind === "test";
  const elapsed = actual.elapsedS ?? actual.durationS;
  const duration = elapsed == null ? null : seconds(elapsed, language);
  const activity = actual.activity ? t(actual.activity.toLowerCase(), actual.activity, language) :
    planned.kind === "warm-up" ? t("jog", "慢跑", language) : t("walk", "走路", language);
  const headline = isInterval ? `${measure(actual.distanceM, "m", t("Distance not recorded", "距离未记录", language), language)} @ ${measure(actual.speedKmh, "km/h", t("speed not recorded", "跑速未记录", language), language)}` :
    isTest ? parts(duration, actual.location ?? term(actual.venue, language)) :
      duration ? `${duration} ${activity}${speedText(actual, language)}` :
        measure(actual.speedKmh, "km/h", undefined, language);
  const detail = parts(
    headline || t(missing, "未记录", language),
    inclineText(actual, language) ?? (isInterval ? t("incline not recorded", "坡度未记录", language) : null),
    isInterval && duration,
    isInterval && intervalObservations(actual, language),
    isTest && actual.distanceM != null && measure(actual.distanceM, "m", undefined, language),
    actual.reason
  );
  return `${parts(scope, statusText(actual.status, language))} — ${detail}`;
}

export function runLines(plan, result = {}, language) {
  if (plan.mode === "none") return [t("No run scheduled for this workout.", "这次训练没有安排跑步。", language)];
  const blocks = [runPlanText(plan, language)];
  const segments = plan.segments ?? [];
  if (result.status === "skipped" && (!result.scope || result.scope === "whole-run")) {
    const scope = segmentScope(segments, true, language);
    return [...blocks, `${t(`Skipped whole run (${scope})`, `已跳过整次跑步（${scope}）`, language)}${result.reason ? ` — ${result.reason}` : ""}`];
  }
  if (result.status && result.status !== "not-recorded" && result.status !== "missing") blocks.push(`**${statusText(result.status, language)}**`);

  const actuals = new Map((result.segments ?? []).map(segment => [segment.plannedSegmentId, segment]));
  const replacement = result.replacement;
  const replaced = new Set((replacement?.covers ?? []).filter(id => !actuals.has(id)));
  const ids = result.asPlannedConfirmation?.confirmed ? result.asPlannedConfirmation.plannedSegmentIds ?? [] : [];
  const confirmed = new Set(ids.filter(id => !actuals.has(id) && !replaced.has(id)));
  const auxiliary = segments.filter(segment => ["warm-up", "recovery", "cool-down"].includes(segment.kind));
  const confirmAll = auxiliary.length > 0 && auxiliary.every(segment => confirmed.has(segment.id));
  if (confirmAll) {
    const caption = auxiliary.some(segment => segment.kind === "recovery")
      ? t("Warm-up, recoveries, cool-down", "热身、恢复走、放松走", language) : segmentScope(auxiliary, false, language);
    blocks.push(t(`${caption}: as planned (confirmed)`, `${caption}：已确认按计划完成`, language));
  }

  const items = [];
  let describedConfirmed = confirmAll;
  let describedReplacement = false;
  for (const segment of segments) {
    if (confirmed.has(segment.id)) {
      if (!describedConfirmed) {
        const scope = segmentScope(segments.filter(item => confirmed.has(item.id)), false, language);
        items.push(t(`${scope}: as planned (confirmed)`, `${scope}：已确认按计划完成`, language));
        describedConfirmed = true;
      }
    } else if (replaced.has(segment.id)) {
      if (!describedReplacement) {
        const scope = segmentScope(segments.filter(item => replaced.has(item.id)), false, language);
        const activity = replacement.activity == null ? t("activity", "活动", language) :
          t(replacement.activity.toLowerCase(),
            replacement.activity === "Easy treadmill run" ? "跑步机轻松跑" : replacement.activity, language);
        const detail = parts(`${seconds(replacement.durationS, language)} ${activity}${speedText(replacement, language)}`, inclineText(replacement, language));
        const change = t(`Replaced with ${detail}.`, `改为 ${detail}。`, language);
        items.push(`${parts(scope, statusText("modified", language))} — ${change}${replacement.reason ? ` ${replacement.reason}` : ""}`);
        describedReplacement = true;
      }
    } else {
      items.push(segmentResultText(segment, actuals.get(segment.id), language));
    }
  }
  if (items.length) blocks.push(list(items));
  return blocks;
}

const measuredFields = {
  distanceM: { unit: "m", label: ["Actual distance (m)", "实际距离（米）"], missing: ["distance not recorded", "距离未记录"] },
  elapsedS: { unit: "s", label: ["Actual time (s)", "实际用时（秒）"], missing: ["time not recorded", "用时未记录"] },
  speedKmh: { unit: "km/h", label: ["Actual speed (km/h)", "实际速度（公里/小时）"], missing: ["speed not recorded", "速度未记录"] },
  inclinePct: { unit: "%", label: ["Actual incline (%)", "实际坡度（%）"], missing: ["incline not recorded", "坡度未记录"] },
  distanceCm: { unit: "cm", label: ["Actual distance (cm)", "实际距离（厘米）"], missing: ["distance not recorded", "距离未记录"] },
  strictReps: { unit: "reps", label: ["Strict reps", "严格动作次数"], missing: ["reps not recorded", "次数未记录"], whole: true },
  reps: { unit: "reps", label: ["Actual reps", "实际次数"], missing: ["reps not recorded", "次数未记录"], whole: true }
};

export function isMeasuredBlock(plan) {
  return plan.kind === "cardio" || plan.kind === "fitness-test";
}

export function blockFields(plan, recorded) {
  const keys = new Set(plan.metrics ?? []);
  if (recorded) {
    for (const key of Object.keys(measuredFields)) if (recorded[key] != null) keys.add(key);
  }
  return [...keys].filter(key => Object.hasOwn(measuredFields, key)).map(key => ({ key, ...measuredFields[key] }));
}

export function completeMeasuredResult(plan, result) {
  const keys = blockFields(plan, result).map(({key}) => key);
  const main = keys.filter(key => key !== "speedKmh" && key !== "inclinePct");
  const recorded = key => Number.isFinite(result[key]);
  if (plan.kind === "fitness-test") return main.length > 0 && main.every(recorded);
  return (main.length ? main : keys).some(recorded)
    && (plan.distanceM == null || recorded("distanceM"))
    && (plan.durationS == null || recorded("elapsedS"));
}

export function blockResultDiffers(plan, actual) {
  return [
    [actual.distanceM, plan.distanceM], [actual.elapsedS, plan.durationS], [actual.inclinePct, plan.inclinePct]
  ].some(([measured, target]) => (measured != null && target != null && measured !== target));
}

export function testVenueChoices(plan, current, language = activeLanguage()) {
  const choices = {
    "run-1000m": [["track", "Track"], ["treadmill", "Treadmill"]],
    "sprint-50m": [["track", "Track"]]
  }[plan.testKind];
  if (!choices) return null;
  const options = [["", t("Not recorded", "未记录", language)],
    ...choices.map(([value, name]) => [value, term(name, language)])];
  if (current && !options.some(([value]) => value === current)) options.push([current, current]);
  return options;
}

export function effortName(plan, ordinal, language = activeLanguage(), total) {
  const [english, chinese] = plan.kind === "cardio" ? ["Interval", "段"] :
    plan.kind === "fitness-test" ? ["Attempt", "次尝试"] : ["Set", "组"];
  return total == null ? t(`${english} ${ordinal}`, `第 ${ordinal} ${chinese}`, language) :
    t(`${english} ${ordinal} of ${total}`, `第 ${ordinal} ${chinese}，共 ${total} ${chinese}`, language);
}

export function exerciseName(plan, language = activeLanguage()) {
  return plan.catalogId?.startsWith("custom-") ? plan.name : term(plan.name, language);
}

function measuredTarget(plan, rest, language) {
  const { setCount, distanceM, durationS, inclinePct } = plan;
  const count = plan.kind === "cardio"
    ? t(`${setCount} interval${setCount === 1 ? "" : "s"}`, `${setCount} 段`, language)
    : t(`${setCount} attempt${setCount === 1 ? "" : "s"}`, `${setCount} 次尝试`, language);
  return parts(count,
    distanceM != null && measure(distanceM, "m", undefined, language),
    durationS != null && t(`${measure(durationS, "s", undefined, "en")} target time`,
      `目标用时 ${measure(durationS, "s", undefined, language)}`, language),
    inclinePct != null && inclineText(plan, language),
    rest);
}

export function targetText(exercise, language = activeLanguage(), { includeRest = true, singleSet = false } = {}) {
  const { kind, reps, restS, target, setCount } = exercise;
  const load = loadText(target, t("not set", "未设置", language), language);
  const restTime = includeRest && restS && durationRange(restS, language);
  const rest = restTime ? t(`${restTime} rest`, `休息 ${restTime}`, language) : null;
  if (isMeasuredBlock(exercise)) return measuredTarget(exercise, rest, language);
  if (kind === "hold") return parts(t(`${setCount} × 1 hold at ${load}`, `${setCount} 组，每组保持 ${load}`, language), rest);
  const count = reps ? measure(countRange(reps), "reps", undefined, language) : t("max strict reps", "严格动作尽可能多次", language);
  const side = exercise.sideUnit ? t(` per ${exercise.sideUnit}`, exercise.sideUnit === "arm" ? "／每臂" : "／每腿", language) : "";
  const sets = singleSet ? `${count}${side}` : `${setCount} × ${count}${side}`;
  const loading = singleSet && target && target.value==null ? parts(sets,t("Load unset","未设置重量",language)) :
    target || exercise.variableId ? t(`${sets} at ${load}`, `${sets}，${load}`, language) : parts(sets, t("bodyweight", "自重", language));
  const loweringTarget = exercise.loweringS ?? exercise.timeRangeS;
  const time = loweringTarget == null ? null : typeof loweringTarget === "number"
    ? measure(loweringTarget, "s", undefined, language) : durationRange(loweringTarget, language);
  const lowering = time == null ? null : t(`${time} lowering`, `下放 ${time}`, language);
  return parts(loading, rest, lowering);
}

function sideResult(label, side, hasLoad, language) {
  const direction = t(label, label === "Left" ? "左侧" : "右侧", language);
  if (side?.status === "skipped") return `${direction} ${t("skipped", "已跳过", language)}${side.reason ? ` (${side.reason})` : ""}`;
  if (!side || (side.reps == null && side.load?.value == null)) return `${direction} ${t("not recorded", "未记录", language)}`;
  const reps = measure(side.reps, "reps", t("reps not recorded", "次数未记录", language), language);
  const load = hasLoad || side.load ? `${loadText(side.load, t("load not recorded", "重量未记录", language), language)} × ` : "";
  return `${direction} ${load}${reps}`;
}

export function recordedSamples(actual, plannedSetId, history) {
  return (actual.biometricSamples ?? []).filter(sample => (sample.plannedSetId ?? null) === (plannedSetId ?? null)
    && (history || (plannedSetId != null && sample.period === "effort")));
}

export function sampleText(sample, language) {
  const name = sample.kind === "heart-rate" ? t("Heart rate", "心率", language) : t("Active energy", "活动能量", language);
  const source = sample.source === "apple-health" ? t("Apple Health", "Apple 健康", language)
    : sample.source === "health-connect" ? t("Health Connect", "Health Connect", language) : sample.source;
  const period = sample.period === "rest" ? t("during rest", "休息期间", language) :
    sample.period === "effort" ? t("during effort", "训练期间", language) : null;
  return parts(`${name} ${sample.value} ${t(sample.unit, sample.unit === "bpm" ? "次/分钟" : "千卡", language)}`,
    source, sample.at, period);
}

function observedWindow(window, isRest, language) {
  if (!window) return null;
  const name = isRest ? t("Recorded rest window", "已记录休息时段", language)
    : t("Recorded effort window", "已记录训练时段", language);
  const source = window.source === "manual" ? t("manual entry", "手动录入", language) :
    window.source === "device-timer" ? t("device timer", "设备计时", language) : window.source;
  return parts(`${name} ${window.startAt} → ${window.endAt}`, source);
}

function setMetrics(result, plan, entry, language) {
  if (isMeasuredBlock(plan)) {
    const values = blockFields(plan, result).map(({ key, unit, missing }) => {
      if (result[key] == null) return t(...missing, language);
      return key === "inclinePct" ? inclineText(result, language) : measure(result[key], unit, undefined, language);
    });
    const validity = result.valid == null ? null : result.valid
      ? t("Valid attempt", "有效尝试", language) : t("Invalid attempt", "无效尝试", language);
    return parts(...values, term(result.venue, language), validity);
  }
  const reps = measure(result.reps, "reps", t("reps not recorded", "次数未记录", language), language);
  if (result.equipmentStackCount === 2) return reps;
  const formText = value => value === true ? t("clean form", "动作标准", language) : value === false ?
    t("form break", "动作变形", language) : t("form not recorded", "动作质量未记录", language);
  const loweringDetail = time => time == null ? null :
    t(`${time} s lowering`, `下放 ${time} 秒`, language);
  if (plan.kind === "hold") {
    const form = formText(result.formBreakFlag ? false : entry.formConfirmation === true ? true : null);
    return parts(measure(result.holdS, "s", t("hold not recorded", "保持时间未记录", language), language),
      loweringDetail(result.loweringS), form);
  }
  if (plan.kind === "sided") {
    const hasLoad = Boolean(plan.variableId || plan.target);
    return parts(sideResult("Left", result.sides?.left, hasLoad, language), sideResult("right", result.sides?.right, hasLoad, language));
  }
  if (plan.kind === "jumps") {
    const landingLabel = value => ({ hard: "较重", soft: "轻柔", stable: "稳定", unstable: "不稳" })[value] ?? term(value, language);
    const flags = (result.landingFlags ?? []).map(flag => t(
      `jump ${flag.jump} ${flag.kind}${flag.stability ? ` and ${flag.stability}` : ""}`,
      `第 ${flag.jump} 次落地${landingLabel(flag.kind)}${flag.stability ? `且${landingLabel(flag.stability)}` : ""}`, language));
    const confirmed = entry.landingConfirmation === true
      ? flags.length ? t("other landings soft and stable", "其余落地轻柔稳定", language)
        : t("all landings soft and stable", "落地均轻柔稳定", language)
      : entry.landingConfirmation === false ? t("landings not confirmed", "落地情况未获确认", language)
        : t("landing confirmation not recorded", "未记录落地确认", language);
    return parts(`${measure(result.heightCm, "cm", t("height not recorded", "高度未记录", language), language)} × ${reps}`, ...flags, confirmed);
  }
  if (plan.kind === "assisted" && !result.load) {
    const assistance = measure(result.assistanceKg, t("kg assistance", "公斤辅助", language), t("assistance not recorded", "辅助重量未记录", language), language);
    const count = result.qualifyingReps == null ? null : t(`${result.qualifyingReps} clean`, `${result.qualifyingReps} 次动作标准`, language);
    return parts(`${assistance} × ${reps}`, [count, loweringDetail(result.loweringS)].filter(Boolean).join(t(" with ", "，", language)));
  }
  if (plan.kind === "negatives") {
    const negatives = (result.negatives ?? []).map((rep, index) => {
      const time = measure(rep.loweringS, "s", t("lowering not recorded", "未记录下放时间", language), language);
      return t(`rep ${index + 1} ${time} (${formText(rep.formClean)})`,
        `第 ${index + 1} 次 ${time}（${formText(rep.formClean)}）`, language);
    });
    return parts(reps, ...negatives);
  }
  if (result.load || plan.variableId || plan.target) {
    return `${loadText(result.load, t("load not recorded", "重量未记录", language), language)} × ${reps}`;
  }
  return parts(reps, t("bodyweight", "自重", language));
}

function recordedSetup(result, language) {
  const setup = result.equipmentSelection;
  if (!setup || !result.equipmentModel) return "";
  const label = (en,zh) => t(en,zh,language);
  const weight = value => measure(value,setup.unit,undefined,language);
  const detail = [];
  if (result.equipmentStackCount === 2) {
    for (const [index,stack] of [setup,setup.secondStack].entries()) {
      const actual = stack?.value == null ? label("Not recorded","未记录") : weight(stack.value);
      detail.push(label(`Stack ${index+1}: ${actual}`,`配重塔 ${index+1}：${actual}`));
    }
  } else if (setup.row != null) detail.push(label(`position ${setup.row + 1}`,`第 ${setup.row + 1} 档`));
  if (setup.addOnIndex > 0) detail.push(label(`trim position ${setup.addOnIndex}`,`微调档位 ${setup.addOnIndex}`));
  if (setup.value!=null && setup.unit==="lb" && result.assistanceKg!=null)
    detail.push(label("assistance setting","辅助重量刻度")+" "+weight(setup.value)+" · "+label("converted at 0.45359237 kg/lb","按 0.45359237 公斤/磅换算"));
  if (setup.bar != null) detail.push(label(`bar ${weight(setup.bar)}`,`杠铃杆 ${weight(setup.bar)}`));
  if (setup.plates) detail.push(setup.plates.length ? setup.plates.map(p => `${p.count} × ${weight(p.value)}`).join(" + ")
    : label("no added plates","未加杠铃片"));
  if (setup.plates?.length) detail.push(label("plate counts total, sides unknown","杠铃片总数，左右分布未知"));
  if (setup.value != null && !result.load && result.equipmentStackCount !== 2 && !(result.assistanceKg!=null && setup.unit==="lb")) detail.push(label(`setting ${weight(setup.value)}`,`设定重量 ${weight(setup.value)}`));
  if (setup.level != null) detail.push(label(`level ${setup.level}`,`阻力等级 ${setup.level}`));
  if (setup.heightCm != null && result.heightCm == null) detail.push(label(`height ${setup.heightCm} cm`,`高度 ${setup.heightCm} 厘米`));
  if (setup.speedKmh != null && result.speedKmh == null) detail.push(measure(setup.speedKmh,"km/h",undefined,language));
  if (setup.inclinePct != null && result.inclinePct == null) detail.push(label(`incline ${setup.inclinePct}%`,`坡度 ${setup.inclinePct}%`));
  return parts(result.equipmentModel,...detail);
}

export function setLine(ordinal, result, plan, entry, history, language = activeLanguage(), samples = []) {
  const isMissing = !result?.status || ["not-recorded", "missing"].includes(result.status);
  const title = parts(effortName(plan, ordinal, language),
    isMissing ? t(missing, "未记录", language) : statusText(result.status, language));
  const observed = parts(observedWindow(result?.timing, false, language),
    history && observedWindow(result?.restWindow, true, language), ...samples.map(sample => sampleText(sample, language)));
  if (isMissing || result.status === "skipped") {
    const summary = parts(result?.reason, observed);
    return summary ? `${title} — ${summary}` : title;
  }
  const actualExercise = result.exercise && result.exercise !== plan.name ? `${term(plan.name, language)} → ${term(result.exercise, language)}` : null;
  const method = history && result.method === "done-as-planned" ? t("Done as planned", "按计划完成", language) : null;
  const rest = history && result.restS != null ? t(`Actual rest ${seconds(result.restS, language)}`,
    `实际休息 ${seconds(result.restS, language)}`, language) : null;
  const pin=pinMarkings(result.chestPin);
  const proof=pin ? [t("Position ","插销位置 ",language)+(result.chestPin.row+1),
    pin.lb+" "+term("lb",language)+" / "+pin.kg+" "+term("kg",language)].join(" · ") :
    isChestPress(variationPlan(plan,result.actualCatalogId)) && result.load && !result.equipmentSelection && (!result.exercise || result.exercise===plan.name) ?
      t("Exact value, setup unconfirmed","手动数值，器械设置未确认",language) : "";
  const addOn = result.chestPin?.addOn ? t("Fine weight engaged", "已加微调配重", language) : null;
  const stopped = result.stoppedEarly ? t("Stopped early", "提前结束", language) : null;
  return `${title} — ${parts(conflictingObservation(result) && t("Conflicting observations · review original backup","记录存在冲突，请核对原始备份",language),actualExercise, setMetrics(result, variationPlan(plan,result.actualCatalogId), entry, language), recordedSetup(result,language), proof, addOn, stopped, result.reason, method, rest, observed)}`;
}

export function sessionTargetText(session, plan, slot, history, language = activeLanguage()) {
  if (!slot) return "";
  const choice = session.ui?.setVariations?.[slot.id] ?? session.setVariations?.[slot.id];
  if (!session.setTargets?.[slot.id] && !choice) return "";
  const adjusted = applySessionTarget(variationPlan(plan,choice),session.setTargets?.[slot.id]);
  return t("Session target", "本次目标", language) + " — " + exerciseName(adjusted,language) + " · " +
    targetText({...adjusted,setCount:1},language,{includeRest:history});
}

export function chestStackLine(entry, language = activeLanguage()) {
  const first=entry?.sets?.find(set=>set.chestPin);
  const id=first?.chestPin.profileId ?? (entry?.sets?.length ? null : entry?.chestStack?.id);
  const name = chestStackName(id, language);
  return name ? t("Stack layout", "配重配置", language)+" — "+name+(first && entry.sets.some(set=>!set.chestPin) ?
    t(" (pinned sets only)","（仅限插销记录）",language):"") : "";
}

export function exerciseBlocks(session, history, heading, language, selection = session.snapshot.exercises) {
  const builtInPull = session.day === "Pull" && !session.snapshot.program;
  const blocks = builtInPull ? [`${t("Pull-up phase", "引体向上阶段", language)} — ${session.snapshot.pullUpPhase ?? 1}`] : [];
  for (const plan of selection) {
    const entry = session.actual.exercises.find(item => item.exerciseId === plan.id) ?? {};
    blocks.push(`${heading} ${exerciseName(plan, language)}`,
      `${t("Planned", "计划", language)} — ${targetText(plan, language, { includeRest: history })}`);
    const stack = chestStackLine(entry, language);
    if (stack) blocks.push(stack);
    if (history && plan.reps && plan.reps.min !== plan.reps.max) {
      const side = plan.sideUnit ? t(` per ${plan.sideUnit}`, plan.sideUnit === "arm" ? "／每臂" : "／每腿", language) : "";
      blocks.push(`${t("One-tap rep aim", "一键记录的目标次数", language)} — ${plan.reps.aim}${side}`);
    }
    const confirmText = value => value === true ? t("Confirmed, except flagged", "已确认，标记项除外", language)
      : value === false ? t("No", "否", language) : t(missing, "未记录", language);
    if (plan.kind === "hold") blocks.push(`${t("Form confirmation", "动作确认", language)} — ${confirmText(entry.formConfirmation)}`);
    if (plan.kind === "jumps") blocks.push(`${t("Landing confirmation", "落地确认", language)} — ${confirmText(entry.landingConfirmation)}`);
    const ordinals = new Set([
      ...Array.from({ length: plan.setCount }, (_, index) => index + 1),
      ...(entry.sets ?? []).map(set => set.ordinal)
    ]);
    const sets = new Map((entry.sets ?? []).map(set => [set.ordinal, set]));
    blocks.push(list([...ordinals].sort((a, b) => a - b).map(ordinal => {
      const observed = sets.get(ordinal);
      return parts(setLine(ordinal, observed, plan, entry, history, language,
        observed?.plannedSetId ? recordedSamples(session.actual, observed.plannedSetId, history) : []),
        sessionTargetText(session,plan,plan.sets?.find(slot => slot.ordinal === ordinal),history,language));
    })));
  }
  return blocks;
}

export function painText(pain, language) {
  if (pain?.reported === false) return t("No", "无", language);
  if (pain?.reported !== true) return t(missing, "未记录", language);
  return parts(t("Yes", "有", language), pain.location, t(pain.onset?.toLowerCase(), pain.onset, language));
}

export function changeText(recommendation, language) {
  const { from, to, unit, delta } = recommendation;
  const value = amount => amount == null ? t("Not set", "未设置", language) :
    unit ? measure(amount, unit, undefined, language) : String(amount);
  const change = delta == null ? "" : ` (${delta < 0 ? "−" : "+"}${value(Math.abs(delta))})`;
  return `${value(from)} → ${value(to)}${change}`;
}

function nextWorkoutText(text, language, includeRest) {
  const localized = term(text, language);
  if (includeRest) return localized;
  // The program generates schedule strings with optional timer hints. Strip those
  // from that field only to keep user-written notes and workout reasons intact.
  return localized.replace(/\s+\(\d+(?:[–-]\d+)?\s+(?:s|min|seconds?|minutes?)\s+rest\)/gi, "")
    .replace(/，(?:组间)?休息\s*\d+(?:[–-]\d+)?\s*(?:秒|分钟)/g, "");
}

function dayName(session, language) {
  return session.snapshot.workout?.name ?? (session.snapshot.program ? session.day : term(session.day, language));
}

function variableBlocks(session, language, history) {
  const close = session.close ?? {};
  const ids = close.displayedVariableIds ?? ["run-speed", ...session.snapshot.exercises.map(exercise => exercise.variableId)];
  const variables = close.variables ?? session.snapshot.variables ?? [];
  const name = rec => term(rec.name ?? variables.find(variable => variable.id === rec.variableId)?.name
    ?? (rec.variableId === "pull-up-phase" ? "Pull-up phase" : rec.variableId), language);
  const blocks = [
    t("Values at session close before accepting recommendations.", "训练结束时、应用建议之前的设定。", language),
    list(variables.filter(variable => ids.includes(variable.id)).map(variable =>
      `${term(variable.name, language)} — ${loadText(variable, t("Not set", "未设置", language), language)}`))
  ];
  const recommendations = close.recommendations ?? [];
  if (recommendations.length) {
    blocks.push(t("Recommendations awaiting approval.", "待确认建议。", language), list(recommendations.map(rec =>
      `${name(rec)} — ${changeText(rec, language)}${t(".", "。", language)}${rec.evidence ? ` ${term(rec.evidence, language)}` : ""}`)));
    for (const rec of recommendations) {
      if (rec.nextWorkout) {
        const next = nextWorkoutText(rec.nextWorkout, language, history);
        blocks.push(t(`Next ${session.day} if accepted: ${next}`, `接受后，下次${dayName(session, language)}训练：${next}`, language));
      }
    }
  } else {
    blocks.push(t("No immediate progression change suggested.", "暂无建议立即调整的目标。", language));
  }
  if (close.blockedRules?.length) blocks.push(t("**Blocked changes**", "**未达到调整条件**", language),
    list(close.blockedRules.map(rule => term(rule.text, language))));
  if (close.earlierSuggestions?.length) {
    blocks.push(t("**Pending suggestions and earlier decisions**", "**待确认建议与以往决定**", language), list(close.earlierSuggestions.map(rec =>
      parts(`${name(rec)} — ${changeText(rec, language)}`,
        t(`Session #${rec.sourceNumber}, ${rec.sourceDate}`, `第 ${rec.sourceNumber} 次训练，${rec.sourceDate}`, language),
        statusText(rec.status, language)))));
  }
  const weekly = close.weeklyRun;
  if (weekly) {
    const status = weekly.statusAtClose === "pending" ? t("Pending at session close.", "训练结束时待评估。", language) :
      t(`${titleCase(weekly.statusAtClose)} at session close.`, `训练结束时：${statusText(weekly.statusAtClose, language)}。`, language);
    const check = t(`Week ${weekly.week} run speed check`, `第 ${weekly.week} 周跑速评估`, language);
    blocks.push(`${check} — ${status}${weekly.knownBlocker ? ` ${term(weekly.knownBlocker, language)}` : ""}`);
    const decision = weekly.decision;
    if (decision) {
      const evidence = decision.evidence ? ` ${term(decision.evidence, language)}` : "";
      const date = decision.evaluatedAt.slice(0, 10);
      blocks.push(t(`${date} update — Week ${weekly.week} increase ${decision.status}. ${decision.qualifyingSessions} of ${decision.finishedSessions} finished runs qualified.${evidence}`,
        `${date} 更新 — 第 ${weekly.week} 周跑速提升：${statusText(decision.status, language)}。${decision.finishedSessions} 次已完成的跑步中，${decision.qualifyingSessions} 次达到要求。${evidence}`, language));
    }
  }
  return blocks.filter(Boolean);
}

function previousBlocks(session, language) {
  const previous = session.close?.previousSession;
  const named = Boolean(session.snapshot.workout);
  if (!previous && named) return [t("No previous session of this workout", "暂无同一训练的历史记录", language)];
  if (!previous) return [t(`No previous ${session.day} session`, `暂无上一次${dayName(session, language)}训练记录`, language)];
  const completed = (previous.intervals ?? []).filter(segment => segment.status === "completed");
  const first = completed[0];
  const identical = previous.runStatus === "completed" && first && completed.length === previous.intervals.length &&
    first.distanceM != null && first.speedKmh != null && first.inclinePct != null &&
    completed.every(segment => segment.distanceM === first.distanceM &&
    segment.speedKmh === first.speedKmh && segment.inclinePct === first.inclinePct &&
    segment.stopped === false && segment.slowed === false && segment.heldRails === false);
  const run = identical
    ? t(`Run ${previous.runStatus} with ${completed.length} qualifying ${measure(first.distanceM, "m", undefined, "en")} intervals${speedText(first, "en")}${first.inclinePct == null ? "" : ` at ${inclineText(first, "en")}`}.`,
      `已完成跑步，${completed.length} 段 ${measure(first.distanceM, "m", undefined, language)}间歇跑达标${speedText(first, language)}，${inclineText(first, language)}。`, language)
    : t(`Run ${previous.runStatus ?? "not recorded"}.`, `跑步${statusText(previous.runStatus, language)}。`, language);
  const sessionId = t(`Session #${previous.number}`, `第 ${previous.number} 次训练`, language);
  const revision = t(`Revision ${previous.revision}`, `修订版 ${previous.revision}`, language);
  const identity = parts(sessionId, previous.trainingDate, revision);
  const lead = t(`${identity}. ${named ? "" : run + " "}Pain — ${painText(previous.pain, language)}.`,
    `${identity}。${named ? "" : run + " "}疼痛 — ${painText(previous.pain, language)}。`, language);
  const exercises = (previous.exercises ?? []).map(exercise => {
    const target = exercise.target ?? (exercise.sets.some(set => set.load) ? {} : null);
    const sets = exercise.sets.map(set => {
      const caption = isMeasuredBlock(exercise) ? effortName(exercise, set.ordinal, language)
        : t(`set ${set.ordinal}`, `第 ${set.ordinal} 组`, language);
      if (set.status === "skipped") return `${caption} ${t("skipped", "已跳过", language)}`;
      if (set.status === "not-recorded") return `${caption} ${t("not recorded", "未记录", language)}`;
      const plan = {
        name: exercise.name,
        kind: exercise.kind ?? (set.holdS != null ? "hold" : set.sides ? "sided" : set.heightCm != null ? "jumps" : set.assistanceKg != null ? "assisted" : null),
        metrics: exercise.metrics,
        target,
        variableId: exercise.variableId ?? (set.sides?.left?.load || set.sides?.right?.load ? "sided-load" : null)
      };
      const performed = set.actualCatalogId ? variationPlan(exercise,set.actualCatalogId) : plan;
      const swap = exercise.catalogId && set.actualCatalogId && set.exercise && set.exercise !== exercise.name ? term(set.exercise,language) + " · " : "";
      return `${caption} ${swap}${setMetrics(set, performed, exercise, language)}`;
    });
    return `${exerciseName(exercise, language)} — ${parts(...sets)}`;
  });
  const intervalRows = !named && !identical && previous.intervals?.length
    ? list(previous.intervals.map((segment, index) => segmentResultText({
      kind: "interval", ordinal: Number(segment.plannedSegmentId?.split("-").at(-1)) || index + 1
    }, segment, language))) : null;
  return [lead, intervalRows, exercises.length ? list(exercises) : null].filter(Boolean);
}

export function historyHeadings(language = activeLanguage()) {
  return { context: t("### Context", "### 训练背景", language),
    exercises: t("### Exercises", "### 训练动作", language), actions: t("**Actions**", "**操作**", language) };
}

function formatSession(session, history, language, {actions=true, comparison=true} = {}) {
  const { trainingDate, number, planVersion, actual } = session;
  const depth = history ? "###" : "##";
  const day = dayName(session, language);
  const workout = session.snapshot.workout;
  const planLabel = `${t("Plan version", "计划版本", language)} — ${workout?.version ?? session.snapshot.program?.version ?? planVersion}`;
  const revision = t(`Revision ${session.revision}`, `修订版 ${session.revision}`, language);
  const identity = history
    ? [`# ${t("History", "训练历史", language)}\n## ${parts(day, trainingDate, t(`Session #${number}`, `第 ${number} 次训练`, language))}`,
      list([planLabel, parts(`${t("Status", "状态", language)} — ${statusText(session.status, language)}`, revision)])]
    : [t(header, "这是我的训练记录，请帮我回顾并给出建议。", language),
      list([`${t("Date", "日期", language)} — ${trainingDate}`,
        `${workout ? t("Workout", "训练", language) : t("Day", "训练日", language)} — ${day}`,
        t(`Session — #${number}`, `训练场次 — 第 ${number} 次`, language), planLabel])];
  const edits = session.editHistory ?? [];
  if (edits.length) {
    const latest = edits.at(-1);
    identity.push(parts(t("Edited after finishing", "训练结束后已修改", language), revision, latest.editedAt));
    for (const edit of edits) for (const change of edit.changes ?? []) if (change.path==="trainingDate")
      identity.push(parts(t("Training date corrected","更正训练日期",language),"r"+edit.revision,change.before+" → "+change.after));
  }
  const tests = (actual.tests ?? []).map(test => `${t("Test", "测试", language)} — ${testText(test, session.close?.context?.selectedScoreStandard, language)}`);
  const samples = recordedSamples(actual, null, history);
  const section = (english, chinese) => `${depth} ${t(english, chinese, language)}`;
  const markers = historyHeadings(language);
  const blocks = [
    ...identity,
    history ? markers.context : section("Context", "训练背景"), contextLines(session, language),
    ...(!workout ? [section("Run", "跑步"), ...runLines(session.snapshot.run, actual.run, language)] : []),
    history ? markers.exercises : workout ? section("Workout blocks", "训练项目") : section("Exercises", "训练动作"),
    ...exerciseBlocks(session, history, `${depth}#`, language),
    workout && !tests.length ? section("Pain and notes", "疼痛和备注") : section("Tests, pain and notes", "测试、疼痛和备注"),
    list([...(tests.length || workout ? tests : [t("Tests — None recorded", "测试 — 未记录", language)]),
      `${t("New pain this session", "本次新出现的疼痛", language)} — ${painText(actual.pain, language)}`,
      `${t("Notes", "备注", language)} — ${actual.notes || t("None recorded", "未记录", language)}`]),
    ...(samples.length ? [section("Workout measurements", "本次训练的测量数据"),
      list(samples.map(sample => sampleText(sample, language)))] : []),
    ...(!workout ? [section("Variables and recommendations", "训练设定和建议"), ...variableBlocks(session, language, history)] : []),
    ...(comparison ? [workout ? section("Previous session of the same workout", "上一次同一训练") :
      section("Previous session of the same day type", "上一次同类训练"), ...previousBlocks(session, language)] : [])
  ];
  if (history && actions) blocks.push(`${markers.actions}${t(" · Edit session · Copy for Claude · Share", " · 编辑训练 · 复制给 Claude · 分享", language)}`);
  return `${blocks.join("\n\n")}\n`;
}

export function formatClaude(session, language = activeLanguage(), options) {
  return formatSession(session, false, language,options);
}

export function formatClaudeExercise(session, exerciseId, language = activeLanguage()) {
  const plan = session.snapshot.exercises.find(exercise => exercise.id === exerciseId);
  if (!plan) throw new RangeError(t("Choose an exercise from this workout.", "请选择本次训练中的一个项目。", language));
  const label = session.snapshot.workout ? t("Workout", "训练", language) : t("Day", "训练日", language);
  const identity = list([
    `${t("Date", "日期", language)} — ${session.trainingDate}`,
    `${label} — ${dayName(session, language)}`,
    t(`Session — #${session.number}`, `训练场次 — 第 ${session.number} 次`, language),
    `${t("Plan version", "计划版本", language)} — ${session.snapshot.workout?.version ??
      session.snapshot.program?.version ?? session.planVersion}`,
  ]);
  return [
    t(header, "这是我的训练记录，请帮我回顾并给出建议。", language),
    identity,
    ...exerciseBlocks(session, false, "##", language, [plan]),
  ].join("\n\n") + "\n";
}

export function formatHistory(session, language = activeLanguage(), options) {
  return formatSession(session, true, language,options);
}

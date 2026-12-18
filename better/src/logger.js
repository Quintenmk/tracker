import { renderSetEntry } from "./set-entry-ui.js";
import { setEvidence, ordinaryLift, manualEntry, addressFor } from "./set-entry.js";
import { h } from "./dom.js";
import { isChestPress, unfinishedChestSet } from "./chest-press.js";
import { requireClear, pendingSets, PendingSetError } from "./pending-sets.js";
import { renderChestStation } from "./chest-station.js";
import { liveExerciseId, liveKind, liveNumber, liveResultDiffers, priorEquipmentChoice, reconcileEditedEquipment } from "./live-effort.js";
import { equipmentSceneSetup } from "./equipment-selection.js";
import { canSwapRemaining, effectiveExercise, setSessionTarget, swapRemaining, canUndoSwap, previewSwap, undoSwap } from "./exercise-swaps.js";
import { rankedAlternatives } from "./muscle-profiles.js";
import { floorAlternatives, floorSwapDescription } from "./similar-workouts.js";
import { renderLiveStation } from "./live-station.js";
import { GYM_ROOMS, stationForExercise } from "./gym-layout.js";
import {
  blockFields, blockResultDiffers, completeMeasuredResult, effortName, exerciseName, isMeasuredBlock, setLine, targetText, testVenueChoices
} from "./format.js";
import { exerciseInstruction } from "./model.js";
import { workoutLoadOptions } from "./workouts.js";
import { isBetterEdition, t } from "./i18n.js";
import { term } from "./terms.js";
import { translatedCue, translatedInstruction } from "./exercise-zh.js";
import {
  adjustTimer, clearSetRest, clockText, intervalCountdownSeconds, primeTimerAudio, remainingSeconds,
  skipTimer, startSetRest, startTimer, watchTimer
} from "./timer.js";

const sides = ["left", "right"];
const button = (label, action, attrs = {}) =>
  h("button", {
    type: "button",
    onClick(event) {
      primeTimerAudio();
      action(event);
    },
    ...attrs
  }, label);

function timerLogger(session, actions) {
  const mount = h("div", { className: "logger-timer" });
  let visibleTimer;
  const update = (change, options = {}) => {
    let timer;
    return actions.update(draft => {
      change(draft);
      timer = draft.timer;
    }, {
      ...options,
      after() {
        options.after?.();
        if (mount.isConnected && options.refresh === false && timerChanged(timer, visibleTimer)) renderTimer(timer);
      }
    });
  };
  function renderTimer(timer) {
    visibleTimer = timer;
    if (!timer) {
      mount.replaceChildren();
      watchTimer(null, () => {});
      return;
    }
    const titles = {
      rest: ["Rest timer", "组间休息计时"], interval: ["Interval timer", "间歇跑计时"],
      "warm-up": ["Warm-up timer", "热身计时"], recovery: ["Recovery walk timer", "恢复步行计时"],
      "cool-down": ["Cool-down timer", "放松计时"]
    };
    const time = h("span", { className: "target-number", role: "timer", "aria-live": "off" });
    const status = h("span", { className: "muted", role: "status" });
    const change = seconds => update(draft => { draft.timer = adjustTimer(draft.timer, seconds); });
    const controls = h("div", { className: "button-row" },
      button(t("−15 s", "−15 秒"), () => change(-15), { "aria-label": t("Subtract 15 seconds", "减少 15 秒") }),
      button(t("+15 s", "+15 秒"), () => change(15), { "aria-label": t("Add 15 seconds", "增加 15 秒") }),
      button(t("Skip timer", "跳过计时"), () => update(draft => { draft.timer = skipTimer(draft.timer); })));
    const close = button(t("Dismiss timer", "关闭计时器"), () => update(draft => { delete draft.timer; }));
    mount.replaceChildren(h("aside", { className: "card timer-card" },
      h("div", { className: "timer-title" },
        h("h3", {}, t(...titles[timer.kind])), status),
      time,
      h("p", { className: "muted" }, t("Planned countdown ", "计划倒计时 ") + clockText(timer.plannedSeconds)),
      controls, close));
    let restCue;
    watchTimer(timer, seconds => {
      const currentSet = session.snapshot.exercises.find(item => item.id === session.cursor?.exerciseId)?.sets[session.cursor?.setIndex];
      const cue = timer.kind === "rest" && timer.key === currentSet?.id && seconds <= 10;
      if (cue !== restCue) actions.previewRest?.(cue);
      restCue = cue;
      const state = timer.skippedAt != null ? t("Skipped", "已跳过") : seconds > 0 ? "" : t("Ready", "计时结束");
      if (status.textContent !== state) status.textContent = state;
      const reading = clockText(seconds);
      if (time.textContent !== reading) time.textContent = reading;
      controls.hidden = !seconds;
      close.hidden = seconds > 0;
    });
  }
  renderTimer(session.timer);
  return { mount, actions: { ...actions, update } };
}

function timerChanged(next, current) {
  return next?.key !== current?.key || next?.startedAt !== current?.startedAt ||
    next?.endsAt !== current?.endsAt || next?.skippedAt !== current?.skippedAt;
}

function measured(raw, integer = false) {
  const normal = String(raw ?? "").trim().normalize("NFKC").replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normal)) return null;
  const number = Number(normal);
  return Number.isFinite(number) && (!integer || Number.isInteger(number)) ? number : null;
}

function input(session, actions, key, label, initial, set, { numeric, integer, max, min } = {}) {
  return h("label", { className: "field" }, label,
    h("input", {
      type: "text",
      inputMode: numeric ? (integer ? "numeric" : "decimal") : "text",
      autoComplete: "off",
      value: session.inputs?.[key] ?? initial ?? "",
      onInput(event) {
        const raw = event.currentTarget.value;
        const value = numeric ? measured(raw, integer) : raw;
        const contradictsEvidence = min != null && (value == null || value < min);
        event.currentTarget.setAttribute("aria-invalid", String(contradictsEvidence ||
          !!(numeric && raw.trim() && (value === null || (max != null && value > max)))));
        actions.update(draft => {
          (draft.inputs ??= {})[key] = raw;
          if (!contradictsEvidence) set(draft, max != null && value > max ? null : value);
        }, { refresh: false });
      }
    }));
}

function numberField(session, actions, key, label, initial, set, options = {}) {
  return input(session, actions, key, label, initial, set, { numeric: true, ...options });
}

function truthField(label, value, change) {
  const items = [["", t("Not recorded", "未记录")], ["yes", t("Yes", "是")], ["no", t("No", "否")]];
  const selected = value == null ? "" : value ? "yes" : "no";
  return h("label", { className: "field" }, label,
    h("select", {
      onChange(event) {
        const answer = event.currentTarget.value;
        change(answer === "" ? null : answer === "yes");
      }
    }, items.map(([id, name]) => h("option", { value: id, selected: id === selected }, name))));
}

function put(items, field, entry) {
  const index = items.findIndex(item => item[field] === entry[field]);
  if (index < 0) items.push(entry);
  else items[index] = entry;
}

function clearInputs(session, key) {
  if (!session.inputs) return;
  for (const name of Object.keys(session.inputs)) {
    if (name.startsWith(key + "/")) delete session.inputs[name];
  }
}

function segmentName(plan) {
  switch (plan.kind) {
    case "warm-up": return t("Warm-up", "热身");
    case "recovery": return t("Recovery " + plan.ordinal, "第 " + plan.ordinal + " 次恢复步行");
    case "cool-down": return t("Cool-down", "放松");
    case "interval": return t("Interval " + plan.ordinal, "第 " + plan.ordinal + " 组间歇跑");
    default: return plan.name ? term(plan.name) : t("1000 m test", "1000 米测试");
  }
}

const asPlannedIds = run => run.asPlannedConfirmation?.plannedSegmentIds ?? [];
const segmentResult = (run, id) => run.segments.find(actual => actual.plannedSegmentId === id);
const isAuxiliary = plan => ["warm-up", "recovery", "cool-down"].includes(plan.kind);
const statusNames = {
  completed: ["Completed", "已完成"], modified: ["Modified", "已调整"],
  skipped: ["Skipped", "已跳过"], partial: ["Partial", "部分完成"], missing: ["Not recorded", "未记录"]
};
const statusName = status => t(...(statusNames[status] ?? statusNames.missing));

function runStatus(session) {
  const run = session.actual.run;
  if (run.scope === "whole-run") {
    run.status = "skipped";
    return;
  }
  if (run.replacement || run.segments.some(segment => segment.status === "modified")) {
    run.status = "modified";
    return;
  }
  const confirmed = asPlannedIds(run);
  if (!run.segments.length && !confirmed.length) {
    run.status = "missing";
  } else {
    const complete = session.snapshot.run.segments.every(plan =>
      confirmed.includes(plan.id) || segmentResult(run, plan.id)?.status === "completed");
    run.status = complete ? "completed" : "partial";
  }
}

function saveSegment(session, plan, entry) {
  const run = session.actual.run;
  put(run.segments, "plannedSegmentId", { plannedSegmentId: plan.id, ...entry });
  if (run.asPlannedConfirmation) {
    run.asPlannedConfirmation.plannedSegmentIds = asPlannedIds(run).filter(id => id !== plan.id);
  }
  if (run.replacement?.covers.includes(plan.id)) {
    run.replacement.covers = run.replacement.covers.filter(id => id !== plan.id);
    if (!run.replacement.covers.length) delete run.replacement;
  }
  if (entry.status === "skipped" && session.timer?.key === plan.id) delete session.timer;
  runStatus(session);
}

function defaultSegment(plan) {
  return {
    status: "completed", distanceM: plan.distanceM, speedKmh: plan.speedKmh,
    inclinePct: plan.inclinePct, stopped: false, slowed: false, heldRails: false
  };
}

function startRunTimer(session, plan) {
  const duration = plan.kind === "interval"
    ? intervalCountdownSeconds(plan.distanceM, plan.speedKmh)
    : plan.durationS ?? plan.durationRangeS?.min;
  const timer = startTimer(plan.kind, plan.id, duration);
  if (timer) session.timer = timer;
}

function logInterval(session, plan) {
  const run = session.actual.run;
  if (!isUnrecorded(run, plan)) return;
  const key = "run/" + plan.id;
  const reason = session.inputs?.[key + "/reason"]?.trim();
  clearInputs(session, key);
  saveSegment(session, plan, { ...defaultSegment(plan), ...(reason ? { reason } : {}) });
  if (["warm-up", "recovery", "interval"].includes(session.timer?.kind)) delete session.timer;
  const next = session.snapshot.run.segments.find(segment => segment.kind === "recovery" && segment.ordinal === plan.ordinal);
  // An early completed-block confirmation does not suppress recovery guidance.
  if (next && !segmentResult(run, next.id) && !run.replacement?.covers.includes(next.id)) startRunTimer(session, next);
}

function confirmAuxiliary(session) {
  const run = session.actual.run;
  const plannedSegmentIds = session.snapshot.run.segments
    .filter(plan => isAuxiliary(plan) && !segmentResult(run, plan.id) && !run.replacement?.covers.includes(plan.id))
    .map(plan => plan.id);
  run.asPlannedConfirmation = { confirmed: true, plannedSegmentIds };
  runStatus(session);
}

function runTarget(plan) {
  switch (plan.kind) {
    case "warm-up": return t("5 min easy jog at 8–9 km/h", "以 8–9 公里/小时轻松慢跑 5 分钟");
    case "recovery": return t("2 min walk at about 5 km/h", "以约 5 公里/小时步行 2 分钟");
    case "cool-down": return t("3–5 min walk", "步行放松 3–5 分钟");
    case "interval": {
      const speed = plan.speedKmh == null ? t("Speed not set", "速度未设置") : plan.speedKmh + " " + term("km/h");
      return plan.distanceM + " " + term("m") + " · " + speed + " · " +
        t(plan.inclinePct + "% incline", "坡度 " + plan.inclinePct + "%");
    }
    default: return t("1000 m time trial", "1000 米计时测试");
  }
}

const intervalEvents = [
  ["stopped", "Stopped or paused", "停下或暂停"],
  ["slowed", "Slowed down", "降低了速度"],
  ["heldRails", "Held the rails", "扶了扶手"]
];

function intervalChoices(actual, save) {
  const choices = [
    ["", t("Not recorded", "未记录")],
    ["planned", t("Tried the planned pace", "尝试按计划速度跑")],
    ["different", t("Chose a different pace", "选择了不同的速度")]
  ];
  const intent = actual.attemptedAsPrescribed == null ? "" : actual.attemptedAsPrescribed ? "planned" : "different";
  const values = Object.fromEntries(intervalEvents.map(([key]) => [key, actual[key] ?? null]));
  function choose(key, value) {
    values[key] = value;
    paint();
    save({ [key]: value });
  }
  const items = intervalEvents.map(([key, english, chinese]) => {
    const label = t(english, chinese);
    const statusId = "interval-status-" + key;
    const state = h("small", { id: statusId, className: "muted" });
    const control = h("input", {
      type: "checkbox", "aria-describedby": statusId,
      onChange(event) {
        choose(key, event.currentTarget.checked ? true : null);
      }
    });
    return { key, control, state, row: h("div", { className: "interval-event" },
      h("label", {}, control, " " + label), " ", state) };
  });
  function paint() {
    for (const { key, control, state } of items) {
      const value = values[key];
      control.checked = value === true;
      state.textContent = value == null ? t("Not recorded", "未记录") :
        value ? t("Recorded", "已记录") : t("Did not happen", "未发生");
    }
  }
  paint();
  return [
    h("label", { className: "field" }, t("How did you start?", "你是按什么速度开始的？"),
      h("select", {
        onChange(event) {
          const value = event.currentTarget.value;
          save({ attemptedAsPrescribed: value === "" ? null : value === "planned" });
        }
      }, choices.map(([value, name]) => h("option", { value, selected: value === intent }, name)))),
    h("fieldset", { className: "interval-events" },
      h("legend", {}, t("What happened?", "实际发生了什么？")),
      h("p", { className: "muted" }, t("Choose all that apply. Leave anything you did not observe unrecorded.",
        "可多选。不确定的情况请留空。")),
      items.map(item => item.row),
      button(t("None of these happened", "以上情况均未发生"), () => {
        for (const [key] of intervalEvents) values[key] = false;
        paint();
        save({ ...values });
      }),
      h("details", {},
        h("summary", {}, t("Record an individual answer", "逐项填写")),
        intervalEvents.map(([key, english, chinese]) => h("div", { className: "button-row" },
          h("span", {}, t(english, chinese)),
          button(t("No", "未发生"), () => choose(key, false), { "aria-label": t(english + ": no", chinese + "：未发生") }),
          button(t("Unknown", "不确定"), () => choose(key, null), { "aria-label": t(english + ": unknown", chinese + "：不确定") })))))
  ];
}

function segmentEditor(session, actions, plan) {
  const run = session.actual.run;
  const found = segmentResult(run, plan.id);
  const actual = found ?? {};
  const interval = plan.kind === "interval";
  const aux = isAuxiliary(plan);
  const key = "run/" + plan.id;
  const write = (draft, values) => {
    const stored = segmentResult(draft.actual.run, plan.id);
    const existing = stored?.status === "skipped" ? {} : stored;
    if (!stored && !Object.values(values).some(value => value != null && value !== "")) return;
    const entry = { ...existing, ...values };
    const prescribed = entry.attemptedAsPrescribed !== false && plan.speedKmh != null && entry.distanceM === plan.distanceM &&
      entry.speedKmh === plan.speedKmh && entry.inclinePct === plan.inclinePct &&
      entry.stopped === false && entry.slowed === false && entry.heldRails === false;
    saveSegment(draft, plan, { ...entry, status: aux || (interval && !prescribed) ? "modified" : "completed" });
  };
  const field = (name, label) =>
    numberField(session, actions, key + "/" + name, label, actual[name],
      (draft, value) => write(draft, { [name]: value }));
  const reason = input(session, actions, key + "/reason", t("Reason or note", "原因或备注"), actual.reason, (draft, value) => {
    const stored = segmentResult(draft.actual.run, plan.id);
    if (stored) saveSegment(draft, plan, { ...stored, reason: value.trim() });
    else write(draft, { reason: value.trim() });
  });
  const getReason = draft => draft.inputs?.[key + "/reason"]?.trim();
  const name = segmentName(plan);
  const closeEditor = draft => { delete draft.cursor?.runEditor; };
  const skip = draft => {
    const reason = getReason(draft);
    clearInputs(draft, key);
    saveSegment(draft, plan, { status: "skipped", ...(reason ? { reason } : {}) });
    closeEditor(draft);
  };
  const removal = h("details", {},
    h("summary", {}, t("Remove or skip this entry", "删除或跳过此项记录")),
    h("p", { className: "muted" }, t("Only replace or clear an entry if the recorded result is wrong.",
      "只有记录有误时，才需要替换或清除。")),
    h("div", { className: "button-row" },
      actual.status !== "skipped" && button(found ? t("Replace result with skipped", "改为已跳过") :
        t("Skip " + name.toLowerCase(), "跳过" + name),
        () => actions.update(skip)),
      found && button(t("Clear " + name.toLowerCase() + " entry", "清除" + name + "的记录"), () => actions.update(draft => {
        clearInputs(draft, key);
        draft.actual.run.segments = draft.actual.run.segments.filter(segment => segment.plannedSegmentId !== plan.id);
        runStatus(draft);
        closeEditor(draft);
      }))));
  const actionsGroup = h("div", { className: "button-row" },
    button(t("Done editing", "完成编辑"), () => actions.update(closeEditor), { className: "button-primary" }));
  if (actual.status === "skipped") return h("div", { className: "entry-fields" }, reason, actionsGroup, removal);

  const editChoices = interval ? intervalChoices(actual,
    values => actions.update(draft => write(draft, values), { refresh: false })) : [];
  const test = plan.kind === "test";
  const measurements = [
    !aux && field("distanceM", t("Actual distance (m)", "实际距离（米）")),
    !interval && field(test ? "elapsedS" : "durationS", t("Actual time (s)", "实际用时（秒）")),
    test && h("label", { className: "field" }, t("Test venue", "测试场地"),
      h("select", {
        onChange: event => {
          const value = event.currentTarget.value;
          actions.update(draft => write(draft, { venue: value || null }), { refresh: false });
        }
      }, [["", t("Choose venue", "选择场地")], ["treadmill", t("Treadmill", "跑步机")],
        ["track", t("Track", "跑道")]].map(([value, name]) =>
        h("option", { value, selected: value === (actual.venue ?? "") }, name)))),
    (aux || interval) && field("speedKmh", t("Actual speed (km/h)", "实际速度（公里/小时）")),
    field("inclinePct", t("Actual incline (%)", "实际坡度（%）"))
  ];
  return h("div", { className: "entry-fields" },
    editChoices,
    interval ? h("details", {}, h("summary", {}, t("Add measurements", "填写实测数据")), measurements) : measurements,
    reason, actionsGroup, removal);
}

function stateChip(state, type) {
  return h("span", { className: "status-chip", "data-status": type }, state);
}

function logIntervalButton(actions, plan) {
  const name = segmentName(plan);
  return button(t(name + " as planned", "按计划完成" + name), () => actions.update(draft => logInterval(draft, plan)),
    { className: "button-primary" });
}

function segmentState(run, plan) {
  const actual = segmentResult(run, plan.id);
  const confirmed = asPlannedIds(run).includes(plan.id);
  const replaced = run.replacement?.covers.includes(plan.id);
  const state = replaced ? t("Replaced", "已替换") : confirmed ? t("As planned", "按计划完成") : statusName(actual?.status);
  const type = replaced ? "modified" : confirmed ? "completed" : actual?.status ?? "missing";
  return { state, type, replaced };
}

function openSegment(actions, plan) {
  return actions.update(draft => {
    draft.cursor.runEditor = plan.id;
  }, {
    after() {
      requestAnimationFrame(() => document.getElementById("run-change-title")?.focus());
    }
  });
}

function segmentList(session, actions, plans) {
  return plans.map(plan => {
    const { state, type, replaced } = segmentState(session.actual.run, plan);
    const label = segmentName(plan);
    const canTime = isAuxiliary(plan) && !replaced && type !== "skipped";
    return h("div", { className: "run-segment" },
      h("div", { className: "meta-row" }, h("h4", {}, label), stateChip(state, type)),
      h("p", { className: "muted" }, runTarget(plan)),
      h("div", { className: "button-row" },
        button(t("Edit " + label.toLowerCase(), "编辑" + label), () => openSegment(actions, plan)),
        canTime && button(t("Start " + label.toLowerCase() + " timer", "开始" + label + "计时"),
          () => actions.update(draft => startRunTimer(draft, plan)),
          { disabled: session.timer?.key === plan.id && remainingSeconds(session.timer) > 0 })));
  });
}

function runHero(actions, current, total) {
  if (!current) return h("p", {}, t("All intervals or tests have a result.", "所有间歇跑或测试均已记录。"));
  const interval = current.kind === "interval";
  const speed = current.speedKmh == null ? t("Speed not set", "速度未设置") : current.speedKmh + " " + term("km/h");
  const distance = current.distanceM + " " + term("m");
  return h("div", { className: "target-display card" },
    h("p", { className: "muted" }, interval
      ? t("Interval " + current.ordinal + " of " + total, "间歇跑第 " + current.ordinal + " 组，共 " + total + " 组")
      : t("Time trial", "计时测试")),
    h("strong", { className: "target-number" }, interval ? speed : distance),
    h("p", {}, interval ? distance + " · " + t(current.inclinePct + "% incline", "坡度 " + current.inclinePct + "%")
      : t("Track or treadmill", "跑道或跑步机")),
    h("div", { className: "thumb-actions" },
      interval && current.speedKmh > 0 && logIntervalButton(actions, current),
      button(interval && current.speedKmh > 0 ? t("Change result", "填写不同结果") :
        interval ? t("Log interval result", "记录间歇跑结果") : t("Log test result", "记录测试结果"),
        () => openSegment(actions, current))),
    interval && current.speedKmh > 0 &&
      button(t("Start interval timer", "开始间歇跑计时"), () => actions.update(draft => startRunTimer(draft, current))));
}

function focusedRunEditor(session, actions, plan) {
  const { state, type, replaced } = segmentState(session.actual.run, plan);
  return h("article", { className: "card run-segment" },
    h("div", { className: "meta-row" },
      h("h3", { id: "run-change-title", tabIndex: -1 }, segmentName(plan) + t(" result", "结果")),
      stateChip(state, type)),
    h("p", { className: "muted" }, t("Planned · ", "计划 · ") + runTarget(plan)),
    replaced && h("p", { className: "muted" }, t("A separate result removes this segment from the replacement run.",
      "单独填写结果后，此段将不再计入替代跑步。")),
    segmentEditor(session, actions, plan));
}

function renderReplacement(session, actions) {
  const run = session.actual.run;
  const actual = run.replacement;
  const available = session.snapshot.run.segments.filter(plan =>
    (plan.kind === "interval" || plan.kind === "recovery") &&
    !segmentResult(run, plan.id) && !asPlannedIds(run).includes(plan.id));
  if (!actual && !available.length) return null;
  if (!actual) {
    return h("div", { className: "card" },
      h("p", {}, t("For shin, knee or calf pain, the plan gives 20 min easy at 9–10 km/h.",
        "如果小腿前侧、膝部或小腿肚疼痛，计划安排以 9–10 公里/小时轻松跑 20 分钟。")),
      button(t("Replace remaining intervals", "替换剩余间歇跑"), () => actions.update(draft => {
        const latestRun = draft.actual.run;
        const covers = draft.snapshot.run.segments
          .filter(plan => (plan.kind === "interval" || plan.kind === "recovery") && isUnrecorded(latestRun, plan))
          .map(plan => plan.id);
        if (!covers.length) return;
        draft.actual.run.replacement = {
          status: "modified", covers, activity: "Easy treadmill run"
        };
        if (covers.includes(draft.timer?.key)) delete draft.timer;
        runStatus(draft);
      })));
  }
  const change = name => (draft, value) => { draft.actual.run.replacement[name] = value; };
  const numeric = (name, label) => numberField(session, actions, "replacement/" + name,
    label, actual[name], change(name));
  return h("div", { className: "card entry-fields" },
    h("h3", {}, t("Replacement run", "替代跑步")),
    h("p", { className: "muted" }, t("Replaces ", "替换") + actual.covers.map(id =>
      segmentName(session.snapshot.run.segments.find(plan => plan.id === id))).join(t(", ", "、"))),
    input(session, actions, "replacement/activity", t("Replacement activity", "替代活动"),
      actual.activity === "Easy treadmill run" ? term(actual.activity) : actual.activity, change("activity")),
    numeric("durationS", t("Replacement time (s)", "替代活动用时（秒）")),
    numeric("speedKmh", t("Replacement speed (km/h)", "替代活动速度（公里/小时）")),
    numeric("inclinePct", t("Replacement incline (%)", "替代活动坡度（%）")),
    numeric("distanceM", t("Replacement distance (m)", "替代活动距离（米）")),
    input(session, actions, "replacement/reason", t("Replacement reason", "替换原因"), actual.reason, change("reason")),
    button(t("Clear replacement", "清除替代记录"), () => actions.update(draft => {
      delete draft.actual.run.replacement;
      clearInputs(draft, "replacement");
      runStatus(draft);
    })));
}

function isUnrecorded(run, plan) {
  return !segmentResult(run, plan.id) && !asPlannedIds(run).includes(plan.id) &&
    !run.replacement?.covers.includes(plan.id);
}

function skipRun(session) {
  const run = session.actual.run;
  const reason = session.inputs?.["skip-run/reason"]?.trim();
  const skip = { status: "skipped", ...(reason ? { reason } : {}) };
  if (!run.segments.length && !asPlannedIds(run).length && !run.replacement) {
    session.actual.run = { ...skip, scope: "whole-run", segments: [] };
    if (session.timer?.kind !== "rest") delete session.timer;
  } else {
    for (const plan of session.snapshot.run.segments.filter(plan => isUnrecorded(run, plan))) saveSegment(session, plan, skip);
  }
  delete session.cursor?.runEditor;
}

function renderRun(session, actions) {
  const run = session.actual.run;
  const plans = session.snapshot.run.segments;
  const work = plans.filter(plan => !isAuxiliary(plan));
  const auxiliary = plans.filter(isAuxiliary);
  const confirmed = asPlannedIds(run);
  const skipped = run.scope === "whole-run";
  const started = !!(run.segments.length || confirmed.length || run.replacement);
  if (skipped) {
    return h("section", { className: "card" }, h("h2", {}, t("Run", "跑步")),
      h("p", {}, t("Whole run skipped", "已跳过整段跑步")),
      input(session, actions, "skip-run/reason", t("Skip reason", "跳过原因"), run.reason, (draft, value) => {
        draft.actual.run.reason = value.trim();
      }),
      button(t("Resume run logging", "继续记录跑步"), () => actions.update(draft => {
        clearInputs(draft, "skip-run");
        draft.actual.run = { status: "missing", segments: [] };
      })));
  }

  const unfinished = plan => isUnrecorded(run, plan);
  const current = work.find(unfinished);
  const editing = plans.find(plan => plan.id === session.cursor.runEditor);
  const others = work.filter(plan => plan !== (editing ?? current));
  const unconfirmed = auxiliary.filter(unfinished);
  const warmup = unconfirmed.find(plan => plan.kind === "warm-up");
  return h("section", { className: "logger-stack" },
    h("h2", {}, t("Run", "跑步")),
    editing ? focusedRunEditor(session, actions, editing) : runHero(actions, current, work.length),
    h("div", { className: "button-row" },
      (!started && warmup) && button(t("Start warm-up timer", "开始热身计时"), () => actions.update(draft => startRunTimer(draft, warmup)),
        { disabled: session.timer?.key === warmup.id && remainingSeconds(session.timer) > 0 }),
      plans.some(unfinished) && button(started ? t("Skip remaining run segments", "跳过剩余跑步环节") : t("Skip run", "跳过跑步"),
        () => actions.update(skipRun))),
    h("details", { className: "card", open: !!run.replacement },
      h("summary", {}, t("Change the run or add a skip reason", "调整跑步或填写跳过原因")),
      renderReplacement(session, actions),
      input(session, actions, "skip-run/reason", t("Skip reason (optional)", "跳过原因（可选）"), run.reason, () => {})),
    others.length > 0 && h("details", { className: "card" },
      h("summary", {}, work.some(plan => plan.kind === "interval")
        ? t("Other intervals", "其他间歇跑") : t("Time trial", "计时测试")),
      segmentList(session, actions, others)),
    session.snapshot.run.cue && h("p", { className: "muted" }, translatedCue(session.snapshot.run.cue)),
    h("article", { className: "card" },
      h("h3", {}, t("Warm-up, recoveries and cool-down", "热身、恢复步行和放松")),
      unconfirmed.length > 0 && h("p", { className: "muted" },
        t("Confirm these only after you’ve done them: ", "请在完成后再确认：") +
        unconfirmed.map(segmentName).join(t(", ", "、")) + t(".", "。")),
      button(t("Confirm warm-up, recoveries and cool-down", "确认热身、恢复步行和放松"),
        () => actions.update(confirmAuxiliary), { disabled: !unconfirmed.length }),
      confirmed.length > 0 && h("p", {}, t(confirmed.length + " confirmed as planned.",
        "已确认 " + confirmed.length + " 个环节按计划完成。")),
      h("details", {}, h("summary", {}, t("Timers and individual segments", "计时器和单独环节")),
        segmentList(session, actions, auxiliary.filter(plan => plan !== editing)))));
}

function actualExercise(session, id) {
  return session.actual.exercises.find(exercise => exercise.exerciseId === id);
}

const actualSet = (session, exercise, set) =>
  actualExercise(session, exercise.id)?.sets.find(item => item.plannedSetId === set.id);

function storeSet(session, exercise, set, values) {
  requireClear(session,exercise.id,set.id);
  const actual = actualExercise(session, exercise.id);
  const entry = {
    ...values, plannedSetId: set.id, ordinal: set.ordinal
  };
  if(exercise.plannedName && (!entry.exercise || entry.exercise===exercise.name)) {
    entry.exercise=exercise.name;
    entry.actualCatalogId=exercise.catalogId;
    entry.equipment=exercise.equipment;
    if(entry.status==="completed") entry.status="modified";
  }
  const prior = actual.sets.find(item => item.plannedSetId === set.id);
  if (exercise.kind === "hold") {
    const formChanged = !prior || prior.status !== entry.status || prior.holdS !== entry.holdS ||
      prior.loweringS !== entry.loweringS || !!prior.formBreakFlag !== !!entry.formBreakFlag;
    if (formChanged) actual.formConfirmation = null;
  }
  if (exercise.kind === "jumps") {
    const landingsChanged = !prior || prior.status !== entry.status || prior.reps !== entry.reps ||
      prior.heightCm !== entry.heightCm ||
      JSON.stringify(prior.landingFlags ?? []) !== JSON.stringify(entry.landingFlags ?? []);
    if (landingsChanged) actual.landingConfirmation = null;
  }
  put(actual.sets, "plannedSetId", entry);
  if (session.ui?.liveEffort?.setId === set.id && session.ui.liveEffort.phase === "ready") delete session.ui.liveEffort;
  if (session.ui?.chestPress?.[set.id]?.phase === "ready") delete session.ui.chestPress[set.id];
}

function targetLoad(exercise, value) {
  return { value, unit: exercise.target?.unit ?? "kg", basis: exercise.target?.basis ?? null };
}

function exerciseReps(exercise) {
  return exercise.reps?.aim ?? exercise.reps?.min ?? null;
}

function targetAvailable(exercise) {
  if (exercise.kind === "strict") return false;
  if (exercise.kind === "hold") return exercise.target?.value != null;
  return exerciseReps(exercise) != null;
}

function asPlanned(exercise) {
  const entry = {
    status: "completed", method: "done-as-planned",
    exercise: exercise.name, equipment: exercise.equipment
  };
  const target = exercise.target?.value;
  const reps = exerciseReps(exercise);
  if (exercise.kind === "hold") return { ...entry, holdS: target, formBreakFlag: false };
  if (exercise.kind === "assisted") {
    return { ...entry, reps, assistanceKg: target, qualifyingReps: reps, loweringS: exercise.loweringS };
  }
  if (exercise.kind === "jumps") return { ...entry, reps, heightCm: target, landingFlags: [] };
  if (exercise.kind === "negatives") {
    return { ...entry, reps, negatives: Array.from({ length: reps }, () => ({
      loweringS: exercise.timeRangeS.aim, formClean: true
    })) };
  }
  if (exercise.kind === "sided") {
    return { ...entry, sides: Object.fromEntries(sides.map(side => [side, { reps, load: targetLoad(exercise, target) }])) };
  }
  return { ...entry, reps, ...(exercise.target ? { load: targetLoad(exercise, target) } : {}) };
}

function exerciseTarget(exercise, showRest = true, showUnsetLoad = true) {
  const rest = showRest ? exercise.restS : null;
  const duration = rest ? " · " + (rest.min === rest.max ? t(rest.min + " s rest", "休息 " + rest.min + " 秒") :
    t(rest.min + "–" + rest.max + " s rest · timer starts at " + rest.min + " s",
      "休息 " + rest.min + "–" + rest.max + " 秒 · 从 " + rest.min + " 秒开始倒计时")) : "";
  const target = exercise.target?.value;
  if (exercise.kind === "hold") {
    return (target == null ? t("Hold target not set", "未设置悬垂时长") : t(target + " s hold", "悬垂 " + target + " 秒")) + duration;
  }
  if (exercise.kind === "negatives") {
    const range = exercise.timeRangeS;
    return t(exerciseReps(exercise) + " reps · " + range.min + "–" + range.max + " s lowering · aim " + range.aim + " s",
      exerciseReps(exercise) + " 次 · 用 " + range.min + "–" + range.max + " 秒下降 · 目标 " + range.aim + " 秒") + duration;
  }
  if (!exercise.reps) return t("Max strict reps", "尽可能多做标准动作") + duration;
  const { min, max, aim } = exercise.reps;
  const repText = min === max ? t(min + " reps", min + " 次") :
    t(min + "–" + max + " reps · aim " + aim, min + "–" + max + " 次 · 目标 " + aim + " 次");
  const loadText = exercise.target && (target != null || showUnsetLoad) ?
    target == null ? t(" · Load target not set", " · 未设置目标重量") : " · " + target + " " + term(exercise.target.unit) +
      (exercise.target.basis ? " " + term(exercise.target.basis) : "") : "";
  return repText + loadText + duration;
}

function completeManualSet(exercise, record) {
  return setEvidence(exercise,record)==="complete";
}

export function editSet(session, exercise, set, transform) {
  const current = actualSet(session, exercise, set);
  const prior = current?.status === "skipped" ? { reason: current.reason } : current;
  const reason = session.inputs?.["set/" + set.id + "/reason"]?.trim();
  const record = transform({
    exercise: exercise.name, equipment: exercise.equipment, ...structuredClone(prior), method: "entered", ...(reason ? { reason } : {})
  });
  if (session.cursor?.manualChange===set.id) record.userModified=true;
  reconcileEditedEquipment(current,record);
  if (isMeasuredBlock(exercise)) {
    const hasResult = blockFields(exercise, record).some(({ key }) => record[key] != null) ||
      record.valid != null || Boolean(record.venue || record.reason);
    if (!current && !hasResult) return;
    storeSet(session, exercise, set, { ...record, status: record.userModified || record.stoppedEarly || blockResultDiffers(exercise, record) ? "modified" : "completed" });
    return;
  }
  const loadChanged = (value, target) => value != null && target != null && value !== target;
  const target = exercise.target?.value;
  const differentLoad = load => load?.value != null && target != null &&
    (load.unit !== exercise.target.unit || loadChanged(load.value, target));
  const compound = sides.some(side => differentLoad(record.sides?.[side]?.load));
  const liveDeviation = liveKind(exercise) && liveResultDiffers(exercise, record);
  const altered = record.userModified || record.stoppedEarly || liveDeviation || compound || record.exercise !== exercise.name ||
    differentLoad(record.load) || loadChanged(record.assistanceKg ?? record.heightCm, target);
  storeSet(session, exercise, set, { ...record, status: altered ? "modified" : "completed" });
  if (completeManualSet(exercise, record)) startSetRest(session, exercise, set);
}

function changeSetVariant(session, exercise, set, name) {
  const variant = [exercise, ...(exercise.alternatives ?? [])].find(item => item.name === name);
  if (!variant) return;
  const previous = actualSet(session, exercise, set);
  if (previous?.exercise === name) return;
  clearInputs(session, "set/" + set.id);
  storeSet(session, exercise, set, {
    status: name === exercise.name ? "completed" : "modified",
    method: "entered", exercise: name, equipment: variant.equipment,
    ...(previous?.reason ? { reason: previous.reason } : {})
  });
}

function variantField(session, actions, exercise, set, actual) {
  if (!exercise.alternatives?.length || actual.status === "skipped") return null;
  const options = [exercise, ...exercise.alternatives];
  return h("label", { className: "field" }, t("Exercise performed", "实际完成的动作"),
    h("select", {
      onChange(event) {
        const name = event.currentTarget.value;
        actions.update(draft => changeSetVariant(draft, exercise, set, name));
      }
    }, options.map(({ name }) => h("option", { value: name, selected: name === (actual.exercise ?? exercise.name) }, term(name)))));
}

function loadEntry(session, actions, exercise, set, actual, side, simple = false) {
  const current = side ? actual.sides?.[side]?.load : actual.load;
  const name = side ? side + "/load" : "load";
  const key = "set/" + set.id + "/" + name;
  const unitKey = key + "/unit";
  const unit = session.inputs?.[unitKey] ?? current?.unit ??
    (actions.preferredLoadUnit === "lb" ? "lb" : "kg");
  const label = simple ? t("Weight", "重量") : side === "left" ? t("Left load", "左侧重量") :
    side === "right" ? t("Right load", "右侧重量") : t("Actual load", "实际重量");
  const assign = (draft, record, value, selectedUnit) => {
    const item = side ? ((record.sides ??= {})[side] ??= {}) : record;
    const variant = exercise.alternatives?.find(alternative => alternative.name === record.exercise);
    const variable = variant && draft.snapshot.variables.find(candidate => candidate.id === variant.variableId);
    item.load = {value, unit: selectedUnit, basis: item.load?.basis ?? variable?.basis ?? exercise.target?.basis ?? null};
  };
  const replacingUnit = current?.value != null && unit !== current.unit;
  const field = numberField(session, actions, key, label + t(" (" + unit + ")", "（" + term(unit) + "）"),
    replacingUnit ? null : current?.value, (draft, value) => {
    if (value == null && replacingUnit) return;
    editSet(draft, exercise, set, record => {
      assign(draft, record, value, draft.inputs?.[unitKey] ?? unit);
      return record;
    });
  });
  const unitSelect = h("label", { className: "field" }, label + t(" unit", "单位"),
    h("select", {
      onChange(event) {
        const chosen = event.currentTarget.value;
        actions.update(draft => {
          const raw = draft.inputs ??= {};
          raw[unitKey] = chosen;
          delete raw[key];
        });
      }
    }, ["kg", "lb"].map(value => h("option", { value, selected: value === unit }, term(value)))));
  const hint = replacingUnit && h("p", { className: "muted" },
      t("Recorded " + current.value + " " + current.unit + ". Enter a load in " + unit + " to replace it.",
        "已记录 " + current.value + " " + term(current.unit) + "。要替换，请以" + term(unit) + "为单位输入重量。"));
  return { field, unitSelect, hint };
}

function loadFields(session, actions, exercise, set, actual, side) {
  const { field, unitSelect, hint } = loadEntry(session, actions, exercise, set, actual, side);
  return h("div", { className: "field-grid load-fields" }, field, unitSelect, hint);
}

function editNumber(session, actions, exercise, set, name, label, value, apply = (record, data) => {
  record[name] = data;
}, options) {
  const key = "set/" + set.id + "/" + name;
  return numberField(session, actions, key, label, value, (draft, data) => {
    editSet(draft, exercise, set, record => {
      apply(record, data);
      return record;
    });
  }, options);
}

function repField(session, actions, exercise, set, actual, label = t("Actual reps", "实际次数")) {
  const minimum = Math.max(actual.qualifyingReps ?? 0, ...(actual.landingFlags ?? []).map(flag => flag.jump));
  return [
    editNumber(session, actions, exercise, set, "reps", label, actual.reps, undefined,
      { integer: true, min: minimum > 0 ? minimum : null }),
    minimum > 0 && h("p", { className: "hint" }, exercise.kind === "jumps"
      ? t(`Jump ${minimum} already has a landing flag. Clear that flag before entering fewer reps.`,
        `第 ${minimum} 次跳跃已有落地标记。请先清除该标记，再减少次数。`)
      : t(`You recorded ${minimum} clean reps. Change that count before entering fewer total reps.`,
        `已记录 ${minimum} 次标准动作。请先修改这个数字，再减少总次数。`))
  ];
}

function negativeFields(session, actions, exercise, set, actual) {
  return [
    repField(session, actions, exercise, set, actual),
    Array.from({ length: exerciseReps(exercise) }, (_, index) => {
      const current = actual.negatives?.[index];
      const withRep = (entry, field, value) => {
        const record = (entry.negatives ??= []);
        while (record.length <= index) record.push({ loweringS: null, formClean: null });
        record[index][field] = value;
        return entry;
      };
      return h("fieldset", {},
        h("legend", {}, t("Rep " + (index + 1), "第 " + (index + 1) + " 次")),
        editNumber(session, actions, exercise, set, "negative/" + index, t("Actual lowering time (s)", "实际下降用时（秒）"), current?.loweringS,
          (entry, value) => withRep(entry, "loweringS", value)),
        truthField(t("Clean lowering", "下降动作是否标准"), current?.formClean, value => actions.update(draft => {
          editSet(draft, exercise, set, entry => withRep(entry, "formClean", value));
        })));
    })
  ];
}

function landingFlags(session, actions, exercise, set, actual) {
  const count = actual.reps ?? exerciseReps(exercise);
  return h("div", { className: "logger-stack" },
    Array.from({ length: Math.min(20, count) }, (_, index) => {
      const jump = index + 1;
      const flag = actual.landingFlags?.find(item => item.jump === jump);
      return h("div", { className: "button-row" },
        ["hard", "unstable"].map(kind => button(t("Jump " + jump + " " + kind,
          "第 " + jump + " 次" + (kind === "hard" ? "落地过重" : "落地不稳")), () => actions.update(draft => {
          editSet(draft, exercise, set, record => {
            const previous = (record.landingFlags ?? []).find(item => item.jump === jump);
            const flags = (record.landingFlags ?? []).filter(item => item.jump !== jump);
            if (previous?.kind !== kind) flags.push({ jump, kind, ...(kind === "hard" ? { stability: "stable" } : {}) });
            return { ...record, landingFlags: flags };
          });
        }), { "aria-pressed": flag?.kind === kind })));
    }));
}

function fieldsForSet(session, actions, exercise, set, actual) {
  if (actual.status === "skipped") return null;
  const field = (name, label) => editNumber(session, actions, exercise, set, name, label, actual[name]);
  switch (exercise.kind) {
    case "hold":
      return [
        field("holdS", t("Actual hold (s)", "实际悬垂用时（秒）")),
        exercise.id === "flexed-hang" && field("loweringS", t("Actual lowering time (s)", "实际下降用时（秒）")),
        button(actual.formBreakFlag ? t("Clear form break", "取消姿势走样标记") :
          t("Flag form break", "标记姿势走样"), () => actions.update(draft => {
          editSet(draft, exercise, set, record => ({ ...record, formBreakFlag: !record.formBreakFlag }));
        }))
      ];
    case "sided":
      return sides.map(side => {
        const sideActual = actual.sides?.[side];
        const writeReps = (record, value) => {
          const item = (record.sides ??= {})[side] ??= {};
          item.reps = value;
        };
        const label = side === "left" ? t("Left", "左侧") : t("Right", "右侧");
        return h("fieldset", {},
          h("legend", {}, label),
          loadFields(session, actions, exercise, set, actual, side),
          editNumber(session, actions, exercise, set, side + "/reps", label + t(" reps", "次数"),
            sideActual?.reps, writeReps, { integer: true }));
      });
    case "assisted":
      return [
        field("assistanceKg", t("Actual assistance (kg)", "实际辅助重量（公斤）")),
        repField(session, actions, exercise, set, actual),
        editNumber(session, actions, exercise, set, "qualifyingReps",
          t("Clean reps at target lowering time", "按目标时长下降且动作标准的次数"),
          actual.qualifyingReps, (record, value) => {
            record.qualifyingReps = record.reps != null && value > record.reps ? null : value;
          }, { integer: true }),
        field("loweringS", t("Actual lowering time (s)", "实际下降用时（秒）"))
      ];
    case "jumps":
      return [
        field("heightCm", t("Actual box height (cm)", "实际跳箱高度（厘米）")),
        repField(session, actions, exercise, set, actual),
        landingFlags(session, actions, exercise, set, actual)
      ];
    case "negatives": return negativeFields(session, actions, exercise, set, actual);
    default:
      return [
        exercise.target && loadFields(session, actions, exercise, set, actual),
        repField(session, actions, exercise, set, actual)
      ];
  }
}

function measuredInputs(session, actions, exercise, set, actual) {
  return blockFields(exercise, actual).map(({ key, label, whole }) =>
    editNumber(session, actions, exercise, set, key, t(...label), actual[key], undefined, { integer: !!whole }));
}

function measuredOptions(session, actions, exercise, set, actual) {
  if (exercise.kind !== "fitness-test") return null;
  const venueLabel = t("Test venue", "测试场地");
  const venues = testVenueChoices(exercise, actual.venue);
  const saveVenue = (draft, venue) => editSet(draft, exercise, set, record => ({ ...record, venue: venue.trim() || null }));
  return [
    venues ? h("label", { className: "field" }, venueLabel,
      h("select", { onChange(event) {
        const venue = event.currentTarget.value;
        actions.update(draft => saveVenue(draft, venue));
      } }, venues.map(([value, name]) => h("option", { value, selected: value === (actual.venue ?? "") }, name))))
      : input(session, actions, "set/" + set.id + "/venue", venueLabel, actual.venue, saveVenue),
    truthField(t("Valid attempt?", "这次测试有效吗？"), actual.valid, value => actions.update(draft => {
      editSet(draft, exercise, set, record => ({ ...record, valid: value }));
    }))
  ];
}

let openSetEditor;

function logPlannedSet(session, exercise, set) {
  if (actualSet(session, exercise, set)?.status) return false;
  const reason = session.inputs?.["set/" + set.id + "/reason"]?.trim();
  clearInputs(session, "set/" + set.id);
  const entry = asPlanned(exercise);
  if (reason) entry.reason = reason;
  storeSet(session, exercise, set, entry);
  startSetRest(session, exercise, set);
  return true;
}

function skipSet(session, exercise, set) {
  const reason = session.inputs?.["set/" + set.id + "/reason"]?.trim();
  clearInputs(session, "set/" + set.id);
  storeSet(session, exercise, set, { status: "skipped", ...(reason ? { reason } : {}) });
  clearSetRest(session, set);
}

function clearSet(session, exercise, set) {
  const entry = actualExercise(session, exercise.id);
  entry.sets = entry.sets.filter(item => item.plannedSetId !== set.id);
  if (exercise.kind === "hold") entry.formConfirmation = null;
  if (exercise.kind === "jumps") entry.landingConfirmation = null;
  clearInputs(session, "set/" + set.id);
  clearSetRest(session, set);
}

function noteField(session, actions, exercise, set, actual) {
  return input(session, actions, "set/" + set.id + "/reason", t("Set reason or note", "本组原因或备注"),
    actual.reason, (draft, text) => {
    const current = actualSet(draft, exercise, set);
    if (current) storeSet(draft, exercise, set, { ...current, reason: text.trim() });
  });
}

function needsSetInput(session, exercise, set) {
  const actual = actualSet(session, exercise, set);
  const evidence=setEvidence(effectiveExercise(session,exercise,set.id),actual);
  return evidence==="missing" || (evidence==="partial" && !actual.partialConfirmed);
}

function firstOpenSet(session, exercise) {
  const index = exercise.sets.findIndex(set => needsSetInput(session, exercise, set));
  return index < 0 ? exercise.sets.length - 1 : index;
}

export function nextWorkoutStation(session, exercise, currentSet) {
  const items = session.snapshot.exercises;
  for (const candidate of items.slice(items.findIndex(item => item.id === exercise.id))) {
    if (session.ui?.endedExercises?.includes(candidate.id)) continue;
    const slot = candidate.sets.find(set => set.id !== currentSet?.id && needsSetInput(session,candidate,set));
    if (slot) return stationForExercise(effectiveExercise(session,candidate,slot.id),actualSet(session,candidate,slot)).id;
  }
  return null;
}

function openExercise(session, exercise) {
  const effort = session.ui?.liveEffort;
  if (effort?.exerciseId === exercise.id)
    return {view:"exercise", exerciseId:exercise.id, setIndex:exercise.sets.findIndex(set => set.id === effort.setId),
      ...(isChestPress(exercise) ? {equipmentConsole:true} : {})};
  if (isChestPress(exercise)) {
    const unfinished = unfinishedChestSet(session);
    const last = actualExercise(session,exercise.id)?.sets.at(-1);
    const preferred = last?.equipmentSelection ? {equipmentConsole:true} : {};
    const liveIndex = unfinished?.exerciseId === exercise.id ? unfinished.setIndex : -1;
    const restingIndex = exercise.sets.findIndex(set => session.timer?.kind === "rest" && session.timer.key === set.id && remainingSeconds(session.timer));
    if (liveIndex >= 0 || restingIndex >= 0) {
      return { view: "exercise", exerciseId: exercise.id, setIndex: liveIndex >= 0 ? liveIndex : restingIndex, ...preferred };
    }
    if (exercise.sets.every(set => actualSet(session, exercise, set))) {
      return { view: "exercise", exerciseId: exercise.id, setIndex: exercise.sets.length - 1, ...preferred };
    }
    return {view:"exercise", exerciseId:exercise.id, setIndex:firstOpenSet(session,exercise), ...preferred};
  }
  return { view: "exercise", exerciseId: exercise.id, setIndex: firstOpenSet(session, exercise) };
}

function simpleSetState(exercise, result) {
  if (!result?.status || result.status === "missing") return stateChip(statusName("missing"), "missing");
  if (result.status !== "skipped" && !completeManualSet(exercise, result)) {
    return stateChip(t("Incomplete", "未填完"), "partial");
  }
  return stateChip(statusName(result.status), result.status);
}

function loadHint(exercise, actual) {
  if (exercise.loadStepKg == null || actual?.load?.unit !== "kg") return null;
  const current = actual.load.value;
  const options = workoutLoadOptions(current, exercise.loadStepKg);
  const nearby = options.filter(value => Math.abs(value - current) <= exercise.loadStepKg + 1e-8);
  if (nearby.length < 2) return null;
  return h("p", { className: "muted" },
    t(`Nearby weights in ${exercise.loadStepKg} kg steps: ${nearby.join(", ")} kg.`,
      `按 ${exercise.loadStepKg} 公斤递增的相邻重量：${nearby.join("、")} 公斤。`));
}

function simpleSetRow(session, actions, exercise, index) {
  const set = exercise.sets[index];
  const actual = actualSet(session, exercise, set) ?? {};
  const status = h("div", {}, simpleSetState(exercise, actual));
  const nearbyWeights = h("div", {}, loadHint(exercise, actual));
  const key = session.id + "/" + set.id;
  const skipped = actual.status === "skipped";
  const measured = isMeasuredBlock(exercise);
  const skipLabel = result => result?.status ? t("Replace result with skipped", "改为已跳过") :
    measured ? t("Skip effort", "跳过本次") : t("Skip set", "跳过本组");
  let quickLog;
  const rowActions = { ...actions, update(change, options = {}) {
    let updated;
    return actions.update(draft => {
      if (draft.cursor?.exerciseId === exercise.id) draft.cursor.setIndex = index;
      change(draft);
      updated = actualSet(draft, exercise, set);
    }, { ...options, after() {
      options.after?.();
      if (options.refresh !== false || !status.isConnected) return;
      status.replaceChildren(simpleSetState(exercise, updated));
      nearbyWeights.replaceChildren(...[loadHint(exercise, updated)].filter(Boolean));
      if (skip) skip.textContent = skipLabel(updated);
      clear.hidden = !updated?.status;
      if (variantWarning) variantWarning.hidden = updated?.load?.value == null && updated?.reps == null;
      if (updated?.status) quickLog?.remove();
    } });
  } };
  const weight = !skipped && exercise.target ? loadEntry(session, rowActions, exercise, set, actual, null, true) : null;
  const skip = !skipped && button(skipLabel(actual), () => rowActions.update(draft => skipSet(draft, exercise, set)));
  const clear = button(skipped ? t("Enter this set", "填写本组") : t("Clear set entry", "清除本组记录"),
    () => rowActions.update(draft => clearSet(draft, exercise, set)), { hidden: !actual.status });
  const variantWarning = exercise.alternatives?.length > 0 && h("p", {
    className: "muted", hidden: actual.load?.value == null && actual.reps == null
  }, t("Changing the exercise clears the weight and reps for this set.", "更换动作会清除本组的重量和次数。"));
  const variant = actual.exercise && actual.exercise !== exercise.name ? actual.exercise : null;
  const alternateInstruction = variant && exerciseInstruction(exercise.id, variant);
  quickLog = !session.snapshot.workout && !actual.status && targetAvailable(exercise) ? button(t("Done as planned", "按计划完成"),
    () => rowActions.update(draft => {
      if (logPlannedSet(draft, exercise, set) && index + 1 < exercise.sets.length) draft.cursor.setIndex = index + 1;
    })) : null;
  const name = effortName(exercise, set.ordinal, undefined, actions.compact ? exercise.sets.length : undefined);
  return h("article", { className: "set-entry-row", "data-set-id": set.id, "aria-label": name },
    h("div", { className: "set-entry-heading meta-row" }, h("h3", {}, name), status),
    variant && h("p", { className: "muted" }, t("Exercise performed: ", "实际动作：") + term(variant)),
    !skipped && h("div", { className: "set-entry-fields" },
      measured ? measuredInputs(session, rowActions, exercise, set, actual)
        : [weight?.field, repField(session, rowActions, exercise, set, actual, t("Reps", "次数"))]),
    weight?.hint,
    h("details", { className: "set-entry-options", open: openSetEditor === key,
      onToggle: event => {
        if (!event.currentTarget.isConnected) return;
        if (event.currentTarget.open) openSetEditor = key;
        else if (openSetEditor === key) openSetEditor = null;
      } },
      h("summary", {}, measured ? t("Result options", "结果选项") : t("Set options", "本组选项")),
      weight?.unitSelect,
      variantField(session, rowActions, exercise, set, actual),
      !skipped && measuredOptions(session, rowActions, exercise, set, actual),
      nearbyWeights,
      variantWarning,
      alternateInstruction && h("p", { className: "muted" }, translatedInstruction(alternateInstruction, exercise.id, variant)),
      noteField(session, rowActions, exercise, set, actual),
      h("div", { className: "button-row" },
        quickLog,
        skip, clear)));
}

function renderSimpleExercise(session, actions, exercise, activeIndex) {
  const index = Math.min(activeIndex, exercise.sets.length - 1);
  const compact = !!actions.compact;
  const indexes = compact ? [index] : exercise.sets.map((_, slot) => slot);
  const next = session.snapshot.exercises[session.snapshot.exercises.findIndex(item=>item.id===exercise.id) + 1];
  const visit = position => actions.update(draft => { draft.cursor.setIndex = position; });
  const moveOn = () => actions.update(draft => { draft.cursor = openExercise(draft, next); });
  const instruction = exercise.instruction ?? exerciseInstruction(exercise.catalogId ?? exercise.id, exercise.name);
  const guidance = exercise.catalogId?.startsWith("custom-") ? instruction :
    term(translatedInstruction(instruction, exercise.catalogId ?? exercise.id, exercise.name));
  const measured = isMeasuredBlock(exercise);
  const named = Boolean(session.snapshot.workout);
  const target = showRest => measured ? targetText(exercise, undefined, { includeRest: showRest })
    : exerciseTarget(exercise, showRest, !named);
  const copy = named && actions.copyExercise;
  return h("section", { className: compact ? "simple-exercise compact-exercise" : "simple-exercise" },
    h("h2", {}, exerciseName(exercise)),
    h("p", { className: "muted" }, target(false)),
    h("div", { className: "set-entry-list" }, indexes.map(slot => {
      const original=session.snapshot.exercises.find(item=>item.id===exercise.id);
      return simpleSetRow(session,actions,effectiveExercise(session,original,original.sets[slot].id),slot);
    })),
    compact ? h("div", { className: "compact-set-actions button-row" },
      button(t("Previous set", "上一组"), () => visit(index - 1), { disabled: index === 0 }),
      index + 1 < exercise.sets.length ? button(t("Next set", "下一组"), () => visit(index + 1), { className: "button-primary" }) :
        next && button(t("Next exercise", "下一个动作"), moveOn, { className: "button-primary" }))
      : next && button(t("Next exercise", "下一个动作"), moveOn, { className: "full" }),
    (instruction || exercise.cue || exercise.restS || copy) && h("details", { className: "form-tips" },
      h("summary", {}, t("Exercise guidance", "动作说明")),
      instruction && h("p", { className: "exercise-instruction" }, guidance),
      exercise.cue && h("p", { className: "muted" }, translatedCue(exercise.cue)),
      exercise.restS && h("p", { className: "muted" }, target(true)),
      copy && button(t("Copy exercise for Claude", "复制这项训练给 Claude"), () => copy(exercise.id))));
}

function simpleExercise(exercise) {
  return !exercise.kind || isMeasuredBlock(exercise);
}

function renderExercise(session, actions, exercise, index) {
  const set = exercise.sets[index];
  const named = Boolean(session.snapshot.workout);
  const actual = actualSet(session, exercise, set) ?? {};
  const record = actualExercise(session, exercise.id);
  const visit = target => actions.update(draft => { draft.cursor.setIndex = target; });
  const advance = draft => {
    if (index + 1 < exercise.sets.length) draft.cursor.setIndex = index + 1;
  };
  const end = index === exercise.sets.length - 1;
  const next = session.snapshot.exercises[session.snapshot.exercises.findIndex(item=>item.id===exercise.id) + 1];
  const targetNumber = exercise.target?.value != null ? exercise.target.value + " " + term(exercise.target.unit) :
    exerciseReps(exercise) == null ? null : exerciseReps(exercise) + " " + term("reps");
  const variantName = actual.exercise ?? exercise.name;
  const variant = [exercise, ...(exercise.alternatives ?? []), ...(exercise.substitutions ?? [])]
    .find(option => option.name === variantName);
  const instruction = variant?.instruction ?? exerciseInstruction(exercise.catalogId ?? exercise.id, variantName);
  const guidance = exercise.catalogId?.startsWith("custom-") ? instruction :
    term(translatedInstruction(instruction, exercise.catalogId ?? exercise.id, variantName));
  const editorKey = `${session.id}/${set.id}`;
  const hasManualDraft = actual.method === "entered" && !completeManualSet(exercise, actual);
  const cue = variant?.cue ?? (variantName === exercise.name ? exercise.cue : null);
  const editorTitle = result => exercise.kind === "hold" ? t("Hold time and form", "悬垂用时和姿势")
    : exercise.kind === "jumps" ? t("Jump results and landings", "跳箱结果和落地情况")
      : result?.status ? t("Edit result", "编辑结果") : targetAvailable(exercise)
        ? t("Enter a different result", "填写不同结果") : t("Enter your result", "填写你的结果");
  const editorHeading = h("summary", {}, editorTitle(actual));
  const resultLine = (result, exerciseRecord) => result?.status
    ? h("p", { className: "recorded-set" }, setLine(set.ordinal, result, exercise, exerciseRecord, false))
    : stateChip(statusName("missing"), "missing");
  const resultDisplay = h("div", {}, resultLine(actual, record));
  const quickLog = !named && !actual.status && targetAvailable(exercise) ? h("div", { className: "thumb-actions" },
    button(t("Done as planned", "按计划完成"), () => actions.update(draft => {
      if (logPlannedSet(draft, exercise, set)) advance(draft);
    }), { className: "button-primary" })) : null;
  const editActions = { ...actions, update(change, options = {}) {
    let updated;
    let exerciseRecord;
    return actions.update(draft => {
      change(draft);
      exerciseRecord = actualExercise(draft, exercise.id);
      updated = exerciseRecord?.sets.find(item => item.plannedSetId === set.id);
    }, { ...options, after() {
      options.after?.();
      if (options.refresh !== false || !resultDisplay.isConnected) return;
      resultDisplay.replaceChildren(resultLine(updated, exerciseRecord));
      editorHeading.textContent = editorTitle(updated);
      if (updated?.status) quickLog?.remove();
    } });
  } };
  return h("section", { className: actions.compact ? "logger-stack compact-exercise" : "logger-stack" },
    h("h2", {}, variantName === exercise.name ? exerciseName(exercise) : term(variantName)),
    !actions.compact && instruction &&
      h("p", { className: "exercise-instruction" }, guidance),
    !actions.compact && h("div", { className: "button-row" }, exercise.sets.map((item, position) =>
      button(t("Set " + item.ordinal, "第 " + item.ordinal + " 组"), () => visit(position), {
        "aria-current": position === index ? "step" : null
      }))),
    h("article", { className: "card target-display" },
      h("h3", {}, t("Set " + set.ordinal + " of " + exercise.sets.length,
        "第 " + set.ordinal + " 组，共 " + exercise.sets.length + " 组")),
      variantName !== exercise.name && h("p", { className: "muted" },
        t("Planned exercise: ", "计划动作：") + term(exercise.name)),
      targetNumber && h("strong", { className: "target-number" }, targetNumber),
      h("p", {}, exerciseTarget(exercise, true, !named)),
      resultDisplay, quickLog),
    h("details", { className: "card entry-fields set-editor",
      open: named || openSetEditor === editorKey || hasManualDraft || !targetAvailable(exercise)
        || exercise.kind === "hold" || exercise.kind === "jumps",
      onToggle: event => {
        if (!event.currentTarget.isConnected) return;
        if (event.currentTarget.open) openSetEditor = editorKey;
        else if (openSetEditor === editorKey) openSetEditor = null;
      } },
      editorHeading,
      variantField(session, editActions, exercise, set, actual),
      fieldsForSet(session, editActions, exercise, set, actual),
      noteField(session, editActions, exercise, set, actual),
      h("div", { className: "button-row" },
        actual.status !== "skipped" && button(t("Skip set", "跳过本组"), () => actions.update(draft => skipSet(draft, exercise, set))),
        actual.status && button(t("Clear set entry", "清除本组记录"), () => actions.update(draft => clearSet(draft, exercise, set))))),
    cue && h("details", { className: "form-tips" }, h("summary", {}, t("Form tips", "动作提示")),
      h("p", { className: "muted" }, translatedCue(cue))),
    actions.compact && instruction && h("details", { className: "form-tips" },
      h("summary", {}, t("Exercise guidance", "动作说明")),
      h("p", { className: "exercise-instruction" }, guidance)),
    named && actions.copyExercise && button(t("Copy exercise for Claude", "复制这项训练给 Claude"),
      () => actions.copyExercise(exercise.id)),
    end && (exercise.kind === "hold" || exercise.kind === "jumps") && h("article", { className: "card" },
      truthField(exercise.kind === "hold"
        ? t("All holds clean except flagged?", "除标记的组外，其他组的悬垂姿势是否标准？")
        : t("All landings soft and stable except flagged?", "除标记的次数外，其他落地是否都轻稳？"),
        exercise.kind === "hold" ? record.formConfirmation : record.landingConfirmation,
        value => actions.update(draft => {
          const entry = actualExercise(draft, exercise.id);
          const key = exercise.kind === "hold" ? "formConfirmation" : "landingConfirmation";
          entry[key] = value;
        }))),
    h("div", { className: actions.compact ? "compact-set-actions button-row" : "button-row" },
      index > 0 && button(t("Previous set", "上一组"), () => visit(index - 1)),
      !end && button(t("Next set", "下一组"), () => visit(index + 1), { className: "button-primary" }),
      end && next && button(t("Next exercise", "下一个动作"), () => actions.update(draft => {
        draft.cursor = openExercise(draft, next);
      }), { className: "button-primary" })));
}

const testOptions = [
  { kind: "pull-ups", name: "Strict pull-ups", count: 1, venue: "Bar", field: "strictReps", label: ["Strict reps", "标准动作次数"], integer: true },
  { kind: "long-jump", name: "Standing long jump", count: 3, venue: "Jump area", field: "distanceCm", label: ["Distance (cm)", "距离（厘米）"] },
  { kind: "sprint-50m", name: "50 m sprint", count: 2, venue: "track", field: "elapsedS", label: ["Time (s)", "用时（秒）"] }
];

function renderTests(session, actions) {
  return h("section", { className: "logger-stack" }, h("h2", {}, t("Tests", "测试")),
    testOptions.map(option => h("article", { className: "card" },
      h("h3", {}, term(option.name)),
      Array.from({ length: option.count }, (_, index) => {
        const id = option.kind + "-" + (index + 1);
        const find = draft => draft.actual.tests.find(test => test.id === id);
        const current = find(session);
        const key = "test/" + id;
        const change = (draft, value) => {
          if (value == null) {
            draft.actual.tests = draft.actual.tests.filter(attempt => attempt.id !== id);
          } else {
            const existing = find(draft);
            put(draft.actual.tests, "id", {
              id, kind: option.kind, status: "completed", venue: option.venue, ...existing,
              [option.field]: value
            });
          }
        };
        return h("fieldset", {},
          h("legend", {}, t("Attempt " + (index + 1), "第 " + (index + 1) + " 次尝试")),
          numberField(session, actions, key + "/value", t(...option.label), current?.[option.field],
            change, { integer: option.integer }),
          truthField(t("Valid attempt?", "这次测试有效吗？"), current?.valid, answer => actions.update(draft => {
            const latest = find(draft);
            if (latest) latest.valid = answer;
          })));
      }))));
}

export function renderLogger(session, actions) {
  const cursor = session.cursor;
  const planned = cursor?.view === "exercise" && session.snapshot.exercises.find(item => item.id === cursor.exerciseId);
  const exercise = planned && effectiveExercise(session,planned,planned.sets[cursor.setIndex ?? 0]?.id);
  const better = isBetterEdition() && !actions.compact;
  if (planned && isBetterEdition()) actions = {...actions,
    setTargetReps:(exerciseId,setId,count) => actions.update(draft => setSessionTarget(draft,exerciseId,setId,{reps:count})),
    setTargetWeight:(exerciseId,setId,value,unit,basis) => actions.update(draft => setSessionTarget(draft,exerciseId,setId,
      {target:value == null ? null : {value,unit,basis}})),
    previousExercise:actions.lookupHistory?.(liveExerciseId(exercise)),
    previewSwap:id=>previewSwap(session,planned.id,id),
    swapRemaining:canSwapRemaining(session,planned) ? (id,key) => actions.update(draft => swapRemaining(draft,planned.id,id,key)) : null};
  const sessionActions = () => h("div", {className:"workout-session-actions"},
    actions.pause && button(t("Pause workout","暂停训练"),actions.pause),
    button(t("Stop workout","停止训练"),actions.finish));
  const unfinished = unfinishedChestSet(session);
  const effort = session.ui?.liveEffort;
  const here = exercise && effort?.exerciseId === exercise.id ? effort : null;
  const currentSet = exercise?.sets?.[cursor?.setIndex ?? 0];
  const result = exercise && actualSet(session,exercise,currentSet);
  const place = exercise && stationForExercise(exercise,result ?? {venue:here?.venue});
  const working = effort?.phase === "active" || effort?.phase === "confirm";
  const liveStation = exercise && unfinished?.exerciseId === exercise.id;
  const useEquipmentConsole = cursor?.equipmentConsole || (here && here.setId === currentSet?.id) || result?.equipmentSelection;
  const station = exercise && !exercise.plannedName && isChestPress(exercise) && (liveStation || !useEquipmentConsole && !actions.compact && place.id === "chest-press");
  const open = view => actions.update(draft => { draft.cursor = view; });
  const resumeEffort = () => open(openExercise(session, session.snapshot.exercises.find(item => item.id === effort.exerciseId)));
  if (unfinished && exercise && !liveStation) {
    const chest = session.snapshot.exercises.find(item => item.id === unfinished.exerciseId);
    return h("div", {className:"card"}, button(t("Resume chest press set", "继续推胸训练"), () => open(openExercise(session, chest))),
      button(t("Workout overview","训练概览"),() => open(null)));
  }
  if (working && cursor && (exercise?.id !== effort.exerciseId || exercise.sets[cursor.setIndex]?.id !== effort.setId))
    return h("div", {className:"card"}, button(t("Resume unfinished effort", "继续未完成的训练"), resumeEffort),button(t("Workout overview","训练概览"),() => open(null)));
  const hasDraft = exercise && pendingSets(session).some(item => item.exerciseId === exercise.id);
  const switchEntry = view => actions.update(draft => {
    requireClear(draft,exercise.id);
    draft.cursor = view;
  });
  const wrapUp = exercise && !liveStation && !working ? hasDraft ? actions.finish : () => actions.update(draft => {
    requireClear(draft,exercise.id);
    const ended = (draft.ui ??= {}).endedExercises ??= [];
    if (draft.ui.liveEffort?.exerciseId === exercise.id) delete draft.ui.liveEffort;
    if (!ended.includes(exercise.id)) ended.push(exercise.id);
    draft.cursor = null;
  }) : null;
  const staged=exercise && session.ui?.setEntries?.[currentSet.id];
  const legacy=working || unfinished || here?.setId===currentSet?.id || session.ui?.chestPress?.[currentSet?.id];
  if (better && planned && currentSet) {
    const address=addressFor(session,planned.id,currentSet.id);
    actions={...actions,manualResult:()=>actions.update(draft=>{
      if (!manualEntry(draft,address)) throw new PendingSetError();
    })};
    if (ordinaryLift(exercise) && !working && !unfinished && legacy) {
      return h("div",{className:"card stack"},h("h1",{},exerciseName(exercise)),
        h("p",{},t("A previous draft has unsaved values.","早先的草稿中有未保存的数据。")),
        button(t("Continue entry","继续录入"),actions.manualResult,{className:"primary full"}),
        button(t("Review workout","核对训练记录"),actions.finish));
    }
  }
  const entry=better && planned && currentSet && !legacy && (ordinaryLift(exercise) || cursor.manualEntry || staged || result);
  if (entry) {
    const route=cursor.layout ?? (station ? "chest" : "station");
    const options={...actions,wrapUp};
    if (station && route!=="list") return renderChestStation(session,exercise,null,{
      ...options,nextStationId:nextWorkoutStation(session,exercise,currentSet),overview:()=>open(null),
      quick:pickPin=>renderSetEntry(session,options,planned,currentSet,{route:"chest",pickPin})});
    if (route==="list") return renderSetEntry(session,options,planned,currentSet).root;
    const selection=staged?.equipmentSelection ?? result?.equipmentSelection;
    actions.onStation(place,{route:"station",exerciseId:liveExerciseId(exercise),phase:"ready",demo:false,
      equipmentSetup:selection && equipmentSceneSetup(place.id,liveExerciseId(exercise),selection)});
    return renderLiveStation(session,{...options,quick:()=>renderSetEntry(session,options,planned,currentSet,{route:"station"})},
      exercise,cursor.setIndex ?? 0,{});
  }
  if (station && (!cursor.manual || liveStation)) {
    const next = session.snapshot.exercises[session.snapshot.exercises.indexOf(planned) + 1];
    return renderChestStation(session, exercise, unfinished, {
      ...actions, wrapUp, nextStationId:nextWorkoutStation(session,exercise,currentSet), overview: () => open(null),
      editSets: hasDraft ? actions.finish : () => switchEntry({ ...cursor, manual: true }),
      alternateEquipment: !unfinished && (hasDraft ? actions.finish : () => switchEntry({...cursor,manual:false,equipmentConsole:true})),
      nextExercise: next && (() => open(null))
    });
  }
  const timer = timerLogger(session, actions);
  actions = timer.actions;
  const hasRun = session.snapshot.run.mode !== "none";
  const showRun = hasRun && cursor?.view === "run";
  const showTests = cursor?.view === "tests";
  const overview = !showRun && !showTests && !exercise;
  if (overview && !actions.compact) {
    const items = session.snapshot.exercises;
    const destinations = items.map(item => {
      const position = openExercise(session, item);
      const actual = actualSet(session, item, item.sets[position.setIndex]);
      const current = effectiveExercise(session,item,item.sets[position.setIndex].id);
      const pendingSlot = item.sets.find(slot => !actualSet(session,item,slot));
      const nextPlan = pendingSlot && effectiveExercise(session,item,pendingSlot.id);
      const floorPlan = better && nextPlan && !unfinished && !effort ? nextPlan : current;
      const floorPosition = floorPlan === nextPlan ? {...position,setIndex:item.sets.indexOf(pendingSlot)} : position;
      return {id: item.id, original:item, nextPlan, name: exerciseName(floorPlan), go: () => open(floorPosition),
        place: stationForExercise(floorPlan, floorPlan === nextPlan ? null : actual),
        pending: !session.ui?.endedExercises?.includes(item.id) && item.sets.some(set => needsSetInput(session, item, set))};
    });
    if (hasRun) destinations.unshift({id: "legacy-run", name: t("Run", "跑步"), go: () => open({view: "run"}),
      place: stationForExercise("run"), pending: session.actual.run.scope !== "whole-run" &&
        session.snapshot.run.segments.some(segment => isUnrecorded(session.actual.run, segment))});
    const next = destinations.find(item => item.id === (unfinished?.exerciseId ?? effort?.exerciseId)) ?? destinations.find(item => item.pending);
    const others = destinations.filter(item => item !== next);
    const choose = (item, title = item.name) => button(title, item.go, {className: "floor-choice", "aria-label": title});
    const similar = item => {
      if (!better || !item.original || !item.nextPlan || !canSwapRemaining(session,item.original)) return null;
      const candidates = rankedAlternatives(liveExerciseId(item.nextPlan)).flatMap(match=>{
        const preview=previewSwap(session,item.id,match.id);
        return preview ? [{...match,preview}] : [];
      });
      if (!candidates.length) return null;
      return floorAlternatives(candidates,actions.gymInventory,match => {
          const id = match.id;
          const replacement = match.preview.rows[0].next;
          const name = exerciseName(replacement);
          const descriptionId = "swap-" + item.id + "-" + id;
          return h("button",{type:"button",className:"floor-choice","aria-label":name,"aria-describedby":descriptionId,
            onClick:() => actions.update(draft => {
              if (swapRemaining(draft,item.id,id,match.preview.key)) draft.cursor = null;
            })},h("strong",{},name),floorSwapDescription(match, descriptionId, replacement.target?.basis,match.preview));
        });
    };
    function otherChoices(item) {
      if(!better || !item.original || !item.nextPlan || !canSwapRemaining(session,item.original)) return null;
      const slot=item.original.sets.find(set=>!actualSet(session,item.original,set));
      const position={view:"exercise",exerciseId:item.id,setIndex:item.original.sets.indexOf(slot)};
      const label=effortName(item.nextPlan,slot.ordinal);
      return h("details",{className:"floor-other"},h("summary",{},t("Other options","其他选项")),
        others.length && item===next ? button(t("Do another planned exercise first","先做其他计划动作"),()=>{
          const list=document.querySelector("[data-gym-floor] .floor-list");
          if(list) {list.open=true;list.scrollIntoView({block:"nearest"});list.querySelector("button")?.focus();}
        }) : null,
        button(t("Enter a modified result","手动记录变更结果"),()=>open({...position,manual:true,manualChange:slot.id})),
        button(t("Skip ","跳过")+label,()=>actions.update(draft=>{
          const plan=draft.snapshot.exercises.find(p=>p.id===item.id);
          if(!canSwapRemaining(draft,plan) || actualSet(draft,plan,slot)) return;
          skipSet(draft,effectiveExercise(draft,plan,slot.id),slot);
        })));
    }
    const shared = h("div", {className: "floor-shared", hidden: true});
    const roomIds = new Set(destinations.map(item => item.place.room));
    const initialPlace = (next ?? destinations[0])?.place;
    actions.onFloor(initialPlace, station => {
      const matches = destinations.filter(item => item.place.id === station.id);
      if (matches.length === 1) matches[0].go();
      if (matches.length > 1) {
        shared.hidden = false;
        const title = h("h2", {tabIndex: -1}, t("Choose your exercise", "选择你的动作"));
        shared.replaceChildren(title, ...matches.map(item => choose(item, destinations.filter(other => other.name === item.name).length > 1
          ? `${destinations.indexOf(item) + 1}. ${item.name}` : item.name)));
        title.focus();
      }
      return matches.length > 0;
    });
    return h("section", {className: "floor-panel", "data-gym-floor": ""},
      h("div", {className: "floor-heading"},
        h("span", {className: "floor-session"}, t(`Session #${session.number}`, `第 ${session.number} 次训练`)),
        h("h1", {}, session.snapshot.workout?.name ?? term(session.day))),
      better && canUndoSwap(session) && button(t("Undo swap","撤销替换"),()=>{
        const key=JSON.stringify(session.ui.swapUndo);
        actions.update(draft=>{if(JSON.stringify(draft.ui?.swapUndo)===key) undoSwap(draft);});
      },{"data-undo-swap":""}),
      next && h("div", {className: "floor-next"},
        h("small", {}, t("Up next", "下一个动作") + " · " + t(next.place.name, next.place.zh)), choose(next),similar(next),otherChoices(next)),
      shared,
      others.length > 0 && h("details", {className: "floor-list"}, h("summary", {}, t("Workout exercises", "训练动作")),
        roomIds.size > 1 && h("label", {className: "field"}, t("View workout area", "查看训练所在区域"),
          h("select", {onChange: event => { shared.hidden = true; actions.lookAtRoom(event.target.value); }},
            GYM_ROOMS.filter(room => roomIds.has(room.id)).map(room =>
              h("option", {value: room.id, selected: room.id === initialPlace?.room}, t(room.name, room.zh))))),
        others.map(item => [choose(item),similar(item),otherChoices(item)])),
      !session.snapshot.workout && button(t("Log additional tests", "记录其他测试"), () => open({view: "tests"})),
      timer.mount,
      better ? button(t("Workout overview","训练概览"),actions.phoneOverview) : sessionActions());
  }
  if (!actions.compact && !overview) {
    const selection = exercise && (result ? result.equipmentSelection : priorEquipmentChoice(exercise,actualExercise(session,exercise.id),here));
    let setup = selection ? equipmentSceneSetup(place.id,liveExerciseId(exercise),selection) : null;
    if (place?.id === "treadmill") {
      for (const key of ["speedKmh","inclinePct"]) {
        const value = liveNumber(here?.fields[key],false,key === "inclinePct") ?? result?.[key];
        if (value != null) setup = {...(setup ?? {kind:"cardio"}),[key]:value};
      }
    }
    actions.onStation(place || (showRun ? stationForExercise("run") : null), {
      route:"station", demo:false, motionCue:null,
      exerciseId:exercise ? liveExerciseId(exercise) : null,
      effortLabel:exercise && currentSet ? effortName(exercise,currentSet.ordinal,undefined,exercise.setCount) : null,
      phase:here?.phase ?? "ready",
      nextStationId:exercise ? nextWorkoutStation(session,exercise,currentSet) : null,
      restCue: session.timer?.kind === "rest" && session.timer.key === currentSet?.id && remainingSeconds(session.timer) <= 10,
      equipmentSetup:setup,
      inclinePct:liveNumber(here?.fields.inclinePct,false,true) ?? result?.inclinePct
    });
  }
  const live = exercise && liveKind(exercise) && (!actions.compact && !cursor.manual || working);
  const choiceClass = actions.compact ? "compact-choice" : "card";
  return h("div", { className: actions.compact ? "logger-stack logger-compact" : "logger-stack" },
    cursor?.manualChange===currentSet?.id && currentSet && h("p",{className:"hint"},t("Your entry for this set will be marked modified.","此组的输入将标为已调整。")),
    !overview && button(better ? t("Gym","健身房") : t("Workout overview", "训练概览"), () => open(null)),
    station && cursor.manual && button(t("Back to chest press station", "返回推胸训练区"),
      () => open(openExercise(session, exercise))),
    showRun && renderRun(session, actions),
    showTests && renderTests(session, actions),
    live ? renderLiveStation(session, actions, exercise, cursor.setIndex ?? 0, {
      resume:resumeEffort,
      next:index => open(index < 0 ? null : {...cursor,setIndex:index}),
      manual:hasDraft ? actions.finish : () => switchEntry({...cursor,manual:true})
    }) : exercise && (simpleExercise(exercise) && !exercise.plannedName && !planned.sets.some(slot=>session.ui?.setVariations?.[slot.id]) ? renderSimpleExercise : renderExercise)(session, actions, exercise, cursor.setIndex ?? 0),
    exercise && !station && cursor.manual && !actions.compact && button(t("Back to live station","返回实时训练区"), () => open(openExercise(session, exercise))),
    exercise && !exercise.plannedName && isChestPress(exercise) && cursor.equipmentConsole && (!here || here.phase === "ready") && !result &&
      button(t("Use Versa chest press","使用 Versa 推胸机"),hasDraft ? actions.finish : () => actions.update(draft => {
        requireClear(draft,exercise.id);
        if (draft.ui?.liveEffort?.phase === "ready" && draft.ui.liveEffort.setId === currentSet.id) delete draft.ui.liveEffort;
        draft.cursor = {...cursor,equipmentConsole:false,manual:false};
      })),
    overview && h("section", { className: actions.compact ? "logger-stack compact-overview" : "logger-stack" },
      h("h2", {}, session.snapshot.workout?.name ?? t("Today's workout", "今日训练")),
      hasRun && h("article", { className: choiceClass },
        button(t("Run", "跑步"), () => open({ view: "run" })),
        stateChip(statusName(session.actual.run.status), session.actual.run.status)),
      session.snapshot.exercises.map(item => {
        const recorded = actualExercise(session, item.id)?.sets.length ?? 0;
        return h("article", { className: choiceClass },
          button(exerciseName(item), () => open(openExercise(session, item))),
          h("p", { className: "muted" }, t(recorded + " of " + item.sets.length + " sets recorded",
            "已记录 " + recorded + " 组，共 " + item.sets.length + " 组")));
      }),
      !session.snapshot.workout && button(t("Log additional tests", "记录其他测试"), () => open({ view: "tests" }))),
    wrapUp && (!better || !live) && button(t("Finish exercise here", "在此结束动作"), wrapUp, {className: "full"}),
    !overview ? [
      h("div", { className: "thumb-actions logger-footer timer-only" }, timer.mount),
      !better && sessionActions()
    ] : h("div", { className: "thumb-actions logger-footer" }, timer.mount,
      sessionActions()));
}

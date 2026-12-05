import { h } from "./dom.js";
import { setLine } from "./format.js";
import { exerciseInstruction } from "./model.js";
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
    const titles = { rest: "Rest", interval: "Interval", "warm-up": "Warm-up", recovery: "Recovery walk", "cool-down": "Cool-down" };
    const time = h("span", { className: "target-number", role: "timer", "aria-live": "off" });
    const status = h("span", { className: "muted", role: "status" });
    const change = seconds => update(draft => { draft.timer = adjustTimer(draft.timer, seconds); });
    const controls = h("div", { className: "button-row" },
      button("−15 s", () => change(-15), { "aria-label": "Subtract 15 seconds" }),
      button("+15 s", () => change(15), { "aria-label": "Add 15 seconds" }),
      button("Skip timer", () => update(draft => { draft.timer = skipTimer(draft.timer); })));
    const close = button("Dismiss timer", () => update(draft => { delete draft.timer; }));
    mount.replaceChildren(h("aside", { className: "card timer-card" },
      h("div", { className: "timer-title" },
        h("h3", {}, titles[timer.kind] + " timer"), status),
      time,
      h("p", { className: "muted" }, "Planned countdown " + clockText(timer.plannedSeconds)),
      controls, close));
    watchTimer(timer, seconds => {
      const state = timer.skippedAt != null ? "Skipped" : seconds > 0 ? "" : "Ready";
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
  const normal = String(raw ?? "").trim().replace(",", ".");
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
  const items = [["", "Not recorded"], ["yes", "Yes"], ["no", "No"]];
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
    case "warm-up": return "Warm-up";
    case "recovery": return "Recovery " + plan.ordinal;
    case "cool-down": return "Cool-down";
    case "interval": return "Interval " + plan.ordinal;
    default: return plan.name ?? "1000 m test";
  }
}

const asPlannedIds = run => run.asPlannedConfirmation?.plannedSegmentIds ?? [];
const segmentResult = (run, id) => run.segments.find(actual => actual.plannedSegmentId === id);
const isAuxiliary = plan => ["warm-up", "recovery", "cool-down"].includes(plan.kind);
const statusNames = {
  completed: "Completed", modified: "Modified", skipped: "Skipped", partial: "Partial", missing: "Not recorded"
};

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
    case "warm-up": return "5 min easy jog at 8–9 km/h";
    case "recovery": return "2 min walk at about 5 km/h";
    case "cool-down": return "3–5 min walk";
    case "interval": {
      const speed = plan.speedKmh == null ? "Speed not set" : plan.speedKmh + " km/h";
      return plan.distanceM + " m · " + speed + " · " + plan.inclinePct + "% incline";
    }
    default: return "1000 m time trial";
  }
}

const intervalEvents = [
  ["stopped", "Stopped or paused"],
  ["slowed", "Slowed down"],
  ["heldRails", "Held the rails"]
];

function intervalChoices(actual, save) {
  const choices = [
    ["", "Not recorded"],
    ["planned", "Tried the planned pace"],
    ["different", "Chose a different pace"]
  ];
  const intent = actual.attemptedAsPrescribed == null ? "" : actual.attemptedAsPrescribed ? "planned" : "different";
  const values = Object.fromEntries(intervalEvents.map(([key]) => [key, actual[key] ?? null]));
  function choose(key, value) {
    values[key] = value;
    paint();
    save({ [key]: value });
  }
  const items = intervalEvents.map(([key, label]) => {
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
      state.textContent = value == null ? "Not recorded" : value ? "Recorded" : "Did not happen";
    }
  }
  paint();
  return [
    h("label", { className: "field" }, "How did you start?",
      h("select", {
        onChange(event) {
          const value = event.currentTarget.value;
          save({ attemptedAsPrescribed: value === "" ? null : value === "planned" });
        }
      }, choices.map(([value, name]) => h("option", { value, selected: value === intent }, name)))),
    h("fieldset", { className: "interval-events" },
      h("legend", {}, "What happened?"),
      h("p", { className: "muted" }, "Choose all that apply. Leave anything you did not observe unrecorded."),
      items.map(item => item.row),
      button("None of these happened", () => {
        for (const [key] of intervalEvents) values[key] = false;
        paint();
        save({ ...values });
      }),
      h("details", {},
        h("summary", {}, "Record an individual answer"),
        intervalEvents.map(([key, label]) => h("div", { className: "button-row" },
          h("span", {}, label),
          button("No", () => choose(key, false), { "aria-label": label + ": no" }),
          button("Unknown", () => choose(key, null), { "aria-label": label + ": unknown" })))))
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
  const reason = input(session, actions, key + "/reason", "Reason or note", actual.reason, (draft, value) => {
    const stored = segmentResult(draft.actual.run, plan.id);
    if (stored) saveSegment(draft, plan, { ...stored, reason: value.trim() });
    else write(draft, { reason: value.trim() });
  });
  const getReason = draft => draft.inputs?.[key + "/reason"]?.trim();
  const name = segmentName(plan).toLowerCase();
  const closeEditor = draft => { delete draft.cursor?.runEditor; };
  const skip = draft => {
    const reason = getReason(draft);
    clearInputs(draft, key);
    saveSegment(draft, plan, { status: "skipped", ...(reason ? { reason } : {}) });
    closeEditor(draft);
  };
  const removal = h("details", {},
    h("summary", {}, "Remove or skip this entry"),
    h("p", { className: "muted" }, "Only replace or clear an entry if the recorded result is wrong."),
    h("div", { className: "button-row" },
      actual.status !== "skipped" && button(found ? "Replace result with skipped" : "Skip " + name,
        () => actions.update(skip)),
      found && button("Clear " + name + " entry", () => actions.update(draft => {
        clearInputs(draft, key);
        draft.actual.run.segments = draft.actual.run.segments.filter(segment => segment.plannedSegmentId !== plan.id);
        runStatus(draft);
        closeEditor(draft);
      }))));
  const actionsGroup = h("div", { className: "button-row" },
    button("Done editing", () => actions.update(closeEditor), { className: "button-primary" }));
  if (actual.status === "skipped") return h("div", { className: "entry-fields" }, reason, actionsGroup, removal);

  const editChoices = interval ? intervalChoices(actual,
    values => actions.update(draft => write(draft, values), { refresh: false })) : [];
  const test = plan.kind === "test";
  const measurements = [
    !aux && field("distanceM", "Actual distance (m)"),
    !interval && field(test ? "elapsedS" : "durationS", "Actual time (s)"),
    test && h("label", { className: "field" }, "Test venue",
      h("select", {
        onChange: event => {
          const value = event.currentTarget.value;
          actions.update(draft => write(draft, { venue: value || null }), { refresh: false });
        }
      }, [["", "Choose venue"], ["treadmill", "Treadmill"], ["track", "Track"]].map(([value, name]) =>
        h("option", { value, selected: value === (actual.venue ?? "") }, name)))),
    (aux || interval) && field("speedKmh", "Actual speed (km/h)"),
    field("inclinePct", "Actual incline (%)")
  ];
  return h("div", { className: "entry-fields" },
    editChoices,
    interval ? h("details", {}, h("summary", {}, "Add measurements"), measurements) : measurements,
    reason, actionsGroup, removal);
}

function stateChip(state, type) {
  return h("span", { className: "status-chip", "data-status": type }, state);
}

function logIntervalButton(actions, plan) {
  return button(segmentName(plan) + " as planned", () => actions.update(draft => logInterval(draft, plan)),
    { className: "button-primary" });
}

function segmentState(run, plan) {
  const actual = segmentResult(run, plan.id);
  const confirmed = asPlannedIds(run).includes(plan.id);
  const replaced = run.replacement?.covers.includes(plan.id);
  const state = replaced ? "Replaced" : confirmed ? "As planned" :
    statusNames[actual?.status] ?? "Not recorded";
  const type = replaced ? "modified" : confirmed ? "completed" : actual?.status ?? "missing";
  return { state, type };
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
    const { state, type } = segmentState(session.actual.run, plan);
    const label = segmentName(plan);
    const canTime = isAuxiliary(plan) && state !== "Replaced" && type !== "skipped";
    return h("div", { className: "run-segment" },
      h("div", { className: "meta-row" }, h("h4", {}, label), stateChip(state, type)),
      h("p", { className: "muted" }, runTarget(plan)),
      h("div", { className: "button-row" },
        button("Edit " + label.toLowerCase(), () => openSegment(actions, plan)),
        canTime && button("Start " + label.toLowerCase() + " timer",
        () => actions.update(draft => startRunTimer(draft, plan)),
          { disabled: session.timer?.key === plan.id && remainingSeconds(session.timer) > 0 })));
  });
}

function runHero(actions, current, total) {
  if (!current) return h("p", {}, "All intervals or tests have a result.");
  const interval = current.kind === "interval";
  const speed = current.speedKmh == null ? "Speed not set" : current.speedKmh + " km/h";
  return h("div", { className: "target-display card" },
    h("p", { className: "muted" }, interval ? "Interval " + current.ordinal + " of " + total : "Time trial"),
    h("strong", { className: "target-number" }, interval ? speed : current.distanceM + " m"),
    h("p", {}, interval ? current.distanceM + " m · " + current.inclinePct + "% incline" : "Track or treadmill"),
    h("div", { className: "thumb-actions" },
      interval && current.speedKmh > 0 && logIntervalButton(actions, current),
      button(interval && current.speedKmh > 0 ? "Change result" : interval ? "Log interval result" : "Log test result",
        () => openSegment(actions, current))),
    interval && current.speedKmh > 0 &&
      button("Start interval timer", () => actions.update(draft => startRunTimer(draft, current))));
}

function focusedRunEditor(session, actions, plan) {
  const { state, type } = segmentState(session.actual.run, plan);
  return h("article", { className: "card run-segment" },
    h("div", { className: "meta-row" },
      h("h3", { id: "run-change-title", tabIndex: -1 }, segmentName(plan) + " result"),
      stateChip(state, type)),
    h("p", { className: "muted" }, "Planned · " + runTarget(plan)),
    state === "Replaced" && h("p", { className: "muted" },
      "A separate result removes this segment from the replacement run."),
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
      h("p", {}, "For shin, knee or calf pain, the plan gives 20 min easy at 9–10 km/h."),
      button("Replace remaining intervals", () => actions.update(draft => {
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
    h("h3", {}, "Replacement run"),
    h("p", { className: "muted" }, "Replaces " + actual.covers.map(id =>
      segmentName(session.snapshot.run.segments.find(plan => plan.id === id))).join(", ")),
    input(session, actions, "replacement/activity", "Replacement activity", actual.activity, change("activity")),
    numeric("durationS", "Replacement time (s)"),
    numeric("speedKmh", "Replacement speed (km/h)"),
    numeric("inclinePct", "Replacement incline (%)"),
    numeric("distanceM", "Replacement distance (m)"),
    input(session, actions, "replacement/reason", "Replacement reason", actual.reason, change("reason")),
    button("Clear replacement", () => actions.update(draft => {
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
    return h("section", { className: "card" }, h("h2", {}, "Run"),
      h("p", {}, "Whole run skipped"),
      input(session, actions, "skip-run/reason", "Skip reason", run.reason, (draft, value) => {
        draft.actual.run.reason = value.trim();
      }),
      button("Resume run logging", () => actions.update(draft => {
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
    h("h2", {}, "Run"),
    editing ? focusedRunEditor(session, actions, editing) : runHero(actions, current, work.length),
    h("div", { className: "button-row" },
      (!started && warmup) && button("Start warm-up timer", () => actions.update(draft => startRunTimer(draft, warmup)),
        { disabled: session.timer?.key === warmup.id && remainingSeconds(session.timer) > 0 }),
      plans.some(unfinished) && button(started ? "Skip remaining run segments" : "Skip run",
        () => actions.update(skipRun))),
    h("details", { className: "card", open: !!run.replacement },
      h("summary", {}, "Change the run or add a skip reason"),
      renderReplacement(session, actions),
      input(session, actions, "skip-run/reason", "Skip reason (optional)", run.reason, () => {})),
    others.length > 0 && h("details", { className: "card" },
      h("summary", {}, work.some(plan => plan.kind === "interval") ? "Other intervals" : "Time trial"),
      segmentList(session, actions, others)),
    session.snapshot.run.cue && h("p", { className: "muted" }, session.snapshot.run.cue),
    h("article", { className: "card" },
      h("h3", {}, "Warm-up, recoveries and cool-down"),
      unconfirmed.length > 0 && h("p", { className: "muted" },
        "Confirm these only after you’ve done them: " + unconfirmed.map(segmentName).join(", ") + "."),
      button("Confirm warm-up, recoveries and cool-down",
        () => actions.update(confirmAuxiliary), { disabled: !unconfirmed.length }),
      confirmed.length > 0 && h("p", {}, confirmed.length + " confirmed as planned."),
      h("details", {}, h("summary", {}, "Timers and individual segments"),
        segmentList(session, actions, auxiliary.filter(plan => plan !== editing)))));
}

function actualExercise(session, id) {
  return session.actual.exercises.find(exercise => exercise.exerciseId === id);
}

const actualSet = (session, exercise, set) =>
  actualExercise(session, exercise.id)?.sets.find(item => item.plannedSetId === set.id);

function storeSet(session, exercise, set, values) {
  const actual = actualExercise(session, exercise.id);
  const entry = {
    ...values, plannedSetId: set.id, ordinal: set.ordinal
  };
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

function exerciseTarget(exercise) {
  const rest = exercise.restS;
  const duration = rest ? " · " + (rest.min === rest.max ? rest.min + " s rest" :
    rest.min + "–" + rest.max + " s rest · timer starts at " + rest.min + " s") : "";
  const target = exercise.target?.value;
  if (exercise.kind === "hold") return (target == null ? "Hold target not set" : target + " s hold") + duration;
  if (exercise.kind === "negatives") {
    const range = exercise.timeRangeS;
    return exerciseReps(exercise) + " reps · " + range.min + "–" + range.max +
      " s lowering · aim " + range.aim + " s" + duration;
  }
  if (!exercise.reps) return "Max strict reps" + duration;
  const { min, max, aim } = exercise.reps;
  const repText = min === max ? min + " reps" : min + "–" + max + " reps · aim " + aim;
  const loadText = exercise.target ?
    target == null ? " · Load target not set" : " · " + target + " " + exercise.target.unit +
      (exercise.target.basis ? " " + exercise.target.basis : "") : "";
  return repText + loadText + duration;
}

function completeManualSet(exercise, record) {
  const has = value => value != null && Number.isFinite(value);
  switch (exercise.kind) {
    case "hold": return has(record.holdS);
    case "assisted": return has(record.reps) && has(record.assistanceKg);
    case "jumps": return has(record.reps) && has(record.heightCm);
    case "sided":
      return sides.every(side => has(record.sides?.[side]?.reps) && has(record.sides?.[side]?.load?.value));
    default: return has(record.reps) && (!exercise.target || has(record.load?.value));
  }
}

function editSet(session, exercise, set, transform) {
  const current = actualSet(session, exercise, set);
  const prior = current?.status === "skipped" ? { reason: current.reason } : current;
  const reason = session.inputs?.["set/" + set.id + "/reason"]?.trim();
  const record = transform({
    exercise: exercise.name, equipment: exercise.equipment, ...prior, method: "entered", ...(reason ? { reason } : {})
  });
  const loadChanged = (value, target) => value != null && target != null && value !== target;
  const target = exercise.target?.value;
  const differentLoad = load => load?.value != null && target != null &&
    (load.unit !== exercise.target.unit || loadChanged(load.value, target));
  const compound = sides.some(side => differentLoad(record.sides?.[side]?.load));
  const altered = record.userModified || compound || record.exercise !== exercise.name ||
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
  return h("label", { className: "field" }, "Exercise performed",
    h("select", {
      onChange(event) {
        const name = event.currentTarget.value;
        actions.update(draft => changeSetVariant(draft, exercise, set, name));
      }
    }, options.map(({ name }) => h("option", { value: name, selected: name === (actual.exercise ?? exercise.name) }, name))));
}

function actualLoad(session, exercise, record, value, unit) {
  const variant = exercise.alternatives?.find(alternative => alternative.name === record.exercise);
  const variable = variant && session.snapshot.variables.find(candidate => candidate.id === variant.variableId);
  return {
    value, unit, basis: variable?.basis ?? exercise.target?.basis ?? null
  };
}

function loadFields(session, actions, exercise, set, actual, side) {
  const current = side ? actual.sides?.[side]?.load : actual.load;
  const name = side ? side + "/load" : "load";
  const key = "set/" + set.id + "/" + name;
  const unitKey = key + "/unit";
  const unit = session.inputs?.[unitKey] ?? current?.unit ??
    (actions.preferredLoadUnit === "lb" ? "lb" : "kg");
  const label = side === "left" ? "Left load" : side === "right" ? "Right load" : "Actual load";
  const assign = (draft, record, value, selectedUnit) => {
    const load = actualLoad(draft, exercise, record, value, selectedUnit);
    if (side) {
      const item = (record.sides ??= {})[side] ??= {};
      item.load = load;
    } else record.load = load;
  };
  const replacingUnit = current?.value != null && unit !== current.unit;
  return h("div", { className: "field-grid load-fields" },
    numberField(session, actions, key, label + " (" + unit + ")", replacingUnit ? null : current?.value, (draft, value) => {
      if (value == null && replacingUnit) return;
      editSet(draft, exercise, set, record => {
        assign(draft, record, value, draft.inputs?.[unitKey] ?? unit);
        return record;
      });
    }),
    h("label", { className: "field" }, label + " unit",
      h("select", {
        onChange(event) {
          const chosen = event.currentTarget.value;
          actions.update(draft => {
            const raw = draft.inputs ??= {};
            raw[unitKey] = chosen;
            delete raw[key];
          });
        }
      }, ["kg", "lb"].map(value => h("option", { value, selected: value === unit }, value)))),
    replacingUnit && h("p", { className: "muted" },
      "Recorded " + current.value + " " + current.unit + ". Enter a load in " + unit + " to replace it."));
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

function repField(session, actions, exercise, set, actual) {
  const minimum = Math.max(actual.qualifyingReps ?? 0, ...(actual.landingFlags ?? []).map(flag => flag.jump));
  return [
    editNumber(session, actions, exercise, set, "reps", "Actual reps", actual.reps, undefined,
      { integer: true, min: minimum > 0 ? minimum : null }),
    minimum > 0 && h("p", { className: "hint" }, exercise.kind === "jumps"
      ? `Jump ${minimum} already has a landing flag. Clear that flag before entering fewer reps.`
      : `You recorded ${minimum} clean reps. Change that count before entering fewer total reps.`)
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
        h("legend", {}, "Rep " + (index + 1)),
        editNumber(session, actions, exercise, set, "negative/" + index, "Actual lowering time (s)", current?.loweringS,
          (entry, value) => withRep(entry, "loweringS", value)),
        truthField("Clean lowering", current?.formClean, value => actions.update(draft => {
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
        ["hard", "unstable"].map(kind => button("Jump " + jump + " " + kind, () => actions.update(draft => {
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
        field("holdS", "Actual hold (s)"),
        exercise.id === "flexed-hang" && field("loweringS", "Actual lowering time (s)"),
        button(actual.formBreakFlag ? "Clear form break" : "Flag form break", () => actions.update(draft => {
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
        const label = side === "left" ? "Left" : "Right";
        return h("fieldset", {},
          h("legend", {}, label),
          loadFields(session, actions, exercise, set, actual, side),
          editNumber(session, actions, exercise, set, side + "/reps", label + " reps",
            sideActual?.reps, writeReps, { integer: true }));
      });
    case "assisted":
      return [
        field("assistanceKg", "Actual assistance (kg)"),
        repField(session, actions, exercise, set, actual),
        editNumber(session, actions, exercise, set, "qualifyingReps", "Clean reps at target lowering time",
          actual.qualifyingReps, (record, value) => {
            record.qualifyingReps = record.reps != null && value > record.reps ? null : value;
          }, { integer: true }),
        field("loweringS", "Actual lowering time (s)")
      ];
    case "jumps":
      return [
        field("heightCm", "Actual box height (cm)"),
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

let openSetEditor;

function renderExercise(session, actions, exercise, index) {
  const set = exercise.sets[index];
  const actual = actualSet(session, exercise, set) ?? {};
  const record = actualExercise(session, exercise.id);
  const visit = target => actions.update(draft => { draft.cursor.setIndex = target; });
  const advance = draft => {
    if (index + 1 < exercise.sets.length) draft.cursor.setIndex = index + 1;
  };
  const end = index === exercise.sets.length - 1;
  const next = session.snapshot.exercises[session.snapshot.exercises.indexOf(exercise) + 1];
  const targetNumber = exercise.target?.value != null ? exercise.target.value + " " + exercise.target.unit :
    exerciseReps(exercise) == null ? null : exerciseReps(exercise) + " reps";
  const variantName = actual.exercise ?? exercise.name;
  const variant = [exercise, ...(exercise.alternatives ?? []), ...(exercise.substitutions ?? [])]
    .find(option => option.name === variantName);
  const instruction = variant?.instruction ?? exerciseInstruction(exercise.id, variantName);
  const editorKey = `${session.id}/${set.id}`;
  const hasManualDraft = actual.method === "entered" && !completeManualSet(exercise, actual);
  const cue = variant?.cue ?? (variantName === exercise.name ? exercise.cue : null);
  const editorTitle = result => exercise.kind === "hold" ? "Hold time and form"
    : exercise.kind === "jumps" ? "Jump results and landings"
      : result?.status ? "Edit result" : targetAvailable(exercise) ? "Enter a different result" : "Enter your result";
  const editorHeading = h("summary", {}, editorTitle(actual));
  const resultLine = (result, exerciseRecord) => result?.status
    ? h("p", { className: "recorded-set" }, setLine(set.ordinal, result, exercise, exerciseRecord, false))
    : stateChip("Not recorded", "missing");
  const resultDisplay = h("div", {}, resultLine(actual, record));
  const quickLog = !actual.status && targetAvailable(exercise) ? h("div", { className: "thumb-actions" },
    button("Done as planned", () => actions.update(draft => {
      if (actualSet(draft, exercise, set)?.status) return;
      const reason = draft.inputs?.["set/" + set.id + "/reason"]?.trim();
      clearInputs(draft, "set/" + set.id);
      const entry = asPlanned(exercise);
      if (reason) entry.reason = reason;
      storeSet(draft, exercise, set, entry);
      startSetRest(draft, exercise, set);
      advance(draft);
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
  return h("section", { className: "logger-stack" },
    h("h2", {}, variantName),
    instruction && h("p", { className: "exercise-instruction" }, instruction),
    h("div", { className: "button-row" }, exercise.sets.map((item, position) =>
      button("Set " + item.ordinal, () => visit(position), {
        "aria-current": position === index ? "step" : null
      }))),
    h("article", { className: "card target-display" },
      h("h3", {}, "Set " + set.ordinal + " of " + exercise.sets.length),
      variantName !== exercise.name && h("p", { className: "muted" }, "Planned exercise: " + exercise.name),
      targetNumber && h("strong", { className: "target-number" }, targetNumber),
      h("p", {}, exerciseTarget(exercise)),
      resultDisplay, quickLog),
    h("details", { className: "card entry-fields set-editor",
      open: openSetEditor === editorKey || hasManualDraft || !targetAvailable(exercise)
        || exercise.kind === "hold" || exercise.kind === "jumps",
      onToggle: event => {
        if (!event.currentTarget.isConnected) return;
        if (event.currentTarget.open) openSetEditor = editorKey;
        else if (openSetEditor === editorKey) openSetEditor = null;
      } },
      editorHeading,
      variantField(session, editActions, exercise, set, actual),
      fieldsForSet(session, editActions, exercise, set, actual),
      input(session, editActions, "set/" + set.id + "/reason", "Set reason or note", actual.reason, (draft, text) => {
        const current = actualSet(draft, exercise, set);
        if (current) storeSet(draft, exercise, set, { ...current, reason: text.trim() });
      }),
      h("div", { className: "button-row" },
        actual.status !== "skipped" && button("Skip set", () => actions.update(draft => {
          const reason = draft.inputs?.["set/" + set.id + "/reason"]?.trim();
          clearInputs(draft, "set/" + set.id);
          storeSet(draft, exercise, set, { status: "skipped", ...(reason ? { reason } : {}) });
          clearSetRest(draft, set);
        })),
        actual.status && button("Clear set entry", () => actions.update(draft => {
          const entry = actualExercise(draft, exercise.id);
          entry.sets = entry.sets.filter(item => item.plannedSetId !== set.id);
          if (exercise.kind === "hold") entry.formConfirmation = null;
          if (exercise.kind === "jumps") entry.landingConfirmation = null;
          clearInputs(draft, "set/" + set.id);
          clearSetRest(draft, set);
        })))),
    cue && h("details", { className: "form-tips" }, h("summary", {}, "Form tips"), h("p", { className: "muted" }, cue)),
    end && (exercise.kind === "hold" || exercise.kind === "jumps") && h("article", { className: "card" },
      truthField(exercise.kind === "hold" ? "All holds clean except flagged?" : "All landings soft and stable except flagged?",
        exercise.kind === "hold" ? record.formConfirmation : record.landingConfirmation,
        value => actions.update(draft => {
          const entry = actualExercise(draft, exercise.id);
          const key = exercise.kind === "hold" ? "formConfirmation" : "landingConfirmation";
          entry[key] = value;
        }))),
    h("div", { className: "button-row" },
      index > 0 && button("Previous set", () => visit(index - 1)),
      !end && button("Next set", () => visit(index + 1), { className: "button-primary" }),
      end && next && button("Next exercise", () => actions.update(draft => {
        draft.cursor = { view: "exercise", exerciseId: next.id, setIndex: 0 };
      }), { className: "button-primary" })));
}

const testOptions = [
  { kind: "pull-ups", name: "Strict pull-ups", count: 1, venue: "Bar", field: "strictReps", label: "Strict reps", integer: true },
  { kind: "long-jump", name: "Standing long jump", count: 3, venue: "Jump area", field: "distanceCm", label: "Distance (cm)" },
  { kind: "sprint-50m", name: "50 m sprint", count: 2, venue: "track", field: "elapsedS", label: "Time (s)" }
];

function renderTests(session, actions) {
  return h("section", { className: "logger-stack" }, h("h2", {}, "Tests"),
    testOptions.map(option => h("article", { className: "card" },
      h("h3", {}, option.name),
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
          h("legend", {}, "Attempt " + (index + 1)),
          numberField(session, actions, key + "/value", option.label, current?.[option.field],
            change, { integer: option.integer }),
          truthField("Valid attempt?", current?.valid, answer => actions.update(draft => {
            const latest = find(draft);
            if (latest) latest.valid = answer;
          })));
      }))));
}

export function renderLogger(session, actions) {
  const timer = timerLogger(session, actions);
  actions = timer.actions;
  const cursor = session.cursor;
  const exercise = cursor?.view === "exercise" && session.snapshot.exercises.find(item => item.id === cursor.exerciseId);
  const open = view => actions.update(draft => { draft.cursor = view; });
  return h("div", { className: "logger-stack" },
    cursor && button("Workout overview", () => open(null)),
    cursor?.view === "run" && renderRun(session, actions),
    cursor?.view === "tests" && renderTests(session, actions),
    exercise && renderExercise(session, actions, exercise, cursor.setIndex ?? 0),
    (!cursor || (!exercise && !["run", "tests"].includes(cursor.view))) && h("section", { className: "logger-stack" },
      h("h2", {}, "Today's workout"),
      h("article", { className: "card" },
        button("Run", () => open({ view: "run" })),
        stateChip(statusNames[session.actual.run.status] ?? "Not recorded", session.actual.run.status)),
      session.snapshot.exercises.map(item => {
        const recorded = actualExercise(session, item.id)?.sets.length ?? 0;
        return h("article", { className: "card" },
          button(item.name, () => open({ view: "exercise", exerciseId: item.id, setIndex: 0 })),
          h("p", { className: "muted" }, recorded + " of " + item.sets.length + " sets recorded"));
      }),
      button("Log additional tests", () => open({ view: "tests" }))),
    cursor ? [
      h("div", { className: "thumb-actions logger-footer timer-only" }, timer.mount),
      button("Review workout", actions.finish, { className: "full" })
    ] : h("div", { className: "thumb-actions logger-footer" }, timer.mount,
      button("Review workout", actions.finish, { className: "button-primary" })));
}

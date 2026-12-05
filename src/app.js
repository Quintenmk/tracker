import { h } from "./dom.js";
import { openDatabase, readState, StaleStateError, writeState } from "./db.js";
import {
  acceptSuggestion, baselineRunSpeed, createState, declineSuggestion, evaluateClosedWeeks,
  finishSession, listSuggestions, recordBaselineTest, recordTestAttempts, SCORE_STANDARD, setVariable,
  pauseSession, resumeSession, settlePain, startSession, trainingSchedule
} from "./model.js";
import { renderLogger } from "./logger.js";
import { formatClaude, formatHistory } from "./format.js";
import { renderProgress } from "./progress.js";
import { decodeBackup, editSession, encodeBackup, replaceState, resetState } from "./records.js";
import { primeTimerAudio, stopWatchingTimer, watchTimer } from "./timer.js";
import { renderHistoricalEditor, renderHistorySets } from "./history.js";
import { renderInformation } from "./info.js";

const main = document.querySelector("#app");
const nav = document.querySelector("#navigation");
const saveState = document.querySelector("#save-state");
const offlineState = document.querySelector("#offline-state");
const updateNotice = document.querySelector("#update-notice");
const actionStatus = document.querySelector("#action-status");
const days = [["Push", 6], ["Pull", 5], ["Legs", 6]];
let db;
let saved;
let view = "home";
let openSessionId;
let backupCandidate;
let resetStep = 0;
let onboardingStep = 0;
let completedSession;
let waitingWorker;
let reloadRequested = false;
let actionMessageTimer;
let saveQueue = Promise.resolve();
let failedChanges = [];

function field(label, control) {
  return h("label", { className: "field" }, h("span", {}, label), control);
}

function button(text, onClick, className = "") {
  return h("button", { type: "button", className, onClick }, text);
}

function localDate(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, "0")).join("-");
}

function go(next, { preserveScroll = false } = {}) {
  if (next !== "detail") completedSession = null;
  if (next !== "settings") { backupCandidate = null; resetStep = 0; }
  view = next;
  show();
  if (!preserveScroll) window.scrollTo(0, 0);
}

function feedback(pattern = 12) {
  navigator.vibrate?.(pattern);
}

function requestDeviceStorage() {
  navigator.storage?.persist?.().catch(() => {});
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#f3f5ef" : "#101311";
}

function setStatus(message, failed = false) {
  saveState.classList.toggle("save-error", failed);
  saveState.replaceChildren(message);
}

function announce(message) {
  clearTimeout(actionMessageTimer);
  actionStatus.hidden = false;
  actionStatus.textContent = message;
  actionMessageTimer = setTimeout(() => { actionStatus.hidden = true; }, 2500);
}

function save(change, { refresh = true, after } = {}) {
  const action = { change, refresh, after };
  const apply = async () => {
    if (failedChanges.length) {
      failedChanges.push(action);
      return;
    }
    setStatus("Saving…");
    try {
      saved = await writeState(db, saved.version, state => {
        change(state);
        return state;
      });
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError || error.name === "BackupError") {
        setStatus(error.message, true);
        return;
      }
      failedChanges.push(action);
      setStatus(error instanceof StaleStateError
        ? "Another tab saved newer data." : "Save failed. Your last saved workout is safe.", true);
      saveState.append(" ", button("Retry", async () => {
        const latest = await readState(db).catch(() => null);
        if (latest) saved = latest;
        const pending = failedChanges;
        failedChanges = [];
        for (const queued of pending) save(queued.change, queued);
      }));
      return;
    }
    setStatus("Saved on device");
    after?.();
    if (refresh) show();
  };
  saveQueue = saveQueue.then(apply);
  return saveQueue;
}

function changeDraft(change, options) {
  const id = saved.state.draft?.id;
  if (!id) return;
  return save(state => {
    if (state.draft?.id === id) change(state.draft);
  }, options);
}

function painReports(state) {
  return state.painReports.filter(report => !report.settledDate).map(report => {
    const date = h("input", { type: "date", value: localDate(), max: localDate(), min: report.sourceDate, required: true });
    const controls = h("form", { onSubmit: event => {
      event.preventDefault();
      if (date.checkValidity()) save(next => settlePain(next, report.id, date.value));
    } }, field("Date pain settled", date), h("button", { type: "submit" }, "Confirm settlement"));
    return h("details", { className: "card" },
      h("summary", {}, "Mark pain settled"),
      h("p", {}, `Open pain report: ${report.location} since session #${report.sourceNumber} (${report.sourceDate}).`),
      controls);
  });
}

function home(state) {
  const last = state.sessions.reduce((latest, item) =>
    !latest || item.trainingDate > latest.trainingDate ||
      (item.trainingDate === latest.trainingDate && item.number > latest.number) ? item : latest, null);
  const recommended = days[(days.findIndex(([day]) => day === last?.day) + 1) % days.length][0];
  const openDraft = update => {
    const activeId = state.draft?.id;
    primeTimerAudio();
    requestDeviceStorage();
    save(next => {
      if (next.draft?.id === activeId) update(next);
    }, { after: () => { feedback(); go("workout"); } });
  };
  const nextDay = day => openDraft(next => {
    if (next.draft) pauseSession(next);
    startSession(next, day);
  });
  const resume = id => openDraft(next => {
    if (!next.pausedDrafts?.some(draft => draft.id === id)) return;
    if (next.draft) pauseSession(next);
    resumeSession(next, id);
  });
  const schedule = trainingSchedule(state);
  const pending = listSuggestions(state).filter(item => item.status === "pending").length;
  const chosen = state.draft?.day ?? recommended;
  const entries = h("div", { className: "stack" }, days.map(([day, count]) => h("button", {
    className: "day-card", type: "button", "aria-label": state.draft ? `Pause and start ${day}` : `Start ${day}`,
    onClick: () => nextDay(day)
  }, h("strong", {}, day), h("span", {}, day === recommended ? "Suggested" : "Start"),
  h("small", {}, `Run + ${day === "Pull" && state.settings.pullUpPhase > 1 ? count + 1 : count} exercises`))));
  const paused = [...(state.pausedDrafts ?? [])].sort((a, b) => b.number - a.number);
  return h("div", {}, h("h1", {}, "Workout"),
    h("section", { className: "hero card" },
      h("div", { className: "meta-row" }, h("span", { className: "eyebrow" }, state.draft ? "In progress" : "Next suggested"),
        h("span", { className: "muted" }, `Training week ${schedule.week}`)),
      h("h2", { className: "hero-day" }, chosen),
      state.draft ? h("p", {}, `Session #${state.draft.number} · ${state.draft.trainingDate}`) : null,
      state.draft ? button("Resume workout", () => { primeTimerAudio(); go("workout"); }, "primary") : null),
    schedule.testWeek ? h("section", { className: "banner", "aria-label": "Test week" },
      h("strong", {}, "Test week"), h("p", {}, schedule.testDue ? "The first workout this week starts with a 1000 m test." :
        "The 1000 m test has a session this week. Additional workouts use your regular intervals.")) : null,
    h("section", { className: "workout-choice", "aria-label": "Choose a workout" },
      h("h2", {}, state.draft ? "Start another workout" : "Choose today’s workout"),
      h("p", { className: "muted" }, state.draft ?
        "Choose any day. Your current workout will be saved here as paused." :
        "Choose any day, including one you’ve already trained this week."),
      entries),
    paused.length ? h("section", { className: "workout-choice" }, h("h2", {}, "Paused workouts"),
      h("div", { className: "stack" }, paused.map(draft => h("button", {
        type: "button", className: "day-card", onClick: () => resume(draft.id),
        "aria-label": `Resume ${draft.day} session ${draft.number}`
      }, h("strong", {}, draft.day), h("span", {}, "Resume"),
      h("small", {}, `#${draft.number} · ${draft.trainingDate}`))))) : null,
    painReports(state),
    h("div", { className: "buttons" }, button(`Suggestions · ${pending} pending`, () => go("suggestions"), "full")));
}

const intro = [
  ["Your workout, set by set", "Tracker records Push, Pull and Legs, including the run. Your workouts stay on this device."],
  ["Log in one tap", "Tap Done as planned when the target matches. Enter any changes, and mark skipped work explicitly."],
  ["Start with an optional test", "A 1000 m test can suggest a run speed. You can enter baseline results later in Settings."]
];

function finishSetup() {
  requestDeviceStorage();
  save(state => { state.settings.onboardingComplete = true; }, { after: () => go("home") });
}

function onboarding() {
  const [title, body] = intro[onboardingStep];
  return h("section", { className: "onboarding" },
    h("span", { className: "eyebrow" }, `Getting started · ${onboardingStep + 1} of 3`),
    h("h1", {}, title), h("p", { className: "card hero" }, body),
    h("div", { className: "buttons" }, onboardingStep > 0 ? button("Back", () => { onboardingStep--; go("onboarding"); }) : null,
      button(onboardingStep === 2 ? "Set starting values" : "Continue", () => {
        if (onboardingStep === 2) go("setup");
        else { onboardingStep++; go("onboarding"); }
      }, "primary")));
}

function numericText(input) {
  const text = input.trim().replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
}

function incompleteSet(exercise, result) {
  if (!result || !result.status || result.status === "missing") return true;
  if (result.status === "skipped") return false;
  if (exercise.kind === "hold") return result.holdS == null;
  if (exercise.kind === "sided") {
    return ["left", "right"].some(side => {
      const measurement = result.sides?.[side];
      return measurement?.status !== "skipped" && (measurement?.reps == null || measurement.load?.value == null);
    });
  }
  if (result.reps == null) return true;
  if (exercise.kind === "assisted") return result.assistanceKg == null && result.exercise === exercise.name;
  if (exercise.kind === "jumps") return result.heightCm == null;
  return exercise.target && result.load?.value == null;
}

function reviewMissing(session) {
  const { actual, snapshot } = session;
  const { run } = actual;
  const covered = new Set([
    ...run.segments.map(item => item.plannedSegmentId),
    ...(run.asPlannedConfirmation?.plannedSegmentIds ?? []),
    ...(run.replacement?.covers ?? [])
  ]);
  const missingRun = run.scope === "whole-run" ? 0
    : snapshot.run.segments.filter(segment => !covered.has(segment.id)).length;
  const missing = [];
  if (missingRun) missing.push(`${missingRun} planned run segment${missingRun === 1 ? "" : "s"} not recorded.`);
  for (const [index, exercise] of snapshot.exercises.entries()) {
    const logged = actual.exercises[index];
    const sets = exercise.sets.filter(plan =>
      incompleteSet(exercise, logged?.sets.find(result => result.plannedSetId === plan.id)));
    if (sets.length) missing.push(`${exercise.name} · missing set data for ${sets.map(s => s.ordinal).join(", ")}.`);
    if (exercise.kind === "hold" && logged?.sets.some(set => set.holdS != null && !set.formBreakFlag)
      && logged.formConfirmation !== true) missing.push(`${exercise.name} · form confirmation not recorded.`);
    if (exercise.kind === "jumps" && logged?.sets.some(set => set.reps > 0) && logged.landingConfirmation !== true) {
      missing.push(`${exercise.name} · landing confirmation not recorded.`);
    }
  }
  return missing;
}

function review(state) {
  const session = state.draft;
  const data = session.actual;
  const notes = h("textarea", { value: data.notes ?? "", onInput: event => {
    const value = event.target.value;
    changeDraft(draft => { draft.actual.notes = value || null; }, { refresh: false });
  } });
  const report = h("select", { onChange: event => {
    const reported = ({ yes: true, no: false })[event.target.value] ?? null;
    changeDraft(draft => { draft.actual.pain = { ...draft.actual.pain, reported }; });
  } }, h("option", { value: "" }, "Not recorded"), h("option", { value: "no" }, "No"), h("option", { value: "yes" }, "Yes"));
  report.value = data.pain?.reported === true ? "yes" : data.pain?.reported === false ? "no" : "";
  const savedFields = session.inputs ?? {};
  const measure = (key, valid) => h("input", {
    type: "text", inputMode: key === "effort" ? "numeric" : "decimal",
    value: savedFields[key] ?? data[key] ?? "",
    onInput: event => {
      const raw = event.target.value;
      const value = numericText(raw);
      changeDraft(draft => {
        (draft.inputs ??= {})[key] = raw;
        draft.actual[key] = value !== null && valid(value) ? value : null;
      }, { refresh: false });
    }
  });
  const missing = reviewMissing(session);
  function finish() {
    save(next => {
      finishSession(next);
      evaluateClosedWeeks(next);
    }, { after: () => {
      completedSession = session.id;
      feedback([18, 45, 28]);
      openSessionId = session.id;
      go("detail");
    } });
  }
  return h("div", {}, h("h1", {}, "Review workout"),
    h("p", { className: "muted" }, `${session.day} · Session #${session.number}`),
    missing.length ? h("details", { className: "card warning" },
      h("summary", {}, "Missing results"), h("ul", {}, missing.map(item => h("li", {}, item)))) : null,
    h("section", { className: "card" },
      field("Session effort (1–10)", measure("effort", v => Number.isInteger(v) && v >= 1 && v <= 10)),
      field("Bodyweight (kg)", measure("bodyweightKg", v => v > 0)),
      field("Pain reported", report),
      data.pain?.reported === true ? [
        field("Pain location", h("input", { value: data.pain.location ?? "", onInput: event => {
          const value = event.target.value;
          changeDraft(draft => { draft.actual.pain.location = value; }, { refresh: false });
        } })),
        field("Pain related to", (() => {
          const control = h("select", { onChange: event => {
            const value = event.target.value;
            changeDraft(draft => { draft.actual.pain.relatedItem = value || null; }, { refresh: false });
          } }, h("option", { value: "" }, "Not recorded"), h("option", { value: "run" }, "Run"), h("option", { value: "strength work" }, "Strength work"));
          control.value = data.pain.relatedItem ?? "";
          return control;
        })())
      ] : null,
      field("Notes", notes)),
    painReports(state),
    h("div", { className: "buttons" },
      button("Back to workout", () => go("workout")),
      button(missing.length ? "Finish with missing data" : "Finish workout", finish, "primary")));
}

function historyList(state) {
  const ordered = [...state.sessions].sort((a, b) => b.trainingDate.localeCompare(a.trainingDate) || b.number - a.number);
  return h("div", {}, h("h1", {}, "History"),
    ordered.length ? h("div", { className: "stack" }, ordered.map(session => h("button", {
      type: "button", className: "day-card", onClick: () => { openSessionId = session.id; go("detail"); }
    }, h("strong", {}, session.day), h("span", {}, `#${session.number}`),
    h("small", {}, session.trainingDate)))) : h("p", { className: "muted" }, "Finished workouts appear here."));
}

function showHistoryText(markdown, session) {
  const article = h("article", { className: "card history-content" });
  let list;
  const lines = markdown.split("\n");
  const from = lines.indexOf("### Context");
  let inExercises = false;
  for (const line of lines.slice(Math.max(from, 0))) {
    if (line.startsWith("**Actions**")) continue;
    if (line === "### Exercises") {
      article.append(renderHistorySets(session));
      inExercises = true;
      list = null;
      continue;
    }
    if (line.startsWith("### ")) inExercises = false;
    if (inExercises) continue;
    if (line.startsWith("- ")) {
      if (!list) { list = h("ul"); article.append(list); }
      list.append(h("li", {}, line.slice(2)));
      continue;
    }
    list = null;
    const heading = /^(#{1,4}) (.+)$/.exec(line);
    if (heading) article.append(h(`h${Math.min(heading[1].length + 1, 5)}`, {}, heading[2]));
    else if (line.trim()) article.append(h("p", {}, line.replace(/^\*\*(.+)\*\*$/, "$1")));
  }
  return article;
}

function historyDetail(state) {
  const session = state.sessions.find(item => item.id === openSessionId);
  if (!session) return historyList(state);
  const fallback = h("div");
  function showText(text) {
    const field = h("textarea", { readOnly: true, value: text, rows: 14, "aria-label": "Claude export text" });
    fallback.replaceChildren(field);
    field.focus();
    field.select();
  }
  const doCopy = async () => {
    const text = formatClaude(session);
    try {
      await navigator.clipboard.writeText(text);
      announce("Workout copied");
    } catch {
      showText(text);
      announce("Select and copy the workout text.");
    }
  };
  return h("div", {}, button("All workouts", () => go("history")),
    completedSession === session.id ? h("section", { className: "card hero completion" },
      h("span", { className: "completion-icon", "aria-hidden": "true" }, "✓"),
      h("div", {}, h("h2", {}, "Workout saved"), h("p", {}, "Ready to copy or share."))) : null,
    h("h1", {}, session.day),
    h("p", { className: "muted" }, `${session.trainingDate} · Session #${session.number} · Plan ${session.planVersion}`),
    h("div", { className: "buttons" }, button("Copy for Claude", doCopy, "primary"),
      button("Share", async () => {
        const text = formatClaude(session);
        if (!navigator.share) { showText(text); return; }
        try { await navigator.share({ text }); }
        catch (error) { if (error.name !== "AbortError") showText(text); }
      }), button("Edit workout", () => go("edit"))),
    fallback, showHistoryText(formatHistory(session), session));
}

function historyEditor(state) {
  const entry = state.sessions.find(item => item.id === openSessionId);
  if (!entry) return historyList(state);
  return renderHistoricalEditor(entry, {
    cancel: () => go("detail"),
    save: (actual, reason) => save(next => {
      const current = next.sessions.find(item => item.id === entry.id);
      if (!current || current.revision !== entry.revision) {
        throw new RangeError("This workout changed in another tab. Open the latest version to edit it.");
      }
      editSession(next, entry.id, actual, { reason });
    }, { after: () => go("detail") })
  });
}

function selectSetting(value, options, onChange) {
  const control = h("select", { onChange: event => onChange(event.target.value) },
    options.map(([key, name]) => h("option", { value: key }, name)));
  control.value = value;
  return control;
}

function targetCards(state) {
  return state.settings.variables.map(variable => {
    const target = h("input", { type: "text", inputMode: "decimal", value: variable.value ?? "",
      placeholder: "Not set", onChange: event => {
        const raw = event.target.value;
        const value = numericText(raw);
        if (raw.trim() && (value === null || (variable.unit !== "kg" && value === 0))) {
          event.target.value = variable.value ?? "";
          setStatus("Enter a value in the displayed unit.", true);
          return;
        }
        save(next => setVariable(next, variable.id, { value }), { refresh: false });
      } });
    const step = h("input", { type: "text", inputMode: "decimal", value: variable.step ?? "", onChange: event => {
      const raw = event.target.value;
      const value = numericText(raw);
      if (raw.trim() && !(value > 0)) { event.target.value = variable.step ?? ""; return; }
      save(next => setVariable(next, variable.id, { step: value }), { refresh: false });
    } });
    const equipment = variable.unit === "kg" || variable.unit === "cm";
    const availableKey = variable.unit === "cm" ? "availableCm" : "availableKg";
    const fixedStep = variable.unit === "cm" || variable.id === "pull-up-assistance";
    return h("div", { className: "card" },
      h("h3", {}, variable.name),
      field(`Target (${variable.unit}${variable.basis ? ` · ${variable.basis}` : ""})`, target),
      equipment ? h("details", {}, h("summary", {}, "Equipment progression"),
        fixedStep ? null : field("Available step (kg)", step),
        field(`Available settings (${variable.unit}, comma separated)`, h("input", {
          type: "text", value: variable[availableKey]?.join(", ") ?? "", onChange: event => {
            const raw = event.target.value;
            const values = raw.trim() ? raw.split(",").map(numericText) : [];
            if (values.some(value => value === null)) {
              event.target.value = variable[availableKey]?.join(", ") ?? "";
              setStatus("Enter available settings separated by commas.", true);
              return;
            }
            save(next => setVariable(next, variable.id, { [availableKey]: [...new Set(values)] }), { refresh: false });
          }
        }))) : null);
  });
}

function suggestionsInbox(state) {
  const suggestions = listSuggestions(state);
  function describe(item) {
    const variable = state.settings.variables.find(v => v.id === item.variableId);
    return `${variable?.name ?? "Pull-up phase"} · ${item.from} → ${item.to}${item.unit ? " " + item.unit : ""}`;
  }
  const nextDay = item => item.variableId === "run-speed" ? "Next workout"
    : `Next ${item.day ?? "Pull"} workout`;
  const cards = entries => entries.map(item => h("article", { className: "card" },
    h("h2", {}, describe(item)),
    h("p", { className: "muted" },
      `${item.sourceNumber == null ? "Fitness test" : "Session #" + item.sourceNumber} · ${item.sourceDate} · ${item.status}`),
    h("p", {}, item.evidence),
    item.nextWorkout ? h("p", {}, item.nextWorkout)
      : h("p", {}, `${nextDay(item)} takes the new target if accepted.`),
    item.status === "pending" ? h("div", { className: "buttons" },
      button("Accept", () => save(next => acceptSuggestion(next, item.id)), "primary"),
      button("Dismiss", () => save(next => declineSuggestion(next, item.id)))) : null));
  const pending = suggestions.filter(item => item.status === "pending");
  const previous = suggestions.filter(item => item.status !== "pending");
  return h("div", {}, button("Back to Home", () => go("home")), h("h1", {}, "Suggestions"),
    pending.length ? cards(pending) : h("p", { className: "muted" }, "No pending suggestions."),
    previous.length ? h("details", {}, h("summary", {}, "Earlier decisions"), cards(previous)) : null);
}

function settings(state) {
  const selectVariant = (key, options) => selectSetting(state.settings.variants[key], options,
    value => save(next => { next.settings.variants[key] = value; }, { refresh: false }));
  return h("div", {}, h("h1", {}, "Plan & settings"),
    h("section", { className: "card" }, h("h2", {}, "Preferences"),
      field("Theme", selectSetting(state.settings.theme ?? "dark", [["dark", "Dark"], ["light", "Light"]],
        value => save(next => { next.settings.theme = value; }, { refresh: false, after: () => applyTheme(value) }))),
      field("Default unit for manual lift entries", selectSetting(state.settings.loadUnit ?? "kg",
        [["kg", "Kilograms (kg)"], ["lb", "Pounds (lb)"]],
        value => save(next => { next.settings.loadUnit = value; }, { refresh: false }))),
      h("p", { className: "muted" }, "Plan targets use metric units. A change to this preference applies to new manual entries.")),
    h("section", { className: "card" }, h("h2", {}, "Exercise variants"),
      field("Push press", selectVariant("chest", [["flat-bench", "Flat bench"], ["chest-press", "Machine chest press"]])),
      field("Legs squat", selectVariant("squat", [["back-squat", "Back squat"], ["goblet-squat", "Goblet squat"]]))),
    h("section", {}, h("h2", {}, "Starting values"), h("p", { className: "muted" }, "Targets apply to workouts started after saving."),
      targetCards(state)),
    testPanel(state), backupPanel());
}

function startingSetup(state) {
  return h("section", {}, h("h1", {}, "Starting values"),
    h("p", { className: "muted" }, "Enter values you know. Leave the other targets blank and fill them in whenever you like."),
    h("div", { className: "buttons" }, button("Open Tracker", finishSetup, "primary")),
    h("details", {}, h("summary", {}, "Optional baseline tests"), testPanel(state)),
    targetCards(state), button("Finish setup", finishSetup, "primary full"));
}

function testPanel(state) {
  const duration = h("input", { type: "number", min: ".1", step: "any", inputMode: "decimal", required: true });
  const date = h("input", { type: "date", value: localDate(), max: localDate(), required: true });
  const venue = h("select", {}, h("option", { value: "treadmill" }, "Treadmill at 1% incline"),
    h("option", { value: "track" }, "Track"));
  const starting = h("input", { type: "checkbox" });
  const calculated = h("span");
  duration.addEventListener("input", () => {
    const speed = baselineRunSpeed(duration.valueAsNumber);
    calculated.textContent = speed === null ? "" : ` Calculated target ${speed} km/h.`;
  });
  const scoreStandard = h("select", { onChange: event => {
    const value = event.target.value || null;
    save(next => { next.settings.selectedScoreStandard = value; }, { refresh: false });
  } }, h("option", { value: "" }, "None"), h("option", { value: SCORE_STANDARD }, SCORE_STANDARD));
  scoreStandard.value = state.settings.selectedScoreStandard ?? "";
  const canSet = state.settings.variables.find(v => v.id === "run-speed").value === null;
  return h("section", { className: "card" }, h("h2", {}, "Fitness tests"),
    field("Optional score standard", scoreStandard),
    button("View the men’s reference standards", () => go("info")),
    h("details", {}, h("summary", {}, "Record a baseline 1000 m run"),
      h("form", { onSubmit: event => {
        event.preventDefault();
        const time = duration.valueAsNumber;
        const target = baselineRunSpeed(time);
        if (target === null || !date.value) return;
        const test = {
          kind: "run-1000m", status: "completed", distanceM: 1000, elapsedS: time,
          date: date.value, venue: venue.value, ...(venue.value === "treadmill" ? { inclinePct: 1 } : {})
        };
        const accept = starting.checked;
        save(next => {
          recordBaselineTest(next, test);
          if (accept && next.settings.variables.find(v => v.id === "run-speed").value === null) {
            setVariable(next, "run-speed", { value: target });
          }
        });
      } },
      field("Test date", date), field("Where you ran", venue), field("Time at exactly 1000 m (seconds)", duration),
      canSet ? h("p", {}, h("label", {}, starting, " Use the calculated starting run speed."), calculated)
        : h("p", { className: "hint" }, calculated),
      h("button", { type: "submit" }, "Save 1000 m test"))),
    standaloneTest("pull-ups", "Strict pull-ups", "Strict reps", "strictReps", 1, { allowZero: true }),
    standaloneTest("long-jump", "Standing long jump", "Distance (cm)", "distanceCm", 3),
    standaloneTest("sprint-50m", "50 m track sprint", "Time (seconds)", "elapsedS", 2, { venue: "track" }));
}

function standaloneTest(kind, name, measurement, key, count, { allowZero = false, venue } = {}) {
  const date = h("input", { type: "date", value: localDate(), max: localDate(), required: true });
  const entries = Array.from({ length: count }, () => {
    const value = h("input", { type: "number", min: allowZero ? "0" : ".01",
      step: allowZero ? "1" : "any", inputMode: allowZero ? "numeric" : "decimal" });
    const skip = h("input", { type: "checkbox", onChange: event => { value.disabled = event.target.checked; } });
    return { value, skip };
  });
  const feedback = h("p", { className: "hint", role: "status" });
  return h("details", {}, h("summary", {}, name),
    h("form", { onSubmit: event => {
      event.preventDefault();
      const attempts = entries.flatMap(({ value, skip }, index) => {
        const common = { kind, date: date.value, ordinal: index + 1, ...(venue ? { venue } : {}) };
        if (skip.checked) return [{ ...common, status: "skipped" }];
        return value.value ? [{ ...common, status: "completed", [key]: value.valueAsNumber }] : [];
      });
      if (!attempts.length) { feedback.textContent = "Enter a result or mark an attempt skipped."; return; }
      save(next => recordTestAttempts(next, attempts));
    } },
    field("Test date", date), entries.map(({ value, skip }, index) =>
      h("fieldset", {}, h("legend", {}, `Attempt ${index + 1}`),
        field(measurement, value), h("label", {}, skip, " Skipped"))),
    feedback, h("button", { type: "submit" }, `Save ${name.toLowerCase()} test`)));
}

function backupPanel() {
  const notice = h("p", { className: "hint", role: "status" });
  const download = button("Download JSON backup", async () => {
    await saveQueue;
    if (failedChanges.length) { notice.textContent = "Resolve the pending save before backing up."; return; }
    const content = encodeBackup(saved.state);
    const objectUrl = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    h("a", { href: objectUrl, download: `workouts-${localDate()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  });
  const picker = h("input", { type: "file", accept: ".json,application/json",
    onChange: async event => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        backupCandidate = decodeBackup(await file.text());
        show();
      } catch {
        backupCandidate = null;
        notice.textContent = "The file is not a valid Workout tracker backup.";
      }
    } });
  const backup = backupCandidate;
  const reset = () => save(next => resetState(next), { after: () => {
    backupCandidate = null;
    resetStep = 0;
    onboardingStep = 0;
    go("onboarding");
  } });
  return h("section", { className: "card" }, h("h2", {}, "Backup"), download, field("Choose JSON backup", picker), notice,
    backup ? h("div", {},
      h("p", {}, `Backup preview · ${backup.sessions.length} finished, ${backup.draft ? 1 : 0} in progress, and ${backup.pausedDrafts?.length ?? 0} paused. Restoring replaces workouts and settings on this device.`),
      h("div", { className: "buttons" }, button("Cancel restore", () => { backupCandidate = null; show(); }),
        button("Replace with this backup", () => {
          if (backupCandidate !== backup) return;
          save(next => replaceState(next, backup), { after: () => {
            backupCandidate = null;
            go(saved.state.draft ? "workout" : "home");
          } });
        }, "danger"))) : null,
    h("section", { className: "card" }, h("h3", {}, "Reset device data"),
      resetStep === 0 ? button("Reset all data", () => { resetStep = 1; show(); }, "danger") : [
        h("p", { className: "warning" }, resetStep === 1
          ? "Reset clears every workout, draft, suggestion and setting on this device. Download a backup first."
          : "Confirm permanent deletion on this device."),
        h("div", { className: "buttons" },
          button("Cancel reset", () => { resetStep = 0; show(); }),
          resetStep === 1 ? button("Continue to reset", () => { resetStep = 2; show(); }, "danger")
            : button("Delete all Tracker data", reset, "danger"))
      ]));
}

function show() {
  const state = saved.state;
  applyTheme(state.settings.theme);
  if (!state.draft) stopWatchingTimer();
  else if (view !== "workout") watchTimer(state.draft.timer, () => {});
  if (!state.draft && ["workout", "review"].includes(view)) view = "home";
  const pages = {
    home, history: historyList, detail: historyDetail, edit: historyEditor, settings, review,
    progress: renderProgress, info: renderInformation, suggestions: suggestionsInbox, onboarding, setup: startingSetup,
    workout: () => renderLogger(state.draft, {
      update: changeDraft, finish: () => go("review"), preferredLoadUnit: state.settings.loadUnit ?? "kg"
    })
  };
  main.replaceChildren(pages[view](state));
  nav.hidden = ["onboarding", "setup"].includes(view);
  nav.replaceChildren(...[
    ["home", "Home", "⌂"], ["workout", "Workout", "▶"], ["history", "History", "≡"],
    ["progress", "Progress", "↗"], ["info", "Info", "ⓘ"], ["settings", "Settings", "⚙"]
  ].filter(([page]) => page !== "workout" || state.draft).map(([page, label, icon]) => h("button", {
    type: "button", "aria-current": view === page ||
      (page === "history" && ["detail", "edit"].includes(view)) || (page === "workout" && view === "review") ? "page" : null,
    onClick: () => { if (page === "workout") primeTimerAudio(); go(page); }
  }, h("span", { className: "nav-icon", "aria-hidden": "true" }, icon), label)));
  renderUpdate();
}

function renderUpdate() {
  updateNotice.hidden = !waitingWorker || !saved || !!saved.state.draft || ["onboarding", "setup", "edit"].includes(view);
  if (updateNotice.hidden) return;
  updateNotice.replaceChildren(h("div", { className: "banner" },
    h("p", { role: "status" }, "New version available"),
    button("Reload", async () => {
      await saveQueue;
      const current = await readState(db).catch(() => null);
      if (!current || current.state.draft || failedChanges.length || !waitingWorker) return;
      reloadRequested = true;
      waitingWorker.postMessage({ type: "ACTIVATE_UPDATE" });
    })));
}

async function prepareOffline() {
  try {
    if (!navigator.serviceWorker) throw new Error("Service worker unavailable");
    const registration = await navigator.serviceWorker.getRegistration()
      ?? await navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" });
    const reportWaiting = () => {
      if (!registration.waiting || !navigator.serviceWorker.controller) return;
      waitingWorker = registration.waiting;
      renderUpdate();
    };
    const observe = () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", reportWaiting);
    };
    registration.addEventListener("updatefound", observe);
    observe();
    reportWaiting();
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloadRequested) location.reload();
    });
    await navigator.serviceWorker.ready;
    offlineState.textContent = "Ready offline";
  } catch {
    offlineState.textContent = "Offline setup unavailable";
  }
}

try {
  db = await openDatabase();
  saved = await readState(db);
  if (!saved) {
    try { saved = await writeState(db, null, createState); }
    catch (error) {
      if (!(error instanceof StaleStateError)) throw error;
      saved = await readState(db);
    }
  }
  if (saved.state.draft) view = "workout";
  else if (!saved.state.settings.onboardingComplete && !saved.state.sessions.length
    && saved.state.settings.variables.every(item => item.value == null)) view = "onboarding";
  document.querySelector(".wordmark").addEventListener("click", event => {
    event.preventDefault();
    go(["onboarding", "setup"].includes(view) ? "onboarding" : "home");
  });
  setStatus("Saved on device");
  show();
  const evaluated = structuredClone(saved.state);
  evaluateClosedWeeks(evaluated);
  if (JSON.stringify(evaluated) !== JSON.stringify(saved.state)) {
    save(state => evaluateClosedWeeks(state));
  }
} catch (error) {
  main.replaceChildren(h("h1", {}, "Could not open workouts"), h("p", {}, error.message),
    button("Try again", () => location.reload()));
}
prepareOffline();

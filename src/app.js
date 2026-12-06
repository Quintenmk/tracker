import { h } from "./dom.js";
import { openDatabase, readState, StaleStateError, writeState } from "./db.js";
import {
  acceptSuggestion, baselineRunSpeed, createState, declineSuggestion, evaluateClosedWeeks,
  finishSession, listSuggestions, recordBaselineTest, recordTestAttempts, SCORE_STANDARD, setVariable,
  pauseSession, removePausedSession, resumeSession, settlePain, startSession, trainingSchedule
} from "./model.js";
import { DEFAULT_PROGRAM_ID, getProgramSettings, selectedProgram } from "./programs.js";
import { closePrograms, renderPrograms } from "./program-ui.js";
import { renderLogger } from "./logger.js";
import { formatClaude, formatHistory, historyHeadings } from "./format.js";
import { renderProgress } from "./progress.js";
import {
  decodeBackup, editSession, encodeBackup, encodeWorkoutTransfer, importWorkoutTransfer, replaceState, resetState
} from "./records.js";
import { primeTimerAudio, stopWatchingTimer, watchTimer } from "./timer.js";
import { renderHistoricalEditor, renderHistorySets } from "./history.js";
import { renderInformation } from "./info.js";
import { activeLanguage, editionLanguage, isChinese, t } from "./i18n.js";
import { term } from "./terms.js";

const main = document.querySelector("#app");
const nav = document.querySelector("#navigation");
const saveState = document.querySelector("#save-state");
const offlineState = document.querySelector("#offline-state");
const updateNotice = document.querySelector("#update-notice");
const actionStatus = document.querySelector("#action-status");
const days = [["Push", 6], ["Pull", 5], ["Legs", 6]];
const watchMode = new URLSearchParams(location.search).get("watch") === "1";
document.documentElement.dataset.watch = String(watchMode);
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
let offlineStatus = "preparing";
let removePausedId;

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
  if (next !== "home") removePausedId = null;
  if (view === "programs" && next !== "programs") closePrograms();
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

function updateOfflineStatus() {
  offlineState.textContent = {
    preparing: t("Preparing offline", "正在准备离线功能"),
    ready: t("Ready offline", "可离线使用"),
    unavailable: t("Offline setup unavailable", "无法启用离线功能")
  }[offlineStatus];
}

function applyLanguage(preference) {
  const language = preference ?? editionLanguage();
  document.documentElement.lang = language;
  document.title = t("Tracker", "训练记录");
  document.querySelector("#brand-name").textContent = document.title;
  document.querySelector(".wordmark").setAttribute("aria-label", t("Tracker home", "训练记录首页"));
  nav.setAttribute("aria-label", t("Main", "主导航"));
  updateNotice.setAttribute("aria-label", t("Tracker update", "应用更新"));
  updateOfflineStatus();
}

function languageSetting() {
  const control = selectSetting(activeLanguage(), [["en", "English"], ["zh-CN", "简体中文"]],
    value => save(next => { next.settings.language = value; }));
  return field(t("Language", "语言"), control);
}

function announce(message) {
  clearTimeout(actionMessageTimer);
  actionStatus.hidden = false;
  actionStatus.textContent = message;
  actionMessageTimer = setTimeout(() => { actionStatus.hidden = true; }, 2500);
}

function displayError(error, chineseFallback) {
  const detail = term(error.message);
  return isChinese() && detail === error.message && !/\p{Script=Han}/u.test(detail) ? chineseFallback : detail;
}

function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function save(change, { refresh = true, after } = {}) {
  const action = { change, refresh, after };
  const apply = async () => {
    if (failedChanges.length) {
      failedChanges.push(action);
      return;
    }
    setStatus(t("Saving…", "正在保存…"));
    try {
      saved = await writeState(db, saved.version, state => {
        change(state);
        return state;
      });
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError || error.name === "BackupError") {
        setStatus(displayError(error, "无法保存这次修改，请检查填写内容。"), true);
        return;
      }
      failedChanges.push(action);
      setStatus(error instanceof StaleStateError
        ? t("Another tab saved newer data.", "另一个标签页已保存较新的数据。") : t("Save failed. Your last saved workout is safe.", "保存失败。上次保存的训练记录仍在。"), true);
      saveState.append(" ", button(t("Retry", "重试"), async () => {
        const latest = await readState(db).catch(() => null);
        if (latest) saved = latest;
        const pending = failedChanges;
        failedChanges = [];
        for (const queued of pending) save(queued.change, queued);
      }));
      return;
    }
    if (activeLanguage() !== (saved.state.settings.language ?? editionLanguage())) applyLanguage(saved.state.settings.language);
    setStatus(t("Saved on device", "已保存到此设备"));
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
    } }, field(t("Date pain settled", "疼痛缓解日期"), date), h("button", { type: "submit" }, t("Confirm settlement", "确认已缓解")));
    return h("details", { className: "card" },
      h("summary", {}, t("Mark pain settled", "标记疼痛已缓解")),
      h("p", {}, t(`Open pain report: ${report.location} since session #${report.sourceNumber} (${report.sourceDate}).`,
        `尚未缓解的疼痛：${report.location}，从第 ${report.sourceNumber} 次训练（${report.sourceDate}）开始。`)),
      controls);
  });
}

function home(state) {
  const program = selectedProgram(state);
  const custom = program.id !== DEFAULT_PROGRAM_ID;
  const profile = getProgramSettings(state, program.id);
  const programDays = custom
    ? days.map(([day]) => [day, program.days[day].exercises.length]).filter(([day, count]) => count || program.days[day].run)
    : days;
  const last = state.sessions.filter(item => (item.snapshot.program?.id ?? DEFAULT_PROGRAM_ID) === program.id).reduce((latest, item) =>
    !latest || item.trainingDate > latest.trainingDate ||
      (item.trainingDate === latest.trainingDate && item.number > latest.number) ? item : latest, null);
  const recommended = programDays[(programDays.findIndex(([day]) => day === last?.day) + 1) % programDays.length]?.[0];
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
  const entries = h("div", { className: "stack" }, programDays.map(([day, count]) => h("button", {
    className: "day-card", type: "button", "aria-label": state.draft
      ? t(`Pause and start ${day}`, `暂停当前训练并开始${term(day)}日`) : t(`Start ${day}`, `开始${term(day)}日`),
    onClick: () => nextDay(day)
  }, h("strong", {}, term(day)), h("span", {}, day === recommended ? t("Suggested", "建议") : t("Start", "开始")),
  watchMode ? null : h("small", {}, [
    !custom || program.days[day].run ? t("Run", "跑步") : null,
    count ? t(`${day === "Pull" && !custom && profile.pullUpPhase > 1 ? count + 1 : count} exercises`,
      `${day === "Pull" && !custom && profile.pullUpPhase > 1 ? count + 1 : count} 个动作`) : null
  ].filter(Boolean).join(" + ")))));
  const paused = [...(state.pausedDrafts ?? [])].sort((a, b) => b.number - a.number);
  const programName = custom ? program.name : t("Original Push / Pull / Legs", "原始推 / 拉 / 腿计划");
  const openPrograms = button(t("Programs", "训练计划"), () => go("programs"));
  return h("div", {}, h("h1", {}, t("Workout", "训练")),
    h("div", { className: "program-choice" }, h("span", {}, programName), openPrograms),
    chosen ? h("section", { className: "hero card" },
      h("div", { className: "meta-row" }, h("span", { className: "eyebrow" }, state.draft ? t("In progress", "进行中") : t("Next suggested", "建议下次训练")),
        h("span", { className: "muted" }, t(`Training week ${schedule.week}`, `训练第 ${schedule.week} 周`))),
      h("h2", { className: "hero-day" }, term(chosen)),
      state.draft ? h("p", {}, t(`Session #${state.draft.number} · ${state.draft.trainingDate}`,
        `第 ${state.draft.number} 次训练 · ${state.draft.trainingDate}`)) : null,
      state.draft ? button(t("Resume workout", "继续训练"), () => { primeTimerAudio(); go("workout"); }, "primary") : null) : null,
    !watchMode && schedule.testWeek ? h("section", { className: "banner", "aria-label": t("Test week", "测试周") },
      h("strong", {}, t("Test week", "测试周")), h("p", {}, schedule.testDue ? t("The first run this week is a 1000 m test.", "本周第一次跑步是 1000 米测试。") :
        t("The 1000 m test has a session this week. Additional workouts use your regular intervals.", "本周已有训练安排了 1000 米跑测试。其他训练照常进行间歇跑。"))) : null,
    h("section", { className: "workout-choice", "aria-label": t("Choose a workout", "选择训练") },
      h("h2", {}, state.draft ? t("Start another workout", "开始另一项训练") : t("Choose today’s workout", "选择今天的训练")),
      watchMode ? null : h("p", { className: "muted" }, state.draft ?
        t("Choose any day. Your current workout will be saved here as paused.", "可任选一项。当前训练将保存为暂停状态。") :
        t("Choose any day, including one you’ve already trained this week.", "可任选一项，也可以重复本周已经做过的训练。")),
      programDays.length ? entries : h("p", {}, t("Add exercises to a day in Programs to start a workout.", "请先在「训练计划」中给某天添加动作。"))),
    paused.length ? h("section", { className: "workout-choice" }, h("h2", {}, t("Paused workouts", "暂停的训练")),
      h("div", { className: "stack" }, paused.map(draft => h("div", { className: "paused-workout" }, h("button", {
          type: "button", className: "day-card", onClick: () => resume(draft.id),
          "aria-label": t(`Resume ${draft.day} session ${draft.number}`, `继续${term(draft.day)}日 · 第 ${draft.number} 次训练`)
        }, h("strong", {}, term(draft.day)), h("span", {}, t("Resume", "继续")),
        h("small", {}, [draft.snapshot.program?.name, `#${draft.number} · ${draft.trainingDate}`].filter(Boolean).join(" · "))),
        removePausedId === draft.id ? h("div", { className: "paused-confirm" },
          h("p", {}, t("Discard this paused workout and its logged sets?", "要丢弃这次暂停的训练及已记录的组吗？")),
          h("div", { className: "buttons" },
            button(t("Keep workout", "保留训练"), () => { removePausedId = null; show(); }),
            button(t("Discard paused workout", "丢弃暂停的训练"), () => save(next => removePausedSession(next, draft.id),
              { after: () => { removePausedId = null; announce(t("Paused workout discarded", "已丢弃暂停的训练")); } }), "danger")))
          : button(t("Remove", "移除"), () => { removePausedId = draft.id; show(); },
            "paused-remove"))))) : null,
    watchMode ? null : painReports(state),
    watchMode ? button(t("Settings", "设置"), () => go("settings"), "full")
      : h("div", { className: "buttons" }, button(t(`Suggestions · ${pending} pending`, `建议 · ${pending} 条待处理`), () => go("suggestions"), "full")));
}

const intro = () => [
  [t("Your workout, set by set", "逐组记录你的训练"), t("Tracker records Push, Pull and Legs, including the run. Your workouts stay on this device.", "记录推、拉、腿训练和跑步。训练数据保存在此设备上。")],
  [t("Log as you train", "边练边记"), t("Enter the weight and reps you used for each set. Tap Done as planned for intervals or exercises that offer it.", "每组填写实际重量和次数。间歇跑或有此选项的动作可点「按计划完成」。")],
  [t("Start with an optional test", "可选：先做一次测试"), t("A 1000 m test can suggest a run speed. You can enter baseline results later in Settings.", "1000 米跑测试可以帮你设定起始跑速，也可以稍后在「设置」里补录。")]
];

function finishSetup() {
  requestDeviceStorage();
  save(state => { state.settings.onboardingComplete = true; }, { after: () => go("home") });
}

function onboarding() {
  if (watchMode) return h("section", {},
    h("h1", {}, t("Watch mode", "手表模式")),
    languageSetting(),
    button(t("Open Tracker", "开始使用"), finishSetup, "primary full"));
  const [title, body] = intro()[onboardingStep];
  return h("section", { className: "onboarding" },
    h("span", { className: "eyebrow" }, t(`Getting started · ${onboardingStep + 1} of 3`, `使用入门 · ${onboardingStep + 1}/3`)),
    h("h1", {}, title), h("p", { className: "card hero" }, body), languageSetting(),
    h("div", { className: "buttons" }, onboardingStep > 0 ? button(t("Back", "返回"), () => { onboardingStep--; go("onboarding"); }) : null,
      button(onboardingStep === 2 ? t("Set starting values", "设置起始目标") : t("Continue", "继续"), () => {
        if (onboardingStep === 2) go("setup");
        else { onboardingStep++; go("onboarding"); }
      }, "primary")));
}

function numericText(input) {
  const text = input.trim().normalize("NFKC").replace(",", ".");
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
  if (missingRun) missing.push(t(`${missingRun} planned run segment${missingRun === 1 ? "" : "s"} not recorded.`,
    `还有 ${missingRun} 个跑步环节未记录。`));
  for (const [index, exercise] of snapshot.exercises.entries()) {
    const logged = actual.exercises[index];
    const sets = exercise.sets.filter(plan =>
      incompleteSet(exercise, logged?.sets.find(result => result.plannedSetId === plan.id)));
    if (sets.length) {
      const numbers = sets.map(s => s.ordinal);
      missing.push(t(`${exercise.name} · missing set data for ${numbers.join(", ")}.`,
        `${term(exercise.name)} · 第 ${numbers.join("、")} 组记录不完整。`));
    }
    if (exercise.kind === "hold" && logged?.sets.some(set => set.holdS != null && !set.formBreakFlag)
      && logged.formConfirmation !== true) missing.push(t(`${exercise.name} · form confirmation not recorded.`,
        `${term(exercise.name)} · 未确认动作是否规范。`));
    if (exercise.kind === "jumps" && logged?.sets.some(set => set.reps > 0) && logged.landingConfirmation !== true) {
      missing.push(t(`${exercise.name} · landing confirmation not recorded.`, `${term(exercise.name)} · 未确认落地情况。`));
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
  } }, h("option", { value: "" }, t("Not recorded", "未记录")), h("option", { value: "no" }, t("No", "否")), h("option", { value: "yes" }, t("Yes", "是")));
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
  return h("div", {}, h("h1", {}, t("Review workout", "核对训练记录")),
    h("p", { className: "muted" }, t(`${session.day} · Session #${session.number}`, `${term(session.day)}日 · 第 ${session.number} 次训练`)),
    missing.length ? h("details", { className: "card warning" },
      h("summary", {}, t("Missing results", "还未填写的项目")), h("ul", {}, missing.map(item => h("li", {}, item)))) : null,
    h("section", { className: "card" },
      field(t("Session effort (1–10)", "本次训练强度感受（1–10）"), measure("effort", v => Number.isInteger(v) && v >= 1 && v <= 10)),
      field(t("Bodyweight (kg)", "体重（公斤）"), measure("bodyweightKg", v => v > 0)),
      field(t("Pain reported", "本次是否出现疼痛"), report),
      data.pain?.reported === true ? [
        field(t("Pain location", "疼痛部位"), h("input", { value: data.pain.location ?? "", onInput: event => {
          const value = event.target.value;
          changeDraft(draft => { draft.actual.pain.location = value; }, { refresh: false });
        } })),
        field(t("Pain related to", "疼痛发生于"), (() => {
          const control = h("select", { onChange: event => {
            const value = event.target.value;
            changeDraft(draft => { draft.actual.pain.relatedItem = value || null; }, { refresh: false });
          } }, h("option", { value: "" }, t("Not recorded", "未记录")), h("option", { value: "run" }, t("Run", "跑步")), h("option", { value: "strength work" }, t("Strength work", "力量训练")));
          control.value = data.pain.relatedItem ?? "";
          return control;
        })())
      ] : null,
      field(t("Notes", "备注"), notes)),
    painReports(state),
    h("div", { className: "buttons" },
      button(t("Back to workout", "返回训练"), () => go("workout")),
      button(missing.length ? t("Finish with missing data", "保留未填项并结束训练") : t("Finish workout", "结束训练"), finish, "primary")));
}

function historyList(state) {
  const ordered = [...state.sessions].sort((a, b) => b.trainingDate.localeCompare(a.trainingDate) || b.number - a.number);
  return h("div", {}, h("h1", {}, t("History", "历史")),
    ordered.length ? h("div", { className: "stack" }, ordered.map(session => h("button", {
      type: "button", className: "day-card", onClick: () => { openSessionId = session.id; go("detail"); }
    }, h("strong", {}, term(session.day)), h("span", {}, `#${session.number}`),
    h("small", {}, [session.snapshot.program?.name, session.trainingDate].filter(Boolean).join(" · ")))))
      : h("p", { className: "muted" }, t("Finished workouts appear here.", "完成的训练会显示在这里。")));
}

function showHistoryText(markdown, session) {
  const article = h("article", { className: "card history-content" });
  let list;
  const lines = markdown.split("\n");
  const { context, exercises, actions } = historyHeadings();
  const from = lines.indexOf(context);
  let inExercises = false;
  for (const line of lines.slice(Math.max(from, 0))) {
    if (line.startsWith(actions)) continue;
    if (line === exercises) {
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
    const field = h("textarea", { readOnly: true, value: text, rows: 14, "aria-label": t("Claude export text", "可复制给 Claude 的训练记录") });
    fallback.replaceChildren(field);
    field.focus();
    field.select();
  }
  const doCopy = async () => {
    const text = formatClaude(session);
    try {
      await navigator.clipboard.writeText(text);
      announce(t("Workout copied", "已复制训练记录"));
    } catch {
      showText(text);
      announce(t("Select and copy the workout text.", "请选择并复制训练记录文本。"));
    }
  };
  const doTransfer = async () => {
    const file = new File([encodeWorkoutTransfer(session)], `tracker-workout-${session.trainingDate}-${session.number}.json`,
      { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (error) { if (error.name === "AbortError") return; }
    }
    downloadFile(file, file.name);
  };
  return h("div", {}, button(t("All workouts", "所有训练"), () => go("history")),
    completedSession === session.id ? h("section", { className: "card hero completion" },
      h("span", { className: "completion-icon", "aria-hidden": "true" }, "✓"),
      h("div", {}, h("h2", {}, t("Workout saved", "训练已保存")), h("p", {}, t("Ready to copy or share.", "现在可以复制或分享。")))) : null,
    h("h1", {}, term(session.day)),
    session.snapshot.program ? h("p", {}, session.snapshot.program.name) : null,
    h("p", { className: "muted" }, t(`${session.trainingDate} · Session #${session.number} · Plan ${session.planVersion}`,
      `${session.trainingDate} · 第 ${session.number} 次训练 · 计划版本 ${session.planVersion}`)),
    h("div", { className: "buttons" }, button(t("Copy for Claude", "复制给 Claude"), doCopy, "primary"),
      button(t("Share", "分享"), async () => {
        const text = formatClaude(session);
        if (!navigator.share) { showText(text); return; }
        try { await navigator.share({ text }); }
        catch (error) { if (error.name !== "AbortError") showText(text); }
      }), button(t("Edit workout", "编辑训练记录"), () => go("edit")),
      button(t("Send workout file", "发送单次训练文件"), doTransfer)),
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
        throw new RangeError(t("This workout changed in another tab. Open the latest version to edit it.", "这次训练已在另一标签页修改。请打开最新记录后再编辑。"));
      }
      editSession(next, entry.id, actual, { reason });
    }, { after: () => go("detail") })
  });
}

function selectSetting(value, options, onChange) {
  const control = h("select", { onChange: event => onChange(event.target.value) },
    options.map(([key, name]) => h("option", { value: key }, term(name))));
  control.value = value;
  return control;
}

function targetCards(state) {
  const program = selectedProgram(state);
  const programId = program.id;
  const slots = Object.values(program.days);
  const targetIds = new Set(slots.flatMap(day => day.exercises.map(item => item.catalogId)));
  if (slots.some(day => day.run)) targetIds.add("run-speed");
  return getProgramSettings(state, programId).variables.filter(item => program.builtIn || targetIds.has(item.id)).map(variable => {
    const target = h("input", { type: "text", inputMode: "decimal", value: variable.value ?? "",
      placeholder: t("Not set", "未设置"), onChange: event => {
        const raw = event.target.value;
        const value = numericText(raw);
        if (raw.trim() && (value === null || (variable.unit !== "kg" && value === 0))) {
          event.target.value = variable.value ?? "";
          setStatus(t("Enter a value in the displayed unit.", "请按显示的单位输入数值。"), true);
          return;
        }
        save(next => setVariable(next, variable.id, { value }, new Date(), programId), { refresh: false });
      } });
    const step = h("input", { type: "text", inputMode: "decimal", value: variable.step ?? "", onChange: event => {
      const raw = event.target.value;
      const value = numericText(raw);
      if (raw.trim() && !(value > 0)) { event.target.value = variable.step ?? ""; return; }
      save(next => setVariable(next, variable.id, { step: value }, new Date(), programId), { refresh: false });
    } });
    const equipment = variable.unit === "kg" || variable.unit === "cm";
    const availableKey = variable.unit === "cm" ? "availableCm" : "availableKg";
    const fixedStep = variable.unit === "cm" || variable.id === "pull-up-assistance";
    return h("div", { className: "card" },
      h("h3", {}, term(variable.name)),
      field(t(`Target (${variable.unit}${variable.basis ? ` · ${variable.basis}` : ""})`,
        `目标（${term(variable.unit)}${variable.basis ? ` · ${term(variable.basis)}` : ""}）`), target),
      equipment ? h("details", {}, h("summary", {}, t("Equipment progression", "器械加量设置")),
        fixedStep ? null : field(t("Available step (kg)", "每次调整量（公斤）"), step),
        field(t(`Available settings (${variable.unit}, comma separated)`, `可用档位（${term(variable.unit)}，用逗号分隔）`), h("input", {
          type: "text", value: variable[availableKey]?.join(", ") ?? "", onChange: event => {
            const raw = event.target.value;
            const values = raw.trim() ? raw.split(/[,，、]/u).map(numericText) : [];
            if (values.some(value => value === null)) {
              event.target.value = variable[availableKey]?.join(", ") ?? "";
              setStatus(t("Enter available settings separated by commas.", "请用逗号分隔可用档位。"), true);
              return;
            }
            save(next => setVariable(next, variable.id, { [availableKey]: [...new Set(values)] }, new Date(), programId), { refresh: false });
          }
        }))) : null);
  });
}

function suggestionsInbox(state) {
  const suggestions = listSuggestions(state);
  const profile = getProgramSettings(state);
  function describe(item) {
    const variable = profile.variables.find(v => v.id === item.variableId);
    return `${variable ? term(variable.name) : t("Pull-up phase", "引体向上阶段")} · ${item.from ?? t("Not set", "未设置")} → ${item.to}${item.unit ? " " + term(item.unit) : ""}`;
  }
  const nextDay = item => item.variableId === "run-speed" ? t("Next workout", "下次训练")
    : t(`Next ${item.day ?? "Pull"} workout`, `下次${term(item.day ?? "Pull")}日训练`);
  const cards = entries => entries.map(item => h("article", { className: "card" },
    h("h2", {}, describe(item)),
    h("p", { className: "muted" },
      `${item.sourceNumber == null ? t("Fitness test", "体能测试")
        : t("Session #" + item.sourceNumber, `第 ${item.sourceNumber} 次训练`)} · ${item.sourceDate} · ${term(item.status)}`),
    h("p", {}, term(item.evidence)),
    item.nextWorkout ? h("p", {}, term(item.nextWorkout))
      : h("p", {}, t(`${nextDay(item)} takes the new target if accepted.`, `采纳后，${nextDay(item)}将使用新目标。`)),
    item.status === "pending" ? h("div", { className: "buttons" },
      button(t("Accept", "采纳"), () => save(next => acceptSuggestion(next, item.id)), "primary"),
      button(t("Dismiss", "忽略"), () => save(next => declineSuggestion(next, item.id)))) : null));
  const pending = suggestions.filter(item => item.status === "pending");
  const previous = suggestions.filter(item => item.status !== "pending");
  return h("div", {}, button(t("Back to Home", "返回首页"), () => go("home")), h("h1", {}, t("Suggestions", "建议")),
    pending.length ? cards(pending) : h("p", { className: "muted" }, t("No pending suggestions.", "暂无待处理的建议。")),
    previous.length ? h("details", {}, h("summary", {}, t("Earlier decisions", "已处理的建议")), cards(previous)) : null);
}

function settings(state) {
  const program = selectedProgram(state);
  const layoutHref = watchMode ? "./" : "./?watch=1";
  const selectVariant = (key, options) => selectSetting(state.settings.variants[key], options,
    value => save(next => { next.settings.variants[key] = value; }, { refresh: false }));
  return h("div", {}, h("h1", {}, t("Plan & settings", "计划与设置")),
    h("section", { className: "card" }, h("h2", {}, t("Preferences", "偏好设置")),
      languageSetting(),
      field(t("Theme", "外观"), selectSetting(state.settings.theme ?? "dark", [["dark", t("Dark", "深色")], ["light", t("Light", "浅色")]],
        value => save(next => { next.settings.theme = value; }, { refresh: false, after: () => applyTheme(value) }))),
      field(t("Default unit for manual lift entries", "手动记录重量时的默认单位"), selectSetting(state.settings.loadUnit ?? "kg",
        [["kg", t("Kilograms (kg)", "公斤（kg）")], ["lb", t("Pounds (lb)", "磅（lb）")]],
        value => save(next => { next.settings.loadUnit = value; }, { refresh: false }))),
      h("p", { className: "muted" }, t("Plan targets use metric units. A change to this preference applies to new manual entries.", "计划目标使用公制单位。这个设置只影响新填的手动记录。"))),
    h("section", { className: "card" }, h("h2", {}, t("Programs", "训练计划")),
      h("p", {}, program.builtIn ? t("Original Push / Pull / Legs", "原始推 / 拉 / 腿计划") : program.name),
      button(t("Manage programs", "管理训练计划"), () => go("programs"), "full")),
    h("section", { className: "card" }, h("h2", {}, t("Watch mode", "手表模式")),
      h("p", { className: "muted" }, t("Use a compatible watch browser to log one set at a time. To bring a finished workout over, send its file from History and add it on this device.",
        "在兼容的手表浏览器中逐组记录。若要转移已完成的训练，请从「历史」发送单次训练文件，再在此设备上添加。")),
      h("a", { href: layoutHref }, watchMode ? t("Open phone layout", "打开手机版") : t("Open watch layout", "打开手表版"))),
    program.builtIn ? h("section", { className: "card" }, h("h2", {}, t("Exercise variants", "动作变式")),
      field(t("Push press", "推日的卧推方式"), selectVariant("chest", [["flat-bench", "Flat bench"], ["chest-press", "Machine chest press"]])),
      field(t("Legs squat", "腿日的深蹲方式"), selectVariant("squat", [["back-squat", "Back squat"], ["goblet-squat", "Goblet squat"]]))): null,
    h("section", {}, h("h2", {}, t("Starting values", "起始目标")), h("p", { className: "muted" }, t("Targets apply to workouts started after saving.", "目标只适用于保存后开始的训练。")),
      targetCards(state)),
    transferPanel(), testPanel(state), backupPanel());
}

function startingSetup(state) {
  return h("section", {}, h("h1", {}, t("Starting values", "起始目标")),
    h("p", { className: "muted" }, t("Enter values you know. Leave the other targets blank and fill them in whenever you like.", "填写你已经知道的数值。其他目标可以留空，随时回来设置。")),
    h("div", { className: "buttons" }, button(t("Open Tracker", "开始使用"), finishSetup, "primary")),
    h("details", {}, h("summary", {}, t("Optional baseline tests", "可选：基线测试")), testPanel(state)),
    targetCards(state), button(t("Finish setup", "完成设置"), finishSetup, "primary full"));
}

function testPanel(state) {
  const program = selectedProgram(state);
  const hasRun = Object.values(program.days).some(day => day.run);
  const speedSetting = variables => variables.find(item => item.id === "run-speed");
  const duration = h("input", { type: "number", min: ".1", step: "any", inputMode: "decimal", required: true });
  const date = h("input", { type: "date", value: localDate(), max: localDate(), required: true });
  const venue = h("select", {}, h("option", { value: "treadmill" }, t("Treadmill at 1% incline", "跑步机（坡度 1%）")),
    h("option", { value: "track" }, t("Track", "田径跑道")));
  const starting = h("input", { type: "checkbox" });
  const calculated = h("span");
  duration.addEventListener("input", () => {
    const speed = baselineRunSpeed(duration.valueAsNumber);
    calculated.textContent = speed === null ? "" : t(` Calculated target ${speed} km/h.`, ` 计算得出的目标为 ${speed} 公里/小时。`);
  });
  const scoreStandard = h("select", { onChange: event => {
    const value = event.target.value || null;
    save(next => { next.settings.selectedScoreStandard = value; }, { refresh: false });
  } }, h("option", { value: "" }, t("None", "不选")), h("option", { value: SCORE_STANDARD }, term(SCORE_STANDARD)));
  scoreStandard.value = state.settings.selectedScoreStandard ?? "";
  const canSet = hasRun && speedSetting(getProgramSettings(state, program.id).variables)?.value === null;
  return h("section", { className: "card" }, h("h2", {}, t("Fitness tests", "体能测试")),
    field(t("Optional score standard", "参考评分标准（可选）"), scoreStandard),
    button(t("View the men’s reference standards", "查看男生参考评分标准"), () => go("info")),
    h("details", {}, h("summary", {}, t("Record a baseline 1000 m run", "记录一次 1000 米跑基线测试")),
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
          if (accept && speedSetting(getProgramSettings(next, program.id).variables)?.value === null) {
            setVariable(next, "run-speed", { value: target }, new Date(), program.id);
          }
        });
      } },
      field(t("Test date", "测试日期"), date), field(t("Where you ran", "跑步地点"), venue), field(t("Time at exactly 1000 m (seconds)", "跑完 1000 米的用时（秒）"), duration),
      canSet ? h("p", {}, h("label", {}, starting, t(" Use the calculated starting run speed.", " 使用计算得出的起始跑速。")), calculated)
        : h("p", { className: "hint" }, calculated),
      h("button", { type: "submit" }, t("Save 1000 m test", "保存 1000 米跑测试")))),
    standaloneTest("pull-ups", t("Strict pull-ups", "标准引体向上"), t("Strict reps", "标准动作次数"), "strictReps", 1, { allowZero: true }),
    standaloneTest("long-jump", t("Standing long jump", "立定跳远"), t("Distance (cm)", "距离（厘米）"), "distanceCm", 3),
    standaloneTest("sprint-50m", t("50 m track sprint", "50 米跑"), t("Time (seconds)", "用时（秒）"), "elapsedS", 2, { venue: "track" }));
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
      if (!attempts.length) { feedback.textContent = t("Enter a result or mark an attempt skipped.", "请填写结果，或将该次尝试标记为跳过。"); return; }
      save(next => recordTestAttempts(next, attempts));
    } },
    field(t("Test date", "测试日期"), date), entries.map(({ value, skip }, index) =>
      h("fieldset", {}, h("legend", {}, t(`Attempt ${index + 1}`, `第 ${index + 1} 次尝试`)),
        field(measurement, value), h("label", {}, skip, t(" Skipped", " 跳过")))),
    feedback, h("button", { type: "submit" }, t(`Save ${name.toLowerCase()} test`, `保存${name}测试`))));
}

function backupPanel() {
  const notice = h("p", { className: "hint", role: "status" });
  const download = button(t("Download JSON backup", "下载 JSON 备份"), async () => {
    await saveQueue;
    if (failedChanges.length) { notice.textContent = t("Resolve the pending save before backing up.", "请先解决当前的保存问题，再备份。"); return; }
    const content = encodeBackup(saved.state);
    downloadFile(new Blob([content], { type: "application/json" }),
      t(`workouts-${localDate()}.json`, `训练记录-${localDate()}.json`));
  });
  const picker = h("input", { id: "backup-file", type: "file", accept: ".json,application/json",
    onChange: async event => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        backupCandidate = decodeBackup(await file.text());
        show();
      } catch {
        backupCandidate = null;
        notice.textContent = t("The file is not a valid Workout tracker backup.", "这不是有效的训练记录备份。");
      }
    } });
  const backup = backupCandidate;
  const reset = () => save(next => resetState(next), { after: () => {
    backupCandidate = null;
    resetStep = 0;
    onboardingStep = 0;
    go("onboarding");
  } });
  return h("section", { className: "card" }, h("h2", {}, t("Backup", "备份")), download, field(t("Choose JSON backup", "选择 JSON 备份文件"), picker), notice,
    backup ? h("div", {},
      h("p", {}, t(`Backup preview · ${backup.sessions.length} finished, ${backup.draft ? 1 : 0} in progress, and ${backup.pausedDrafts?.length ?? 0} paused. Restoring replaces workouts and settings on this device.`,
        `备份预览 · 已完成 ${backup.sessions.length} 次、进行中 ${backup.draft ? 1 : 0} 次、已暂停 ${backup.pausedDrafts?.length ?? 0} 次。恢复将替换此设备上的训练和设置。`)),
      h("div", { className: "buttons" }, button(t("Cancel restore", "取消恢复"), () => { backupCandidate = null; show(); }),
        button(t("Replace with this backup", "用此备份恢复"), () => {
          if (backupCandidate !== backup) return;
          save(next => replaceState(next, backup), { after: () => {
            backupCandidate = null;
            go(saved.state.draft ? "workout" : "home");
          } });
        }, "danger"))) : null,
    h("section", { className: "card" }, h("h3", {}, t("Reset device data", "重置设备数据")),
      resetStep === 0 ? button(t("Reset all data", "重置所有数据"), () => { resetStep = 1; show(); }, "danger") : [
        h("p", { className: "warning" }, resetStep === 1
          ? t("Reset clears every workout, draft, suggestion and setting on this device. Download a backup first.", "重置会清除此设备上的训练、草稿、建议和设置。请先下载备份。")
          : t("Confirm permanent deletion on this device.", "请确认要永久清除此设备上的数据。")),
        h("div", { className: "buttons" },
          button(t("Cancel reset", "取消重置"), () => { resetStep = 0; show(); }),
          resetStep === 1 ? button(t("Continue to reset", "继续重置"), () => { resetStep = 2; show(); }, "danger")
            : button(t("Delete all Tracker data", "删除全部训练记录数据"), reset, "danger"))
      ]));
}

function transferPanel() {
  const file = h("input", { id: "workout-transfer-file", type: "file", accept: ".json,application/json", required: true });
  const notice = h("p", { className: "hint", role: "status" });
  return h("details", { className: "card" },
    h("summary", {}, t("Add a workout from another device", "添加其他设备的训练")),
    h("p", { className: "muted" }, t("Add a finished workout file to History. For a custom program, set up the watch using a backup from this device first.",
      "可将已完成的训练文件添加到「历史」。如果使用自定义计划，请先将此设备的备份恢复到手表上。")),
    h("form", { onSubmit: async event => {
      event.preventDefault();
      const selected = file.files[0];
      if (!selected) return;
      let json;
      try { json = await selected.text(); }
      catch {
        notice.textContent = t("Could not read the workout file.", "无法读取训练文件。");
        return;
      }
      let imported;
      save(state => { imported = importWorkoutTransfer(state, json); }, { refresh: false, after: () => {
        if (imported) { openSessionId = imported.id; go("detail"); announce(t("Workout added", "已添加训练")); }
        else notice.textContent = t("This workout is already on this device.", "此设备上已存在这次训练。");
      } });
    } },
    field(t("Choose a workout file", "选择单次训练文件"), file),
    h("button", { type: "submit" }, t("Add workout", "添加训练")),
    notice));
}

function show() {
  const state = saved.state;
  applyLanguage(state.settings.language);
  applyTheme(state.settings.theme);
  if (!state.draft) stopWatchingTimer();
  else if (view !== "workout") watchTimer(state.draft.timer, () => {});
  if (!state.draft && ["workout", "review"].includes(view)) view = "home";
  const pages = {
    home, history: historyList, detail: historyDetail, edit: historyEditor, settings, review,
    progress: renderProgress, info: renderInformation, suggestions: suggestionsInbox, onboarding, setup: startingSetup,
    programs: () => renderPrograms(state, { save, refresh: show, back: () => go("home") }),
    workout: () => renderLogger(state.draft, {
      update: changeDraft, finish: () => go("review"), preferredLoadUnit: state.settings.loadUnit ?? "kg", compact: watchMode
    })
  };
  main.replaceChildren(pages[view](state));
  nav.hidden = ["onboarding", "setup"].includes(view);
  nav.replaceChildren(...[
    ["home", t("Home", "首页"), "⌂"], ["workout", t("Workout", "训练"), "▶"], ["history", t("History", "历史"), "≡"],
    ["progress", t("Progress", "进度"), "↗"], ["info", t("Info", "参考"), "ⓘ"], ["settings", t("Settings", "设置"), "⚙"]
  ].filter(([page]) => (!watchMode || ["home", "workout", "history"].includes(page)) && (page !== "workout" || state.draft)).map(([page, label, icon]) => h("button", {
    type: "button", "aria-current": view === page ||
      (page === "history" && ["detail", "edit"].includes(view)) || (page === "workout" && view === "review") ? "page" : null,
    onClick: () => { if (page === "workout") primeTimerAudio(); go(page); }
  }, h("span", { className: "nav-icon", "aria-hidden": "true" }, icon), label)));
  renderUpdate();
}

function renderUpdate() {
  updateNotice.hidden = !waitingWorker || !saved || !!saved.state.draft || ["onboarding", "setup", "edit", "programs"].includes(view);
  if (updateNotice.hidden) return;
  updateNotice.replaceChildren(h("div", { className: "banner" },
    h("p", { role: "status" }, t("New version available", "发现新版本")),
    button(t("Reload", "重新加载"), async () => {
      await saveQueue;
      const current = await readState(db).catch(() => null);
      if (!current || current.state.draft || failedChanges.length || !waitingWorker) return;
      reloadRequested = true;
      waitingWorker.postMessage({ type: "ACTIVATE_UPDATE" });
    })));
}

async function prepareOffline() {
  try {
    if (!navigator.serviceWorker) throw new Error(t("Service worker unavailable", "此浏览器当前无法启用离线功能。"));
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
    offlineStatus = "ready";
  } catch {
    offlineStatus = "unavailable";
  }
  updateOfflineStatus();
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
  applyLanguage(saved.state.settings.language);
  setStatus(t("Saved on device", "已保存到此设备"));
  show();
  const evaluated = structuredClone(saved.state);
  evaluateClosedWeeks(evaluated);
  if (JSON.stringify(evaluated) !== JSON.stringify(saved.state)) {
    save(state => evaluateClosedWeeks(state));
  }
} catch (error) {
  main.replaceChildren(h("h1", {}, t("Could not open workouts", "无法打开训练记录")),
    h("p", {}, displayError(error, "无法读取设备上的数据。")),
    button(t("Try again", "重试"), () => location.reload()));
}
prepareOffline();

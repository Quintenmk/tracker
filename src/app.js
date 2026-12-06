import { h } from "./dom.js";
import { openDatabase, readState, StaleStateError, writeState } from "./db.js";
import {
  createState, evaluateClosedWeeks, finishSession, pauseSession, removePausedSession, resumeSession,
  SCORE_STANDARD, settlePain, startNamedSession
} from "./model.js";
import { listWorkouts, migrateLegacyWorkoutTemplates } from "./workouts.js";
import { closeWorkoutEditor, editWorkoutTemplate, renderWorkoutEditor } from "./workout-ui.js";

import { renderLogger } from "./logger.js";
import {
  completeMeasuredResult, formatClaude, formatClaudeExercise, formatHistory, historyHeadings, isMeasuredBlock
} from "./format.js";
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
const watchMode = new URLSearchParams(location.search).get("watch") === "1";
document.documentElement.dataset.watch = String(watchMode);
let db;
let saved;
let view = "home";
let openSessionId;
let backupCandidate;
let resetStep = 0;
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
  if (view === "builder" && next !== "builder") closeWorkoutEditor();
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

function sessionName(session) {
  return session.snapshot.workout?.name ?? term(session.day);
}

function home(state) {
  const openDraft = update => {
    const activeId = state.draft?.id;
    primeTimerAudio();
    requestDeviceStorage();
    save(next => {
      if (next.draft?.id === activeId) update(next);
    }, { after: () => { feedback(); go("workout"); } });
  };
  const begin = id => openDraft(next => {
    if (next.draft) pauseSession(next);
    startNamedSession(next, id);
  });
  const resume = id => openDraft(next => {
    if (!next.pausedDrafts?.some(draft => draft.id === id)) return;
    if (next.draft) pauseSession(next);
    resumeSession(next, id);
  });
  const edit = workout => { editWorkoutTemplate(workout); go("builder"); };
  const workouts = listWorkouts(state);
  const paused = [...(state.pausedDrafts ?? [])].sort((a, b) => b.number - a.number);
  return h("div", {},
    h("h1", {}, t("Workouts", "训练")),
    state.draft ? h("section", { className: "hero card" },
      h("span", { className: "eyebrow" }, t("In progress", "进行中")),
      h("h2", {}, sessionName(state.draft)),
      button(t("Resume workout", "继续训练"), () => { primeTimerAudio(); go("workout"); }, "primary")) : null,
    h("section", { className: "workout-choice", "aria-label": t("Workout plans", "训练计划") },
      h("div", { className: "program-choice" },
        h("h2", {}, t("Workout plans", "训练计划")),
        button(t("New workout", "新建训练"), () => edit(), "primary")),
      workouts.length ? h("div", { className: "stack" },
        workouts.map(template => h("article", { className: "template-card" },
          h("div", {}, h("h3", {}, template.name),
            h("small", { className: "muted" }, t(
              template.items.length === 1 ? "1 exercise" : template.items.length + " exercises",
              template.items.length + " 个动作"))),
          h("div", { className: "template-actions" },
            h("button", { type: "button", className: "primary",
              "aria-label": t("Start " + template.name, "开始" + template.name), onClick: () => begin(template.id) },
              t("Start", "开始")),
            h("button", { type: "button",
              "aria-label": t("Edit " + template.name, "编辑" + template.name), onClick: () => edit(template) },
              t("Edit", "编辑")))))) :
        h("p", { className: "muted" }, t("Name a workout and add the exercises you want to do.", "为训练命名并添加想做的动作。")),
      state.draft && workouts.length ? h("p", { className: "muted" },
        t("Starting another workout pauses the current one.", "开始另一项训练会暂停当前训练。")) : null),
    paused.length ? h("section", { className: "workout-choice" }, h("h2", {}, t("Paused workouts", "暂停的训练")),
      h("div", { className: "stack" }, paused.map(draft => h("div", { className: "paused-workout" }, h("button", {
          type: "button", className: "day-card", onClick: () => resume(draft.id),
          "aria-label": t("Resume " + sessionName(draft) + " session " + draft.number, "继续" + sessionName(draft) + " · 第 " + draft.number + " 次训练")
        }, h("strong", {}, sessionName(draft)), h("span", {}, t("Resume", "继续")),
        h("small", {}, "#" + draft.number + " · " + draft.trainingDate)),
        removePausedId === draft.id ? h("div", { className: "paused-confirm" },
          h("p", {}, t("Discard this paused workout and its logged sets?", "要丢弃这次暂停的训练及已记录的组吗？")),
          h("div", { className: "buttons" },
            button(t("Keep workout", "保留训练"), () => { removePausedId = null; show(); }),
            button(t("Discard paused workout", "丢弃暂停的训练"), () => save(next => removePausedSession(next, draft.id),
              { after: () => { removePausedId = null; announce(t("Paused workout discarded", "已丢弃暂停的训练")); } }), "danger")))
          : button(t("Remove", "移除"), () => { removePausedId = draft.id; show(); }, "paused-remove"))))) : null,
    watchMode ? button(t("Settings", "设置"), () => go("settings"), "full") : painReports(state));
}

function numericText(input) {
  const text = input.trim().normalize("NFKC").replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
}

function incompleteSet(exercise, result) {
  if (!result || !result.status || result.status === "missing") return true;
  if (result.status === "skipped") return false;
  if (isMeasuredBlock(exercise)) return !completeMeasuredResult(exercise, result);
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
      const measured = isMeasuredBlock(exercise);
      missing.push(measured ? t(`${exercise.name} · missing results for ${numbers.join(", ")}.`,
        `${term(exercise.name)} · 第 ${numbers.join("、")} 次结果不完整。`)
        : t(`${exercise.name} · missing set data for ${numbers.join(", ")}.`,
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
    h("p", { className: "muted" }, t(`${sessionName(session)} · Session #${session.number}`, `${sessionName(session)} · 第 ${session.number} 次训练`)),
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
    }, h("strong", {}, sessionName(session)), h("span", {}, `#${session.number}`),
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

function showCopyText(mount, text) {
  const control = h("textarea", { readOnly: true, value: text, rows: 14, "aria-label": t("Claude export text", "可复制给 Claude 的训练记录") });
  mount.replaceChildren(control);
  control.focus();
  control.select();
}

async function copyForClaude(text, fallback, copied) {
  try {
    await navigator.clipboard.writeText(text);
    announce(copied);
  } catch {
    showCopyText(fallback, text);
    announce(t("Select and copy the workout text.", "请选择并复制训练记录文本。"));
  }
}

function historyDetail(state) {
  const session = state.sessions.find(item => item.id === openSessionId);
  if (!session) return historyList(state);
  const fallback = h("div");
  const doCopy = () => copyForClaude(formatClaude(session), fallback, t("Workout copied", "已复制训练记录"));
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
    h("h1", {}, sessionName(session)),
    session.snapshot.program ? h("p", {}, session.snapshot.program.name) : null,
    h("p", { className: "muted" }, t(`${session.trainingDate} · Session #${session.number} · Plan ${session.planVersion}`,
      `${session.trainingDate} · 第 ${session.number} 次训练 · 计划版本 ${session.planVersion}`)),
    h("div", { className: "buttons" }, button(t("Copy for Claude", "复制给 Claude"), doCopy, "primary"),
      button(t("Share", "分享"), async () => {
        const text = formatClaude(session);
        if (!navigator.share) { showCopyText(fallback, text); return; }
        try { await navigator.share({ text }); }
        catch (error) { if (error.name !== "AbortError") showCopyText(fallback, text); }
      }), button(t("Edit workout", "编辑训练记录"), () => go("edit"))),
    h("details", {}, h("summary", {}, t("Workout file", "训练文件")),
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

function settings(state) {
  const standard = h("select", { onChange: event => {
    const value = event.target.value || null;
    save(next => { next.settings.selectedScoreStandard = value; }, { refresh: false });
  } }, h("option", { value: "" }, t("None", "不选")), h("option", { value: SCORE_STANDARD }, term(SCORE_STANDARD)));
  standard.value = state.settings.selectedScoreStandard ?? "";
  return h("div", {}, h("h1", {}, t("Settings", "设置")),
    h("section", { className: "card" }, h("h2", {}, t("Preferences", "偏好设置")),
      languageSetting(),
      field(t("Theme", "外观"), selectSetting(state.settings.theme ?? "dark", [["dark", t("Dark", "深色")], ["light", t("Light", "浅色")]],
        value => save(next => { next.settings.theme = value; }, { refresh: false, after: () => applyTheme(value) }))),
      field(t("Default weight unit", "默认重量单位"), selectSetting(state.settings.loadUnit ?? "kg",
        [["kg", t("Kilograms (kg)", "公斤（kg）")], ["lb", t("Pounds (lb)", "磅（lb）")]],
        value => save(next => { next.settings.loadUnit = value; }, { refresh: false })))),
    h("section", { className: "card" }, h("h2", {}, t("Fitness tests", "体能测试")),
      field(t("Optional score standard", "参考评分标准（可选）"), standard),
      button(t("View scoring tables", "查看评分表"), () => go("info"))),
    h("details", { className: "card" }, h("summary", {}, t("Wearable support", "穿戴设备支持")),
      h("p", {}, t("Xiaomi Watch 5 supports Android pairing. The iPhone web app currently can’t receive sets or sensor data from the watch.",
        "小米手表 5 支持与 Android 配对。iPhone 上的网页应用目前无法从手表接收组数记录或传感器数据。"))),
    backupPanel(), transferPanel());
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
    go("home");
  } });
  return h("section", { className: "card" }, h("h2", {}, t("Backup", "备份")), download, field(t("Choose JSON backup", "选择 JSON 备份文件"), picker), notice,
    backup ? h("div", {},
      h("p", {}, t(`Backup preview · ${backup.sessions.length} finished, ${backup.draft ? 1 : 0} in progress, and ${backup.pausedDrafts?.length ?? 0} paused. Restoring replaces workouts and settings on this device.`,
        `备份预览 · 已完成 ${backup.sessions.length} 次、进行中 ${backup.draft ? 1 : 0} 次、已暂停 ${backup.pausedDrafts?.length ?? 0} 次。恢复将替换此设备上的训练和设置。`)),
      h("div", { className: "buttons" }, button(t("Cancel restore", "取消恢复"), () => { backupCandidate = null; show(); }),
        button(t("Replace with this backup", "用此备份恢复"), () => {
          if (backupCandidate !== backup) return;
          save(next => { replaceState(next, backup); migrateLegacyWorkoutTemplates(next); }, { after: () => {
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
    h("p", { className: "muted" }, t("Add a finished workout file to History. For older custom programs, restore the matching program backup before adding their files.",
      "可将已完成的训练文件添加到「历史」。若要添加旧版自定义计划的记录，请先恢复相应的计划备份。")),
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
    progress: renderProgress, info: renderInformation,
    builder: () => renderWorkoutEditor(state, { save, refresh: show, back: () => go("home") }),
    workout: () => {
      const fallback = h("div");
      const copyExercise = async exerciseId => {
        await saveQueue;
        const draft = saved.state.draft;
        if (failedChanges.length || draft?.id !== state.draft.id || view !== "workout") return;
        const text = formatClaudeExercise(draft, exerciseId);
        if (text) await copyForClaude(text, fallback, t("Exercise copied", "已复制动作记录"));
      };
      return h("div", {}, renderLogger(state.draft, {
        update: changeDraft, finish: () => go("review"), preferredLoadUnit: state.settings.loadUnit ?? "kg",
        compact: watchMode, copyExercise
      }), fallback);
    }
  };
  main.replaceChildren(pages[view](state));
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
  updateNotice.hidden = !waitingWorker || !saved || !!saved.state.draft || ["edit", "builder"].includes(view);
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
  document.querySelector(".wordmark").addEventListener("click", event => {
    event.preventDefault();
    go("home");
  });
  applyLanguage(saved.state.settings.language);
  setStatus(t("Saved on device", "已保存到此设备"));
  show();
  const evaluated = structuredClone(saved.state);
  evaluateClosedWeeks(evaluated);
  migrateLegacyWorkoutTemplates(evaluated);
  if (JSON.stringify(evaluated) !== JSON.stringify(saved.state)) {
    save(state => { evaluateClosedWeeks(state); migrateLegacyWorkoutTemplates(state); });
  }
} catch (error) {
  main.replaceChildren(h("h1", {}, t("Could not open workouts", "无法打开训练记录")),
    h("p", {}, displayError(error, "无法读取设备上的数据。")),
    button(t("Try again", "重试"), () => location.reload()));
}
prepareOffline();

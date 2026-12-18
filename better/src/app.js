import {visitSet} from "./set-entry-ui.js";
import {trainingDateEditor,effortEditor,renderReceipt,matchingHistory} from "./session-receipt.js";
import { renderToday, beginInList } from "./today.js";
import { setEvidence } from "./set-entry.js";
import { h } from "./dom.js";
import { stationDialog } from "./station-editors.js";
import { interruptClock } from "./live-effort.js";
import { activeClock, pendingSets, PendingSetError, requireReview, reviewKey } from "./pending-sets.js";
import { pendingReview, resolveEntry } from "./pending-review.js";
import { observeInputs, pendingInput, showPending } from "./save-recovery.js";
import { openDatabase, readState, StaleStateError, writeDraft, writeState, readForRecovery } from "./db.js";
import {
  createState, discardActiveSession, finishSession, pauseSession, removePausedSession, resumeSession,
  SCORE_STANDARD, activeReport, settlePain, startNamedSession
} from "./model.js";
import { listWorkouts, removeWorkout } from "./workouts.js";
import { closeWorkoutEditor, editWorkoutTemplate, renderWorkoutEditor } from "./workout-ui.js";

import { renderLogger } from "./logger.js";
import { sessionOverview } from "./session-overview.js";
import {requestsFor,sourceSession} from "./coach-binding.js";
import {whyTargets} from "./coach-origin-ui.js";
import {adviceLinks,renderAdvice} from "./advice-ui.js";
import {feedbackById} from "./coach-feedback.js";
import { renderCoachHandoff } from "./coach-handoff.js";
import { renderTrainingCalendar, openScheduledWorkout } from "./training-calendar.js";
import { canUndoSwap, effectiveExercise, lastVariationSession } from "./exercise-swaps.js";
import { gymScene } from "./gym-scene.js";
import { renderGymGuide } from "./gym-guide.js";
import { renderGymReplay } from "./gym-replay.js";
import { equipmentSceneSetup } from "./equipment-selection.js";
import { GYM_ROOMS, GYM_STATIONS } from "./gym-layout.js";
import { CHEST_STACK_IDS, chestStackProfile, chestStackWeights, chestSetState, chestWeightValue, isChestPress, snapshotChestStack, chooseChestStack, rememberChestStack,defaultChestStack } from "./chest-press.js";
import {
  painText, formatClaude, formatClaudeExercise, formatHistory, historyHeadings, isMeasuredBlock, setLine
} from "./format.js";
import { renderProgress } from "./progress.js";
import {
  validateDraftMeasurements, addFinishedFromBackup, decodeBackup, editSession, encodeBackup, encodeRecoveryCopy, encodeWorkoutTransfer, importWorkoutTransfer, inspectWorkoutTransfer, inspectBackup,
  inspectFinishedAdditions, replaceState, resetState
} from "./records.js";
import { primeTimerAudio, stopWatchingTimer, watchTimer } from "./timer.js";
import { setEditor, historicalPain, reportSummary, renderHistoricalEditor, renderHistorySets, workoutHistory } from "./history.js";
import { renderInformation, storageGuide } from "./info.js";
import { activeGymInventory, renderGymInventory } from "./gym-inventory.js";
import { readableArchive } from "./workout-archive.js";
import { activeLanguage, editionLanguage, isBetterEdition, isChinese, t } from "./i18n.js";
import { chestStackName, term } from "./terms.js";

const main = document.querySelector("#app");
const nav = document.querySelector("#navigation");
const saveState = document.querySelector("#save-state");
const offlineState = document.querySelector("#offline-state");
const updateNotice = document.querySelector("#update-notice");
const actionStatus = document.querySelector("#action-status");
const watchMode = new URLSearchParams(location.search).get("watch") === "1";
const phone = document.querySelector("#game-phone");
const phoneContent = document.querySelector("#phone-content");
const phoneToggle = document.querySelector("#phone-toggle");
const phoneClose = document.querySelector("#phone-close");
const worldApp = document.querySelector("#world-app");
const world = document.querySelector("#gym-world");
const lobbyCaption = document.querySelector("#lobby-caption");
let pocketedPage = null;
let approachMachine;
let workoutPlace;
let workoutPose;
let lastWorkoutStation;
let lastWorkoutId;
let focusedTower = null;
let visibleExerciseId = null;
let exploredPlace = {roomId: GYM_ROOMS[0].id, stationId: null};
document.documentElement.dataset.watch = String(watchMode);
let db;
let saved;
let view = "home";
let openSessionId;
let calendarDate;
let replayIndex = 0;
let openAdviceId;
function openAdvice(id) {
  openAdviceId=id;
  openSessionId=sourceSession(saved.state,feedbackById(saved.state,id)?.source)?.id;
  go("advice");
}
let backupCandidate;
import {intactReplies} from "./coach-feedback.js";
let backupMode="replace";
let resetStep = 0;
let completedSession;
let waitingWorker;
let reloadRequested = false;
let actionMessageTimer;
let saveQueue = Promise.resolve();
let saveSequence=0;
let settledSequence=0;
observeInputs(document);
function unsettled() {
  return failedChanges.length>0 || settledSequence!==saveSequence;
}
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

let dirtyForm=null;
function dirty() {
  if(isBetterEdition() && ["builder","edit","coach","advice"].includes(view)) {
    dirtyForm=view;
    if(!failedChanges.length) setStatus(t("Unsaved form","表单未保存"));
  }
}
function formCommitted() {
  dirtyForm=null;
  if (!failedChanges.length) setStatus(pendingSets(saved.state.draft).length?t("Draft saved","草稿已保存"):t("Saved on device","已保存到此设备"));
}
function confirmLeave(proceed) {
  if (!dirtyForm || dirtyForm!==view) {proceed();return;}
  if (document.querySelector("dialog[open] [data-leave-form]")) return;
  const keep=button(t("Keep editing","继续编辑"),()=>dialog.close(),"primary");
  const discard=button(t("Discard edits","放弃更改"),()=>{
    dialog.close();formCommitted();proceed();
  },"danger");
  const dialog=stationDialog(document.activeElement ?? main,t("Leave without saving?","不保存就离开？"),
    h("div",{className:"stack","data-leave-form":""},
      h("p",{},t("Edits on this page will be lost.","将丢失本页尚未保存的更改。")),keep,discard));
  keep.focus();
}
function go(next, { preserveScroll = false } = {}) {
  if (dirtyForm===view) {
    confirmLeave(()=>go(next,{preserveScroll}));
    return;
  }
  if (next==="detail" && isBetterEdition() && ["history","calendar","workout","home"].includes(view)) {
    historyOrigin={page:view,scroll:phoneContent.scrollTop,windowY:window.scrollY,sessionId:openSessionId,
      focusIndex:[...main.querySelectorAll("button")].indexOf(document.activeElement)};
  }
  if (!["detail","edit","replay","coach","advice"].includes(next)) historyOrigin=null;
  if (next !== "detail") completedSession = null;
  if (!["detail","edit","replay","coach","advice"].includes(next)) progressOrigin=null;
  if (next !== "settings") { backupMode="replace"; backupCandidate = null; resetStep = 0; }
  if (next !== "home") removePausedId = null;
  if (view === "builder" && next !== "builder") closeWorkoutEditor();
  pocketedPage = null;
  view = next;
  show();
  if (!preserveScroll) {
    phoneContent.scrollTop = 0;
    window.scrollTo(0, 0);
  }
}

function feedback(pattern = 12) {
  navigator.vibrate?.(pattern);
}

function requestDeviceStorage() {
  navigator.storage?.persist?.().catch(() => {});
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]').content = "#202321";
}

function setStatus(message, failed = false) {
  saveState.classList.toggle("save-error", failed);
  saveState.replaceChildren(!failed && dirtyForm===view ? t("Unsaved form","表单未保存") : message);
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
  document.title = isBetterEdition() ? "Tracker Better" : t("Tracker", "训练记录");
  document.querySelector("#brand-name").textContent = document.title;
  document.querySelector(".wordmark").setAttribute("aria-label", t(document.title + " home", document.title + "首页"));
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

function fileIssue(error) {
  const block=/^Invalid workout backup or edit: (.+)\.$/.exec(error.message)?.[1];
  if (!block) return "";
  const zh=/target|variable|exercise type|prescription/.test(block) ? "动作目标与原始记录不一致。" :
    /version/.test(block) ? "文件类型或版本不受支持。" :
    /set|exercise/.test(block) ? "请检查动作和组数记录。" :
    /calendar/.test(block) ? "训练日历关联无效。" : "训练记录关联或格式无效。";
  return t("Check "+block+".",zh);
}

function downloadSaved(state,name,notify=announce) {
  let content;
  try { content=encodeBackup(state); }
  catch {
    content=encodeRecoveryCopy(state);
    name="tracker-recovery-copy-"+localDate()+".json";
    notify(t("Validation failed. Saved a recovery copy only. Keep the original data on this device.",
      "验证失败。已保存仅用于恢复的副本，请保留此设备上的原始数据。"));
  }
  downloadFile(new Blob([content],{type:"application/json"}),name);
}

function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function save(change, { refresh = true, after, draftOnly=false, reconfirm=false, field=pendingInput(saved.state.draft) } = {}) {
  const action = {change,refresh,after,draftOnly,reconfirm,field};
  const turn=++saveSequence;
  if (!failedChanges.length) setStatus(t("Saving…","正在保存…"));
  const apply = async () => {
    if (failedChanges.length) {
      failedChanges.push(action);
      return;
    }
    const awaiting = pendingSets(saved.state.draft).filter(item => item.phase === "confirm" && !item.recorded);
    try {
      const update=state=>{ change(state); return state; };
      saved = draftOnly ? await writeDraft(db,saved,update) : await writeState(db,saved.version,update);
    } catch (error) {
      if (error instanceof PendingSetError) {
        setStatus(t("Workout changed. Check the saved entries before continuing.","训练记录已更改。请先核对保存的记录。"),true);
        if (saved.state.draft) go("review");
        else show();
        return;
      }
      if (error instanceof RangeError || error instanceof TypeError || error.name === "BackupError") {
        setStatus(fileIssue(error) || displayError(error, "无法保存这次修改，请检查填写内容。"), true);
        return;
      }
      failedChanges.push(action);
      renderFailure(error);
      return;
    }
    if (activeLanguage() !== (saved.state.settings.language ?? editionLanguage())) applyLanguage(saved.state.settings.language);
    const draft = saved.state.draft;
    const committed = awaiting.find(item => draft && draft.id === item.sessionId && draft.transferId === item.transferId &&
      draft.actual.exercises[item.index]?.sets.some(row => row.plannedSetId === item.setId));
    if (turn===saveSequence) {
      setStatus(committed ? t("Set "+committed.ordinal+" saved","第 "+committed.ordinal+" 组已保存")
        : pendingSets(draft).length ? t("Draft saved","草稿已保存") : t("Saved on device", "已保存到此设备"));
    }
    after?.();
    if (refresh) show();
  };
  saveQueue = saveQueue.then(apply).finally(()=>{ settledSequence=turn; });
  return saveQueue;
}

function renderFailure(error,readFailed=false) {
  const stale=error instanceof StaleStateError;
  const keep=t("Keep this page open. ","请保持此页面打开。");
  function inspect() {
    showPending(this,failedChanges);
  }
  if (stale) {
    setStatus(keep+(readFailed ? t("Saved data could not be read. Loading will discard unsaved entries.",
      "无法读取已保存的数据。加载将丢弃未保存的输入。") :
      t("Loading the other tab’s changes will discard unsaved entries.","加载另一标签页的记录将丢弃未保存的输入。")),true);
    const loadLatest=button(t("Load latest", "加载最新记录"),async()=>{
      loadLatest.disabled=true;
      const turn=saveSequence;
      const current=await readState(db).catch(()=>null);
      // A new keystroke during the read revokes the earlier decision.
      if (!current || turn!==saveSequence) {
        renderFailure(error,!current);
        return;
      }
      failedChanges=[];
      saved=current;
      go("home");
      setStatus(t("Latest saved workout loaded","已加载最新保存的训练记录"));
    });
    saveState.append(" ",loadLatest);
  } else {
    const quota=error.name==="QuotaExceededError";
    setStatus(keep+(quota ? t("Device storage is full. Free space, then retry.","设备存储空间已满。请释放空间后重试。") :
      t("Save failed. Retry to save pending entries.","保存失败。请重试保存尚未写入的输入。")),true);
    const retry=button(t("Retry","重试"),async()=>{
      retry.disabled=true;
      const pending=failedChanges;
      failedChanges=[];
      // Retry the exact queued input against the same committed version. A
      // destructive choice or Finish must be reviewed again after an error.
      for(const queued of pending) if(!queued.reconfirm) save(queued.change,queued);
      await saveQueue;
      if(!failedChanges.length && pending.some(item=>item.reconfirm)) {
        resetStep=0;
        removePausedId=null;
        const unsavedNote=view==="advice" && main.querySelector("[data-decision-note]")?.value;
        show();
        const note=unsavedNote && main.querySelector("[data-decision-note]");
        if(note) note.value=unsavedNote;
        setStatus(t("Review the action and confirm again.","请核对操作并重新确认。"));
      }
    });
    saveState.append(" ",retry);
    if(isBetterEdition()) saveState.append(" ",button(t("Back up last saved data","备份上次保存的数据"),async()=>{
      const current=await readState(db).catch(()=>null);
      const committed=current ?? saved;
      announce(t("Saved data only. See Unsaved entries for omissions.","只包含已保存的数据。遗漏内容见未保存的输入。"));
      downloadSaved(committed.state,"tracker-last-saved-"+localDate()+".json");
    }));
  }
  if(isBetterEdition()) saveState.append(" ",button(t("Unsaved entries","未保存的输入"),inspect));
}

function changeDraft(change, options) {
  const {id,transferId} = saved.state.draft ?? {};
  if (!id) return;
  return save(state => {
    if (state.draft?.id !== id || state.draft.transferId !== transferId) throw new PendingSetError();
    change(state.draft,saved.state.settings);
    if (state.draft.ui?.swapUndo && !canUndoSwap(state.draft)) delete state.draft.ui.swapUndo;
  }, {...options,draftOnly:true});
}

function painReports(state) {
  return state.painReports.filter(activeReport).map(report => {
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

let switching=false;
function switchWorkout(change,options={},destination) {
  if (switching) return;
  const switchOnce=(change,options)=>{
    switching=true;
    return save(change,options).finally(()=>{switching=false;});
  };
  const session=saved.state.draft;
  const running=activeClock(session);
  if (!running || destination && destination===session.transferId) return switchOnce(change,options);
  const review=reviewKey(saved.state);
  const opener=document.activeElement ?? main;
  const back=button(t("Return to timer","返回计时"),()=>{
    dialog.close();
    changeDraft(draft=>{
      requireActive(draft);
      draft.cursor={view:"exercise",exerciseId:running.exerciseId,setIndex:running.setIndex};
    },{after:()=>go("workout")});
  },"primary");
  function requireActive(draft) {
    const current=activeClock(draft);
    if (!current || current.setId!==running.setId || current.raw.startedAt!==running.raw.startedAt) throw new PendingSetError();
  }
  const interrupt=button(t("Stop early and continue","提前结束并继续"),()=>{
    const time=Date.now();
    interrupt.disabled=true;
    dialog.close();
    switchOnce(next=>{
      requireReview(next,review);
      requireActive(next.draft);
      if (!interruptClock(next.draft,time,next.settings)) throw new PendingSetError();
      change(next);
    },{...options,reconfirm:true});
  });
  const dialog=stationDialog(opener,t("A timer is running","计时进行中"),
    h("div",{className:"stack","data-switch-clock":""},h("strong",{},sessionName(session)+" · #"+session.number),
      h("p",{},t("Stop the effort now to pause this workout. You can confirm the result when you return.",
        "现在提前结束本次动作，暂停这次训练。返回后可以确认结果。")),back,interrupt));
  back.focus();
}

function pauseWorkout(id) {
  return switchWorkout(next => {
    if (next.draft?.id === id) pauseSession(next);
  }, {after:() => go("home")});
}

function cancelWorkoutControls(draft) {
  const keep = button(t("Keep active workout", "保留当前训练"), () => {
    confirmation.hidden = true;
    cancel.hidden = false;
    cancel.focus();
  });
  const cancel = button(t("Cancel workout", "取消训练"), () => {
    cancel.hidden = true;
    confirmation.hidden = false;
    keep.focus();
  }, "full danger");
  const count = draft.actual.exercises.reduce((total,row) => total + row.sets.length,0);
  const slot = saved.state.calendarSlots?.find(item => item.sessionTransferId === draft.transferId);
  const confirmation = h("div", {hidden:true},
    h("p", {}, sessionName(draft) + " · #" + draft.number + " · " + t(count+" recorded sets",count+" 组已记录")),
    slot && h("p",{},t("This reopens the scheduled workout on ","将重新开放以下日期的训练安排：") + slot.date + t(". A new start uses the latest plan.","。重新开始时将使用最新计划。")),
    h("p", {}, t("Discard this workout and all sets logged in it?", "丢弃本次训练及已记录的所有组？")),
    h("div", {className:"buttons"}, keep,
      button(t("Discard workout", "丢弃训练"), () => save(next => {
        if (!discardActiveSession(next,draft.id,draft.transferId))
          throw new RangeError(t("This workout is no longer active.", "这次训练已结束。"));
      }, {reconfirm:true,after: () => { go("home"); announce(t("Workout discarded", "已丢弃训练")); }}), "danger")));
  return [cancel,confirmation];
}

function activeWorkoutCard(draft) {
  return h("section", {className:"hero card"},
    h("span", {className:"eyebrow"}, t("In progress", "进行中")),
    h("h2", {}, sessionName(draft)),
    h("div", {className:"stack"},
      button(t("Resume workout", "继续训练"), () => { primeTimerAudio(); go("workout"); }, "primary"),
      isBetterEdition() && !watchMode ? button(t("Workout overview","训练概览"),() => go("overview")) :
      [cancelWorkoutControls(draft), h("div", {className:"workout-session-actions"},
        button(t("Pause workout","暂停训练"),() => pauseWorkout(draft.id)),
        button(t("Stop workout", "停止训练"), () => go("review")))]));
}

function openOccurrence(id) {
  const occurrence=saved.state.calendarSlots?.find(item=>item.id===id);
  if (!occurrence) return;
  primeTimerAudio();
  requestDeviceStorage();
  const link=occurrence.sessionTransferId;
  const source=saved.state.draft?.transferId;
  switchWorkout(next=>{
    const slot=next.calendarSlots?.find(item=>item.id===id);
    if (!slot || slot.sessionTransferId!==link || slot.date!==occurrence.date || source!==next.draft?.transferId) throw new PendingSetError();
    const session=openScheduledWorkout(next,id);
    if (!link && isBetterEdition() && !watchMode) beginInList(session);
  },{refresh:false,after:()=>go("workout")},link);
}

function home(state) {
  const openDraft = update => {
    const activeId = state.draft?.id;
    primeTimerAudio();
    requestDeviceStorage();
    switchWorkout(next => {
      if (next.draft?.id !== activeId) throw new PendingSetError();
      update(next);
    }, { after: () => { feedback(); go("workout"); } });
  };
  const begin = id => openDraft(next => {
    if (next.draft) pauseSession(next);
    const session=startNamedSession(next,id);
    if (isBetterEdition() && !watchMode) beginInList(session);
  });
  const resume = id => openDraft(next => {
    if (!next.pausedDrafts?.some(draft => draft.id === id)) return;
    if (next.draft) pauseSession(next);
    resumeSession(next, id);
  });
  const edit = workout => { editWorkoutTemplate(workout); go("builder"); };
  if (isBetterEdition() && !watchMode) return renderToday(state,{
    save,begin,edit,resume,overview:()=>go("overview"),workout:()=>{primeTimerAudio();go("workout");},
    openSlot:openOccurrence,calendar:()=>{calendarDate=localDate();go("calendar");},
    coach:()=>{openSessionId=null;go("coach");},
    settings:()=>settingsAt("[data-backups]"),
    gym:enterGymGuide,history:id=>{openSessionId=id;go("detail");},pain:()=>painReports(state),
    discard:session=>save(next=>{
      if(!next.pausedDrafts?.some(item=>item.id===session.id && item.transferId===session.transferId)) throw new PendingSetError();
      removePausedSession(next,session.id);
    },{reconfirm:true})
  });
  const workouts = listWorkouts(state);
  const paused = [...(state.pausedDrafts ?? [])].sort((a, b) => b.number - a.number);
  return h("div", {className:"phone-home"},
    h("h1", {}, t("Workouts", "训练")),
    state.draft && activeWorkoutCard(state.draft),
    h("section", { className: "workout-choice" + (!workouts.length ? " empty-plans" : ""), "aria-label": t("Workout plans", "训练计划") },
      h("div", { className: "program-choice" },
        h("h2", {}, t("Workout plans", "训练计划")), workouts.length > 0 && h("span", {className:"plan-count"}, String(workouts.length))),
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
              t("Edit", "编辑")),
            h("details", {}, h("summary", {}, t("Delete", "删除")),
              h("p", {}, t(`Delete “${template.name}”? Past workouts stay in History.`, `删除“${template.name}”？以往的训练仍保留在历史中。`)),
              button(t("Delete template", "删除模板"), () => save(next => removeWorkout(next, template.id),{reconfirm:true}), "danger")))))) :
        h("div", {className:"phone-empty"},
          h("div", {className:"plan-illustration", "aria-hidden":"true"},
            h("div", {className:"notebook"}, h("i", {}), h("i", {}), h("i", {}))),
          h("h3", {}, t("Your first workout", "你的第一项训练")),
          h("p", {className:"muted"}, t("Give your plan a name and choose the exercises you want to train.", "为计划命名，并选择想练的动作。"))),
      button(t("New workout", "新建训练"), () => edit(), "primary full new-plan"),
      !watchMode && isBetterEdition() && button(t("Training calendar","训练日历"),() => { calendarDate = localDate(); go("calendar"); },"full"),
      !watchMode && !isBetterEdition() && button(t("Explore gym", "探索训练场"), enterGymGuide, "full explore-link"),
      !watchMode && isBetterEdition() && button(t("Import workout from LLM","从 LLM 导入训练"), () => { openSessionId = null; go("coach"); }, "full")),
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
              { reconfirm:true, after: () => { removePausedId = null; announce(t("Paused workout discarded", "已丢弃暂停的训练")); } }), "danger")))
          : button(t("Remove", "移除"), () => { removePausedId = draft.id; show(); }, "paused-remove"))))) : null,
    watchMode ? button(t("Settings", "设置"), () => go("settings"), "full") : painReports(state));
}

function numericText(input) {
  const text = input.trim().normalize("NFKC").replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
}

function incompleteSet(exercise, result) {
  return ["missing","partial","interrupted"].includes(setEvidence(exercise,result));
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
    const logged = actual.exercises.find(item=>item.exerciseId===exercise.id);
    const sets = exercise.sets.filter(plan =>
      incompleteSet(effectiveExercise(session,exercise,plan.id), logged?.sets.find(result => result.plannedSetId === plan.id)));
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
  let reviewed = reviewKey(state);
  // These controls stay mounted while typing. Advance their review only
  // after their own write commits, never when another workout replaces it.
  const typing = {refresh:false, after:() => { reviewed = reviewKey(saved.state); }};
  const notes = h("textarea", { value: data.notes ?? "", onInput: event => {
    const value = event.target.value;
    changeDraft(draft => { draft.actual.notes = value || null; }, typing);
  } });
  const report = h("select", { onChange: event => {
    const reported = ({ yes: true, no: false })[event.target.value] ?? null;
    changeDraft(draft => { draft.actual.pain = { ...draft.actual.pain, reported }; });
  } }, h("option", { value: "" }, t("Not recorded", "未记录")), h("option", { value: "no" }, t("No", "否")), h("option", { value: "yes" }, t("Yes", "是")));
  report.value = data.pain?.reported === true ? "yes" : data.pain?.reported === false ? "no" : "";
  const better=isBetterEdition() && !watchMode;
  const savedFields = session.inputs ?? {};
  const date=better && trainingDateEditor(session,state,(raw,valid)=>changeDraft(draft=>{
    (draft.inputs ??= {}).trainingDate=raw;
    if (valid) draft.trainingDate=raw;
  },typing));
  const effort=better && effortEditor(savedFields.effort ?? data.effort,(raw,value)=>changeDraft(draft=>{
    (draft.inputs ??= {}).effort=raw;
    if (value!==undefined) draft.actual.effort=value;
  },typing));
  const measure = (key, valid) => h("input", {
    type: "text", inputMode: key === "effort" ? "numeric" : "decimal",
    value: savedFields[key] ?? data[key] ?? "",
    onInput: event => {
      const raw = event.target.value;
      const value = numericText(raw);
      changeDraft(draft => {
        (draft.inputs ??= {})[key] = raw;
        draft.actual[key] = value !== null && valid(value) ? value : null;
      }, typing);
    }
  });
  const weight=measure("bodyweightKg",v=>v>0);
  const weightWarning=h("small",{className:"invalid-measure",role:"alert"});
  function checkWeight() {
    weightWarning.textContent=!weight.value.trim() || numericText(weight.value)>0 ? "" :
      t("Use a positive weight or leave it blank.","请输入正数体重，或留空。");
    weight.setCustomValidity(weightWarning.textContent);
  }
  if (better) {checkWeight();weight.addEventListener("input",checkWeight);}
  const missing = reviewMissing(session);
  const entries = pendingSets(session);
  function openRow(row,opener) {
    const {slot,original,result,ordinal}=row;
    const key=reviewed;
    if (slot) {
      const current=entries.find(item=>item.setId===slot.id);
      if (current) {resolve(current,false);return;}
      save(next=>{
        requireReview(next,key);
        visitSet(next.draft,original.id,slot.id);
      },{refresh:false,after:()=>go("workout")});
      return;
    }
    const editor=setEditor(session,original,row);
    editor.view.open=true;
    const dialog=stationDialog(opener,t("Extra attempt","额外尝试"),
      h("form",{onSubmit:event=>{
        event.preventDefault();
        const value=editor.read();
        if (!value) {
          error.textContent=t("Choose a recorded or skipped result. Removing this attempt requires a History correction.",
            "请选择记录结果或跳过。如需移除此项，请在历史中更正。");
          return;
        }
        save(next=>{
          requireReview(next,key);
          const draft=next.draft;
          const entry=draft.actual.exercises.find(item=>item.exerciseId===original.id);
          const index=entry.sets.findIndex(item=>item.ordinal===ordinal);
          if (index<0 || JSON.stringify(entry.sets[index])!==JSON.stringify(result)) throw new PendingSetError();
          entry.sets[index]=structuredClone(value);
          if (JSON.stringify(value)!==JSON.stringify(result)) {
            if (original.kind==="hold") entry.formConfirmation=null;
            if (original.kind==="jumps") entry.landingConfirmation=null;
          }
          validateDraftMeasurements(draft);
        },{after:()=>dialog.close()});
      }},editor.view,h("button",{type:"submit",className:"primary full"},t("Save attempt","保存本次尝试"))));
    const error=h("small",{role:"alert"});
    dialog.append(error);
  }
  function resolve(item,discard) {
    const key=reviewed;
    save(next => {
      requireReview(next,key);
      resolveEntry(next.draft,item,discard);
    }, {reconfirm:discard,refresh:false,after() {
      go(discard ? "review" : "workout");
      if (!discard) {
        const input = document.querySelector("[data-station-reps], input[data-live-field], [data-action='start-set'], [data-live-action='start'], [data-live-action='finish'], [data-action='finish-set']");
        input?.focus({preventScroll:true});
      }
    }});
  }
  let finishing = false;
  function finish() {
    if (finishing || better && ![date.input,effort.input,weight].every(input=>input.reportValidity())) return;
    finishing = true;
    const key=reviewed;
    save(next => {
      requireReview(next,key);
      finishSession(next);
    }, { reconfirm:true, after: () => {
      completedSession = session.id;
      feedback([18, 45, 28]);
      openSessionId = session.id;
      go("detail");
    } }).finally(()=>{finishing=false;});
  }
  return h("div", {}, h("h1", {}, t("Review workout", "核对训练记录")),
    h("p", { className: "muted" }, t(`${sessionName(session)} · Session #${session.number}`, `${sessionName(session)} · 第 ${session.number} 次训练`)),
    better && h("section",{className:"card receipt-head"},date.view,renderReceipt(session,openRow)),
    pendingReview(session,entries,resolve,() => go(isBetterEdition() && !watchMode ? "overview" : "home")),
    missing.length ? h("details", { className: "card warning" },
      h("summary", {}, t("Missing results", "还未填写的项目")), h("ul", {}, missing.map(item => h("li", {}, item)))) : null,
    h("section", { className: "card" },
      better ? effort.view : field(t("Session effort (1–10)", "本次训练强度感受（1–10）"), measure("effort", v => Number.isInteger(v) && v >= 1 && v <= 10)),
      field(t("Bodyweight (kg)", "体重（公斤）"), weight),better && weightWarning,
      field(t("Pain reported", "本次是否出现疼痛"), report),
      data.pain?.reported === true ? [
        field(t("Pain location", "疼痛部位"), h("input", { value: data.pain.location ?? "", onInput: event => {
          const value = event.target.value;
          changeDraft(draft => { draft.actual.pain.location = value; }, typing);
        } })),
        field(t("Pain related to", "疼痛发生于"), (() => {
          const control = h("select", { onChange: event => {
            const value = event.target.value;
            changeDraft(draft => { draft.actual.pain.relatedItem = value || null; }, typing);
          } }, h("option", { value: "" }, t("Not recorded", "未记录")), h("option", { value: "run" }, t("Run", "跑步")), h("option", { value: "strength work" }, t("Strength work", "力量训练")));
          control.value = data.pain.relatedItem ?? "";
          return control;
        })())
      ] : null,
      field(t("Notes", "备注"), notes)),
    painReports(state),
    h("div", { className: "buttons" },
      button(t("Back to workout", "返回训练"), () => go("workout")),
      !entries.length && button(missing.length ? t("Finish with missing data", "保留未填项并结束训练") : t("Finish workout", "结束训练"), finish, "primary")));
}

let historyFilterId = "",historyQuery="";
let historyOrigin=null;
function returnToHistoryOrigin() {
  const origin=historyOrigin;
  if(!origin) {go("history");return;}
  go(origin.page);
  const target=origin.page==="workout" ? main.querySelector('[data-action="previous-sets"],[data-live-action="previous-sets"]') :
    origin.page==="history" ? main.querySelector('[data-history-session="'+CSS.escape(origin.sessionId)+'"]') :
      main.querySelectorAll("button")[origin.focusIndex];
  if(target) {
    for(let node=target.parentElement;node;node=node.parentElement) if(node.tagName==="DETAILS") node.open=true;
    target.focus({preventScroll:true});
  }
  phoneContent.scrollTop=origin.scroll;
  window.scrollTo(0,origin.windowY);
  if(origin.page==="workout" && target) {
    target.click();
    main.querySelector('[data-action="source-session"]')?.focus({preventScroll:true});
  }
}
let progressOrigin=null;
function returnToProgress() {
  const origin=progressOrigin;
  go("progress");
  if (!origin) return;
  for (const [key,label] of origin.filters) {
    const select=main.querySelector('[data-progress-filter="'+key+'"]');
    const chosen=[...(select?.options ?? [])].find(option=>option.textContent===label);
    if (!chosen) continue;
    select.value=chosen.value;
    select.dispatchEvent(new Event("change"));
  }
  const target=[...main.querySelectorAll("[data-progress-link]")].find(node=>node.dataset.progressLink===origin.link)
    ?? main.querySelector('[data-progress-filter="'+origin.fallback+'"]');
  if (target) {
    const panel=target.closest("details");
    if (panel) panel.open=true;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"center",inline:"center"});
    if (origin.scroll!==undefined) phoneContent.scrollTop=origin.scroll;
    if (origin.windowY!==undefined) window.scrollTo(0,origin.windowY);
  }
}
function historyList(state) {
  const history = workoutHistory(state, historyFilterId);
  historyFilterId = history.selectedId;
  const title = h("h1", {}, t("History", "历史"));
  if (!history.sessions.length) {
    return h("div", {}, title, h("p", {className:"muted"}, t("Finished workouts appear here.", "完成的训练会显示在这里。")));
  }
  const card = session => h("button", {
    type: "button", className: "day-card", "data-history-session": session.id,
    onClick: () => { openSessionId = session.id; go("detail"); }
  }, h("strong", {}, sessionName(session)), h("span", {}, `#${session.number}`),
  h("small", {}, [session.snapshot.program?.name, session.trainingDate].filter(Boolean).join(" · ")));
  const list = h("div",{className:"stack"});
  const search=h("input",{type:"search",value:historyQuery,"data-history-search":"",onInput:event=>{
    historyQuery=event.target.value;refresh();
  }});
  function refresh() {
    const rows=matchingHistory(workoutHistory(state,historyFilterId).sessions,historyQuery);
    list.replaceChildren(...rows.map(card));
    if(!rows.length) list.append(h("p",{className:"muted"},t("No matching workouts","无匹配训练")),
      button(t("Clear search","清除搜索"),()=>{historyQuery="";search.value="";refresh();search.focus();}));
  }
  refresh();
  const select = h("select", {"data-history-filter":"", onChange(event) {
    historyFilterId = event.currentTarget.value;
    refresh();
  }}, h("option", {value:""}, t("All workouts", "全部训练")),
  history.filters.map(({id, label}) => h("option", {value:id}, label)));
  select.value = historyFilterId;
  return h("div", {className:"stack"}, title, field(t("Workout", "训练计划"), select),
    isBetterEdition() && field(t("Search movement, workout or date","搜索动作、训练或日期"),search),list);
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
      if (!isBetterEdition() || watchMode) article.append(renderHistorySets(session));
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

function shareText(opener,session,fallback) {
  const text=formatClaude(session);
  async function send(target) {
    if (!navigator.share) { showCopyText(target,text);return; }
    try { await navigator.share({text}); }
    catch (error) {if (error.name!=="AbortError") showCopyText(target,text);}
  }
  if (!isBetterEdition()) return send(fallback);
  const title=t("Share preview","分享预览");
  const content=h("textarea",{rows:10,readOnly:true,value:text,"aria-label":t("Workout text","训练文本")});
  const notice=h("p",{role:"status"});
  const reviewed=saved.version;
  const dialog=stationDialog(opener,title,h("div",{className:"stack","data-share-preview":""},
    h("p",{},t("Check the full text, including personal notes and pain reports. Anyone who receives it can keep a copy.",
      "请核对完整文本，其中可能包含个人备注和疼痛报告。接收者可以保留副本。")),content,notice,
    button(navigator.share?t("Share this text","分享此文本"):t("Select text to copy","选择要复制的文本"),async()=>{
      if (reviewed!==saved.version || unsettled() || !opener.isConnected) {
        notice.textContent=t("Reopen the saved workout and review it again.","请重新打开已保存的训练，再次核对。");return;
      }
      if (!navigator.share) {content.focus();content.select();return;}
      try { await navigator.share({text});dialog.close(); }
      catch (error) {if (error.name!=="AbortError") {notice.textContent=t("Select and copy the text instead.","请手动选择并复制文本。");content.focus();content.select();}}
    },"primary")));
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
  const better=isBetterEdition() && !watchMode;
  const slot=state.calendarSlots?.find(row=>row.sessionTransferId===session.transferId);
  const history=showHistoryText(formatHistory(session),session);
  const reference=session.close?.previousSession;
  const source=reference && state.sessions.find(row=>row.id===reference.sessionId);
  if (source && source.revision!==reference.revision) history.prepend(h("p",{className:"muted"},
    t("Comparison kept from ","保留比较记录 ")+reference.trainingDate+" · #"+reference.number+" · r"+reference.revision+
    t(". The source is now ","。当前来源为 ")+source.trainingDate+" · r"+source.revision));
  const label={calendar:t("Back to calendar","返回日历"),home:t("Back to Today","返回今天"),
    workout:t("Back to Last time","返回上次记录")}[historyOrigin?.page];
  function focusRow(row) {
    const target=main.querySelector('[data-history-exercise="'+CSS.escape(row.original.id)+'"] [data-history-set="'+row.ordinal+'"]');
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:"center"});
  }
  return h("div", {}, progressOrigin && button(t("Back to Progress","返回进度"),returnToProgress),
    label && button(label,returnToHistoryOrigin),
    button(t("Back to History", "返回历史"), () => historyOrigin?.page==="history" ? returnToHistoryOrigin() : go("history")),
    completedSession === session.id ? h("section", { className: "card hero completion" },
      h("span", { className: "completion-icon", "aria-hidden": "true" }, "✓"),
      h("div", {}, h("h2", {}, t("Workout saved", "训练已保存")), h("p", {}, t("Ready to copy or share.", "现在可以复制或分享。")))) : null,
    h("h1", {}, sessionName(session)),
    session.snapshot.program ? h("p", {}, session.snapshot.program.name) : null,
    h("p", { className: "muted" }, t(`${session.trainingDate} · Session #${session.number} · Plan ${session.planVersion}`,
      `${session.trainingDate} · 第 ${session.number} 次训练 · 计划版本 ${session.planVersion}`)),
    better && h("section",{className:"card receipt-head"},
      slot && h("small",{},t("Scheduled ","安排日期 ")+slot.date+(slot.originalDate && slot.originalDate!==slot.date ?
        t(" · originally "," · 原定 ")+slot.originalDate:"")),
      renderReceipt(session,focusRow),
      h("p",{},t("Session effort","本次训练强度")+" · "+(session.actual.effort==null?t("Not recorded","未记录"):session.actual.effort+"/10")),
      h("details",{},h("summary",{},t("Recorded times","记录时间")),h("p",{},session.startedAt),
        h("p",{},session.finishedAt),h("small",{},session.timeZone ?? t("Time zone unknown","时区未知")))),
    better && h("div",{className:"buttons"},
      button(t("Edit workout", "编辑训练记录"), () => go("edit")),
      button(t("Ask for advice","获取训练建议"), () => go("coach")),
      requestsFor(state,session).length>0 && h("small",{"data-prepared-count":""},t("Prepared requests","准备好的请求")+" · "+requestsFor(state,session).length)),
    better && adviceLinks(state,session,openAdvice),
    better && renderHistorySets(session,item=>whyTargets(state,session,item,null,{history:true})),
    isBetterEdition() && h("p",{className:"muted"},t("Copy for Claude and Share include full historical context, notes and pain reports. For a limited request, choose Ask for advice.",
      "复制给 Claude 和分享会包含完整历史背景、备注和疼痛报告。如需限制分享范围，请选择“获取训练建议”。")),
    h("div", { className: "buttons" }, button(t("Copy for Claude", "复制给 Claude"), doCopy, "primary"),
      button(t("Share", "分享"), event=>shareText(event.currentTarget,session,fallback)), !better && isBetterEdition() && button(t("Ask for advice","获取训练建议"), () => go("coach")),
      !better && button(t("Edit workout", "编辑训练记录"), () => go("edit")),
      !watchMode && button(t("Replay in gym", "在训练场回放"), () => { replayIndex = 0; go("replay"); })),
    h("details", {}, h("summary", {}, t("Workout file", "训练文件")),
      button(t("Send workout file", "发送单次训练文件"), doTransfer)),
    historicalPain(session,state),fallback,better ? h("details",{},h("summary",{},
      t("Context and comparisons","背景与比较")),history) : history);
}

function historyEditor(state) {
  const entry = state.sessions.find(item => item.id === openSessionId);
  if (!entry) return historyList(state);
  return renderHistoricalEditor(entry, {state,
    cancel: () => go("detail"),
    save: (actual, reason, supersedeReportId,trainingDate) => save(next => {
      const current = next.sessions.find(item => item.id === entry.id);
      if (!current || current.revision !== entry.revision) {
        throw new RangeError(t("This workout changed in another tab. Open the latest version to edit it.", "这次训练已在另一标签页修改。请打开最新记录后再编辑。"));
      }
      editSession(next, entry.id, actual, { reason, supersedeReportId,trainingDate });
    }, { after: () => {formCommitted();go("detail");} })
  });
}

function selectSetting(value, options, onChange) {
  const control = h("select", { onChange: event => onChange(event.target.value) },
    options.map(([key, name]) => h("option", { value: key }, term(name))));
  control.value = value;
  return control;
}

function settingsAt(selector) {
  go("settings");
  main.querySelector(selector)?.scrollIntoView({block:"start"});
}
function benchmarks() {
  if (view!=="info") go("info");
  main.querySelector("[data-benchmarks]")?.scrollIntoView({block:"start"});
}

function settings(state) {
  const defaultStack = selectSetting(state.settings.chestStackId ?? "", [
    ["", t("Use workout setup", "使用计划设置")],
    ...CHEST_STACK_IDS.map(id => [id, chestStackName(id)])
  ], value => save(next => {
    if (value) next.settings.chestStackId = value;
    else delete next.settings.chestStackId;
  }, {refresh: false}));
  defaultStack.setAttribute("data-default-chest-stack", "");
  const standard = h("select", { onChange: event => {
    const value = event.target.value || null;
    save(next => { next.settings.selectedScoreStandard = value; }, { refresh: false });
  } }, h("option", { value: "" }, t("None", "不选")), h("option", { value: SCORE_STANDARD }, term(SCORE_STANDARD)));
  standard.value = state.settings.selectedScoreStandard ?? "";
  return h("div", {}, h("h1", {}, t("Settings", "设置")),
    isBetterEdition() && h("div",{className:"buttons"},
      button(t("Backups","备份工具"),()=>main.querySelector("[data-backups]").scrollIntoView()),
      button(t("Gyms","健身房清单"),()=>main.querySelector("[data-gyms]").scrollIntoView()),
      button(t("Version","版本"),()=>main.querySelector("[data-version-info]").scrollIntoView())),
    h("section", { className: "card","data-preferences":"" }, h("h2", {}, t("Preferences", "偏好设置")),
      languageSetting(),
      field(t("Theme", "外观"), selectSetting(state.settings.theme ?? "dark", [["dark", t("Dark", "深色")], ["light", t("Light", "浅色")]],
        value => save(next => { next.settings.theme = value; }, { refresh: false, after: () => applyTheme(value) }))),
      field(t("Default weight unit", "默认重量单位"), selectSetting(state.settings.loadUnit ?? "kg",
        [["kg", t("Kilograms (kg)", "公斤（kg）")], ["lb", t("Pounds (lb)", "磅（lb）")]],
        value => save(next => { next.settings.loadUnit = value; }, { refresh: false }))),
      isBetterEdition() && field(t("Automatic rest","自动休息计时"),selectSetting(state.settings.autoRest===false?"off":"on",
        [["on",t("On","开启")],["off",t("Off","关闭")]],value=>save(next=>{
          next.settings.autoRest=value==="on";
          if (value==="off" && next.draft?.timer?.kind==="rest") delete next.draft.timer;
        },{refresh:false}))),
      field(t("Chest press for future workouts", "下次训练使用的推胸机"), defaultStack)),
    h("section", { className: "card" }, h("h2", {}, t("Fitness tests", "体能测试")),
      field(t("Optional score standard", "参考评分标准（可选）"), standard),
      button(t("View scoring tables", "查看评分表"), benchmarks)),
    h("details", { className: "card" }, h("summary", {}, t("Wearable support", "穿戴设备支持")),
      h("p", {}, t("Xiaomi Watch 5 supports Android pairing. The iPhone web app currently can’t receive sets or sensor data from the watch.",
        "小米手表 5 支持与 Android 配对。iPhone 上的网页应用目前无法从手表接收组数记录或传感器数据。"))),
    isBetterEdition() && renderGymInventory(state,save), backupPanel(), transferPanel(),
    h("section", { className: "card","data-version-info":"" }, h("h2", {}, t("App version", "应用版本")),
      isBetterEdition() && storageGuide(),
      h("p", {}, document.title + " · ", h("code", {}, document.querySelector('meta[name="tracker-release"]')?.content
        ?? t("Version unavailable", "版本号不可用")))));
}

function backupInspection(local, backup) {
  const {groups, firstDate, lastDate, otherChanges} = inspectBackup(local,backup);
  const plans = backup.workouts ?? [];
  const activePlans = listWorkouts(backup);
  const visiblePlans = new Set([...listWorkouts(local),...activePlans]);
  const archived = plans.filter(plan=>plan.archived).length;
  const legacyCopies = plans.length-activePlans.length-archived;
  const labels = {
    removed:t("Only on this device · will be removed","仅在此设备上 · 恢复时移除"),
    changed:t("Different versions · the backup copy will replace this device’s copy","内容不同 · 备份版本将替换本机版本"),
    added:t("Only in the backup · will be added","仅在备份中 · 恢复时添加"),
    identical:t("Identical in both","两处内容相同")
  };
  const status = {finished:t("Finished","已完成"),active:t("In progress","进行中"),paused:t("Paused","已暂停")};
  function describe(kind,row,source) {
    if (kind === "calendar") return [t("Scheduled workout","已安排的训练"),row.date,
      source.workouts.find(plan => plan.id === row.workoutId)?.name].join(" · ");
    if (kind === "session") {
      const {record} = row;
      return [t("Session","训练记录")+" #"+record.number, record.trainingDate, sessionName(record), status[row.status]].join(" · ");
    }
    if (kind === "plan") return [t("Plan","计划"),row.name,"v"+row.version,
      row.archived ? t("Archived","已归档") : visiblePlans.has(row) ? t("Active","启用") : t("Legacy copy","旧版副本")].join(" · ");
    return (kind === "program" ? t("Program","训练方案") : t("Custom exercise","自定义动作"))+" · "+row.name;
  }
  const sections = Object.entries(groups).map(([key,rows]) => {
    const summary = labels[key]+" ("+rows.length+")";
    if (!rows.length) return h("p",{},summary);
    const list = h("ul");
    const details = h("details",{"data-backup-group":key,onToggle() {
      if (!details.open || list.childElementCount) return;
      for (const {kind,before,after} of rows) {
        const from = before && describe(kind,before,local), to = after && describe(kind,after,backup);
        list.append(h("li",{},from && to && from !== to ? from+" → "+to : to ?? from));
      }
    }},h("summary",{},summary),list);
    return details;
  });
  const names = {coachOrigins:t("target explanations","目标说明"),coachFeedback:t("private replies","私人回复"),coachReviews:t("advice reviews","建议核对"),coachDecisions:t("advice decisions","建议决定"),coachRequests:t("private coaching requests","私人训练建议请求"),gymInventory:t("gym and plate inventories","健身房及杠铃片清单"),settings:t("settings","设置"),baselineTests:t("baseline tests","基准测试"),independentTests:t("other tests","其它测试"),
    painReports:t("pain reports","疼痛记录"),weekDecisions:t("weekly decisions","每周决定"),suggestionStates:t("suggestion decisions","建议处理记录"),
    variableHistory:t("variable history","参数历史"),anchorDate:t("cycle start date","周期开始日期"),nextSessionNumber:t("next session number","下次训练编号")};
  return h("section",{"data-backup-inspection":""},h("h3",{},t("Backup preview","备份预览")),
    h("p",{},t(`Saved plans · ${activePlans.length} active, ${archived} archived.`,
      `已保存的计划：${activePlans.length} 个启用，${archived} 个已归档。`)),
    legacyCopies>0 && h("p",{},t(`Legacy plan copies hidden from Home · ${legacyCopies}`,`首页隐藏的旧版计划副本 · ${legacyCopies} 个`)),
    h("p",{},t(`Sessions · ${backup.sessions.length} finished, ${backup.draft ? 1 : 0} in progress, ${backup.pausedDrafts?.length ?? 0} paused.`,
      `训练记录：已完成 ${backup.sessions.length} 次，进行中 ${backup.draft ? 1 : 0} 次，已暂停 ${backup.pausedDrafts?.length ?? 0} 次。`)),
    (backup.coachFeedback || local.coachFeedback) && h("p",{"data-feedback-count":""},t("Private replies and decisions","私人回复和决定")+" · "+
      [local,backup].map(s=>(s.coachFeedback?.filter(r=>r.parse!=="removed").length ?? 0)+" / "+(s.coachDecisions?.length ?? 0)).join(" → ")),
    (backup.coachRequests || local.coachRequests) && h("p",{"data-request-count":""},t("Private requests on this device","本机私人请求")+" · "+(local.coachRequests?.length ?? 0)+" → "+(backup.coachRequests?.length ?? 0)),
    firstDate && h("p",{},t("Training dates","训练日期")+" · "+firstDate+(firstDate===lastDate ? "" : " – "+lastDate)),
    h("p",{},t("Full restore replaces all Tracker data on this device with this file.","完整恢复会将此设备上的全部训练数据替换为此文件中的内容。")),
    otherChanges.includes("painReports") && h("details",{"data-report-replacement":""},
      h("summary",{},t("Pain issues on this device after full restore","完整恢复后的本机疼痛记录")+" · "+local.painReports.length+" → "+backup.painReports.length),
      h("h4",{},t("Current","当前")),local.painReports.map(report=>h("p",{},reportSummary(report))),
      h("h4",{},t("After restore","恢复后")),backup.painReports.map(report=>h("p",{},reportSummary(report)))),
    sections,otherChanges.length ? h("p",{},t("Other data that will change","其它将更改的数据")+" · "+otherChanges.map(key=>names[key]).join(t(", ","、"))) : null);
}

function additionPreview(local,session,source) {
  const events=[...(session.revisions ?? []),session].map(row=>row.actual.pain);
  const related=source?.painReports.filter(item=>item.sourceSessionId===session.id) ?? [];
  const locations=new Set(events.filter(event=>event.reported).map(event=>(event.location?.trim() || "Location not recorded").toLowerCase()));
  const conflicts=local.painReports.filter(report=>locations.has(report.location.trim().toLowerCase()));
  return h("small",{"data-history-only":""},
    t("History only. Current issues stay unchanged.","仅添加历史记录。本机当前状态保持不变。"),
    (locations.size || related.length) && h("span",{}," · "+t("Pain that day","当天疼痛")+" · "+events.map(event=>painText(event)).join(" → ")),
    related.map(report=>h("span",{}," · "+t("In file","文件中")+" · "+reportSummary(report))),
    conflicts.map(report=>h("span",{}," · "+t("Same location on this device","本机相同部位")+" · "+reportSummary(report))));
}

function selectBackupWorkouts(local,backup,apply) {
  const selected=new Set();
  const body=h("div");
  const submit=button(t("Add selected workouts","添加所选训练"),()=>apply([...selected]));
  submit.disabled=true;
  const name=session=>[session.trainingDate,"#"+session.number,sessionName(session)].join(" · ");
  const reasons={
    identical:t("Already on this device","本机已有相同记录"),
    conflict:t("Same workout, different saved version","本机有同一训练的不同版本"),
    unavailable:t("Requires a matching program or exercise catalogue","需要匹配的训练方案或动作目录")
  };
  const details=h("details",{"data-workout-additions":"",open:true,onToggle() {
    if (!details.open || body.hasChildNodes()) return;
    const rows=inspectFinishedAdditions(local,backup);
    const choices=rows.filter(row=>row.status==="ready");
    body.append(h("p",{},t("Select finished workouts to add. Tracker keeps the local records and assigns new session numbers.",
      "选择要添加的已完成训练。Tracker 将保留本机记录，并为新增训练分配新编号。")),
      ...choices.map(row=>h("label",{className:"checkbox-field"},h("input",{type:"checkbox",value:row.id,onChange(event) {
        if (event.target.checked) selected.add(row.id); else selected.delete(row.id);
        submit.disabled=!selected.size;
      }}),name(row.session),additionPreview(local,row.session,backup),row.requiredPlan && h("small",{},
        t("Also adds an archived plan","同时添加一份已归档计划")+" · "+row.requiredPlan.name))));
    if (choices.length) body.append(submit);
    else body.append(h("p",{},t("No missing finished workouts are available to add.","暂无可添加的缺失训练记录。")));
    for (const [status,label] of Object.entries(reasons)) {
      const excluded=rows.filter(row=>row.status===status);
      if (excluded.length) body.append(h("details",{"data-excluded-workouts":status},h("summary",{},label+" ("+excluded.length+")"),
        h("ul",{},excluded.map(row=>h("li",{},name(row.session))))));
    }
  }},h("summary",{},t("Add missing finished workouts","添加缺失的已完成训练")),body);
  return details;
}

function backupPanel() {
  const notice = h("p", { className: "hint", role: "status" });
  const preview = h("div",{"data-import-preview":""});
  const better=isBetterEdition();
  const adding=better && backupMode==="add";
  function changeIntent(mode) {
    backupMode=mode;
    backupCandidate=null;
    resetStep=0;
    show();
    main.querySelector("[data-import-mode]")?.scrollIntoView({block:"nearest"});
  }
  function intent(id,label) {
    return h("button",{type:"button","aria-pressed":String(backupMode===id),className:backupMode===id?"primary":"",
      onClick:()=>changeIntent(id)},label);
  }
  let reading = 0;
  const download = button(t("Download JSON backup", "下载 JSON 备份"), async () => {
    await saveQueue;
    if (failedChanges.length) { notice.textContent = t("Resolve the pending save before backing up.", "请先解决当前的保存问题，再备份。"); return; }
    const current=await readState(db).catch(()=>null);
    if (!current || unsettled()) { notice.textContent=t("Check your saved entries before backing up.","备份前请检查已保存的记录。"); return; }
    downloadSaved(current.state,t(`workouts-${localDate()}.json`, `训练记录-${localDate()}.json`),message=>{ notice.textContent=message; });
  });
  const picker = h("input", { id: "backup-file", type: "file", accept: ".json,application/json",
    onChange: async event => {
      const file = event.target.files[0];
      if (!file) return;
      const request = ++reading;
      backupCandidate = null;
      preview.replaceChildren();
      notice.textContent = t("Reading backup…","正在读取备份…");
      try {
        const parsed = decodeBackup(await file.text());
        const consistent=adding || await intactReplies(parsed);
        if(request!==reading || !picker.isConnected) return;
        if(!consistent) {
          notice.textContent=t("A saved answer differs from its checksum. Nothing was replaced. Keep the file and use Add finished workouts to recover validated sessions.",
            "保存的回复与校验值不符。未替换数据。请保留文件，使用添加已完成训练恢复通过验证的记录。");
          return;
        }
        await saveQueue;
        if (request !== reading || !picker.isConnected) return;
        backupCandidate = parsed;
        resetStep=0;
        show();
        main.querySelector("[data-import-preview]")?.scrollIntoView({block:"start"});
      } catch (error) {
        if (request !== reading || !picker.isConnected) return;
        notice.textContent = [t("The file is not a valid Workout tracker backup.", "这不是有效的训练记录备份。"),fileIssue(error)].filter(Boolean).join(" ");
      }
    } });
  const backup = backupCandidate;
  const reviewedVersion = saved.version;
  async function applyReviewed(change,after) {
    await saveQueue;
    if (backupCandidate !== backup) return;
    if (failedChanges.length) {
      notice.textContent = t("Resolve the pending save before importing.","请先解决当前的保存问题，再导入。");
      return;
    }
    if (!preview.isConnected || saved.version !== reviewedVersion) { show(); return; }
    await save(next => {
      if (backupCandidate !== backup || saved.version !== reviewedVersion)
        throw new RangeError(t("Review this backup again before importing.","请再次核对备份后再导入。"));
      change(next);
    },{reconfirm:true,after});
  }
  const reset = () => save(next => resetState(next), { reconfirm:true, after: () => {
    backupCandidate = null;
    resetStep = 0;
    go("home");
  } });
  if (backup) {
    if (adding) {
      preview.append(selectBackupWorkouts(saved.state,backup,ids=>{
        let count;
        return applyReviewed(next=>{count=addFinishedFromBackup(next,backup,ids);},()=>{
          backupCandidate=null;
          backupMode="replace";
          announce(t(`Added ${count} finished workouts.`,`已添加 ${count} 次已完成训练。`));
        });
      }));
    } else preview.append(better ? backupInspection(saved.state,backup) :
      h("p", {}, t(`Backup preview · ${backup.sessions.length} finished, ${backup.draft ? 1 : 0} in progress, and ${backup.pausedDrafts?.length ?? 0} paused. Restoring replaces workouts and settings on this device.`,
        `备份预览 · 已完成 ${backup.sessions.length} 次、进行中 ${backup.draft ? 1 : 0} 次、已暂停 ${backup.pausedDrafts?.length ?? 0} 次。恢复将替换此设备上的训练和设置。`)));
    preview.append(h("div", { className: "buttons" }, button(t("Cancel restore", "取消恢复"), () => changeIntent("replace")),
        !adding && button(t("Replace with this backup", "用此备份恢复"), () =>
          applyReviewed(next=>replaceState(next,backup),()=>{
            backupCandidate = null;
            go(saved.state.draft ? "workout" : "home");
          }), "danger")));
  }
  const privateArchive=h("input",{type:"checkbox","data-private-archive":""});
  const archive = isBetterEdition() && button(t("Read offline","离线阅读"),async()=>{
    const includeAdvice=privateArchive.checked;
    await saveQueue;
    if (failedChanges.length) {notice.textContent=t("Resolve the pending save before exporting.","请先解决待保存的问题，再导出。");return;}
    const current=await readState(db).catch(()=>null);
    if (!current) {notice.textContent=t("Saved records could not be read. Try again.","无法读取保存的训练记录，请重试。");return;}
    if(includeAdvice && (!privateArchive.isConnected || !privateArchive.checked || current.version!==reviewedVersion)) {
      notice.textContent=t("Data changed. Review the export again.","数据已更改。请重新核对导出。");return;
    }
    privateArchive.checked=false;
    downloadFile(new Blob([readableArchive(current.state,activeLanguage(),{includeAdvice})],{type:"text/html;charset=utf-8"}),"workout-archive-"+localDate()+".html");
  });
  return h("div",{},h("section", { className: "card","data-backups":"" }, h("h2", {}, t("Backup", "备份")),
    better && h("p",{},t("Keep a private JSON file for restoring all saved data. Read offline downloads a private HTML archive of workouts for reading only.",
      "请妥善保管用于恢复全部已保存数据的 JSON 文件。离线阅读会下载仅供查看的私人 HTML 训练归档。")),
    better && saved.state.coachFeedback?.some(row=>row.parse!=="removed") && h("label",{className:"checkbox-field"},privateArchive,
      t("Include private replies and decision notes in this HTML file","在此次 HTML 文件中包含私人回复和决定备注")),
    h("div",{className:"buttons"},download,archive),
    better && h("div",{"data-import-mode":""},
      h("h3",{},t("From a JSON backup","从 JSON 备份导入")),
      h("div",{className:"buttons"},intent("replace",t("Restore everything","完整恢复")),intent("add",t("Add finished workouts","添加已完成训练"))),
      h("p",{},adding?t("Preview missing workouts and conflicts. Keep local plans, drafts and settings.","预览缺失记录和冲突。保留本机计划、草稿和设置。"):
        t("Inspect which records and settings would be replaced. Choose a file to preview it first.","先选择文件，检查哪些记录和设置将被替换。"))),
    field(t("Choose JSON backup", "选择 JSON 备份文件"), picker), notice, preview),
    h("section", { className: "card","data-reset":"" }, h("h3", {}, t("Reset device data", "重置设备数据")),
      better && h("p",{},t("A reset removes this edition’s local data. Files outside the app and copies already shared remain.",
        "重置将删除此版本的本机数据。应用外的文件和已经分享的副本仍会保留。")),
      better && button(t("Go to backup","前往备份"),()=>main.querySelector("[data-backups]").scrollIntoView()),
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
  const preview=h("div");
  let reviewed;
  const file = h("input", { id: "workout-transfer-file", onChange() {reviewed=null;preview.replaceChildren();}, type: "file", accept: ".json,application/json", required: true });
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
      if (file.files[0] !== selected || !file.isConnected) return;
      let imported;
      if (isBetterEdition()) {
        let session;
        try { session=inspectWorkoutTransfer(saved.state,json); }
        catch (error) { notice.textContent=fileIssue(error) || t("Invalid workout file.","训练文件无效。"); return; }
        if (!session) { notice.textContent=t("This workout is already on this device.","此设备上已存在这次训练。"); return; }
        if (reviewed?.version !== saved.version || reviewed?.json !== json) {
          reviewed={version:saved.version,json};
          preview.replaceChildren(h("p",{},[session.trainingDate,sessionName(session),"#"+session.number+" → #"+saved.state.nextSessionNumber].join(" · ")),
            additionPreview(saved.state,session));
          notice.textContent=t("Review this workout and press Add workout again to confirm.","请核对记录并再次按“添加训练”确认。");
          return;
        }
      }
      const version=saved.version;
      save(state => {
        if (saved.version!==version) throw new RangeError(t("Review this workout again.","请重新核对训练记录。"));
        imported = importWorkoutTransfer(state, json);
      }, { refresh: false, reconfirm:true, after: () => {
        if (imported) { openSessionId = imported.id; go("detail"); announce(t("Workout added", "已添加训练")); }
        else notice.textContent = t("This workout is already on this device.", "此设备上已存在这次训练。");
      } });
    } },
    field(t("Choose a workout file", "选择单次训练文件"), file),preview,
    h("button", { type: "submit" }, t("Add workout", "添加训练")),
    notice));
}

function explore(place) {
  const station = GYM_STATIONS.find(item => item.id === place.stationId);
  exploredPlace = {...place, exerciseId:place.exerciseId ?? station?.exerciseIds[0] ?? null};
  show();
  main.querySelector("[data-place-title]")?.focus({preventScroll: true});
}

function enterGymGuide() {
  if (view===dirtyForm) return confirmLeave(enterGymGuide);
  if (view !== "lobby") pocketedPage = view;
  view = "lobby";
  explore(exploredPlace);
}

function arrangeGym(surface) {
  const inPhone = surface === "phone";
  const inWorld = !watchMode && !inPhone;
  if (!watchMode && (surface === "lobby") !== (location.hash === "#gym")) {
    const url = new URL(location.href);
    url.hash = surface === "lobby" ? "gym" : "";
    window.history.replaceState(window.history.state, "", url);
  }
  document.body.dataset.surface = surface;
  phone.hidden = inWorld;
  worldApp.hidden = !inWorld;
  const host = inWorld ? worldApp : phoneContent;
  if (main.parentElement !== host) host.append(main);
  phoneToggle.hidden = !inWorld;
  phoneToggle.setAttribute("aria-label", t("Open phone", "打开手机"));
  phoneToggle.replaceChildren(h("i", {className:"phone-icon", "aria-hidden":"true"}), h("span", {}, t("Phone", "手机")));
  phoneClose.setAttribute("aria-label", t("Close phone", "收起手机"));
  phoneClose.title = t("Put phone away", "收起手机");
  phoneClose.hidden = watchMode;
  lobbyCaption.hidden = watchMode || surface !== "phone";
  lobbyCaption.textContent = t("Gym floor", "训练场");
  const visibleWorld = !watchMode && surface !== "station";
  world.hidden = !visibleWorld;
  if (visibleWorld) {
    const touring = surface === "lobby";
    const place = touring || inPhone ? exploredPlace :
      {roomId: workoutPlace?.room ?? GYM_ROOMS[0].id, stationId: workoutPlace?.id ?? null};
    const showPose = surface === "log" || surface === "replay";
    const closeUp = Boolean(place.stationId) && (touring || showPose);
    const options = {route:surface,demo:false,exerciseId:null, effortLabel:null, motionCue:null, inclinePct:null, equipmentSetup:null, equipmentFocus:false,
      plateIndex:null, plateCount:0, profileId:null, weights:[], pairedWeights:[], hasAddOn:false, addOnActive:false, unit:"kg",
      restCue:false, nextStationId:surface === "floor" ? workoutPlace?.id : null, phase:"ready", ...place,
      fromStationId:surface === "floor" ? lastWorkoutStation : null,
      ...(showPose ? workoutPose : {}), view: inPhone ? "lobby" : closeUp ? "station" : "floor",
      inspect: true, highlight: !inPhone && Boolean(place.stationId)};
    if(isBetterEdition() && options.view==="floor" && place.roomId===GYM_STATIONS.find(s=>s.id==="chest-press").room) {
      const session=saved.state.draft;
      const exercise=session?.snapshot.exercises.find(isChestPress);
      const profile=exercise ? chestStackProfile(session,exercise) : snapshotChestStack({},defaultChestStack(saved.state));
      const results=session?.actual.exercises.find(item=>item.exerciseId===exercise?.id)?.sets ?? [];
      const slot=exercise?.sets.find(set=>!results.some(actual=>actual.plannedSetId===set.id));
      const unit=saved.state.settings.loadUnit ?? "kg";
      const entry=slot && chestSetState(session,exercise,slot,unit);
      const loadUnit=entry?.unit ?? unit;
      const weights=chestStackWeights(profile,loadUnit,chestWeightValue(entry?.weight));
      options.floorPress={unit:loadUnit,weights,pairedWeights:profile[loadUnit==="kg"?"lb":"kg"],
        plateIndex:entry?.pinRow ?? (profile.id==="custom-step" ? weights.indexOf(chestWeightValue(entry?.weight)) : null),
        hasAddOn:!!profile.addOn,addOnActive:!!entry?.addOn};
    }
    if (options.equipmentSetup?.supportsSecondStack && focusedTower?.exerciseId === options.exerciseId &&
        focusedTower.profileId === options.equipmentSetup.profileId) {
      options.equipmentSetup = {...options.equipmentSetup,focusStack:focusedTower.stack};
    } else focusedTower = null;
    if (world.firstElementChild) world.firstElementChild.updateScene(options);
    else world.append(gymScene(options));
  } else world.replaceChildren();
}

function show() {
  const state = saved.state;
  applyLanguage(state.settings.language);
  applyTheme(state.settings.theme);
  if (!state.draft) stopWatchingTimer();
  else if (view !== "workout") watchTimer(state.draft.timer, () => {});
  if (!state.draft && ["workout", "review", "overview"].includes(view)) view = "home";
  if (view === "replay" && !state.sessions.some(s => s.id === openSessionId)) view = "history";
  if (lastWorkoutId !== state.draft?.id) {
    lastWorkoutStation = null;
    lastWorkoutId = state.draft?.id;
  }
  approachMachine = null;
  workoutPlace = null;
  workoutPose = null;
  const pages = {
    lobby: () => renderGymGuide(state, exploredPlace, explore, (exerciseId, selection) => {
      const equipmentSetup = equipmentSceneSetup(exploredPlace.stationId, exerciseId, selection);
      exploredPlace = {...exploredPlace, exerciseId, selection, equipmentSetup,
        equipmentFocus:!!equipmentSetup && !!main.querySelector("[data-equipment-control][open]")};
      arrangeGym("lobby");
    }),
    home, history: historyList, detail: historyDetail, edit: historyEditor, settings, review,
    calendar: () => renderTrainingCalendar(state,{
      date:calendarDate ?? localDate(), save, showDate(day) {
        if (view !== "calendar") return;
        calendarDate=day;
        show();
        const heading = main.querySelector("[data-calendar-week]");
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:"start"});
      },
      home:() => go("home"), newPlan:() => { editWorkoutTemplate(); go("builder"); },
      openHistory(id) { openSessionId=id; go("detail"); },
      openWorkout:openOccurrence
    }),
    overview: () => sessionOverview(state.draft,{explain:item=>whyTargets(state,state.draft,item),update:changeDraft,resume:() => go("workout"),finish:() => go("review"),
      pause:()=>pauseWorkout(state.draft.id),cancel:cancelWorkoutControls(state.draft)}),
    advice:()=>renderAdvice(state,openAdviceId,{latest:()=>saved.state,back:()=>go(openSessionId?"detail":"history"),
      save:(change,options)=>save(change,{...options,after:()=>{if(options?.refresh!==false) formCommitted();options?.after?.();}})}),
    coach: () => {
      let observed=saved.version;
      return renderCoachHandoff(state,{formCommitted,openAdvice,latest:()=>saved.state,
        commit:async change=>{
          let ok=false;
          await save(next=>{if(observed!==saved.version) throw new RangeError(t("Review this workout again.","请重新核对本次训练。"));change(next);},
            {refresh:false,reconfirm:true,after:()=>{ok=true;observed=saved.version;}});
          return ok;
        },save:(change,options)=>save(change,{...options,after:()=>{
        formCommitted();options?.after?.();
      }}),back:() => go(openSessionId ? "detail" : "home"),
      isCurrent: async () => observed===saved.version && !unsettled() && (await readState(db))?.version === observed && !unsettled() && observed===saved.version,
      session:state.sessions.find(item => item.id === openSessionId)});
    },
    replay: () => renderGymReplay(state.sessions.find(s => s.id === openSessionId), replayIndex, {
      pose(station, options) { workoutPlace = station; workoutPose = options; },
      move(index) { replayIndex = index; show(); main.querySelector("[data-step-title]")?.focus({preventScroll:true}); },
      close() { go("detail"); }
    }),
    progress: () => renderProgress(state,(id,exerciseId,ordinal,target) => {
      progressOrigin={scroll:phoneContent.scrollTop,windowY:window.scrollY,link:target?.dataset.progressLink,fallback:target?.closest("[data-best-sets]") ? "best" : "exercise",
        filters:[...main.querySelectorAll("[data-progress-filter]")].map(node=>[node.dataset.progressFilter,node.selectedOptions[0]?.textContent])};
      openSessionId=id;
      go("detail");
      if (exerciseId) {
        const exercise = main.querySelector('[data-history-exercise="' + CSS.escape(exerciseId) + '"]');
        const target = ordinal ? exercise?.querySelector('[data-history-set="' + ordinal + '"]') : exercise?.querySelector("h3");
        target?.focus({preventScroll:true});
        target?.scrollIntoView({block:"center"});
      }
    }), info: ()=>renderInformation({history:()=>go("history"),backup:()=>settingsAt("[data-backups]"),
      gyms:()=>settingsAt("[data-gyms]"),preferences:()=>settingsAt("[data-preferences]"),benchmarks}),
    builder: () => renderWorkoutEditor(state, {save,refresh:show,back:()=>go("home"),dirty,
      done:()=>{formCommitted();go("home");}}),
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
        gymInventory:isBetterEdition() ? activeGymInventory(state) : null,
        entrySettings:state.settings,explain:(item,slot)=>whyTargets(state,state.draft,item,slot),
        update: changeDraft, finish: () => go("review"), preferredLoadUnit: state.settings.loadUnit ?? "kg",
        pause:() => pauseWorkout(state.draft.id), phoneOverview:() => go("overview"),
        lookupHistory(catalogId) {
          const previous = lastVariationSession(state.sessions,state.draft,catalogId);
          if (!previous) return null;
          return {date:previous.session.trainingDate,
            lines:previous.matches.map(({plan,entry,result}) => setLine(result.ordinal,result,plan,entry,false)),
            open() { openSessionId = previous.session.id; go("detail"); }};
        },
        rememberChestStack(exerciseId,profileId,gymId,onSaved) {
          const draftId=state.draft.id;
          return save(next=>{
            if (next.draft?.id!==draftId || !rememberChestStack(next,exerciseId,profileId,gymId)) throw new PendingSetError();
          },{refresh:false,after:()=>onSaved(saved.state.draft,saved.state.settings)});
        },
        selectChestStack(exerciseId, profileId, onSaved) {
          const draftId = state.draft.id;
          return save(next => {
            if (next.draft?.id !== draftId || !chooseChestStack(next,exerciseId,profileId,{remember:!isBetterEdition()})) throw new PendingSetError();
          }, {refresh: false, after() {
            if (saved.state.draft?.id === draftId) onSaved(saved.state.draft,saved.state.settings);
          }});
        },
        compact: watchMode, copyExercise,
        onFloor(place, approach) { workoutPlace = place; approachMachine = approach; },
        onStation(place, pose) {
          workoutPlace = place;
          lastWorkoutStation = place?.id;
          workoutPose = pose;
        },
        previewIncline(inclinePct) {
          if (workoutPlace?.id !== "treadmill" || view !== "workout") return;
          world.firstElementChild?.updateScene({inclinePct});
        },
        previewEquipment(equipmentSetup) {
          if (view !== "workout") return;
          const scene = world.firstElementChild;
          if (equipmentSetup?.supportsSecondStack && focusedTower?.profileId === equipmentSetup.profileId &&
              focusedTower.exerciseId === scene?.options.exerciseId) equipmentSetup = {...equipmentSetup,focusStack:focusedTower.stack};
          scene?.updateScene({equipmentSetup});
        },
        previewRest(restCue) {
          if (view !== "workout" || !workoutPlace) return;
          workoutPose = {...workoutPose,restCue};
          const scene = world.firstElementChild;
          if (scene && scene.options?.restCue !== restCue) scene.updateScene({restCue});
        },
        lookAtRoom(roomId) {
          workoutPlace = {room: roomId, id: null};
          arrangeGym("floor");
        }
      }), fallback);
    }
  };
  const page = pages[view](state);
  if (view === "overview") {
    const expanded = new Set([...main.querySelectorAll("details[data-overview-id][open]")].map(el => el.dataset.overviewId));
    for (const section of page.querySelectorAll("details[data-overview-id]")) section.open = expanded.has(section.dataset.overviewId);
  }
  if (page.querySelector(".chest-station")) lastWorkoutStation = "chest-press";
  const surface = view === "replay" ? "replay" : view === "lobby" ? "lobby" : view !== "workout" || watchMode ? "phone" :
    page.querySelector('[data-set-entry="list"]') ? "phone" : page.querySelector(".chest-station") ? "station" : page.querySelector("[data-gym-floor]") ? "floor" : "log";
  arrangeGym(surface);
  main.replaceChildren(page);
  if (dirtyForm===view && !failedChanges.length) setStatus(t("Unsaved form","表单未保存"));
  if (surface === "log" && page.querySelector("[data-equipment-control][open]")) world.firstElementChild?.updateScene({equipmentFocus:true});
  const exerciseId = view === "workout" ? state.draft?.cursor?.exerciseId : null;
  if (!isBetterEdition() && surface === "log" && exerciseId && exerciseId !== visibleExerciseId && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    page.animate([{opacity: .65, transform: "translateY(8px)"}, {opacity: 1, transform: "translateY(0)"}],
      {duration: 220, easing: "ease-out"});
  }
  visibleExerciseId = exerciseId;
  nav.replaceChildren(...[
    ["home", t("Home", "首页"), "⌂"], ["workout", t("Workout", "训练"), "▶"], ["history", t("History", "历史"), "≡"],
    ["progress", t("Progress", "进度"), "↗"], ["info", isBetterEdition()?t("Help","帮助"):t("Info", "参考"), "ⓘ"], ["settings", t("Settings", "设置"), "⚙"]
  ].filter(([page]) => (!watchMode || ["home", "workout", "history"].includes(page)) && (page !== "workout" || watchMode && state.draft)).map(([page, label, icon]) => h("button", {
    type: "button", "aria-current": view === page ||
      (page === "history" && ["detail", "edit"].includes(view)) || (page === "workout" && view === "review") ? "page" : null,
    onClick: () => { if (page === "workout") primeTimerAudio(); go(page); }
  }, h("span", { className: "nav-icon nav-" + page, "aria-hidden": "true" }, icon), label)));
  renderUpdate();
}

function canReload() {
  if (["builder", "edit", "coach", "advice", "calendar"].includes(pocketedPage)) return false;
  if (saved?.state.draft) return isBetterEdition() && view === "home";
  return !["workout", "review", "edit", "builder", "coach", "advice", "calendar"].includes(view) && !backupCandidate;
}

function renderUpdate() {
  updateNotice.hidden = !waitingWorker || !saved || !canReload();
  if (updateNotice.hidden) return;
  updateNotice.replaceChildren(h("div", { className: "banner" },
    h("p", { role: "status" }, saved.state.draft
      ? t("Update available. Reload to reopen your saved workout.", "发现新版本。重新加载后会打开已保存的训练。")
      : t("New version available", "发现新版本")),
    button(t("Reload", "重新加载"), async () => {
      await saveQueue;
      const current = await readState(db).catch(() => null);
      if (!canReload() || !waitingWorker || reloadRequested) return;
      if (!current || unsettled()) {
        updateNotice.querySelector('[role="status"]').textContent = t(
          "Resolve the save issue before reloading.", "请先解决保存问题，再重新加载。");
        return;
      }
      if (current.version !== saved.version) {
        updateNotice.querySelector('[role="status"]').textContent = t(
          "Another tab changed your workout. Reopen Tracker to load the latest save.",
          "另一个标签页已更改训练。请重新打开应用以读取最新记录。");
        return;
      }
      reloadRequested = true;
      waitingWorker.postMessage({ type: saved.state.draft ? "ACTIVATE_SAVED_UPDATE" : "ACTIVATE_UPDATE" });
    })));
}

async function prepareOffline() {
  try {
    if (!navigator.serviceWorker) throw new Error(t("Service worker unavailable", "此浏览器当前无法启用离线功能。"));
    const scope = new URL("./", document.baseURI).href;
    const script = new URL("./service-worker.js", scope).href;
    const existing = await navigator.serviceWorker.getRegistration(scope);
    const registration = existing?.scope === scope && [existing.active, existing.waiting, existing.installing]
      .some(worker => worker?.scriptURL === script) ? existing
      : await navigator.serviceWorker.register(script, {scope, updateViaCache:"none"});
    const reportWaiting = () => {
      if (registration.waiting?.scriptURL !== script || navigator.serviceWorker.controller?.scriptURL !== script) return;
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
    navigator.serviceWorker.addEventListener("message", event => {
      if (!reloadRequested || event.source !== waitingWorker || event.data?.type !== "UPDATE_OTHER_TABS") return;
      reloadRequested = false;
      const status = updateNotice.querySelector('[role="status"]');
      if (status) status.textContent = t("Close the other Tracker tabs, then tap Reload.", "请关闭其他训练记录标签页，然后点重新加载。");
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (navigator.serviceWorker.controller?.scriptURL !== script) return;
      waitingWorker = null;
      renderUpdate();
      if (reloadRequested && canReload() && !unsettled()) location.reload();
      reloadRequested = false;
    });
    if (navigator.onLine) registration.update().catch(() => {});
    // A broader registration can already be ready while this edition is still caching its files.
    const worker = [registration.active, registration.waiting, registration.installing]
      .find(candidate => candidate?.scriptURL === script);
    if (!worker) throw new Error("Offline installation is unavailable");
    if (worker.state !== "activated") await new Promise((resolve, reject) => {
      const check = () => {
        if (worker.state !== "activated" && worker.state !== "redundant") return;
        worker.removeEventListener("statechange", check);
        if (worker.state === "activated") resolve();
        else reject(new Error("Offline installation did not complete"));
      };
      worker.addEventListener("statechange", check);
      check();
    });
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
  if (isBetterEdition()) {
    // A held key or same-position second tap during a Finish redraw must
    // never select Use timer, Save or Discard on the next panel.
    const finish='[data-live-action="finish"],[data-live-action="interrupt"],[data-action="finish-set"],[data-action="interrupt"]';
    const panel='[data-live-station],[data-station="chest-press"]';
    let ended=null;
    main.addEventListener("keydown",event=>{
      if (event.repeat && ["Enter"," "].includes(event.key) && event.target.closest("button")?.closest(panel)) {
        event.preventDefault();event.stopImmediatePropagation();
      }
    },true);
    main.addEventListener("click",event=>{
      const button=event.target.closest("button");
      if (!button?.closest(panel)) return;
      const at=performance.now();
      if (ended && at-ended.at<380 && event.detail>0 && Math.hypot(event.clientX-ended.x,event.clientY-ended.y)<26) {
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      if (button.matches(finish)) ended={at,x:event.clientX,y:event.clientY};
    },true);
  }
  const mobilePhone = isBetterEdition() && !watchMode &&
    matchMedia("(max-width:740px), (pointer:coarse) and (max-height:600px)").matches;
  if (mobilePhone && saved.state.draft) view = "workout";
  else if (!mobilePhone) {
    if (!watchMode && location.hash === "#gym") view = "lobby";
    else if (saved.state.draft) view = "workout";
  }
  window.addEventListener("hashchange", () => {
    if (watchMode) return;
    if (location.hash === "#gym") enterGymGuide();
    else if (view === "lobby") go(pocketedPage ?? (saved.state.draft ? "workout" : "home"));
  });
  phoneToggle.addEventListener("click", () => {
    const destination = view === "replay" ? "detail" : pocketedPage ?? "home";
    go(destination);
    phoneClose.focus({preventScroll:true});
  });
  phoneClose.addEventListener("click", () => confirmLeave(()=>{
    pocketedPage = ["builder","edit","coach","advice"].includes(view) ? "home" : view;
    if (view==="builder") closeWorkoutEditor();
    view = saved.state.draft ? "workout" : "lobby";
    show();
    phoneToggle.focus({preventScroll:true});
  }));
  function markUnsaved(event) {
    if (event.target.matches("input[type=search], [readonly],.catalog-search *")) return;
    if (view==="advice" ? event.target.hasAttribute("data-decision-note") : view!=="coach" || event.target.id==="llm-reply") dirty();
  }
  main.addEventListener("input",markUnsaved);
  main.addEventListener("change",markUnsaved);
  window.addEventListener("beforeunload",event=>{
    if (!dirtyForm) return;
    event.preventDefault();
    event.returnValue="";
  });
  main.addEventListener("equipment-focus", event => {
    if (!["workout","lobby"].includes(view) || !main.contains(event.target)) return;
    const equipmentFocus = event.detail.open;
    if (view === "lobby") exploredPlace = {...exploredPlace,equipmentFocus};
    world.firstElementChild?.updateScene({equipmentFocus});
  });
  main.addEventListener("equipment-stack-focus", event => {
    const scene = world.firstElementChild;
    const setup = scene?.options.equipmentSetup;
    const stack = event.detail.stack;
    if (!setup?.supportsSecondStack || ![1,2].includes(stack) || !["workout","lobby"].includes(view)) return;
    focusedTower = {stack,exerciseId:scene.options.exerciseId,profileId:setup.profileId};
    scene.updateScene({equipmentFocus:true,equipmentSetup:{...setup,focusStack:stack}});
  });
  function openEquipment(event) {
    const id = view === "lobby" ? exploredPlace.stationId : view === "workout" && workoutPlace?.id;
    const control = main.querySelector("[data-equipment-control]");
    if (!control || !id || event.detail.stationId !== id) return;
    control.open = true;
    if (event.detail.stack && control.focusStack) control.focusStack(event.detail.stack);
    else control.querySelector("select")?.focus({preventScroll:true});
  }
  world.addEventListener("gym-equipment", openEquipment);
  world.addEventListener("gym-stack", openEquipment);
  world.addEventListener("gym-equipment-row", event => {
    const control = main.querySelector("[data-equipment-control][open]");
    const id = view === "lobby" ? exploredPlace.stationId : view === "workout" && workoutPlace?.id;
    if (id && event.detail.stationId === id) control?.pickRow(event.detail.index,event.detail.stack);
  });
  world.addEventListener("gym-machine", event => {
    const station = GYM_STATIONS.find(item => item.id === event.detail?.stationId);
    if (!station) return;
    if (view === "lobby") {
      explore({roomId: station.room, stationId: station.id});
      return;
    }
    if (view === "workout" && approachMachine) {
      primeTimerAudio();
      if (!approachMachine(station)) announce(t("This station is outside your workout.", "这台器械不在本次训练中。"));
    } else if (view === "workout" && station.id === workoutPlace?.id &&
               world.firstElementChild?.dataset.cameraMoving !== "true") {
      const panel = main.querySelector("[data-live-station]");
      const action = {ready:isBetterEdition() ? "preview" : "start", active:"finish"}[panel?.dataset.livePhase];
      if (action) panel.querySelector(`[data-live-action="${action}"]`)?.click();
    }
  });
  const clock = document.querySelector(".phone-time");
  const tick = () => { clock.textContent = new Date().toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"}); };
  tick();
  setInterval(tick, 30000);
  document.querySelector(".wordmark").addEventListener("click", event => {
    event.preventDefault();
    go("home");
  });
  applyLanguage(saved.state.settings.language);
  setStatus(pendingSets(saved.state.draft).length ? t("Draft saved","草稿已保存") : t("Saved on device", "已保存到此设备"));
  show();
} catch (error) {
  main.replaceChildren(h("h1", {}, t("Could not open workouts", "无法打开训练记录")),
    h("p", {}, displayError(error, "无法读取设备上的数据。")),
    button(t("Try again", "重试"), () => location.reload()),
    isBetterEdition() && button(t("Back up without updating","不更新直接备份"),async()=>{
      try {
        const current=await readForRecovery();
        if(!current) throw new Error("Missing saved data");
        downloadSaved(current.state,"tracker-recovery-"+localDate()+".json");
      } catch {
        announce(t("Could not read the backup. Keep your site data and close any other Tracker tabs.",
          "无法读取备份。请保留网站数据并关闭其他训练记录标签页。"));
      }
    }));
}
prepareOffline();

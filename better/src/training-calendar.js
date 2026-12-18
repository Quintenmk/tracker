import { h } from "./dom.js";
import { activeLanguage, t } from "./i18n.js";
import { localDate, pauseSession, resumeSession, startNamedSession } from "./model.js";
import { term } from "./terms.js";
import { listWorkouts, workoutById } from "./workouts.js";

const dayMs = 86_400_000;
const firstDate = "0001-01-01", lastDate = "9999-12-31";
function dayTime(date) {
  const ms = Date.parse(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < firstDate || !Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10) !== date)
    throw new RangeError(t("Choose a valid calendar date.","请选择有效日期。"));
  return ms;
}

function offsetDate(ms, days) {
  const iso = new Date(ms + days * dayMs).toISOString();
  if (iso[0] === "+" || iso[0] === "-" || iso < firstDate) throw new RangeError(t("Choose a date within the calendar.","请选择日历范围内的日期。"));
  return iso.slice(0,10);
}

export function scheduleWorkout(state, workoutId, date, weeks = 1) {
  const workout = workoutById(state,workoutId);
  if (!workout?.items.length || workout.archived) throw new RangeError(t("Choose an active workout plan with exercises.","请选择包含动作的有效训练计划。"));
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52)
    throw new RangeError(t("Choose between 1 and 52 weeks.","请选择 1 至 52 周。"));
  const start = dayTime(date);
  const seriesId = weeks > 1 ? crypto.randomUUID() : null;
  const slots = Array.from({length:weeks}, (_,week) => ({
    id:crypto.randomUUID(),workoutId,date:offsetDate(start,week * 7),
    ...(seriesId ? {seriesId,occurrence:week+1,weeks} : {})
  }));
  (state.calendarSlots ??= []).push(...slots);
  return slots;
}

function pendingSlot(state, id) {
  const slot = state.calendarSlots?.find(item => item.id === id);
  if (!slot || slot.sessionTransferId) throw new RangeError(t("Only an unstarted occurrence can be changed.","只能更改尚未开始的训练安排。"));
  return slot;
}

export function rescheduleWorkout(state, id, date, laterDates = false) {
  const current = pendingSlot(state,id);
  const shift = (dayTime(date) - dayTime(current.date)) / dayMs;
  const changing = laterDates && current.seriesId ? state.calendarSlots.filter(slot =>
    slot.seriesId === current.seriesId && slot.occurrence >= current.occurrence && !slot.sessionTransferId) : [current];
  const dates = changing.map(slot => offsetDate(dayTime(slot.date),shift));
  changing.forEach((slot,index) => {
    if(slot.date!==dates[index]) slot.originalDate ??= slot.date;
    slot.date = dates[index];
  });
}

export function removeScheduledWorkout(state, id) {
  const slot = pendingSlot(state,id);
  state.calendarSlots.splice(state.calendarSlots.indexOf(slot),1);
}

export function openScheduledWorkout(state, id, now = new Date()) {
  const slot = state.calendarSlots?.find(item => item.id === id);
  if (!slot) throw new RangeError(t("This scheduled workout no longer exists.","此训练安排已移除。"));
  if (slot.sessionTransferId) {
    if (state.draft?.transferId === slot.sessionTransferId) return state.draft;
    const paused = state.pausedDrafts?.find(item => item.transferId === slot.sessionTransferId);
    if (!paused) throw new RangeError(t("This scheduled session is already finished.","此训练安排已完成。"));
    if (state.draft) pauseSession(state);
    return resumeSession(state,paused.id);
  }
  const workout = workoutById(state,slot.workoutId);
  if (!workout?.items.length || workout.archived) throw new RangeError(t("This plan is archived or empty.","此计划已归档或没有动作。"));
  if (state.draft) pauseSession(state);
  const session = startNamedSession(state,slot.workoutId,now);
  slot.sessionTransferId = session.transferId;
  return session;
}

function calendarSessions(state) {
  return [...state.sessions,...(state.pausedDrafts ?? []),...(state.draft ? [state.draft] : [])];
}

export function calendarOccurrences(state, slots = state.calendarSlots ?? [], sessions = calendarSessions(state)) {
  const byTransfer = new Map(sessions.filter(s => s.transferId).map(s => [s.transferId,s]));
  const plans = new Map((state.workouts ?? []).map(plan=>[plan.id,plan]));
  return slots.map(slot=>({slot,plan:plans.get(slot.workoutId),session:byTransfer.get(slot.sessionTransferId)}));
}

export function calendarWeek(state, date) {
  const ms = dayTime(date);
  const mondayMs = ms - ((new Date(ms).getUTCDay()+6)%7)*dayMs;
  const start = offsetDate(mondayMs,0), end = offsetDate(Math.min(mondayMs+6*dayMs,dayTime(lastDate)),0);
  const sessions = calendarSessions(state);
  const allSlots = state.calendarSlots ?? [];
  const linkedDates = new Map(allSlots.filter(s => s.sessionTransferId).map(s => [s.sessionTransferId,s.date]));
  const slots = calendarOccurrences(state,allSlots.filter(slot => slot.date >= start && slot.date <= end),sessions);
  const other = sessions.filter(s => s.trainingDate >= start && s.trainingDate <= end &&
    linkedDates.get(s.transferId) !== s.trainingDate).map(session => ({session,scheduledDate:linkedDates.get(session.transferId)}));
  return {start,end,slots,other};
}

const button = (label, click, attrs = {}) => h("button",{type:"button",onClick:click,...attrs},label);
const field = (label, control) => h("label",{className:"field"},h("span",{},label),control);
const dateInput = (date, attrs) => h("input",{type:"date",value:date,min:firstDate,max:lastDate,required:true,...attrs});

export function renderTrainingCalendar(state, {date,showDate,save,openWorkout,openHistory,home,newPlan}) {
  const {start,end,slots,other} = calendarWeek(state,date);
  const today = localDate();
  const plans = listWorkouts(state).filter(plan => plan.items.length);
  const choice = h("select",{required:true},plans.map((plan,index)=>h("option",{value:plan.id},
    plan.name+(plans.filter(p=>p.name===plan.name).length>1 ? " · "+t("Plan ","计划 ")+(index+1) : ""))));
  const first = dateInput(date);
  const weeks = h("input",{type:"number",inputMode:"numeric",value:"1",min:"1",max:"52",step:"1",required:true});
  const afterDate = when => ({refresh:false,after:() => showDate(when)});
  function submitSchedule(event) {
    event.preventDefault();
    const when = first.value, n = Number(weeks.value), planId = choice.value;
    if (!event.currentTarget.reportValidity()) return;
    const submit = event.currentTarget.querySelector('[type="submit"]');
    submit.disabled = true;
    save(next => scheduleWorkout(next,planId,when,n),afterDate(when)).finally(() => {submit.disabled = false;});
  }
  const dayFormat = new Intl.DateTimeFormat(activeLanguage(),{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const dateLabel = day => dayFormat.format(dayTime(day));
  const openButton = session => [
    session.actual.pain.reported != null && h("p",{className:"muted"},session.actual.pain.reported
      ? t("Pain reported that day","当天报告疼痛") : t("No new pain reported that day","当天未报告新疼痛")),
    button(t("View recorded workout","查看训练记录"),() => openHistory(session.id))];
  const status = session => session.status === "finished" ? t("Finished","已完成") :
    session === state.draft ? t("In progress","进行中") : t("Paused","已暂停");
  function renderSlot({slot,plan,session}) {
    const input = dateInput(slot.date);
    const description = session ? status(session) + " · #" + session.number + " · " + session.trainingDate :
      plan.archived ? t("Plan archived","计划已归档") : slot.date < today ? t("No session logged","未记录训练") : t("Scheduled","已安排");
    const sharing=slots.filter(row=>row.slot.date===slot.date);
    const order=sharing.findIndex(row=>row.slot.id===slot.id)+1;
    const canOpen = session ? session.status !== "finished" : !plan.archived && plan.items.length;
    return h("article",{className:"card","data-calendar-slot":slot.id},
      h("h3",{},sharing.length>1 ? order+" / "+sharing.length+" · " : "",session?.snapshot.workout?.name ?? plan.name),
      slot.originalDate && slot.originalDate!==slot.date && h("p",{},t("Originally scheduled ","原定 ")+slot.originalDate),h("p",{className:"muted"},description),
      slot.seriesId && h("p",{},t(`Occurrence ${slot.occurrence} of ${slot.weeks}`,`第 ${slot.occurrence} 次，共 ${slot.weeks} 次`)),
      canOpen && state.draft && state.draft !== session && h("p",{className:"muted"},
        t("Opening this workout will pause ","打开这次训练将暂停 ")+(state.draft.snapshot.workout?.name ?? term(state.draft.day))+" · #"+state.draft.number),
      canOpen && button(session ? t("Resume scheduled workout","继续已安排的训练") : t("Start scheduled workout","开始已安排的训练"),
        () => openWorkout(slot.id),{className:"primary"}),
      session?.status === "finished" && openButton(session),
      !session && h("details",{},h("summary",{},t("Change this occurrence","更改本次安排")),
        h("form",{onSubmit:event => {
          event.preventDefault();
          const when = input.value;
          const later = event.submitter?.value === "later";
          if (event.currentTarget.reportValidity()) save(next=>rescheduleWorkout(next,slot.id,when,later),afterDate(when));
        }},field(t("New date","新日期"),input),h("button",{type:"submit"},t("Move workout","移动训练")),
        slot.seriesId && state.calendarSlots.some(s=>s.seriesId===slot.seriesId && s.occurrence>slot.occurrence && !s.sessionTransferId)
          && h("button",{type:"submit",value:"later"},t("Also move later unstarted dates","同时移动后续未开始的训练"))),
        button(t("Remove this occurrence","移除本次安排"),() => save(next => removeScheduledWorkout(next,slot.id),{reconfirm:true}))));
  }
  const dates = [...new Set([...slots.map(row=>row.slot.date),...other.map(row=>row.session.trainingDate)])].sort();
  const completed = slots.filter(row=>row.session?.status === "finished").length;
  const actualCount = state.sessions.filter(s=>s.trainingDate >= start && s.trainingDate <= end).length;
  const jump = dateInput(date,{onChange:event=>{if(event.target.value && event.target.checkValidity()) showDate(event.target.value);}});
  return h("section",{"data-training-calendar":""},
    button(t("Back to workouts","返回训练"),home),h("h1",{},t("Training calendar","训练日历")),
    h("section",{className:"card"},h("h2",{tabIndex:-1,"data-calendar-week":""},dateLabel(start)+" – "+dateLabel(end)),
      h("p",{},t(`${completed} of ${slots.length} scheduled workouts finished · ${actualCount} workouts recorded this week`,
        `本周安排 ${slots.length} 次训练，已完成 ${completed} 次 · 本周实际记录 ${actualCount} 次训练`)),
      h("div",{className:"buttons"},
        button(t("Previous week","上一周"),()=>showDate(offsetDate(dayTime(start),-7)),{disabled:start === firstDate}),
        button(t("This week","本周"),()=>showDate(today)),
        button(t("Next week","下一周"),()=>showDate(offsetDate(dayTime(start),7)),{disabled:end === lastDate})),
      field(t("Go to date","跳转日期"),jump)),
    dates.length ? dates.map(day => h("section",{},h("h2",{},dateLabel(day)),
      slots.filter(row=>row.slot.date === day).map(renderSlot),
      other.filter(row=>row.session.trainingDate === day).map(({session,scheduledDate}) => h("article",{className:"card","data-calendar-actual":session.id},
        h("h3",{},session.snapshot.workout?.name ?? term(session.day)),
        h("p",{},(scheduledDate ? t("Scheduled for ","安排日期：")+scheduledDate : t("Unscheduled workout","计划外训练"))+
          " · "+status(session)+" · #"+session.number),session.status === "finished" && openButton(session))))) :
      h("p",{className:"muted"},t("No workouts scheduled or recorded this week.","本周没有训练安排或训练记录。")),
    h("section",{className:"card"},h("h2",{},t("Schedule a workout","安排训练")),
      plans.length ? h("form",{onSubmit:submitSchedule},field(t("Workout plan","训练计划"),choice),
        field(t("First date","首次日期"),first),field(t("Number of weeks, including the first","总周数（含第一周）"),weeks),
        h("button",{type:"submit",className:"primary full"},t("Add to calendar","加入日历"))) :
        button(t("Create a workout plan","创建训练计划"),newPlan)));
}

import {unavailableStations} from "./gym-inventory.js";
import {h} from "./dom.js";
import {t} from "./i18n.js";
import {term} from "./terms.js";
import {exerciseName} from "./format.js";
import {localDate} from "./model.js";
import {listWorkouts,removeWorkout,restoreWorkout} from "./workouts.js";
import {calendarOccurrences} from "./training-calendar.js";
import {pendingSets} from "./pending-sets.js";
import {effectiveExercise} from "./exercise-swaps.js";
import {resultCaption} from "./set-entry.js";

const btn=(label,onClick,props={})=>h("button",{type:"button",onClick,...props},label);
const name=session=>session.snapshot.workout?.name ?? term(session.day);
const muted=text=>h("small",{className:"muted"},text);
const labelFor=(to,n)=>t(to+" · #"+n,to+" · 第 "+n+" 次");
const scheduleName=(plan,ordinal,plans)=>plans.filter(p=>p.name===plan.name).length>1 ? plan.name+" · "+t("Plan ","计划 ")+ordinal : plan.name;

// Only call on a newly started session, never on a restored or resumed one.
export function beginInList(session) {
  const item=session.snapshot.exercises[0];
  if (item && !session.cursor && session.snapshot.run.mode==="none") {
    session.cursor={view:"exercise",exerciseId:item.id,setIndex:0,layout:"list"};
  }
  return session;
}

export function sessionPosition(session) {
  const pending=pendingSets(session);
  const items=session.snapshot.exercises;
  const rows=items.flatMap((original,index)=>{
    const entry=session.actual.exercises.find(item=>item.exerciseId===original.id);
    return original.sets.map(slot=>{
      const result=entry?.sets.find(item=>item.plannedSetId===slot.id);
      const draft=pending.find(item=>item.setId===slot.id);
      return {original,index,slot,result,draft,deferred:session.ui?.endedExercises?.includes(original.id) && !result};
    });
  });
  const current=rows.find(row=>row.original.id===session.cursor?.exerciseId && row.slot===row.original.sets[session.cursor.setIndex ?? 0]);
  const next=rows.find(row=>row.draft && row.draft.phase!=="ready") ??
    (current && !current.result && !current.deferred ? current : null) ??
    rows.find(row=>row.draft) ?? rows.find(row=>!row.result && !row.deferred);
  const lastId=session.ui?.recentResult?.setId ?? session.ui?.lastLog?.address?.setId;
  const recent=rows.find(row=>row.result && row.slot.id===lastId);
  const last=recent ?? rows.findLast(row=>row.result);
  return {next,last,recent,saved:rows.filter(row=>row.result).length,deferred:rows.filter(row=>row.deferred).length,
    missing:rows.filter(row=>!row.result && !row.deferred).length,pending:pending.length,total:rows.length};
}
export function countSummary(session) {
  const {saved,missing,deferred,pending}=sessionPosition(session);
  return [t(saved+" recorded",saved+" 组已记录"),t(missing+" missing",missing+" 组未记录"),
    t(deferred+" deferred",deferred+" 组暂缓"),pending && t("Draft on set ","草稿所在组 ")+pendingSets(session).map(item=>(item.index+1)+"."+item.ordinal).join(", ")].filter(Boolean).join(" · ");
}
function draftDetails(state,session) {
  const {next,last,recent}=sessionPosition(session);
  const slot=state.calendarSlots?.find(row=>row.sessionTransferId===session.transferId);
  const title=row=>(row.index+1)+". "+exerciseName(effectiveExercise(session,row.original,row.slot.id))+" · "+t("Set "+row.slot.ordinal,"第 "+row.slot.ordinal+" 组");
  return h("div",{className:"draft-details"},
    muted("#"+session.number+" · "+session.trainingDate+(slot?t(" · Scheduled "," · 已安排 ")+slot.date:t(" · Independent"," · 独立训练"))),
    muted(countSummary(session)),
    next ? h("p",{},next.draft?t("Pending · ","待处理 · "):t("Next · ","下一组 · "),title(next)) :
      h("p",{},t("Ready to review","可以核对记录")),
    last && muted((recent?t("Last saved · ","上次保存 · "):t("Recorded · ","已记录 · "))+title(last)+" · "+resultCaption(last.result)));
}
export function renderToday(state,actions) {
  const {save,begin,resume,edit,overview,workout,openSlot,calendar,coach,settings,gym,history}=actions;
  const today=localDate();
  const active=state.draft;
  const plans=listWorkouts(state);
  const retired=listWorkouts(state,{includeArchived:true}).filter(plan=>plan.archived);
  const paused=[...(state.pausedDrafts ?? [])].sort((a,b)=>b.number-a.number);
  const slots=calendarOccurrences(state,(state.calendarSlots ?? []).filter(slot=>slot.date===today));
  const alert=active && t("Starting another workout pauses ","开始其他训练将暂停 ")+labelFor(name(active),active.number)+".";
  const archiveText=t("History and paused workouts stay available. Restore this plan to start a new session or an unused date.",
    "历史记录和暂停的训练将保留。恢复计划后可开始新的训练或尚未进行的安排。");
  function availability(plan) {
    const stations=unavailableStations(state,plan);
    return stations.length>0 && h("p",{className:"hint","data-unavailable":""},
      t("Outside this gym","当前健身房未列出")+" · "+stations.map(s=>t(s.name,s.zh)).join(t(", ","、"))+". ",
      t("You can still start or swap during training.","仍可开始，或在训练中替换动作。"));
  }
  function scheduled({slot,plan,session},index) {
    const finished=session?.status==="finished";
    const title=session ? name(session) : scheduleName(plan,plans.indexOf(plan)+1,plans);
    const count=slots.length>1 ? (index+1)+" / "+slots.length+" · " : "";
    const status=finished ? t("Finished","已完成") : session && session===active ? t("In progress","进行中") :
      session?t("Paused","已暂停"):plan.archived?t("Archived","已归档"):t("Scheduled","已安排");
    return h("article",{className:"card today-slot","data-today-id":slot.id},
      muted(count+status+(session?" · #"+session.number:"")+(slot.occurrence?" · "+slot.occurrence+" / "+slot.weeks:"")),
      h("h3",{},title),slot.originalDate && slot.originalDate!==slot.date && muted(t("Moved from ","原定 ")+slot.originalDate),
      !session && !plan.archived && availability(plan),
      session && session===active ? null : finished ? btn(t("View recorded workout","查看训练记录"),()=>history(session.id)) :
        !session && plan.archived ? muted(archiveText) :
          btn(session?t("Resume scheduled workout","继续已安排的训练"):t("Start scheduled workout","开始已安排的训练"),
            ()=>openSlot(slot.id),{className:active?"full":"primary full","data-start-slot":slot.id}));
  }
  function pausedCard(session) {
    const linked=state.calendarSlots?.find(s=>s.sessionTransferId===session.transferId);
    return h("article",{className:"card today-draft","data-paused-session":session.id},
      h("h3",{},name(session)),draftDetails(state,session),
      btn(t("Resume","继续"),()=>resume(session.id),{"aria-label":t("Resume "+name(session)+" session "+session.number,"继续"+name(session)+" · 第 "+session.number+" 次训练"),className:"full"}),
      h("details",{},h("summary",{},t("Discard paused workout","丢弃暂停的训练")),
        h("p",{},t("This removes all results in this draft.","这将删除此草稿中的所有结果。")),
        linked && h("p",{},t("Reopens "+linked.date+" with the latest plan on a fresh start.","重新开放 "+linked.date+" 的安排。再次开始时使用最新计划。")),
        btn(t("Confirm discard","确认丢弃"),()=>actions.discard(session),{className:"danger"})));
  }
  function planCard(template,i) {
    const title=scheduleName(template,i+1,plans);
    const n=template.items.length;
    return h("article",{className:"card today-plan","data-plan-id":template.id},
      h("div",{},h("h3",{},title),muted("v"+template.version+" · "+t(n===1?"1 exercise":n+" exercises",n+" 个动作"))),
      availability(template),
      h("div",{className:"today-buttons"},
        btn(t("Start separately","独立开始"),()=>begin(template.id),{disabled:!n,"aria-label":t("Start "+title,"开始"+title),"data-independent":""}),
        btn(t("Edit","编辑"),()=>edit(template),{"aria-label":t("Edit "+title,"编辑"+title)})),
      h("details",{},h("summary",{},t("Archive plan","归档计划")),h("p",{},archiveText),
        btn(t("Confirm archive","确认归档"),()=>save(next=>removeWorkout(next,template.id),{reconfirm:true}))));
  }
  const empty=!plans.length && !active && !paused.length;
  const newLabel=empty?t("Build your first workout","创建第一项训练"):t("New workout","新建训练");
  return h("section",{className:"phone-home today","data-today":today},
    h("header",{className:"today-heading"},h("div",{},muted(today),h("h1",{},t("Today","今天"))),btn(t("Gym","健身房"),gym)),
    active && h("article",{className:"card today-draft hero","data-active-session":active.id},
      h("span",{className:"eyebrow"},t("In progress","进行中")),h("h2",{},name(active)),draftDetails(state,active),
      btn(t("Resume workout","继续训练"),workout,{className:"primary full"}),
      btn(t("Workout overview","训练概览"),overview,{className:"full"})),
    alert && muted(alert),
    slots.length>0 && h("section",{className:"today-list"},h("h2",{},t("Scheduled today","今日安排")),slots.map(scheduled)),
    empty && h("section",{className:"card today-first"},
      h("h2",{},t("What are you training?","今天练什么？")),
      h("p",{},t("Choose your exercises. Add targets or a schedule whenever you’re ready.","选择动作。随时可以设置目标或添加训练安排。")),
      btn(newLabel,()=>edit(),{className:"primary full new-plan","data-new-workout":""}),
      btn(t("Restore from backup","从备份恢复"),settings,{className:"full"})),
    !state.settings.localHintDismissed && h("aside",{className:"today-storage"},
      muted(t("Workouts stay in this browser. Keep a separate JSON backup.","训练记录保存在此浏览器中。请另外保存 JSON 备份。")),
      btn(t("Dismiss","关闭"),()=>save(next=>{next.settings.localHintDismissed=true;}))),
    btn(t("Training calendar","训练日历"),calendar,{className:"full"}),
    paused.length>0 && h("section",{className:"today-list"},h("h2",{},t("Paused workouts","暂停的训练")),paused.map(pausedCard)),
    !empty && h("section",{className:"today-list"},h("h2",{},t("Workout plans","训练计划")),
      plans.length>0 && muted(t("A separate start leaves scheduled dates open.","独立开始不会占用日历安排。")),
      plans.map(planCard),btn(newLabel,()=>edit(),{className:"full new-plan","data-new-workout":""})),
    btn(t("Import workout from LLM","从 LLM 导入训练"),coach,{className:"full"}),
    retired.length>0 && h("details",{className:"card"},h("summary",{},t("Archived plans","已归档的计划")+" · "+retired.length),
      h("p",{},archiveText),retired.map(plan=>btn(t("Restore ","恢复 ")+plan.name,()=>save(next=>restoreWorkout(next,plan.id)),
        {className:"full","data-restore-plan":plan.id}))),actions.pain());
}

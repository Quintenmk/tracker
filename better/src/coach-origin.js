import {t,activeLanguage,isChinese} from "./i18n.js";
import {term} from "./terms.js";
import {feedbackById,prose} from "./coach-feedback.js";
import {revisionSource} from "./coach-review.js";
import {requestById,requestStatus,sourceSession} from "./coach-binding.js";
import {differs} from "./coach-fields.js";
import {reasonFor} from "./coach-protocol.js";
import {compareSessions} from "./chronology.js";

export function snapshotTargets(ex) {
  return {sets:ex.sets.length,repsMin:ex.reps?.min,repsMax:ex.reps?.max,
    durationS:ex.durationS??(ex.target?.unit==="s"?ex.target.value:undefined),
    restS:ex.restS?.min===ex.restS?.max?ex.restS?.min:undefined,distanceM:ex.distanceM,inclinePct:ex.inclinePct,
    ...(["kg","lb"].includes(ex.target?.unit) && ex.target.value!=null?
      {targetLoad:{value:ex.target.value,unit:ex.target.unit,basis:ex.target.basis}}:{})};
}
export function originLabel(item,field,language=activeLanguage()) {
  const tr=(en,zh)=>t(en,zh,language);
  const x=item?.[field];
  if(x==null)return tr("Unspecified","未填写");
  if(field==="targetLoad") {
    if(isChinese(language) && x.basis==="per hand")return "每手 "+x.value+" "+term(x.unit,language);
    return [x.value,term(x.unit,language),term(x.basis,language)].join(" ");
  }
  if(field==="repsMin")return (x===item.repsMax?x:x+"–"+item.repsMax)+tr(" reps"," 次");
  if(field==="restS")return tr("Rest ","休息 ")+x+tr(" s"," 秒");
  if(field==="sets")return x+tr(x===1?" set":" sets"," 组");
  if(field==="inclinePct")return tr("Incline ","坡度 ")+x+"%";
  return x+(field==="distanceM"?tr(" m"," 米"):tr(" s"," 秒"));
}
export function originsFor(state,session,exercise) {
  const plan=session?.snapshot.workout;
  if(!plan || !state.coachOrigins?.length) return [];
  const target=snapshotTargets(exercise);
  const captured=state.startOrigins?.filter(row=>row.transferId===session.transferId && row.workoutId===plan.id &&
    row.version===plan.version && row.itemId===exercise.id);
  if(!captured?.length) return [];
  const matches=state.coachOrigins.filter(o=>captured.some(row=>row.decisionId===o.decisionId && row.field===o.field) && o.workoutId===plan.id && o.itemId===exercise.id &&
    o.from<=plan.version && (o.until===null || o.until>=plan.version));
  return matches.flatMap(origin=>{
    const decision=state.coachDecisions.find(d=>d.id===origin.decisionId);
    const after=decision?.after.find(item=>item.id===exercise.id);
    const link=decision?.mapping.find(m=>m.to===exercise.id && m.accepted.includes(origin.field));
    if(!after || !link || after.catalogId!==exercise.catalogId || differs(target,after,origin.field))return [];
    const row=feedbackById(state,decision.feedbackId);
    if(!row)return [];
    const current=sourceSession(state,row.source),source=revisionSource(state,row.source);
    const removed=row.parse==="removed";
    const option=row.options?.[decision.option];
    const reason=reasonFor(option,link.position-1,link.source,origin.field);
    const general=removed?"":prose(row);
    const request=requestById(state,row.requestId);
    const revised=!!current && (row.source.revision!==current.revision || !!request && requestStatus(state,request)!=="current");
    const original=source?.snapshot.exercises.find(item=>item.id===link.from);
    const before=decision.before?.find(item=>item.id===link.from);
    return [{origin,decision,after,link,before,row,removed,source,current,revised,original,reason,general}];
  }).sort((a,b)=>Number(b.origin.field==="targetLoad")-Number(a.origin.field==="targetLoad"));
}

// Excerpts are generated only for visible, explicitly selectable decisions.
// The preview, clipboard and share use the identical displayed text.
export function priorExcerpts(state,session,language=activeLanguage()) {
  const tr=(en,zh)=>t(en,zh,language);
  if(!session || !state.coachOrigins?.length)return [];
  return session.snapshot.exercises.flatMap((ex,index)=>originsFor(state,session,ex).flatMap(info=>{
    const {row,decision,origin,after,source,current,reason,general,revised,removed}=info;
    if(removed || !source || !current || compareSessions(current,session)>=0 || source.trainingDate>session.trainingDate) return [];
    const wording=reason||general;
    const excerpt=wording.length>280?wording.slice(0,280).replace(/[\uD800-\uDBFF]$/,"")+"…":wording;
    const label=[tr("Earlier choice","以往选择"),source.trainingDate+" · r"+row.source.revision,
      revised?tr("Earlier evidence revised","早期记录已更正"):null,
      tr("Exercise ","动作 ")+(index+1),tr("Accepted","已采纳")+" · "+originLabel(after,origin.field,language),
      reason?tr("Reason","理由"):general?tr("General advice","整体建议"):tr("Reason not supplied","未提供理由"),excerpt
    ].filter(Boolean).join(" · ");
    return [{id:"origin/"+decision.id+"/"+index+"/"+origin.field,label}];
  }));
}

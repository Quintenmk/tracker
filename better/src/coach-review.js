import {fields,requestById,sourceSession,sourceRef,itemAlias,ordinal,validRef,text,unique,referenceToken} from "./coach-binding.js";
import {feedbackById,reviewFor,readOptions,sameData} from "./coach-feedback.js";
import {compareCoachTargets,existingCoachPlan} from "./coach-plan.js";
import {createWorkout,validateWorkoutItems} from "./workouts.js";
import {exerciseCatalog} from "./programs.js";
import {dateAtRevision} from "./chronology.js";
import {t} from "./i18n.js";

export const groups={sets:["sets"],repsMin:["repsMin","repsMax"],targetLoad:["targetLoad"],
  restS:["restS"],durationS:["durationS"],distanceM:["distanceM"],inclinePct:["inclinePct"]};
const check=(condition,en="This comparison changed. Review it again.",zh="比较内容已更改。请重新核对。")=>{
  if(!condition) throw new RangeError(t(en,zh));
};
const approved=value=>Array.isArray(value) && unique(value) && value.every(key=>Object.hasOwn(groups,key));
export const offered=(item,key)=>groups[key].every(name=>item?.[name]!=null);
export const groupValue=(item,key)=>Object.fromEntries(groups[key].filter(name=>item?.[name]!=null).map(name=>[name,item[name]]));
export const differs=(a,b,key)=>!sameData(groupValue(a,key),groupValue(b,key));
export function takeGroup(target,from,key) {
  for(const name of groups[key]) {
    if(from?.[name]==null) delete target[name];
    else target[name]=structuredClone(from[name]);
  }
}
export function revisionSource(state,ref) {
  const session=sourceSession(state,ref);
  if (!session) return;
  if (session.revision===ref.revision) return session;
  const earlier=session.revisions?.find(value=>value.revision===ref.revision);
  return earlier && {...session,...earlier,trainingDate:dateAtRevision(session,ref.revision)};
}
export function comparisonContext(state,row) {
  const original=revisionSource(state,row.source);
  const plan=original?.snapshot.workout;
  const destination=state.workouts?.find(item=>item.id===plan?.id);
  const request=requestById(state,row.requestId);
  const cited=request?.included ?? [row.source];
  const refs=cited.map(ref=>sourceRef(sourceSession(state,ref)));
  const scope={refs,id:destination?.id ?? null,version:destination?.version ?? null,archived:!!destination?.archived};
  return {original,plan,destination,request,scope,revised:!sameData(refs,cited),missing:!original || refs.some(ref=>!ref)};
}
export function defaultChoice(state,row,option=0) {
  const {scope}=comparisonContext(state,row);
  return {option,scope,rows:row.options[option].items.map(()=>({include:true,retain:[],source:"",accept:[]}))};
}
export function validChoices(review,row,state) {
  const source=state && sourceSession(state,row.source);
  const comparison=new Map();
  function validRetention(c,item,i) {
    if(!item.retain.length || !source) return true;
    if(!comparison.has(c.option)) comparison.set(c.option,compareCoachTargets(source,row.options[c.option].items,
      new Map(exerciseCatalog(state).map(e=>[e.id,e]))).rows);
    return item.retain.every(key=>comparison.get(c.option)[i].changes?.some(ch=>ch.keys[0]===key && ch.reusable));
  }
  const validOption=i=>Number.isSafeInteger(i) && i>=0 && i<row.options.length;
  return (validOption(review.active) || !row.options.length && review.active===0) &&
    Array.isArray(review.choices) && unique(review.choices.map(c=>c?.option)) && review.choices.every(c=>{
      const s=c?.scope;
      return fields(c,["option","scope","rows"]) && validOption(c.option) &&
        fields(s,["refs","id","version","archived"]) && typeof s.archived==="boolean" &&
        (s.id===null ? s.version===null : text(s.id) && ordinal(s.version)) &&
        Array.isArray(s.refs) && s.refs.length>0 && s.refs.every(ref=>ref===null || validRef(ref)) &&
        Array.isArray(c.rows) && c.rows.length===row.options[c.option].items.length && c.rows.every((item,i)=>
          fields(item,["include","retain","source","accept"]) && typeof item.include==="boolean" &&
          approved(item.accept) && approved(item.retain) &&
          validRetention(c,item,i) && item.source==="" && !item.accept.length);
    });
}
export function savedChoice(state,row,option) {
  const review=reviewFor(state,row.id);
  return review?.choices.find(c=>c.option===option) ?? defaultChoice(state,row,option);
}
function checkedReview(state,id,option) {
  const row=feedbackById(state,id),review=reviewFor(state,id);
  check(row?.parse==="verified" && review?.status==="pending" && !!row.options[option]);
  const parsed=readOptions(row.original,state,row.requestId);
  check(parsed.parse==="verified" && sameData(parsed.options,row.options) && validChoices(review,row,state));
  return {row,review};
}
export function setChoice(state,id,option,patch,{reset=false}={}) {
  const {row,review}=checkedReview(state,id,option);
  const next=structuredClone(review);
  next.active=option;
  const choice=structuredClone(reset ? defaultChoice(state,row,option):savedChoice(state,row,option));
  if (patch || reset) {
    check(sameData(comparisonContext(state,row).scope,choice.scope));
    patch?.(choice);
    next.choices=next.choices.filter(c=>c.option!==option);
    next.choices.push(choice);
  }
  check(validChoices(next,row,state));
  Object.assign(review,next);
}
export function compareOption(state,row,option) {
  const context=comparisonContext(state,row);
  const choice=savedChoice(state,row,option);
  const proposal=row.options[option];
  const entries=new Map(exerciseCatalog(state).map(e=>[e.id,e]));
  const compared=compareCoachTargets(context.original,proposal.items,entries);
  const sourceItems=context.original?.snapshot.exercises ?? [];
  const rows=compared.rows.map((r,index)=>{
    const selection=choice.rows[index];
    const planned=sourceItems.find((item,i)=>itemAlias(i)===selection.source);
    const original=planned ?? (selection.source==="new" ? null:r.original);
    const current=context.destination?.items.find(item=>item.id===original?.id);
    const evidence=context.original?.actual.exercises.find(item=>item.exerciseId===original?.id);
    const chosen=structuredClone(r.proposed);
    for(const key of context.missing?[]:selection.retain) {
      check(r.changes?.some(change=>change.keys[0]===key && change.reusable));
      takeGroup(chosen,r.baseline,key);
    }
    const position=sourceItems.indexOf(original);
    return {...r,selection,current,original,evidence,chosen,index,alias:position<0?null:itemAlias(position),
      reordered:position>=0 && position!==index,entry:entries.get(r.proposed.catalogId)};
  });
  const retained=rows.filter(r=>r.selection.include).map(r=>r.chosen);
  const fresh={name:proposal.name,items:retained};
  const duplicate=existingCoachPlan(state,fresh);
  const sameName=state.workouts?.some(p=>!p.archived && p.name===proposal.name);
  return {...context,proposal,choice,rows,omitted:compared.omitted,
    stale:!sameData(context.scope,choice.scope) || context.revised && !reviewFor(state,row.id)?.choices.some(c=>c.option===option),
    fresh,duplicate,sameName};
}
export function forkProof(state,id,option,confirmedName=false) {
  const {row,review}=checkedReview(state,id,option);
  const c=compareOption(state,row,option);
  check(review.active===option && !c.stale && !c.missing && !c.duplicate && c.fresh.items.length && (!c.sameName || confirmedName));
  validateWorkoutItems(c.fresh.items.map((item,i)=>({...item,id:"item-preview-"+i})),exerciseCatalog(state));
  return structuredClone({id,option,scope:c.scope,choice:c.choice,fresh:c.fresh,confirmedName,digest:row.digest});
}
export function saveFork(state,proof,note="",now=new Date()) {
  const {id,option,confirmedName}=proof;
  check(sameData(proof,forkProof(state,id,option,confirmedName)) && typeof note==="string" && note.length<=1000);
  const created=createWorkout(state,proof.fresh);
  const review=reviewFor(state,id);
  review.status="new";
  state.coachDecisions.push({id:referenceToken(),feedbackId:id,option,outcome:"new",note,at:now.toISOString(),
    destination:{id:created.id,version:1}});
  return created;
}
export function validFork(d,row,state) {
  return fields(d,["id","feedbackId","option","outcome","note","at","destination"]) &&
    (d.option===0 || d.option===1) && (row.parse==="removed" || row.options[d.option]) &&
    fields(d.destination,["id","version"]) && d.destination.version===1 &&
    state.workouts?.some(item=>item.id===d.destination.id);
}

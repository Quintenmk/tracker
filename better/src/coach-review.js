import {fields,requestById,sourceSession,sourceRef,itemAlias,ordinal,validRef,text,unique,referenceToken} from "./coach-binding.js";
import {groups,offered,takeGroup,validEdit,sameData,addOrigins,targets,differs} from "./coach-fields.js";
import {feedbackById,reviewFor,readOptions} from "./coach-feedback.js";
import {compareCoachTargets,existingCoachPlan} from "./coach-plan.js";
import {createWorkout,validateWorkoutItems} from "./workouts.js";
import {exerciseCatalog} from "./programs.js";
import {dateAtRevision} from "./chronology.js";
import {t} from "./i18n.js";

const check=(condition,en="This comparison changed. Review it again.",zh="比较内容已更改。请重新核对。")=>{
  if(!condition) throw new RangeError(t(en,zh));
};
const approved=value=>Array.isArray(value) && unique(value) && value.every(key=>Object.hasOwn(groups,key));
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
  return {option,scope,rows:row.options[option].items.map((_,i)=>({include:true,retain:[],source:row.options[option].map?.[i]??"",accept:[]}))};
}
export function validChoices(review,row,state) {
  const source=state && sourceSession(state,row.source);
  const comparison=new Map();
  function validRetention(c,item,i) {
    if(!item.retain.length || !source) return true;
    if(!comparison.has(c.option)) comparison.set(c.option,compareCoachTargets(source,row.options[c.option].items,
      new Map(exerciseCatalog(state).map(e=>[e.id,e])),c.rows.map(r=>r?.source)).rows);
    return item.retain.every(key=>comparison.get(c.option)[i].changes?.some(ch=>ch.keys[0]===key && ch.reusable));
  }
  const validOption=i=>Number.isSafeInteger(i) && i>=0 && i<row.options.length;
  return (validOption(review.active) || !row.options.length && review.active===0) &&
    Array.isArray(review.choices) && unique(review.choices.map(c=>c?.option)) && review.choices.every(c=>{
      const s=c?.scope;
      return (fields(c,["option","scope","rows"]) || fields(c,["option","scope","rows","edit"])) && validOption(c.option) &&
        fields(s,["refs","id","version","archived"]) && typeof s.archived==="boolean" &&
        (s.id===null ? s.version===null : text(s.id) && ordinal(s.version)) &&
        Array.isArray(s.refs) && s.refs.length>0 && s.refs.every(ref=>ref===null || validRef(ref)) &&
        Array.isArray(c.rows) && c.rows.length===row.options[c.option].items.length &&
        unique(c.rows.map(v=>v?.source).filter(k=>k && k!=="new")) && c.rows.every((item,i)=>
          fields(item,["include","retain","source","accept"]) && typeof item.include==="boolean" &&
          approved(item.accept) && approved(item.retain) &&
          validRetention(c,item,i) && typeof item.source==="string" &&
          (item.source==="" || item.source==="new" || (source?source.snapshot.exercises.some((_,n)=>itemAlias(n)===item.source):
            /^[A-Z]{1,3}$/.test(item.source))) &&
          (!item.accept.length || item.source && item.source!=="new") &&
          item.accept.every(key=>offered(row.options[c.option].items[i],key))) &&
        (!Object.hasOwn(c,"edit") || validEdit(c.edit,c.rows));
    });
}
export function savedChoice(state,row,option) {
  const review=reviewFor(state,row.id);
  return review?.choices.find(c=>c.option===option) ?? defaultChoice(state,row,option);
}
export function checkedReview(state,id,option) {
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
export function mapSource(state,row,choice,index,source) {
  check(source==="new" || source==="" || sourceSession(state,row.source)?.snapshot.exercises.some((_,i)=>itemAlias(i)===source));
  const before=compareMapped(state,row,choice);
  const target=choice.rows[index];
  check(target && !choice.rows.some((r,i)=>i!==index && r.source===source && source && source!=="new"));
  target.source=source;
  if(choice.edit) {
    const edit=choice.edit;
    edit.order=false;
    edit.keep=edit.keep.filter(entry=>!entry.startsWith(index+"/"));
    edit.clearStep=edit.clearStep.filter(i=>i!==index);
    edit.structural=edit.structural.filter(i=>i!==index);
    const mapped=sourceSession(state,row.source)?.snapshot.exercises.find((_,n)=>itemAlias(n)===source);
    if(mapped) edit.remove=edit.remove.filter(id=>id!==mapped.id);
  }
  const after=compareMapped(state,row,choice);
  for(const [i,r] of after.rows.entries()) {
    if(r.original?.id!==before.rows[i].original?.id) {
      choice.rows[i].retain=[];
    }
    if(i===index || r.original?.id!==before.rows[i].original?.id) choice.rows[i].accept=[];
  }
}
function compareMapped(state,row,choice) {
  return compareCoachTargets(revisionSource(state,row.source),row.options[choice.option].items,
    new Map(exerciseCatalog(state).map(e=>[e.id,e])),choice.rows.map(r=>r.source));
}
export function compareOption(state,row,option) {
  const context=comparisonContext(state,row);
  const choice=savedChoice(state,row,option);
  const proposal=row.options[option];
  const entries=new Map(exerciseCatalog(state).map(e=>[e.id,e]));
  const compared=compareMapped(state,row,choice);
  const sourceItems=context.original?.snapshot.exercises ?? [];
  const rows=compared.rows.map((r,index)=>{
    const selection=choice.rows[index];
    const original=r.original;
    const current=context.destination?.items.find(item=>item.id===original?.id);
    const evidence=context.original?.actual.exercises.find(item=>item.exerciseId===original?.id);
    const chosen=structuredClone(r.proposed);
    for(const key of context.missing?[]:selection.retain) {
      check(r.changes?.some(change=>change.keys[0]===key && change.reusable));
      takeGroup(chosen,r.baseline,key);
    }
    const position=sourceItems.indexOf(original);
    const reasons=proposal.reasons?.filter(reason=>reason.field!=="remove" && reason.item===index+1 && reason.source===selection.source) ?? [];
    return {...r,selection,current,original,evidence,chosen,index,reasons,alias:position<0?null:itemAlias(position),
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
  const source=revisionSource(state,feedbackById(state,id).source);
  const mapping=[];
  for(const [index,selection] of proof.choice.rows.entries()) {
    if(!selection.include)continue;
    const target=created.items[mapping.length];
    const original=source.snapshot.exercises.find((_,position)=>itemAlias(position)===selection.source);
    mapping.push({position:index+1,source:selection.source,from:original?.id??null,to:target.id,
      accepted:targets.filter(key=>offered(target,key) && !selection.retain.includes(key))});
  }
  const decision={id:referenceToken(),feedbackId:id,option,outcome:"new",note,at:now.toISOString(),
    destination:{id:created.id,version:1},after:structuredClone(created.items),mapping};
  state.coachDecisions.push(decision);
  addOrigins(state,decision);
  return created;
}
export function validFork(d,row,state) {
  const legacy=["id","feedbackId","option","outcome","note","at","destination"];
  if(![0,1].includes(d.option) || row.parse!=="removed" && !row.options[d.option] ||
      !fields(d.destination,["id","version"]) || d.destination.version!==1) return false;
  const plan=state.workouts?.find(item=>item.id===d.destination.id);
  if(!plan)return false;
  if(fields(d,legacy)) return true;
  if(!fields(d,[...legacy,"after","mapping"]) || !Array.isArray(d.after) || !d.after.length ||
      !Array.isArray(d.mapping) || d.mapping.length!==d.after.length || plan.version===1 && !sameData(plan.items,d.after)) return false;
  try {if(!sameData(validateWorkoutItems(d.after,exerciseCatalog(state)),d.after))return false;}catch{return false;}
  const exercises=sourceSession(state,row.source)?.snapshot.exercises;
  return d.mapping.every((m,i)=>{
    const after=d.after[i],proposed=row.options?.[d.option]?.items[m?.position-1];
    if(!fields(m,["position","source","from","to","accepted"]) || !ordinal(m.position) || m.position>40 ||
      i && m.position<=d.mapping[i-1].position || m.to!==after.id || typeof m.source!=="string" ||
      !Array.isArray(m.accepted) || !unique(m.accepted) || row.parse!=="removed" && proposed?.catalogId!==after.catalogId) return false;
    if(!m.source || m.source==="new") {if(m.from!==null) return false;}
    else if(!text(m.from) || !/^[A-Z]{1,3}$/.test(m.source) ||
      exercises && !exercises.some((r,n)=>itemAlias(n)===m.source && r.id===m.from)) return false;
    return m.accepted.every(key=>targets.includes(key) && offered(after,key) && (!proposed || !differs(after,proposed,key)));
  }) && unique(d.mapping.map(m=>m.from).filter(Boolean));

}

import {t} from "./i18n.js";
import {ordinal,fields,unique,text,referenceToken,itemAlias,sourceSession} from "./coach-binding.js";
import {checkedReview,compareOption} from "./coach-review.js";
import {targets,offered,differs,sameData,takeGroup,emptyEdit,addOrigins} from "./coach-fields.js";
import {validateWorkoutItems,updateWorkout} from "./workouts.js";
import {exerciseCatalog} from "./programs.js";

function ensure(condition) {
  if(!condition) throw new RangeError(t("This workout or its calendar changed. Preview the update again.",
    "训练或日历已更改。请重新预览更新。"));
}
export function flag(list,value,enabled) {
  if(enabled && !list.includes(value)) list.push(value);
  else if(!enabled && list.includes(value)) list.splice(list.indexOf(value),1);
}
export function chooseTarget(choice,index,key,action) {
  const edit=choice.edit??=emptyEdit();
  flag(choice.rows[index].accept,key,action==="accept");
  flag(edit.keep,index+"/"+key,action==="keep");
  if(key==="targetLoad") flag(edit.clearStep,index,false);
}
export function opportunities(row) {
  if(!row.selection.source || !row.current || row.replaced) return [];
  return targets.filter(key=>offered(row.proposed,key) && differs(row.proposed,row.current,key))
    .map(key=>({key,conflict:differs(row.current,row.baseline,key),checked:row.selection.accept.includes(key)}));
}
export function calendarProof(state,id) {
  const slots=(state.calendarSlots??[]).filter(s=>s.workoutId===id).map(s=>({
    id:s.id,date:s.date,original:s.originalDate??null,series:s.seriesId??null,occurrence:s.occurrence??null,
    weeks:s.weeks??null,link:s.sessionTransferId??null
  })).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const started=[...state.sessions,...(state.pausedDrafts??[]),state.draft].filter(s=>s?.snapshot.workout?.id===id).map(s=>({
    link:s.transferId??null,number:s.number,date:s.trainingDate,version:s.snapshot.workout.version,
    status:s===state.draft?"active":s.status==="finished"?"finished":"paused"
  }));
  return {slots,started};
}
export function editable(c) {
  return c.original && c.destination && !c.destination.archived && !c.destination.id.startsWith("workout-legacy-") &&
    c.plan.id===c.destination.id && c.plan.version<=c.destination.version && !c.missing && !c.stale;
}
export function updatePreview(state,c) {
  if(!editable(c)) return null;
  const {destination:plan,choice}=c,edit=choice.edit??emptyEdit(),errors=new Set(),mapping=[];
  const fail=(en,zh)=>errors.add(t(en,zh));
  const catalog=exerciseCatalog(state);
  const known=new Map(catalog.map(e=>[e.id,e]));
  const existing=new Set(plan.items.map(r=>r.id));
  const linked=new Set(c.rows.filter(r=>r.selection.source && r.original).map(r=>r.original.id));
  const unlinked=plan.items.filter(item=>!linked.has(item.id));
  const result=structuredClone(plan.items).filter(item=>!edit.remove.includes(item.id));
  if(edit.remove.some(id=>!unlinked.some(item=>item.id===id)))
    fail("Review the removal list.","请核对移除列表。");
  for(const r of c.rows) {
    const {index,original,selection,current,proposed}=r;
    const alias=selection.source;
    const add=alias==="new";
    const structural=edit.structural.includes(index);
    const record={position:index+1,source:alias,from:add?null:original?.id??null,to:null,accepted:[]};
    mapping.push(record);
    if(!alias) {
      fail("Link every proposal to an original exercise or mark it new.","请为每个建议项目关联原动作或标记为新增。");continue;
    }
    if(!add && (!original || !current || current.catalogId!==original.catalogId ||
        (known.get(current.catalogId)?.key??null)!==(original.catalogKey??null))) {
      fail("The original exercise changed or was removed. Mark this proposal new or save separately.",
        "原动作已更改或移除。请将此项标为新增或另存。");continue;
    }
    if(add || r.replaced) {
      if(selection.accept.length)fail("Review the replacement separately.","请单独核对替换。");
      if(!structural) continue;
      let id="item-proposed-"+index;
      while(existing.has(id)) id+="-a";
      const item={...structuredClone(proposed),id};
      record.accepted=targets.filter(key=>offered(proposed,key));record.to=id;
      if(add) result.push(item);
      else result.splice(result.findIndex(row=>row.id===current.id),1,item);
      continue;
    }
    if(structural) fail("Review the added exercises.","请核对新增动作。");
    record.to=current.id;
    const item=result.find(x=>x.id===record.to);
    if(!item) {fail("Check the original exercises.","请核对原动作。");continue;}
    const available=opportunities(r);
    if(!selection.accept.every(key=>available.some(g=>g.key===key)))
      fail("A selected target changed. Compare again.","所选目标有变，请重新比较。");
    for(const {key,conflict,checked} of available) {
      if(!checked) {
        if(conflict && !edit.keep.includes(index+"/"+key)) fail("Choose how to handle each manual edit.","请逐项确认如何处理手动更改。");
        continue;
      }
      record.accepted.push(key);
      takeGroup(item,proposed,key);
      if(key==="targetLoad" && item.targetLoad.unit==="lb" && item.loadStepKg!=null) {
        if(!edit.clearStep.includes(index)) fail("Confirm removal of the kg step or keep the current load.",
          "请确认移除公斤增量或保留当前负重。");
        else item.loadStepKg=null;
      }
    }
  }
  const ids=mapping.map(record=>record.to).filter(Boolean);
  const mapped=new Map(result.filter(r=>ids.includes(r.id)).map(r=>[r.id,r]));
  const canOrder=!sameData(ids,[...mapped.keys()]);
  if(edit.order && canOrder) {
    let count=0;
    for(const [index,item] of result.entries()) if(mapped.has(item.id)) result[index]=mapped.get(ids[count++]);
  }
  if(!result.length || result.length>40) fail("Keep 1–40 exercises in the plan.","计划中请保留 1 到 40 个动作。");
  try {
    if(!sameData(plan.items,validateWorkoutItems(plan.items,catalog)) || !sameData(result,validateWorkoutItems(result,catalog)))
      fail("This plan has extra settings. Keep the original and save a separate plan.","此计划有其他设置。请保留原计划并另存独立计划。");
  } catch {fail("Review the complete plan.","请核对完整计划。");}
  return {edit,errors:[...errors],canOrder,unlinked,changed:!sameData(plan.items,result),
    final:{name:plan.name,items:result},mapping,calendar:calendarProof(state,plan.id)};
}
export function updateProof(state,id,option) {
  const {row,review}=checkedReview(state,id,option);
  const comparison=compareOption(state,row,option);
  const preview=updatePreview(state,comparison);
  ensure(review.active===option && preview && !preview.errors.length);
  return structuredClone({id,option,source:row.source,requestId:row.requestId,digest:row.digest,
    original:row.original,proposal:comparison.proposal,scope:comparison.scope,choice:comparison.choice,
    plan:comparison.destination,calendar:preview.calendar,mapping:preview.mapping,final:preview.final,
    changed:preview.changed,prior:state.coachDecisions.filter(d=>d.feedbackId===id).map(d=>d.id)});
}
export function applyUpdate(state,proof,note="",now=new Date()) {
  const {id,option}=proof;
  ensure(typeof note==="string" && note.length<=1000 && sameData(proof,updateProof(state,id,option)));
  const {review}=checkedReview(state,id,option);
  const plan=proof.plan;
  const mapping=structuredClone(proof.mapping);
  const items=proof.final.items.map(r=>{
    if(plan.items.some(item=>item.id===r.id)) return r;
    const link=mapping.find(m=>m.to===r.id);
    ensure(link);
    link.to="item-"+crypto.randomUUID();
    return {...r,id:link.to};
  });
  const result=proof.changed?updateWorkout(state,plan.id,{name:plan.name,items},plan.version):plan;
  ensure(result.version===plan.version+Number(proof.changed));
  const decision={id:referenceToken(),feedbackId:id,option,outcome:proof.changed?"applied":"no-change",note,at:now.toISOString(),
    destination:{id:plan.id,version:result.version,previous:plan.version,name:plan.name},before:structuredClone(plan.items),
    after:structuredClone(result.items),mapping,slots:proof.calendar.slots};
  review.status=decision.outcome;
  state.coachDecisions.push(decision);
  addOrigins(state,decision);
  return decision;
}

const day=value=>typeof value==="string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10)===value;
function validSlots(slots) {
  return Array.isArray(slots) && slots.every(s=>fields(s,["id","date","original","series","occurrence","weeks","link"]) &&
    text(s.id,100) && day(s.date) && (s.original===null || day(s.original)) && (s.link===null || text(s.link,1024)) &&
    (s.series===null ? s.occurrence===null && s.weeks===null :
      text(s.series,100) && ordinal(s.occurrence) && ordinal(s.weeks) && s.weeks<=52 && s.occurrence<=s.weeks)) &&
    unique(slots.map(s=>s.id));
}
export function validUpdate(d,row,state) {
  if(!fields(d,["id","feedbackId","option","outcome","note","at","destination","before","after","mapping","slots"]) ||
      ![0,1].includes(d.option) || !fields(d.destination,["id","version","previous","name"]) ||
      !ordinal(d.destination.previous) || !ordinal(d.destination.version) || !text(d.destination.name,80) ||
      d.destination.version!==d.destination.previous+Number(d.outcome==="applied") ||
      !Array.isArray(d.after) || !d.after.length || !Array.isArray(d.before) || !validSlots(d.slots) ||
      (d.outcome==="no-change")!==sameData(d.before,d.after)) return false;
  const plan=state.workouts?.find(p=>p.id===d.destination.id);
  if(!plan || plan.version<d.destination.version || plan.version===d.destination.version && !sameData(plan.items,d.after)) return false;
  const option=row.options?.[d.option];
  const session=sourceSession(state,row.source);
  const items=session?.snapshot.exercises;
  if(row.parse!=="removed" && !option || session && session.snapshot.workout?.id!==plan.id) return false;
  const entries=exerciseCatalog(state);
  try {
    for(const list of [d.before,d.after]) if(!sameData(list,validateWorkoutItems(list,entries))) return false;
  } catch {return false;}
  return Array.isArray(d.mapping) && d.mapping.length>0 && d.mapping.length<=40 &&
    (!option || d.mapping.length===option.items.length) && d.mapping.every((m,i)=>{
      if(!fields(m,["position","source","from","to","accepted"]) || m.position!==i+1 || typeof m.source!=="string" ||
        !Array.isArray(m.accepted) || !unique(m.accepted) || !m.accepted.every(key=>targets.includes(key))) return false;
      const before=d.before.find(x=>x.id===m.from),after=d.after.find(x=>x.id===m.to);
      if(m.source==="new" ? m.from!==null : !before || !/^[A-Z]{1,3}$/.test(m.source) ||
        items && !items.some((item,n)=>itemAlias(n)===m.source && item.id===m.from)) return false;
      if(!after) return m.to===null && !m.accepted.length && (!before || d.after.some(x=>x.id===before.id));
      const proposed=option?.items[i];
      if(proposed && proposed.catalogId!==after.catalogId) return false;
      const added=m.from!==m.to;
      if(added && d.before.some(x=>x.id===m.to) || !added && before.catalogId!==after.catalogId) return false;
      const changes=targets.filter(key=>offered(after,key) && (added || differs(before,after,key)));
      return sameData(changes,m.accepted) && (!proposed || changes.every(key=>!differs(proposed,after,key)));
    }) && d.after.every(item=>{
      const mapping=d.mapping.find(m=>m.to===item.id);
      const old=d.before.find(p=>p.id===item.id);
      if(!mapping) return sameData(item,old);
      if(!old) return item.loadStepKg===null;
      return targets.every(key=>!offered(old,key) || offered(item,key)) &&
        (old.loadStepKg===item.loadStepKg || item.loadStepKg===null && item.targetLoad?.unit==="lb" && mapping.accepted.includes("targetLoad"));
    }) && unique(d.mapping.map(m=>m.from).filter(Boolean)) && unique(d.mapping.map(m=>m.to).filter(Boolean));
}

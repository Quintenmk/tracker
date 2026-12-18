import {amendEditor,correctedEvidence} from "./coach-amend-ui.js";
import {h} from "./dom.js";
import {t} from "./i18n.js";
import {term} from "./terms.js";
import {setLine,exerciseName,targetText as setTarget} from "./format.js";
import {exerciseCatalog} from "./programs.js";
import {stationForExercise} from "./gym-layout.js";
import {activeGymInventory} from "./gym-inventory.js";
import {effectiveExercise} from "./exercise-swaps.js";
import {feedbackById,reviewFor} from "./coach-feedback.js";
import {itemAlias} from "./coach-binding.js";
import {fieldName} from "./coach-protocol.js";
import {compareOption,setChoice,saveFork,forkProof,mapSource} from "./coach-review.js";
const btn=(label,onClick,props={})=>h("button",{type:"button",onClick,...props},label);
const muted=(...contents)=>h("p",{className:"muted"},...contents);
export function targetText(item, key) {
  const value = item[key];
  if (value == null) return t("Unspecified","未填写");
  if (key === "targetLoad") return [value.value, term(value.unit), term(value.basis)].join(" ");
  if (key === "repsMin") return (value === item.repsMax ? value : value + "–" + item.repsMax) + " " + t("reps","次");
  if (key === "sets") return value + " " + t(value===1?"set / effort":"sets / efforts","组／次");
  if (key === "distanceM") return value + " " + t("m","米");
  if (key === "inclinePct") return t("Incline ","坡度 ") + value + "%";
  return (key === "restS" ? t("Rest ","休息 ") : "") + value + " " + t("s","秒");
}

export const targetKeys = ["sets","repsMin","targetLoad","distanceM","durationS","inclinePct","restS"];


export const targetSummary=item=>item ? targetKeys.filter(key=>item[key]!=null).map(key=>targetText(item,key)).join(" · ") : "—";

export function planSummary(state,plan,attribute="data-final-plan") {
  const entries=new Map(exerciseCatalog(state).map(e=>[e.id,e]));
  return h("div",{[attribute]:""},h("h3",{},plan.name),
    plan.items.length?h("ol",{},plan.items.map(item=>h("li",{},h("strong",{},term(entries.get(item.catalogId)?.name ?? item.catalogId)),
      h("p",{},targetSummary(item)),item.loadStepKg!=null && muted(t("Step","每档")+" · "+item.loadStepKg+" kg")))):
      h("p",{className:"warning"},t("Include at least one exercise.","请至少选择一项动作。")));
}
export function sourceSets(session,original) {
  if(!session || !original) return null;
  const entry=session.actual.exercises.find(item=>item.exerciseId===original.id);
  if (!entry) return null;
  const items=original.sets.map(slot=>{
    const row=entry.sets.find(r=>r.plannedSetId===slot.id || !r.plannedSetId && r.ordinal===slot.ordinal);
    const changed=session.setTargets?.[slot.id] || row?.actualCatalogId || session.setVariations?.[slot.id];
    const plan=effectiveExercise(session,original,slot.id);
    return h("div",{"data-source-set":slot.id},
      changed && muted(t("This workout only","仅该次训练")+" · "+exerciseName(plan)+" · "+setTarget(plan,undefined,{singleSet:true})),
      h("p",{},setLine(slot.ordinal,row,original,entry,true)));
  });
  return h("div",{className:"source-sets"},items,
    entry.sets.filter(r=>r.ordinal>original.sets.length).map(row=>h("p",{},setLine(row.ordinal,row,original,entry,true))));
}
function reasonLine(reason) {
  return h("div",{"data-reason":reason.field},h("strong",{},fieldName(reason.field)),h("p",{className:"reply-prose",dir:"auto"},reason.text));
}
function evidence(c,row,gym,selector) {
  const r=row.original?.restS;
  const range=r?.min!==r?.max;
  return h("section",{className:"review-evidence","data-comparison-row":row.index},
    h("h3",{},(row.index+1)+". "+term(row.entry.name)),
    selector,
    row.alias && muted((row.selection.source?t("Linked source","关联来源"):t("Possible source","可能的来源"))+" · "+row.alias+" · "+exerciseName(row.original)+
      (row.reordered?t(" · Different position"," · 顺序不同"):"")),
    row.replaced && muted(t("Proposed replacement","建议替换")),
    !row.original && muted(t("Added in this proposal","提案新增动作")),
    row.reasons.length?row.reasons.map(reasonLine):muted(t("Reason not supplied","未提供理由")),
    gym && !gym.stations.includes(stationForExercise(row.entry).id) &&
      h("p",{className:"warning"},t("Outside this gym","当前健身房未列出")+" · "+gym.name),
    row.original && sourceSets(c.original,row.original),
    h("dl",{className:"target-compare"},
      h("dt",{},t("Original","原目标")),h("dd",{},targetSummary(range?{...row.baseline,restS:null}:row.baseline),
        range && " · "+t("Rest ","休息 ")+r.min+"–"+r.max+" "+t("s","秒")),
      h("dt",{},t("Current","当前")),h("dd",{},targetSummary(row.current)),
      h("dt",{},t("Proposed","建议")),h("dd",{},targetSummary(row.proposed))),
    range && muted(t("A single rest target is new advice. Your original rest range stays in History.",
      "单一休息目标属于新建议。原休息区间会保留在历史中。")));
}
export function optionReview(state,id,{save,latest,note}) {
  const mount=h("section",{className:"card","data-option-review":""});
  let pending=false;
  async function change(option,patch,focus,reset=false) {
    if(pending) return;
    pending=true;mount.inert=true;
    try {
      await save(next=>setChoice(next,id,option,patch,{reset}),{reconfirm:true,refresh:false,after:()=>{
        if(!mount.isConnected) return;
        mount.inert=false;paint(latest());
        const target=[...mount.querySelectorAll("[data-restore-focus]")].find(el=>el.dataset.restoreFocus===focus);
        if (target) {target.focus({preventScroll:true});target.scrollIntoView({block:"nearest"});}
      }});
    } finally {pending=false;mount.inert=false;}
  }
  function paint(current) {
    const row=feedbackById(current,id),review=reviewFor(current,id),i=review.active;
    const c=compareOption(current,row,i),gym=activeGymInventory(current);
    const selector=h("select",{"data-choose-option":"","data-restore-focus":"option",onChange:event=>change(Number(event.target.value),null,"option")},
      row.options.map((o,index)=>h("option",{value:index,selected:i===index},o.name)));
    const from=c.plan?c.plan.name+" · v"+c.plan.version:"";
    const to=c.destination?c.destination.name+" · v"+c.destination.version+
      (c.destination.archived?t(" · Archived"," · 已归档"):""):t("No current plan","当前无计划");
    mount.replaceChildren(h("h2",{},t("Compare options","比较方案")));
    if(row.options.length>1) mount.append(h("label",{className:"field"},t("Workout option","训练方案选项"),selector));
    mount.append(h("p",{},from+" → "+to),muted(t("Selections are saved separately for each option. Times are targets only.",
      "各个方案的选择会分别保存。时间均为目标。")));
    if(c.missing) {
      mount.append(h("p",{className:"warning"},t("A source is unavailable. You can keep or decline this advice.","缺少来源记录。您可以保留或拒绝此建议。")));return;
    }
    if(c.revised) mount.append(...correctedEvidence(current,row,c));
    if(c.stale) {
      mount.append(h("p",{className:"warning"},t("A cited workout or destination changed. Start a fresh comparison for this option.",
        "引用的训练或目标计划已更改。请重新比较此方案。")),
        btn(t("Compare again","重新比较"),()=>change(i,null,"option",true),{"data-reset-comparison":""}));return;
    }
    const sourceItems=c.original.snapshot.exercises;
    mount.append(muted(t("Check each link against the saved sets. Changing a link resets choices for the affected exercises.",
      "请对照已保存的组次核对来源。更改对应关系会重置相关动作的选项。")));
    for(const r of c.rows) {
      const key="source-"+r.index;
      const selection=h("select",{"data-map-item":r.index,"data-restore-focus":key,onChange(event) {
        const value=event.target.value;
        change(i,next=>mapSource(current,row,next,r.index,value),key);
      }},h("option",{value:""},t("Choose a source","选择来源")),sourceItems.map((item,k)=>{
        const alias=itemAlias(k);
        return h("option",{value:alias,disabled:c.rows.some(other=>other!==r && other.selection.source===alias)},
          alias+" · "+(k+1)+". "+exerciseName(item)+" · "+setTarget(item));
      }),h("option",{value:"new"},t("New exercise","新增动作")));
      selection.value=r.selection.source;
      mount.append(evidence(c,r,gym,h("label",{className:"field"},t("Link item ","关联第 ")+(r.index+1)+t(" to"," 项至"),selection)));
    }
    for(const reason of c.proposal.reasons??[]) if(reason.field==="remove") {
      const item=sourceItems[reason.item-1];
      if(item && !c.rows.some(r=>r.selection.source===reason.source))
        mount.append(h("section",{"data-remove-reason":reason.source},h("h3",{},reason.source+" · "+exerciseName(item)),
          reasonLine(reason),sourceSets(c.original,item)));
    }
    if(c.omitted.length) mount.append(h("p",{"data-omitted":""},
      t("Left out of this proposal","提案未包含")+" · "+c.omitted.map(ex=>exerciseName(ex)).join(t(", ","、"))+
      t(". Your current plan keeps these exercises.","。当前计划仍保留这些动作。")));
    mount.append(amendEditor(current,row,c,{change,save,mount,note}));
    const details=h("details",{"data-fork-editor":"",open:!!mount.dataset.forkOpen,onToggle(){
      if(details.isConnected) mount.dataset.forkOpen=details.open?"yes":"";
    }},h("summary",{},t("Save as a separate plan","另存为独立计划")),
    muted(t("Choose what to include. Uncheck a proposed target to keep the original value. The current workout plan and calendar stay unchanged.",
      "选择要包含的内容。取消勾选建议目标即可沿用原值。当前计划和日历不会改变。")));
    for(const r of c.rows) {
      const field=(label,key,checked,patch,props)=>{
        const focus=r.index+"-"+key;
        return h("label",{className:"checkbox-field"},h("input",{type:"checkbox",checked,"data-restore-focus":focus,...props,
          onChange(event) {
            const enabled=event.target.checked;
            mount.dataset.forkOpen="yes";
            change(i,next=>patch(next.rows[r.index],enabled),focus);
          }}),label);
      };
      details.append(h("section",{"data-fork-row":r.index},
        field((r.index+1)+". "+term(r.entry.name),"include",r.selection.include,(target,value)=>target.include=value,{"data-fork-include":""}),
        r.selection.include && r.changes?.filter(ch=>ch.reusable).map(({keys:[key]})=>
          field(targetText(r.baseline,key)+" → "+targetText(r.proposed,key),key,!r.selection.retain.includes(key),
            (target,value)=>target.retain=value?target.retain.filter(item=>item!==key):[...target.retain,key],{"data-fork-group":key}))));
    }
    const acknowledgement=h("input",{type:"checkbox","data-same-name":"",onChange:sync});
    const saveBtn=btn(t("Save as new workout plan","保存为新训练计划"),()=>{
      const proof=forkProof(current,id,i,acknowledgement.checked);
      const message=note.value;
      save(next=>saveFork(next,proof,message),{reconfirm:true});
    },{className:"primary full","data-fork-save":""});
    function sync(){saveBtn.disabled=!!c.duplicate || !c.fresh.items.length || c.sameName && !acknowledgement.checked;}
    details.append(h("p",{},t("Source","来源")+" · #"+c.original.number+" · r"+row.source.revision+" → "+t("New plan","新计划")),
      planSummary(current,c.fresh));
    if(c.duplicate) details.append(muted(t("This plan and its targets already exist.","该计划和目标已存在。")));
    else if(c.sameName) details.append(h("label",{className:"checkbox-field"},acknowledgement,
      t("Create a different plan with the same name","另建同名但内容不同的计划")));
    details.append(saveBtn);sync();mount.append(details);
  }
  paint(state);
  return mount;
}

import {h} from "./dom.js";
import {t} from "./i18n.js";
import {term} from "./terms.js";
import {localDate} from "./model.js";
import {exerciseCatalog} from "./programs.js";
import {exerciseName} from "./format.js";
import {fieldName} from "./coach-protocol.js";
import {targetText,planSummary,sourceSets} from "./coach-review-ui.js";
import {emptyEdit} from "./coach-fields.js";
import {revisionSource} from "./coach-review.js";
import {flag,opportunities,chooseTarget,updatePreview,updateProof,applyUpdate} from "./coach-amend.js";
import {sourceSession} from "./coach-binding.js";

const plain=(...content)=>h("p",{className:"muted"},...content);
const button=(text,action,attrs={})=>h("button",{type:"button",className:"full",onClick:action,...attrs},text);
export function correctedEvidence(state,row,c) {
  const cited=c.request?.included??[row.source];
  return cited.flatMap(ref=>{
    const current=sourceSession(state,ref),before=revisionSource(state,ref);
    if(!current || current.revision===ref.revision) return [];
    return [h("details",{"data-revised-source":current.number,open:true},
      h("summary",{},t("Corrected workout","已更正的训练")+" · #"+current.number+" · r"+ref.revision+" → r"+current.revision),
      [before,current].filter(Boolean).map(s=>h("section",{},h("h3",{},s.trainingDate+" · r"+s.revision),
        s.actual.notes && h("p",{dir:"auto"},s.actual.notes),
        s.snapshot.exercises.map(item=>[h("strong",{},exerciseName(item)),sourceSets(s,item)]))))];
  });
}
function dateList(calendar,changed) {
  const {slots,started}=calendar;
  const open=slots.filter(s=>!s.link),today=localDate(),next=open.find(s=>s.date>=today);
  const label={paused:t("Paused","已暂停"),active:t("Active","进行中"),finished:t("Finished","已完成")};
  return h("section",{"data-scope-dates":""},
    h("h3",{},changed?t("All unstarted dates","所有未开始的日期")+" · "+open.length:t("No dates change","日期不变")),
    changed && plain(t("Next scheduled","下次安排")+" · "+(next?.date??t("None","无"))),
    changed && open.map(s=>h("p",{"data-affected-date":s.id},s.date,
      s.date<today?t(" · Missed"," · 已错过"):"",
      s.original && s.date!==s.original?t(" · Moved from "," · 原日期 ")+s.original:"",
      s.series?" · "+s.occurrence+"/"+s.weeks:"")),
    started.length>0 && h("details",{"data-unchanged-dates":"",open:started.length<=5},
      h("summary",{},t("Earlier versions stay unchanged","已开始的版本保持不变")+" · "+started.length),
      started.map(s=>{
        const date=slots.find(slot=>slot.link && slot.link===s.link)?.date;
        return h("p",{"data-unaffected":s.number},s.date+" · #"+s.number+" · "+label[s.status]+" · v"+s.version,
          date && date!==s.date?t(" · Scheduled "," · 计划日期 ")+date:"");
      })));
}

export function amendEditor(state,row,c,{change,save,mount,note}) {
  const preview=updatePreview(state,c);
  if(!preview) return plain(t("This plan cannot be updated here. You can save a separate plan or keep the advice.",
    "无法在此更新原计划。您可以另存独立计划或仅保留建议。"));
  const {destination:plan,choice,rows}=c,{edit,errors,canOrder,unlinked,changed,final,calendar}=preview;
  const catalog=new Map(exerciseCatalog(state).map(e=>[e.id,e]));
  const title=plan.name+" · v"+plan.version;
  const target=h("div");
  function toggle(label,checked,focus,patch,props={}) {
    return h("label",{className:"checkbox-field"},h("input",{type:"checkbox",checked,...props,"data-restore-focus":focus,
      onChange(event) {
        const enabled=event.target.checked;
        mount.dataset.updateOpen="yes";
        change(choice.option,next=>patch(next,enabled,next.edit??=emptyEdit()),focus);
      }}),label);
  }
  const summary=t("Update ","更新 ")+title;
  const editor=h("details",{"data-update-editor":"",open:!!mount.dataset.updateOpen,onToggle(){
    if(editor.isConnected) mount.dataset.updateOpen=editor.open?"yes":"";
  }},h("summary",{},summary),plain(t("Start with the current plan. Only checked changes will apply to all its unstarted dates.",
    "以当前计划为基础。仅将勾选的更改应用于该计划所有未开始的日期。")));
  for(const r of rows) {
    const {index,selection,proposed,current}=r;
    const block=h("section",{"data-update-row":index},h("h3",{},(index+1)+". "+term(r.entry.name)));
    editor.append(block);
    if(!selection.source) {
      block.append(plain(t("Choose a link above first.","请先在上方关联来源。")));continue;
    }
    if(selection.source==="new" || r.replaced) {
      block.append(toggle(r.replaced?t("Replace ","替换 ")+exerciseName(r.original):t("Add to this plan","加入当前计划"),
        edit.structural.includes(index),"structure-"+index,(_,yes,e)=>flag(e.structural,index,yes),{"data-structure":index}));continue;
    }
    if(!current) continue;
    const options=opportunities(r);
    if(!options.length) block.append(plain(t("Targets already match.","目标已经一致。")));
    for(const {key,conflict,checked} of options) {
      const field=fieldName(key);
      const keep=index+"/"+key;
      const group=h("div",{"data-amend-field":key},h("strong",{},field));
      if(conflict) group.append(plain(t("Changed since this workout","训练后已更改")+" · "+targetText(r.baseline,key)+" → "+targetText(current,key)),
        toggle(t("Keep current","保留当前值")+" · "+targetText(current,key),edit.keep.includes(keep),"keep-"+keep,
          (next,yes)=>chooseTarget(next,index,key,yes?"keep":"none"),{"data-keep-group":key}));
      group.append(toggle((conflict?t("Accept","采纳"):targetText(current,key)+" →")+" "+targetText(proposed,key),
        checked,"accept-"+keep,(next,yes)=>chooseTarget(next,index,key,yes?"accept":"none"),{"data-accept-group":key}));
      if(key==="targetLoad" && checked && proposed.targetLoad.unit==="lb" && current.loadStepKg!=null)
        group.append(toggle(t("Clear kg step","清除公斤增量")+" · "+current.loadStepKg+" kg",edit.clearStep.includes(index),
          "step-"+index,(_,yes,e)=>flag(e.clearStep,index,yes),{"data-clear-step":index}));
      block.append(group);
    }
  }
  if(unlinked.length && rows.every(r=>r.selection.source)) {
    const other=h("details",{"data-retained-items":"",open:!!edit.remove.length},
      h("summary",{},t("Other exercises stay in this plan","此计划保留其他动作")+" · "+unlinked.length),
      plain(t("Remove only if you want to drop an exercise from future starts.","只在希望今后不再进行此动作时才移除。")));
    for(const item of unlinked) other.append(toggle(t("Remove ","移除 ")+(plan.items.indexOf(item)+1)+". "+term(catalog.get(item.catalogId).name),
      edit.remove.includes(item.id),"remove-"+item.id,(_,yes,e)=>flag(e.remove,item.id,yes),{"data-remove-item":item.id}));
    editor.append(other);
  }
  if(canOrder)editor.append(toggle(t("Use the proposed order for linked exercises","采用建议的关联动作顺序"),edit.order,"order",(_,yes,e)=>e.order=yes,{"data-accept-order":""}));
  const previewButton=button(t("Preview update","预览更新"),()=>{
    if(!editor.isConnected) return;
    const proof=updateProof(state,row.id,choice.option);
    const heading=h("h3",{tabIndex:-1},t("Check the final plan","核对最终计划"));
    const apply=button(changed?t("Update ","更新 ")+plan.name:t("Record no change","记录不更改"),async()=>{
      if(apply.disabled || !apply.isConnected) return;
      apply.disabled=true;
      const value=note.value;
      await save(next=>applyUpdate(next,proof,value),{reconfirm:true});
      if(apply.isConnected) apply.disabled=false;
    },{className:"primary full","data-apply-update":""});
    target.replaceChildren(heading,dateList(calendar,changed),
      h("p",{},t("Source","来源")+" · #"+c.original.number+" · r"+row.source.revision+" → "+title+
        (changed?" → v"+(plan.version+1):"")),
      planSummary(state,final,"data-final-update"),apply);
    heading.focus();heading.scrollIntoView({block:"start"});
  },{"data-preview-update":"",disabled:!!errors.length});
  editor.append(...errors.map(msg=>h("p",{className:"warning"},msg)),previewButton,target);
  return editor;
}

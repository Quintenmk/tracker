import {h} from "./dom.js";
import {t} from "./i18n.js";
import {stationDialog} from "./station-editors.js";
import {originsFor,originLabel} from "./coach-origin.js";
import {fieldName} from "./coach-protocol.js";
import {sourceSets} from "./coach-review-ui.js";
import {exerciseName} from "./format.js";
import {originalReply} from "./advice-ui.js";

export function originPanel(info) {
  const {origin,decision,after,before,row,removed,source,revised,original,reason}=info;
  const status=removed?t("Explanation removed","说明已删除"):!source?t("Origin unavailable","来源不可用"):null;
  const item=originLabel(after,origin.field);
  return h("section",{"data-origin-decision":decision.id},
    h("p",{},decision.at.slice(0,10)+" · "+(decision.destination.name??t("New plan","新计划"))+" · v"+origin.from),
    h("p",{},fieldName(origin.field)+" · "+(before?originLabel(before,origin.field)+" → ":"")+item),
    origin.field!=="restS" && before?.restS!=null && before.restS===after.restS &&
      h("p",{},t("Unchanged","保持不变")+" · "+originLabel(after,"restS")),
    source && h("p",{"data-origin-source":""},"#"+source.number+" · "+source.trainingDate+" · r"+row.source.revision+
      (original?" · "+exerciseName(original):"")),
    revised && h("p",{className:"warning","data-origin-revised":""},t("Based on an earlier revision. A cited workout has since been corrected.",
      "依据早期修订版。引用的训练已更正。")),
    status && h("strong",{},status),
    !removed && [
      h("h3",{},t("Reason for this target","此目标的理由")),
      h("p",{dir:"auto",className:"reply-prose","data-field-reason":""},reason||t("Reason not supplied","未提供理由")),
      original && sourceSets(source,original),
      decision.note && [h("h3",{},t("My note on the whole review","我对整次核对的备注")),h("p",{dir:"auto",className:"reply-prose"},decision.note)],
      originalReply(row)
    ]);
}

export function whyTargets(state,session,exercise,slot=null,{history=false}={}) {
  const rows=originsFor(state,session,exercise);
  const local=slot && (session.setTargets?.[slot.id] || session.ui?.setVariations?.[slot.id] || session.setVariations?.[slot.id]);
  if(!rows.length) {
    if(!history || !session.snapshot.workout)return null;
    const manual=state.coachOrigins?.some(o=>o.workoutId===session.snapshot.workout.id && o.itemId===exercise.id &&
      o.until!==null && o.until<session.snapshot.workout.version);
    return h("small",{className:"muted"},manual?t("Edited manually","已手动更改"):t("Advice origin unavailable","无可用建议来源"));
  }
  const link=info=>{
    const value=originLabel(info.after,info.origin.field);
    const title=t("Why "+value+"?","为什么是"+value+"？");
    return h("button",{type:"button","data-why-target":info.origin.field,onClick(event){
      const panel=originPanel(info);
      stationDialog(event.currentTarget,title,panel);
    }},title);
  };
  return h("div",{className:"why-targets"},
    local && h("p",{},t("This set has a workout-only change. The explanation is for the plan.","本组有仅本次训练的调整。说明针对计划原目标。")),
    link(rows[0]),rows.length>1 && h("details",{},h("summary",{},t("Other targets","其他目标")),rows.slice(1).map(link)));
}

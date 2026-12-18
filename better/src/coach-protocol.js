import {readCoachReply,validateCoachProposal,parseCoachChoices} from "./coach-plan.js";
import {ordinal,fields,requestById,sourceSession,unique,validRequest} from "./coach-binding.js";
import {exerciseCatalog} from "./programs.js";
import {t} from "./i18n.js";

export const replyFormat="tracker-feedback-v2";
export function fieldName(group) {
  return ({sets:t("Sets","组数"),targetLoad:t("Load","重量"),repsMin:t("Rep range","次数范围"),restS:t("Rest","休息"),
    distanceM:t("Distance","距离"),durationS:t("Time","时间"),inclinePct:t("Incline","坡度"),add:t("Addition","新增"),
    remove:t("Removal","移除"),reorder:t("Order","顺序"),replace:t("Replacement","替换")})[group];
}
export function parseFeedback(text,state,requestId,language) {
  const reply=readCoachReply(text,language);
  if (reply?.format!==replyFormat) return parseCoachChoices(text,state,language);
  const check=(ok,en,zh)=>{if(!ok) throw new RangeError(t(en,zh,language));};
  const request=requestById(state,requestId);
  check(request && request.id===reply.request && request.preferences.protocol===replyFormat &&
    request.source && validRequest(request,state),
    "Check the reply reference. Select the prepared request that asked for reasons or save this as text.",
    "请核对回复索引。选择已准备且请求提供理由的原请求，或仅保存文字。");
  check(fields(reply,["format","request","advice","options"]) && typeof reply.advice==="string" &&
    Array.isArray(reply.options) && [1,2].includes(reply.options.length),
    "Use general advice and one or two complete options.","请提供整体建议与一至两个完整方案。");
  const source=sourceSession(state,request.source);
  const aliases=new Map(request.aliases.map((row,i)=>[row.alias,{...row,position:i+1}]));
  const catalog=new Map(exerciseCatalog(state).map(e=>[e.id,e]));
  const result=reply.options.map((o,index)=>{
    const number=index+1;
    const invalid=(ok,item)=>check(ok,
      "Check the source map or field reason for option "+number+(item?" · item "+item:"")+". Use each original alias once, or new.",
      "请核对方案 "+number+(item?" 第 "+item+" 项":"")+" 的来源对应与字段理由。每个原动作代号只能使用一次，新增动作请用 new。");
    invalid(fields(o,["plan","map"]) || fields(o,["plan","map","reasons"]));
    const plan=validateCoachProposal(o.plan,state,language);
    invalid(Array.isArray(o.map) && o.map.length===plan.items.length);
    const positions=new Map(),used=new Set();
    for(const entry of o.map) {
      invalid(fields(entry,["item","source"]) && ordinal(entry.item) && entry.item<=plan.items.length && !positions.has(entry.item));
      const original=aliases.get(entry.source);
      if (entry.source!=="new") {
        invalid(original && !used.has(entry.source),entry.item);
        const actual=source?.snapshot.exercises[original.position-1];
        const from=catalog.get(original.catalogId);
        invalid(!source || actual?.id===original.itemId && (from?.key??null)===original.catalogKey,entry.item);
        used.add(entry.source);
      }
      positions.set(entry.item,entry.source);
    }
    const seen=new Set(),reasons=Object.hasOwn(o,"reasons")?o.reasons:[];
    invalid(Array.isArray(reasons) && reasons.length<=440);
    for(const reason of reasons) {
      invalid(fields(reason,["item","source","field","text"]) && ordinal(reason.item) &&
        typeof reason.text==="string" && reason.text.trim() && typeof reason.field==="string");
      const {item,source:alias,field}=reason;
      const key=[item,field].join("/");
      const original=aliases.get(alias),proposal=plan.items[item-1];
      invalid(!seen.has(key),item);seen.add(key);
      if(field==="remove") {
        invalid(original?.position===item && !used.has(alias),item);
        continue;
      }
      invalid(proposal && positions.get(item)===alias,item);
      if(field==="add") invalid(alias==="new",item);
      else if(field==="replace") invalid(original && proposal.catalogId!==original.catalogId,item);
      else if(field==="reorder") invalid(original && original.position!==item,item);
      else invalid(["sets","targetLoad","repsMin","restS","distanceM","durationS","inclinePct"].includes(field) && proposal[field]!=null,item);
    }
    return {...plan,map:plan.items.map((_,i)=>positions.get(i+1)),reasons};
  });
  check(unique(result.map(o=>o.name)),"Give each option a different name.","请为两个选项设置不同的名称。");
  return result;
}
export function reasonFor(option,index,source,field) {
  return option?.reasons?.find(r=>r.item===index+1 && r.source===source && r.field===field)?.text;
}

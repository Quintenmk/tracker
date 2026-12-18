import {sameData} from "./coach-fields.js";
import {validUpdate} from "./coach-amend.js";
const mayReopen=["advice","declined","applied","no-change","new"];
import {validChoices,validFork} from "./coach-review.js";
import {parseFeedback} from "./coach-protocol.js";
import {readCoachReply} from "./coach-plan.js";
import {t} from "./i18n.js";
import {digest,requestById,referenceToken,sameRef,sourceRef,sourceSession,transferId,
  fields,instant,validDigest,validRef,validToken,unique} from "./coach-binding.js";

export const replyLimit=200000;
export const canonicalReply=text=>text.replace(/\r\n?/g,"\n").trim();
// Structural parsing and the asynchronous consistency check have separate jobs.
// Never keep an IndexedDB transaction open while hashing an imported file.
export async function intactReplies(state) {
  for(const row of state.coachFeedback ?? []) {
    if(row.parse!=="removed" && await digest(canonicalReply(row.original))!==row.digest) return false;
  }
  return true;
}
export const feedbackById=(state,id)=>state.coachFeedback?.find(item=>item.id===id);
export const reviewFor=(state,id)=>state.coachReviews?.find(item=>item.feedbackId===id);
export const decisionsFor=(state,id)=>(state.coachDecisions ?? []).filter(item=>item.feedbackId===id);
export const feedbackFor=(state,session)=>(state.coachFeedback ?? []).filter(item=>
  item.parse!=="removed" && item.source.transferId===transferId(session)).reverse();
const goodText=text=>typeof text==="string" && text.length<=replyLimit && !!text.trim();
const goodNote=text=>typeof text==="string" && text.length<=1000;
const languages=["unknown","en","zh-CN","other"];
export function duplicateReply(state,ref,original) {
  const match=canonicalReply(original);
  return state.coachFeedback?.find(row=>row.parse!=="removed" && sameRef(row.source,ref) &&
    canonicalReply(row.original)===match);
}
export function readOptions(original,state,requestId=null) {
  try {
    const options=parseFeedback(original,state,requestId);
    return {parse:"verified",options};
  } catch {
    return {parse:"unverified",options:[]};
  }
}
function eligibleRequest(state,row,id) {
  const request=requestById(state,id);
  return request?.preferences.protocol==="tracker-feedback-v2" && sameRef(request.source,row.source);
}
export function canRebind(state,row,id) {
  if(row?.parse!=="unverified" || !row.requestId || row.requestId===id ||
    !sameRef(sourceRef(sourceSession(state,row.source)),row.source) || !eligibleRequest(state,row,id) ||
    !sameRef(requestById(state,row.requestId)?.source,row.source) ||
    reviewFor(state,row.id)?.status!=="advice" || decisionsFor(state,row.id).some(d=>d.outcome!=="advice")) return false;
  const parsed=readOptions(row.original,state,id);
  return parsed.parse==="verified" && parsed.options.length>0 && parsed.options.every(option=>Array.isArray(option.map));
}
export function rebindReply(state,expected,id,now=new Date()) {
  const row=feedbackById(state,expected.id);
  if(!sameData(row,expected) || !canRebind(state,row,id))
    throw new RangeError(t("Check the original reply and request again.","请重新核对原回复和请求。"));
  row.rebound={from:row.requestId,at:now.toISOString()};
  Object.assign(row,readOptions(row.original,state,id),{requestId:id});
  decideAdvice(state,row.id,"reopened","",now);
}

export function prose(row) {
  if(row.parse!=="verified") return row.original;
  const text=row.original.replace(/^`{3}(?:json)?[^\S\r\n]*\r?\n[\s\S]*?^`{3}[^\S\r\n]*$/im,"").trim();
  const outside=text===row.original.trim()?"":text;
  return row.options[0]?.map ? [outside,readCoachReply(row.original).advice].filter(Boolean).join("\n\n"):outside;
}
export async function makeFeedback(state,{original,session,requestId=null,language="unknown",now=new Date()}) {
  if (!goodText(original) || !languages.includes(language))
    throw new RangeError(t("Use 1–200,000 characters for the reply.","请输入 1 到 200,000 个字符的回复。"));
  const request=requestId && requestById(state,requestId);
  const local=sourceRef(session);
  if (!local || requestId && request?.source?.transferId!==local.transferId)
    throw new RangeError(t("Check the original workout.","请核对来源训练。"));
  const source=request?.source ?? local;
  const existing=duplicateReply(state,source,original);
  if(existing) return existing;
  return {id:referenceToken(),source,requestId,language,receivedAt:now.toISOString(),original,
    digest:await digest(canonicalReply(original)),...readOptions(original,state,requestId)};
}
export function keepFeedback(state,row,status="pending") {
  const existing=duplicateReply(state,row.source,row.original);
  if (existing) return existing;
  const source=sourceSession(state,row.source);
  if (!source || (!row.requestId && !sameRef(sourceRef(source),row.source)) || !validFeedbackRow(row,state) ||
      !["pending","advice"].includes(status) || feedbackById(state,row.id))
    throw new RangeError(t("Check the source and preview the reply again.","请核对来源并重新预览回复。"));
  (state.coachFeedback ??= []).push(structuredClone(row));
  (state.coachReviews ??= []).push({feedbackId:row.id,status:"pending",active:0,choices:[]});
  state.coachDecisions ??= [];
  if(row.parse==="unverified" || status==="advice") decideAdvice(state,row.id,"advice","",new Date(row.receivedAt));
  return row;
}
export function decideAdvice(state,id,outcome,note="",now=new Date()) {
  const review=reviewFor(state,id);
  const row=feedbackById(state,id);
  if (!review || !row || row.parse==="removed" || !goodNote(note) ||
      !["advice","declined","reopened"].includes(outcome) ||
      (outcome==="reopened" ? !mayReopen.includes(review.status) || row.parse!=="verified" :
        review.status!=="pending" || outcome==="declined" && row.parse!=="verified"))
    throw new RangeError(t("Reopen this review first.","请先重新打开此核对。"));
  review.status=outcome==="reopened"?"pending":outcome;
  if(outcome==="reopened") {review.choices=[];review.active=0;}
  state.coachDecisions.push({id:referenceToken(),feedbackId:id,option:null,outcome,note,at:now.toISOString()});
}
export function removeFeedback(state,id) {
  const row=feedbackById(state,id);
  if (!row || row.parse==="removed") throw new RangeError(t("Advice unavailable.","建议不可用。"));
  // Keep the smallest useful lineage only for changes that actually happened.
  const applied=decisionsFor(state,id).filter(d=>["applied","new"].includes(d.outcome));
  state.coachFeedback=state.coachFeedback.filter(item=>item.id!==id);
  state.coachReviews=state.coachReviews.filter(item=>item.feedbackId!==id);
  state.coachDecisions=state.coachDecisions.filter(item=>item.feedbackId!==id);
  if(applied.length) {
    state.coachFeedback.push({id,source:row.source,receivedAt:row.receivedAt,parse:"removed"});
    for(const entry of applied) state.coachDecisions.push({...entry,note:""});
  }
}
export {sameData} from "./coach-fields.js";
function validFeedbackRow(row,state) {
  if(!validToken(row?.id) || !instant(row?.receivedAt) || !validRef(row?.source)) return false;
  if(row.parse==="removed") return fields(row,["id","source","receivedAt","parse"]);
  if(row.rebound!==undefined && (!fields(row.rebound,["from","at"]) || !instant(row.rebound.at) ||
    row.rebound.from===row.requestId || !sameRef(requestById(state,row.rebound.from)?.source,row.source) ||
    !eligibleRequest(state,row,row.requestId) || row.parse!=="verified" || !row.options?.every?.(o=>Array.isArray(o?.map)))) return false;
  if (!fields(row,["id","source","requestId","language","receivedAt","original","digest","parse","options",...(row.rebound?["rebound"]:[])]) ||
    !(row.requestId===null || validToken(row.requestId) && sameRef(requestById(state,row.requestId)?.source,row.source)) ||
    !languages.includes(row.language) || !goodText(row.original) || !validDigest(row.digest) || !Array.isArray(row.options)) return false;
  if(row.parse==="unverified") return row.options.length===0;
  if(row.parse!=="verified") return false;
  const parsed=readOptions(row.original,state,row.requestId);
  return parsed.parse==="verified" && sameData(parsed.options,row.options);
}
export function validFeedback(state) {
  const {coachFeedback:rows,coachReviews:reviews,coachDecisions:decisions}=state;
  if (rows===undefined && reviews===undefined && decisions===undefined) return true;
  if (!Array.isArray(rows) || !Array.isArray(reviews) || !Array.isArray(decisions) ||
      !rows.every(row=>validFeedbackRow(row,state)) || !unique(rows.map(row=>row.id))) return false;
  const byId=new Map(rows.map(row=>[row.id,row]));
  const contents=new Set();
  for(const row of rows) {
    if(row.parse==="removed") continue;
    if(row.rebound && !decisions.some(d=>d.feedbackId===row.id && d.outcome==="reopened" && d.at===row.rebound.at)) return false;
    const key=JSON.stringify([row.source.transferId,row.source.revision,canonicalReply(row.original)]);
    if(contents.has(key)) return false;
    contents.add(key);
  }
  if(reviews.length!==contents.size || !unique(reviews.map(r=>r?.feedbackId)) || !unique(decisions.map(d=>d?.id))) return false;
  const history=new Map();
  for(const d of decisions) {
    const row=byId.get(d?.feedbackId);
    if (!row || !validToken(d.id) || !instant(d.at) || !goodNote(d.note)) return false;
    if (d.outcome==="applied" || d.outcome==="no-change") {
      if(!validUpdate(d,row,state) || row.parse!=="removed" && (history.get(row.id)??"pending")!=="pending") return false;
      history.set(row.id,d.outcome);continue;
    }
    if (d.outcome==="new") {
      if (!validFork(d,row,state) || row.parse!=="removed" && (history.get(row.id) ?? "pending")!=="pending") return false;
      history.set(row.id,"new");continue;
    }
    if (!fields(d,["id","feedbackId","option","outcome","note","at"]) || d.option!==null ||
      !["advice","declined","reopened"].includes(d.outcome)) return false;
    const previous=history.get(row.id) ?? "pending";
    if(d.outcome==="reopened" ? !mayReopen.includes(previous) : previous!=="pending") return false;
    history.set(row.id,d.outcome==="reopened"?"pending":d.outcome);
  }
  return reviews.every(r=>{
    const row=byId.get(r?.feedbackId);
    return row && row.parse!=="removed" && fields(r,["feedbackId","status","active","choices"]) &&
      r.status===(history.get(row.id) ?? "pending") && (row.parse!=="unverified" || r.status==="advice") &&
      validChoices(r,row,state);
  });
}

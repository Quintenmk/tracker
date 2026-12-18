import {coachSessions} from "./coach-context.js";
import {t} from "./i18n.js";

// Legacy records without a UUID use the exact same identity as a single-session transfer.
export const transferId=session=>session.transferId ?? `legacy:${session.id}:${session.startedAt}:${session.timeZone}:${session.day}`;
export const sourceRef=row=>row ? {transferId:transferId(row),revision:row.revision} : null;
export const sameRef=(a,b)=>a?.transferId===b?.transferId && a?.revision===b?.revision;
export const sourceSession=(state,ref)=>ref ? state.sessions.find(s=>transferId(s)===ref.transferId) : undefined;
export const requestsFor=(state,session)=>(state.coachRequests ?? []).filter(r=>r.source?.transferId===sourceRef(session)?.transferId).reverse();
export const requestById=(state,id)=>state.coachRequests?.find(item=>item.id===id);
export const referenceToken=()=>crypto.randomUUID().replaceAll("-","").slice(0,16);
export async function digest(text) {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}
export function itemAlias(index) {
  let n=index+1,s="";
  while(n>0) { n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26); }
  return s;
}
export function aliasesFor(session) {
  return (session?.snapshot.exercises ?? []).map((ex,i)=>({
    alias:itemAlias(i),itemId:ex.id,catalogId:ex.catalogId ?? ex.variableId ?? ex.id,catalogKey:ex.catalogKey ?? null
  }));
}
const permissionKeys=["notes","reasons","pain","bodyweight","biometrics"];
export function requestRecord(state,session,language,scope,opts,hash,id=referenceToken(),now=new Date()) {
  const plan=session?.snapshot.workout;
  const gym=opts.gym;
  return {id,status:"prepared",createdAt:now.toISOString(),language,source:sourceRef(session),
    included:coachSessions(state,session,scope).map(sourceRef),plan:plan?{id:plan.id,version:plan.version}:null,
    aliases:aliasesFor(session),scope,digest:hash,
    preferences:{...(opts.token?{protocol:"tracker-feedback-v2",bilingual:!!opts.bilingual}:{}),minutes:Number.isInteger(opts.minutes)?opts.minutes:null,goal:opts.goal?.trim()?opts.goal:"",
      alternatives:!!opts.alternatives,gym:gym?{id:gym.id,stations:[...gym.stations]}:null,catalogueScope:opts.catalogueScope},
    consent:{...Object.fromEntries(permissionKeys.map(key=>[key,!!opts[key]])),
      extras:[...(opts.extras ?? [])],customIds:[...(opts.customIds ?? [])]}};
}
export function requestStatus(state,request) {
  if (!request) return "unbound";
  if (!request.source) return "no-source";
  let revised=false;
  for (const ref of request.included) {
    const row=sourceSession(state,ref);
    if (!row || row.revision<ref.revision) return "missing";
    if (row.revision!==ref.revision) revised=true;
  }
  return revised?"revised":"current";
}
export function saveRequest(state,request) {
  if (!["current","no-source"].includes(requestStatus(state,request)) ||
      !validRequest(request,state) || requestById(state,request.id))
    throw new RangeError(t("Review this request again before preparing it.","请重新核对请求，再进行准备。"));
  (state.coachRequests??=[]).push(structuredClone(request));
}
export const object=value=>value!==null && typeof value==="object" && !Array.isArray(value);
export const fields=(row,keys)=>object(row) && Object.keys(row).length===keys.length && keys.every(key=>Object.hasOwn(row,key));
export const text=(value,n=255)=>typeof value==="string" && value.length>0 && value.length<=n;
export const ordinal=n=>Number.isSafeInteger(n) && n>0;
export const instant=value=>text(value,40) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
export const unique=items=>new Set(items).size===items.length;
const list=value=>Array.isArray(value) && unique(value) && value.every(id=>text(id,1024));
export const validRef=ref=>fields(ref,["transferId","revision"]) && text(ref.transferId,1024) && ordinal(ref.revision);
export const validToken=value=>typeof value==="string" && /^[a-f0-9]{16}$/.test(value);
export const validDigest=value=>typeof value==="string" && /^[a-f0-9]{64}$/.test(value);
export function validRequest(r,state) {
  if (!fields(r,["id","status","createdAt","language","source","included","plan","aliases","scope","digest","preferences","consent"]) ||
      !validToken(r.id) || r.status!=="prepared" || !instant(r.createdAt) || !["en","zh-CN"].includes(r.language) ||
      !["selected","recent","same","all"].includes(r.scope) || !validDigest(r.digest)) return false;
  const {source,included,plan,aliases,preferences:p,consent:c}=r;
  if (!Array.isArray(included) || !included.every(validRef) || !unique(included.map(row=>row.transferId)) ||
      (source===null ? included.length!==0 || plan!==null : !validRef(source) || !sameRef(source,included[0])) ||
      (r.scope==="selected" && included.length>1) || (r.scope==="recent" && included.length>3) ||
      !(plan===null || fields(plan,["id","version"]) && text(plan.id) && ordinal(plan.version)) ||
      !Array.isArray(aliases) || aliases.some((row,i)=>!fields(row,["alias","itemId","catalogId","catalogKey"]) ||
        row.alias!==itemAlias(i) || !text(row.itemId) || !text(row.catalogId) || !(row.catalogKey===null || text(row.catalogKey))) ||
      !unique(aliases.map(row=>row.itemId)) || !source && aliases.length) return false;
  const session=sourceSession(state,source);
  if(session) {
    const original=session.snapshot.workout;
    const match=aliasesFor(session);
    if ((original ? original.id!==plan?.id || original.version!==plan?.version : plan!==null) ||
        match.length!==aliases.length || match.some((row,i)=>Object.keys(row).some(key=>row[key]!==aliases[i][key]))) return false;
  }
  const opts=["minutes","goal","alternatives","gym","catalogueScope"];
  if (!(fields(p,opts) || fields(p,[...opts,"protocol","bilingual"]) && p.protocol==="tracker-feedback-v2" &&
      typeof p.bilingual==="boolean" && !!source) ||
      !(p.minutes===null || ordinal(p.minutes) && p.minutes<=1440) || typeof p.goal!=="string" || p.goal.length>500 ||
      typeof p.alternatives!=="boolean" || !["relevant","full"].includes(p.catalogueScope) ||
      !(p.gym===null || fields(p.gym,["id","stations"]) && text(p.gym.id) && list(p.gym.stations))) return false;
  return fields(c,[...permissionKeys,"extras","customIds"]) && permissionKeys.every(key=>typeof c[key]==="boolean") &&
    list(c.extras) && list(c.customIds);
}
export function validRequests(state) {
  const rows=state.coachRequests;
  return rows===undefined || Array.isArray(rows) && rows.every(row=>validRequest(row,state)) && unique(rows.map(row=>row.id));
}

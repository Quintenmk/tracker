import {fields,unique,ordinal,text} from "./coach-binding.js";

export function sameData(x,y) {
  if (x===y) return true;
  if (!x || !y || typeof x!=="object" || typeof y!=="object" || Array.isArray(x)!==Array.isArray(y)) return false;
  const keys=Object.keys(x);
  return keys.length===Object.keys(y).length && keys.every(key=>Object.hasOwn(y,key) && sameData(x[key],y[key]));
}
export const groups={sets:["sets"],repsMin:["repsMin","repsMax"],targetLoad:["targetLoad"],
  restS:["restS"],durationS:["durationS"],distanceM:["distanceM"],inclinePct:["inclinePct"]};
export const offered=(item,key)=>groups[key].every(name=>item?.[name]!=null);
export const groupValue=(item,key)=>Object.fromEntries(groups[key].filter(name=>item?.[name]!=null).map(name=>[name,item[name]]));
export const differs=(a,b,key)=>!sameData(groupValue(a,key),groupValue(b,key));
export function takeGroup(target,from,key) {
  for(const name of groups[key]) {
    if(from?.[name]==null) delete target[name];
    else target[name]=structuredClone(from[name]);
  }
}

export const targets=Object.keys(groups);
export const emptyEdit=()=>({structural:[],remove:[],order:false,clearStep:[],keep:[]});
export function validEdit(edit,rows) {
  const validRow=i=>Number.isSafeInteger(i) && i>=0 && i<rows.length;
  const list=(a,test)=>Array.isArray(a) && unique(a) && a.every(test);
  return fields(edit,["structural","remove","order","clearStep","keep"]) &&
    typeof edit.order==="boolean" && list(edit.structural,validRow) && list(edit.clearStep,validRow) &&
    list(edit.remove,id=>text(id,100) && id.startsWith("item-")) && edit.remove.length<=40 &&
    list(edit.keep,key=>typeof key==="string" && rows.some((r,i)=>targets.some(k=>key===i+"/"+k && !r.accept.includes(k))));
}
export function closeOrigins(state,plan,items) {
  for(const origin of state.coachOrigins??[]) {
    if(origin.workoutId!==plan.id || origin.until!==null) continue;
    const before=plan.items.find(item=>item.id===origin.itemId);
    const after=items.find(item=>item.id===origin.itemId);
    if(!before || !after || before.catalogId!==after.catalogId || differs(before,after,origin.field)) origin.until=plan.version;
  }
}
export function validOrigins(state) {
  const origins=state.coachOrigins;
  const events=new Map((state.coachDecisions??[]).map(d=>[d.id,d]));
  const expected=new Map();
  for(const d of events.values()) for(const mapping of d.mapping??[]) {
    if(!mapping.to || d.outcome==="no-change") continue;
    for(const field of mapping.accepted) expected.set([d.id,mapping.to,field].join("/"),d);
  }
  if(!origins) return origins===undefined && !expected.size;
  if(!Array.isArray(origins) || origins.length!==expected.size) return false;
  const versions=new Map();
  for(const origin of origins) {
    if(!fields(origin,["decisionId","workoutId","itemId","field","from","until"])) return false;
    const {decisionId,workoutId,itemId,field,from,until}=origin;
    const key=[decisionId,itemId,field].join("/");
    const decision=expected.get(key);
    const plan=state.workouts?.find(p=>p.id===workoutId);
    if(!decision || !plan || decision.destination.id!==workoutId || from!==decision.destination.version ||
        !targets.includes(field) || !ordinal(from) || from>plan.version ||
        !(until===null || ordinal(until) && until>=from && until<plan.version)) return false;
    const value=decision.after.find(item=>item.id===itemId);
    if(!offered(value,field)) return false;
    const current=plan.items.find(item=>item.id===itemId);
    if(until===null && (current?.catalogId!==value.catalogId || differs(value,current,field))) return false;
    const slot=[workoutId,itemId,field].join("/");
    if(versions.has(slot) && versions.get(slot)>=from) return false;
    versions.set(slot,until??plan.version);
    expected.delete(key);
  }
  return !expected.size;
}
export function addOrigins(state,decision) {
  if(decision.outcome==="no-change") return;
  for(const row of decision.mapping) for(const key of row.accepted) {
    (state.coachOrigins??=[]).push({decisionId:decision.id,workoutId:decision.destination.id,
      itemId:row.to,field:key,from:decision.destination.version,until:null});
  }
}

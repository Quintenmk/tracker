import {h} from "./dom.js";
import {t} from "./i18n.js";
import {localDate} from "./model.js";
import {effortValue,validTrainingDate,compareSessions,planIdentity} from "./chronology.js";
import {setEvidence} from "./set-entry.js";
import {effectiveExercise,variationPlan} from "./exercise-swaps.js";
import {exerciseName,effortName,setLine} from "./format.js";

const field=(label,control)=>h("label",{className:"field"},h("span",{},label),control);
const button=(label,onClick,props={})=>h("button",{type:"button",onClick,...props},label);

export function receiptRows(session) {
  return session.snapshot.exercises.flatMap((original,index)=>{
    const entry=session.actual.exercises.find(item=>item.exerciseId===original.id);
    const results=entry?.sets ?? [];
    const rows=original.sets.map(slot=>({slot,result:results.find(row=>row.plannedSetId===slot.id ||
      !row.plannedSetId && row.ordinal===slot.ordinal)}));
    const matched=new Set(rows.map(row=>row.result));
    for (const result of results) if (!matched.has(result)) rows.push({result});
    return rows.map(({slot,result})=>{
      const plan=slot ? effectiveExercise(session,original,slot.id) : variationPlan(original,result.actualCatalogId);
      const quality=setEvidence(plan,result);
      return {plan,original,index,entry,slot,result,ordinal:slot?.ordinal ?? result.ordinal,
        status:quality==="interrupted"?"partial":quality};
    });
  });
}
export function receiptCounts(rows) {
  const values={complete:0,partial:0,skipped:0,missing:0};
  for (const row of rows) values[row.status]++;
  return values;
}
const names=()=>({complete:t("complete","完成"),partial:t("partial","部分完成"),
  skipped:t("skipped","跳过"),missing:t("missing","未记录")});
export function receiptLine(session) {
  const labels=names();
  return Object.entries(receiptCounts(receiptRows(session))).map(([key,n])=>n+" "+labels[key]).join(" · ");
}
export function renderReceipt(session,open) {
  const rows=receiptRows(session),counts=receiptCounts(rows),labels=names();
  const bucket=key=>rows.filter(row=>row.status===key);
  const title=key=>counts[key]+" "+labels[key];
  const items=Object.keys(counts);
  const summary=h("section",{className:"receipt","data-receipt-summary":""});
  const list=h("div",{className:"receipt-list"});
  const controls=h("div",{className:"receipt-controls"});
  function show(key) {
    for(const node of controls.children) node.setAttribute("aria-expanded",String(node.dataset.bucket===key));
    list.replaceChildren(...(key ? bucket(key).map(row=>{
      const {original,entry,plan,index,slot,ordinal,result}=row;
      const title=(index+1)+". "+exerciseName(plan)+" · "+effortName(plan,ordinal);
      const detail=setLine(ordinal,result,original,entry ?? {},true);
      return button([h("strong",{},title),h("small",{},slot?detail:t("Extra · ","额外 · ")+detail)],
        event=>open(row,event.currentTarget),{"data-receipt-row":original.id+"-"+ordinal,className:"full"});
    }):[]));
  }
  for(const key of items) controls.append(button(title(key),event=>
    show(event.currentTarget.getAttribute("aria-expanded")==="true" ? null : key),
    {"data-bucket":key,disabled:!counts[key],"aria-expanded":"false"}));
  summary.append(controls,list);
  if (!counts.complete && !counts.partial && !counts.skipped && !session.actual.run.segments?.length && !session.actual.tests?.length)
    summary.append(h("small",{className:"muted"},session.status==="finished"?
      t("Closed without recorded sets","已结束，未记录任何组"):t("No sets recorded","尚未记录任何组")));
  return summary;
}

export function effortEditor(initial,onChange=()=>{}) {
  const label=t("How hard was the whole workout?","这次训练整体有多吃力？");
  const input=h("input",{type:"text",inputMode:"numeric",value:String(initial ?? ""),"data-effort":"",autocomplete:"off"});
  const error=h("small",{className:"invalid-measure",role:"alert",id:"effort-error"});
  input.setAttribute("aria-describedby","effort-error effort-scale");
  const choices=h("div",{className:"effort-choices",role:"group","aria-label":label});
  const choose=value=>{input.value=value;input.dispatchEvent(new Event("input",{bubbles:true}));};
  const draw=()=>{
    const parsed=effortValue(input.value);
    const issue=parsed===undefined ? t("Choose a whole number from 1 to 10 or clear the field.","请选择 1 到 10 的整数，或清除填写内容。") : "";
    error.textContent=issue;
    input.setCustomValidity(issue);input.setAttribute("aria-invalid",String(!!issue));
    for (const n of choices.children) n.setAttribute("aria-pressed",String(Number(n.dataset.effortValue)===parsed));
  };
  for (let i=1;i<=10;i++) choices.append(button(String(i),()=>choose(String(i)),{"data-effort-value":i}));
  input.addEventListener("input",()=>{draw();onChange(input.value,effortValue(input.value));});
  draw();
  return {input,read:()=>effortValue(input.value),view:h("fieldset",{className:"effort-picker"},
    h("legend",{},label),choices,h("p",{className:"muted",id:"effort-scale"},
      t("1 very easy · 5 moderate · 10 maximum","1 非常轻松 · 5 适中 · 10 最大强度")),
    h("div",{className:"effort-current"},field(t("Session effort (1–10)","本次训练强度感受（1–10）"),input),
      button(t("Clear","清除"),()=>choose(""),{"data-clear-effort":""})),error)};
}

export function trainingDateEditor(session,state,onChange=()=>{}) {
  const slot=state.calendarSlots?.find(row=>row.sessionTransferId===session.transferId);
  const date=session.status==="finished" ? session.trainingDate : session.inputs?.trainingDate ?? session.trainingDate;
  const input=h("input",{type:"date",value:date,required:true,min:"0001-01-01",max:localDate(),"data-training-date":""});
  const notice=h("small",{role:"alert",className:"invalid-measure"});
  const validate=()=>{
    input.max=localDate();
    // A file received from another time zone may legitimately be a day ahead.
    const valid=validTrainingDate(input.value,input.max) || date===session.trainingDate && input.value===date;
    if (valid && input.value>input.max) input.max=input.value;
    notice.textContent=valid?"":t("Choose today or a valid earlier date.","请选择今天或有效的过去日期。");
    input.setCustomValidity(notice.textContent);
  };
  let last=date;
  const changed=()=>{
    validate();
    if (last!==input.value) {last=input.value;onChange(last,input.validity.valid);}
  };
  input.addEventListener("input",changed);
  input.addEventListener("change",changed);
  validate();
  return {input,view:h("div",{className:"receipt-date"},field(t("Training date","训练日期"),input),notice,
    slot && h("small",{},t("Scheduled ","安排日期 ")+slot.date+(slot.originalDate && slot.originalDate!==slot.date ?
      t(" · originally "," · 原定 ")+slot.originalDate : "")),
    h("small",{className:"muted"},t("Use the day you trained. Start and finish times stay unchanged.",
      "填写实际训练日。开始和结束时间保持不变。")))};
}

export function correctionImpact(state,session,date) {
  const comparison={...session,trainingDate:date};
  const earlier=(state.sessions ?? []).filter(s=>s.id!==session.id && planIdentity(s)===planIdentity(comparison) &&
    compareSessions(s,comparison)<0).sort(compareSessions).at(-1);
  const citations=(state.sessions ?? []).filter(s=>[s,...(s.revisions ?? [])].some(r=>r.close?.previousSession?.sessionId===session.id));
  const slot=state.calendarSlots?.find(row=>row.sessionTransferId===session.transferId);
  return [session.trainingDate===date?date:session.trainingDate+" → "+date,
    slot && t("The calendar link stays on ","日历安排保留在 ")+slot.date,
    t("Previous by date","按日期比较的上次训练")+" · "+(earlier?"#"+earlier.number+" · "+earlier.trainingDate:t("None","无")),
    citations.length && t("Frozen comparisons stay unchanged in ","以下训练的历史比较保持不变 ")+citations.map(s=>"#"+s.number).join(", "),
    t("Progress and future comparisons use the corrected result. Existing targets and advice stay on record. Check any affected guidance again.",
      "进度和未来比较使用更正后的结果。原有目标和建议保留。请重新检查相关建议。"),
    !session.snapshot.workout && t("Progression and weekly decisions will be checked again.","将重新检查进阶和每周决定。")
  ].filter(Boolean).join(" · ");
}

export function matchingHistory(sessions,query) {
  const normalize=value=>value.normalize("NFKC").toLowerCase().replace(/[‐‑]/gu,"-").replace(/(?<!\d)-|-(?!\d)/gu," ");
  const words=normalize(query).trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return sessions;
  return sessions.filter(row=>{
    const text=normalize([row.trainingDate,"#"+row.number,row.snapshot.workout?.name,row.snapshot.program?.name,
      ...row.snapshot.exercises.flatMap(item=>[item.name,exerciseName(item)]),
      ...row.actual.exercises.flatMap(item=>item.sets.flatMap(set=>set.exercise ? [set.exercise,exerciseName({name:set.exercise})]:[]))
    ].filter(Boolean).join(" "));
    return words.every(word=>text.includes(word));
  });
}

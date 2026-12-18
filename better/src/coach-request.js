import {digest,requestRecord,saveRequest,referenceToken} from "./coach-binding.js";
import { h } from "./dom.js";
import { activeLanguage, t } from "./i18n.js";
import { term } from "./terms.js";
import { sharedMovement, additiveOptions, coachCatalogue, coachSessions, customNames } from "./coach-context.js";
import { formatCoachRequest } from "./coach-plan.js";
import { newestFirst } from "./chronology.js";
import { activeGymInventory } from "./gym-inventory.js";

export function requestControls(state, {session,isCurrent,select,commit,preparedLink,canSelect}) {
  const records = state.sessions.filter(s => s.status === "finished").sort(newestFirst);
  let selected = session ?? records[0], prepared = null, generation = 0, previewText = "", binding=null, busy=false;
  const gym = activeGymInventory(state);
  const manual = h("div");
  const message = h("p",{role:"status",className:"muted"});
  const facts = h("div",{className:"coach-facts"});
  const extras = h("div");
  const checkbox = (label,key,id) => h("label",{className:"checkbox-field"},
    h("input",{type:"checkbox","data-option":key,value:id,onChange:changed}),label);
  const option = (value,label) => h("option",{value},label);
  const sourceTime = row => {
    const instant = new Date(row.startedAt);
    try {
      return instant.toLocaleTimeString(activeLanguage(),{timeZone:row.timeZone,hourCycle:"h23",hour:"2-digit",
        minute:"2-digit",second:"2-digit",timeZoneName:"short"});
    } catch { return row.startedAt; }
  };
  const title = row => row.snapshot.workout?.name ?? term(row.day);
  const sourceName = row => [row.trainingDate, "#"+row.number, title(row), sourceTime(row)].join(" · ");
  const picker = h("select",{id:"llm-session",onChange() {
    if (!canSelect()) {picker.value=selected?.id ?? "";return;}
    selected = records.find(row => row.id === picker.value);
    context.value = "selected";
    select(selected);
    resetExtras();
  }},records.map(row=>option(row.id,sourceName(row))));
  if (selected) picker.value=selected.id;
  const context = h("select",{id:"llm-history",onChange:resetExtras},
    option("selected",t("Selected session only","仅选中的训练")),
    option("recent",t("Selected + two recent comparable workouts","选中训练及最近两次可比的同一计划训练")),
    option("same",t("Earlier sessions of this workout","同一计划的以往训练")),
    option("all",t("All earlier workouts","全部以往训练")));
  const duration=h("input",{type:"number",min:1,max:1440,step:1,inputMode:"numeric",onInput:changed});
  const goal=h("input",{type:"text",maxLength:500,onInput:changed});
  const choices=h("input",{type:"checkbox",onChange:changed});
  let token=null;
  const structured=h("input",{type:"checkbox","data-field-reasons":"",onChange:changed});
  const bilingual=h("input",{type:"checkbox","data-bilingual-reasons":"",onChange:changed});
  const both=h("label",{className:"checkbox-field"},bilingual,t("Ask for reasons in both English and Chinese","同时请求中英文理由"));
  const useGym=h("input",{type:"checkbox",onChange:changed});
  const catalogue=h("select",{onChange:changed},
    ...(records.length ? [option("relevant",t("Exercises in included workouts","所选训练中的动作"))] : []),
    option("full",t("Full built-in catalogue","全部内置动作")));
  const body=h("textarea",{readOnly:true,rows:9,onCopy:event=>{
    if (!binding || prepared?.text!==body.value) {
      event.preventDefault();
      message.textContent=t("Prepare the reviewed request before copying.","复制前请先准备核对过的请求。");
    }
  },"aria-label":t("Full request preview","完整请求预览")});
  const preview=h("details",{onToggle() {
    prepared=preview.open ? Object.freeze({text:previewText,generation}) : null;
  }},h("summary",{},t("Preview what will be shared","预览将分享的内容")),body);
  const prepare=h("button",{type:"button",className:"full primary","data-prepare-request":"",onClick:prepareRequest},
    t("Prepare request","准备请求"));
  const copy=h("button",{type:"button",onClick:()=>exportRequest(false)},t("Copy for LLM","复制给 LLM"));
  const share=h("button",{type:"button",onClick:()=>exportRequest(true)},t("Share with LLM","分享给 LLM"));

  function resetExtras() {
    const sessions = coachSessions(state,selected,context.value);
    extras.replaceChildren(...[
      checkbox(t("Workout, exercise and separately stored set notes","训练、动作及单独保存的组备注"),"notes"),
      checkbox(t("Set reasons and notes, including skips · also includes run and side reasons","每组原因和备注（含跳过原因），也包含跑步和单侧原因"),"reasons"),
      checkbox(t("Pain in included workouts","所选训练中的疼痛"),"pain"),
      checkbox(t("Bodyweight","体重"),"bodyweight"),
      checkbox(t("Biometrics outside rest","非休息期间的生理数据"),"biometrics"),
      ...[...customNames(sessions)].map(([key,name])=>checkbox(t("Custom name","自定义名称")+" · "+name,"customIds",key)),
      ...additiveOptions(state,selected).map(item=>checkbox(item.label,"extras",item.id))
    ]);
    changed();
  }
  function options() {
    const result={gym:useGym.checked ? gym : null,minutes:duration.valueAsNumber,goal:goal.value,
      token,bilingual:bilingual.checked,alternatives:choices.checked,catalogueScope:catalogue.value,extras:[],customIds:[]};
    for (const input of extras.querySelectorAll("input:checked")) {
      const key=input.dataset.option;
      if (Array.isArray(result[key])) result[key].push(input.value);
      else result[key]=true;
    }
    return result;
  }
  function requestText() {
    return formatCoachRequest(state,selected,activeLanguage(),context.value,options());
  }
  let scheduled;
  function changed(event) {
    clearTimeout(scheduled);
    // Invalidate all old sharing surfaces synchronously, including manual copy.
    copy.disabled=share.disabled=prepare.disabled=true;
    prepare.hidden=false;
    prepared=binding=null;
    manual.replaceChildren();
    if(event!=="render" && records.length>100 && ["all","same"].includes(context.value)) {
      generation++;
      body.value=previewText="";
      facts.replaceChildren();
      message.textContent=t("Updating preview…","正在更新预览…");
      scheduled=setTimeout(()=>{if(preview.isConnected) changed("render");},event?.type==="input"?180:40);
      return;
    }
    generation++;
    token=structured.checked && selected ? referenceToken():null;
    both.hidden=!token;
    if(!token) bilingual.checked=false;
    message.textContent="";
    const sessions=coachSessions(state,selected,context.value);
    const opts=options();
    const available=coachCatalogue(state,sessions,opts);
    const text=requestText();
    copy.disabled=share.disabled=true;
    prepare.disabled=busy || !available.length;
    prepare.hidden=false;
    previewText=available.length ? text : "";
    body.value=previewText;
    if (!available.length) message.textContent=t("No matching exercises. Choose the full catalogue, review custom names or turn off the gym filter.",
      "无匹配动作。请选择全部内置动作、核对自定义名称或关闭健身房筛选。");
    if (preview.open) prepared=Object.freeze({text:previewText,generation});
    const included = [...extras.querySelectorAll("input:checked")].map(input=>input.parentElement.textContent);
    const count = (n,one,many,zh) => t(n+" "+(n===1?one:many),n+" "+zh);
    const excluded = [...extras.querySelectorAll("input:not(:checked)")].filter(input=>!["extras","customIds"].includes(input.dataset.option))
      .map(input=>input.parentElement.textContent);
    const excerpts=sessions.flatMap(({actual})=>[
      ...(opts.notes?[actual.notes,...actual.exercises.flatMap(e=>[e.note,...e.sets.map(row=>row.note)])]:[]),
      ...(opts.reasons?[actual.run?.reason,actual.run?.replacement?.reason,...(actual.run?.segments ?? []).map(row=>row.reason),
        ...actual.exercises.flatMap(e=>e.sets.flatMap(row=>[row.reason,row.sides?.left?.reason,row.sides?.right?.reason]))]:[])
    ]).filter(value=>value && previewText.includes(value));
    facts.replaceChildren(
      h("p",{},count(sessions.length,"workout","workouts","次训练")+" · "+t("English","简体中文")+" · "+
        count(available.length,"exercise","exercises","项动作")+" · "+count(body.value.length,"character","characters","个字符")),
      ...(context.value==="recent" ? [h("p",{},sessions.length===1 ?
        t("No earlier comparable work found. Only this workout is included.","未找到可比较的早期记录。仅包含本次训练。") :
        t("Matching movements below. Other sets in those workouts are included too.","以下为匹配动作。也会包含这些训练中的其他组。"))] : []),
      h("ul",{},sessions.map(row=>h("li",{},h("strong",{},"#"+row.number+" · "+title(row)+" · v"+row.revision),
        h("div",{className:"muted"},row.trainingDate+" · "+sourceTime(row)+(context.value==="recent" && row!==selected ? " · "+term(sharedMovement(state,selected,row)):""))))),
      h("p",{className:"muted"},opts.extras.some(id=>id.startsWith("origin/"))?
        t("Only the selected advice excerpts below will be shared. Decision notes, lifting rest and full replies stay private.",
          "仅分享以下选中的建议摘录。决定备注、力量训练休息时间和完整回复不分享。"):
        t("Only listed workouts are included. Other records, previous revisions, lifting rest and saved advice stay private.",
        "仅包含列出的训练。其余记录、历史修订、力量训练休息时间和已保存的建议均不分享。")),
      ...(opts.notes || opts.reasons ? [h("details",{},h("summary",{},t("Included notes and reasons","包含的备注与原因")+" · "+excerpts.length),
        excerpts.map(value=>h("p",{},value)))] : []),
      h("p",{},included.length ? t("Additional details","附加信息")+" · "+included.join(" · ")
        : t("Notes, reasons, pain, bodyweight, biometrics, custom names and earlier decisions are excluded.",
          "不包含备注、原因、疼痛、体重、生理数据、自定义名称和以往决定。")),
      h("small",{},included.length ? [t("Excluded","不包含"),...excluded,t("Unchecked names and reports","未选择的名称和报告")].join(" · ") : "")
    );
  }
  function fallback(text) {
    const area=h("textarea",{readOnly:true,rows:6,value:text,"aria-label":t("LLM request text","LLM 请求文本")});
    manual.replaceChildren(area);
    area.focus();
    area.select();
  }
  async function prepareRequest() {
    if (busy || !duration.reportValidity() || prepare.disabled) return;
    if (!preview.open || !prepared || prepared.text!==requestText()) {
      changed();
      preview.open=true;
      body.focus();
      message.textContent=t("Check the full text, then prepare the request.","核对完整内容后再准备请求。");
      return;
    }
    const reviewed=prepared;
    busy=prepare.disabled=true;
    try {
      if (!await isCurrent()) throw new Error("changed");
      const hash=await digest(reviewed.text);
      if (reviewed!==prepared || generation!==reviewed.generation || !preview.isConnected || body.value!==reviewed.text ||
          reviewed.text!==requestText()) throw new Error("changed");
      const record=requestRecord(state,selected,activeLanguage(),context.value,options(),hash,token ?? undefined);
      const committed=await commit(next=>{
        if (!preview.isConnected || reviewed.generation!==generation || reviewed.text!==requestText())
          throw new RangeError(t("Review this request again.","请重新核对请求。"));
        saveRequest(next,record);
      });
      if (!committed || !preview.isConnected || reviewed!==prepared || generation!==reviewed.generation) throw new Error("changed");
      binding=record;
      prepare.hidden=true;
      copy.disabled=share.disabled=false;
      preparedLink(record);
      message.textContent=t("Prepared on this device. Choose Copy or Share.","已在本机准备好。请选择复制或分享。")+" · "+record.id;
      copy.focus();
    } catch {
      message.textContent=t("The review changed or could not be verified. Reopen this workout and preview again.",
        "内容已更改或无法验证。请重新打开训练并再次预览。");
    } finally {busy=false;prepare.disabled=!previewText;}
  }
  async function exportRequest(shareText) {
    if (!duration.reportValidity() || copy.disabled || !binding) return;
    if (!preview.open || !prepared || prepared.text!==requestText() || body.value!==prepared.text) {
      preview.open=true;
      body.focus();
      message.textContent=t("Check the full text, then choose Copy or Share.","请先核对完整内容，再选择复制或分享。");
      return;
    }
    const reviewed=prepared;
    let current=false;
    try { current=await isCurrent(); } catch { /* Leave the reviewed text on screen. */ }
    if (!current || !preview.isConnected || reviewed!==prepared || reviewed.generation!==generation || reviewed.text!==requestText()) {
      prepared=binding=null;
      copy.disabled=share.disabled=true;prepare.hidden=false;
      manual.replaceChildren();
      message.textContent=t("The review changed or could not be verified. Reopen this workout and preview again.",
        "内容已更改或无法验证。请重新打开训练并再次预览。");
      return;
    }
    const {text}=reviewed;
    try {
      if (shareText && navigator.share) await navigator.share({text});
      else if (!shareText && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        if (prepared===reviewed) message.textContent=t("Workout context and reply format copied.","训练记录和回复格式已复制。");
      } else fallback(text);
    } catch (error) {
      if (prepared===reviewed) fallback(text);
    }
  }
  resetExtras();
  return h("section",{className:"card","data-request":""},h("h2",{},t("Export workout context","导出训练记录")),
    records.length>0 && h("label",{className:"field"},t("Workout session","训练场次"),picker),
    records.length>0 && h("label",{className:"field"},t("Include history","包含历史记录"),context),
    h("label",{className:"field"},t("Exercise catalogue","动作目录"),catalogue),
    facts,preview,
    h("details",{"data-planning":""},h("summary",{},t("Planning preferences","计划偏好")),
      h("label",{className:"field"},t("Goal (optional)","目标（选填）"),goal),
      h("label",{className:"field"},t("Time available (minutes)","可用时间（分钟）"),duration),
      gym && h("label",{className:"checkbox-field"},useGym,t("Use equipment at ","使用以下健身房的器械：")+gym.name),
      h("label",{className:"checkbox-field"},choices,t("Request a regular and a shorter option","请求常规及较短两个方案")),
      selected && h("label",{className:"checkbox-field"},structured,t("Ask for reasons for individual changes","请求逐项说明更改理由")),both),
    records.length>0 && h("details",{"data-sensitive":""},h("summary",{},t("Optional personal details","可选个人信息")),
      h("p",{className:"muted"},t("These choices apply to all listed sessions. Free text can mention other dates or personal information.",
        "这些选项适用于列出的全部训练。自由文本可能提及其他日期或个人信息。")),extras),
    h("p",{className:"hint"},t("Preparing saves a private reference, choices and constraints here. Copy into your chat app, then paste its reply here.",
      "准备请求会在本机保存私人索引、选择和条件。复制到聊天应用，再将回复粘贴到这里。")),prepare,
    message,h("div",{className:"buttons"},copy,share),manual);
}

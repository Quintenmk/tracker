import {parseFeedback} from "./coach-protocol.js";
import {setChoice} from "./coach-review.js";
import {targetText,targetKeys,planSummary} from "./coach-review-ui.js";
import {receivedLanguage,originalReply} from "./advice-ui.js";
import {canRebind,rebindReply,makeFeedback,keepFeedback,duplicateReply,readOptions} from "./coach-feedback.js";
import {requestsFor,requestById,requestStatus,sourceRef} from "./coach-binding.js";
import { h } from "./dom.js";
import { t } from "./i18n.js";
import { requestControls } from "./coach-request.js";
import { newestFirst } from "./chronology.js";
import { compareCoachTargets, existingCoachPlan } from "./coach-plan.js";
import { activeGymInventory } from "./gym-inventory.js";
import { stationForExercise } from "./gym-layout.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";
import { createWorkout } from "./workouts.js";

const button = (label, onClick, attrs = {}) => h("button", {type: "button", onClick, ...attrs}, label);

export function renderCoachHandoff(state, {save, back, session, isCurrent,commit,latest,formCommitted,openAdvice}) {
  const records = state.sessions.filter(s => s.status === "finished").sort(newestFirst);
  let selected = session ?? records[0];
  const entries = new Map(exerciseCatalog(state).map(e => [e.id, e]));
  const feedback = h("p", {role:"status"});
  const output = h("section", {"aria-live":"polite"});
  const gym=activeGymInventory(state);
  const savePanel=h("div",{"data-save-advice":""});
  const responseLanguage=receivedLanguage();
  let locked=false;
  function lock(value) {
    locked=value;
    reply.readOnly=value;
    link.disabled=value;
    previewBtn.disabled=value;
    clearHint.hidden=!value;
  }
  const previewBtn=button(t("Preview workout","预览训练计划"),()=>{if(!locked)preview();});
  const clearHint=h("p",{className:"muted",hidden:true},t("Clear the pasted reply to discard these choices and change the text or source.",
    "清除粘贴的回复即可放弃这些选择并更改文字或来源。"));
  const reply = h("textarea", {id:"llm-reply", rows:5, maxLength:200000, spellcheck:false, onInput:() => {
    output.replaceChildren();savePanel.replaceChildren();
    feedback.textContent = "";
  }});
  const sourceNotice=h("p",{className:"hint","data-source-status":""});
  const link=h("select",{id:"reply-link",onChange:()=>{
    output.replaceChildren();savePanel.replaceChildren();
    feedback.textContent="";
    showLink();
  }});
  function requestLabel(r) {
    return [new Date(r.createdAt).toLocaleString(),selected?.snapshot.workout?.name,
      r.source && "#"+selected.number+" · r"+r.source.revision,r.plan && "v"+r.plan.version,
      r.preferences.minutes && r.preferences.minutes+t(" min"," 分钟"),r.language,r.id].filter(Boolean).join(" · ");
  }
  function showLink() {
    const row=requestById(latest(),link.value);
    const status=requestStatus(latest(),row);
    const context=selected?"#"+selected.number+" · "+selected.trainingDate+" · r"+selected.revision:"";
    sourceNotice.textContent=row ? [
      t("Prepared","已准备")+" · "+row.createdAt.slice(0,10)+" · "+row.id,
      row.source?"#"+selected.number+" · r"+row.source.revision+" · "+row.language:t("No source workout","无来源训练"),
      row.plan?"v"+row.plan.version:null,row.preferences.minutes && row.preferences.minutes+t(" min"," 分钟"),
      status==="revised"?t("A cited workout was corrected. Check both revisions before using any changes.",
        "引用的训练已更正。使用更改前请核对两个修订版本。"):status==="missing"?t("Source unavailable. Keep as text only.","来源不可用。仅保留文字。"):null
    ].filter(Boolean).join(" · ") : link.value==="manual" ? t("Manual link","手动关联")+" · "+context :
      selected?t("Choose the prepared request or confirm the source revision before previewing.","预览之前，请选择已准备的请求或确认来源修订版。"):t("No workout selected. New plan only.","未选择训练。只能创建新计划。");
  }
  function refreshLinks(choose="") {
    const requests=requestsFor(latest(),selected);
    link.replaceChildren(h("option",{value:""},selected?t("Choose a request or revision","选择请求或修订版"):t("New plan only","仅新计划")),
      ...requests.map(r=>h("option",{value:r.id},requestLabel(r))),
      ...(selected?[h("option",{value:"manual"},t("Use this workout","使用此训练")+" · #"+selected.number+" · "+selected.trainingDate+" · r"+selected.revision)]:[]));
    link.value=choose;
    showLink();
  }
  refreshLinks();
  const controls = requestControls(state,{session:selected,isCurrent,commit,
    preparedLink:r=>{if(!reply.value)refreshLinks(r.id);},
    canSelect:()=>{
      if (!reply.value) return true;
      feedback.textContent=t("Clear the pasted reply before switching workouts.","请先清除粘贴的回复，再切换训练。");
      reply.focus();return false;
    },
    select(value) {
      selected=value;refreshLinks();
      output.replaceChildren();
      feedback.textContent="";
    }
  });
  function preview() {
    output.replaceChildren();savePanel.replaceChildren();
    feedback.textContent="";
    if (selected && !link.value) {
      feedback.textContent=t("Confirm the source workout and revision.","请确认来源训练和修订版。");
      link.focus();return;
    }
    const cache=new Map();
    const draft={active:0,cache};
    const request=requestById(latest(),link.value);
    const original=reply.value,reviewedLink=link.value;
    if(selected && original.trim() && original.length<=200000) {
      const ref=request?.source ?? sourceRef(selected);
      const duplicate=duplicateReply(latest(),ref,original);
      if(duplicate) {
        if(duplicate.parse==="unverified") {
          savePanel.append(h("p",{},t("Check another prepared request for this revision, then preview again.","请选择同一修订版的其他已准备请求，再次预览。")));
          if(canRebind(latest(),duplicate,request?.id)) {
            const expected=structuredClone(duplicate);
            savePanel.append(h("p",{},requestLabel(requestById(latest(),duplicate.requestId))+" → "+requestLabel(request)),
              button(t("Confirm request and reopen review","确认请求并重新核对"),()=>save(next=>{
                if(!savePanel.isConnected || reply.value!==original || link.value!==reviewedLink)
                  throw new RangeError(t("Preview again.","请重新预览。"));
                rebindReply(next,expected,request.id);
              },{reconfirm:true,after:()=>{formCommitted();openAdvice(expected.id);}})));
          }
        }
        savePanel.append(h("p",{},t("Already saved for this workout revision.","该训练修订版已保存此回复。")),
          button(t("Open saved review","打开已保存的核对"),()=>{formCommitted();openAdvice(duplicate.id);},{className:"primary full"}));
        return;
      }
      const parsed=readOptions(original,latest(),request?.id);
      let busy=false;
      const keep=async status=>{
        if (busy) return;
        busy=true;
        const stillCurrent=()=>savePanel.isConnected && reply.value===original && link.value===reviewedLink;
        try {
          const row=await makeFeedback(latest(),{original,session:selected,requestId:request?.id,
            language:responseLanguage.querySelector("select").value});
          if(!stillCurrent()) return;
          let id;
          await save(next=>{
            if(!stillCurrent()) throw new RangeError(t("Preview the current reply first.","请先预览当前回复。"));
            id=keepFeedback(next,row,status).id;
            if(id===row.id && status==="pending" && row.parse==="verified" && locked) {
              for(const [index,rows] of cache) setChoice(next,id,index,choice=>{
                rows.forEach((value,i)=>{
                  choice.rows[i].retain=[...value.retain];
                  choice.rows[i].include=value.included;
                });
              });
              setChoice(next,id,draft.active);
            }
          },{reconfirm:true,after:()=>openAdvice(id)});
        } catch(error) {feedback.textContent=error.message;}
        finally {busy=false;}
      };
      savePanel.append(originalReply({original,...parsed}),responseLanguage,
        h("p",{className:"muted"},t("Save privately on this device. Your plan and dates stay the same.",
          "仅在本机保存。计划和日期保持不变。")),
        h("div",{className:"buttons"},button(t("Save advice","保存建议"),()=>keep("advice")),
          parsed.parse==="verified" && button(t("Save feedback and review","保存并核对建议"),()=>keep("pending"),{className:"primary"})));
    }
    if(request && requestStatus(latest(),request)!=="current" && request.source) {
      feedback.textContent=t("The linked evidence changed. Keep this reply or review against the corrected workout.",
        "关联记录已更改。请保留此回复，或对照更正后的训练核对。");return;
    }
    let plans;
    try { plans=parseFeedback(reply.value,latest(),request?.id); }
    catch (error) { feedback.textContent = error.message; return; }
    draft.original=original;draft.link=reviewedLink;
    if(plans[0].map) {
      feedback.textContent=t("Save the reply to compare individual reasons with the recorded sets.","保存回复以对照记录的组次逐项核对理由。");
      return;
    }
    const chooser=h("select",{onChange:()=>{
      lock(true);
      draft.active=Number(chooser.value);
      reviewPlan(plans[draft.active],choiceField,draft);
    }},
      plans.map((option,i)=>h("option",{value:i},option.name)));
    const choiceField=plans.length===2 ? h("label",{className:"field"},t("Workout option","训练方案选项"),chooser) : null;
    reviewPlan(plans[0],choiceField,draft);
  }
  function reviewPlan(plan,choiceField,draft) {
    feedback.textContent = "";
    const comparison = compareCoachTargets(selected, plan.items, entries);
    const {cache,active}=draft;
    if(!cache.has(active)) cache.set(active,comparison.rows.map(row=>({...row, included:true,retain:new Set(),chosen:{...row.proposed}})));
    const rows=cache.get(active);
    const sameName=state.workouts?.some(p=>!p.archived && p.name===plan.name);
    const finalPlan=h("div");
    const acknowledge=h("input",{type:"checkbox",onChange:()=>sync(),"data-same-name":""});
    const duplicate = t("A workout with this name and these targets is already saved.", "已保存同名且目标相同的训练计划。");
    const reviewedPlan = () => ({name:plan.name, items:rows.filter(row => row.included).map(row => ({...row.chosen}))});
    const sync = () => {
      const current = reviewedPlan();
      const exists = existingCoachPlan(state,current);
      finalPlan.replaceChildren(planSummary(state,current));
      confirm.disabled = !current.items.length || Boolean(exists) || sameName && !acknowledge.checked;
      feedback.textContent = exists ? duplicate : !current.items.length ? t("Include at least one exercise.","请至少选择一项动作。") : "";
    };
    const confirm = button(t("Save as new workout plan", "保存为新训练计划"), async () => {
      const current = reviewedPlan();
      confirm.disabled = true;
      try { await save(next => {
        if (!confirm.isConnected || reply.value!==draft.original || link.value!==draft.link ||
            sameName && !acknowledge.checked) throw new RangeError(t("Check this comparison again.","请重新核对比较内容。"));
        if (existingCoachPlan(next,current)) throw new RangeError(duplicate);
        createWorkout(next,current);
      }, {reconfirm:true,after:back}); }
      finally { sync(); }
    }, {className:"primary full", "data-coach-save":""});
    const heading = h("h3", {tabIndex:-1}, plan.name);
    const list = h("ol", {}, rows.map(row => {
      const name = term(entries.get(row.proposed.catalogId).name);
      const summary = h("p");
      const refreshSummary = () => { summary.textContent = targetKeys.filter(key => row.chosen[key] != null)
        .map(key => targetText(row.chosen,key)).join(" · "); };
      refreshSummary();
      const choices = h("div", {}, row.changes?.map(({keys,reusable}) => {
        const key = keys[0];
        let prior = targetText(row.baseline,key);
        if (key === "restS" && row.original.restS?.max !== row.original.restS?.min)
          prior = t("Rest ","休息 ") + row.original.restS.min + "–" + row.original.restS.max + " " + t("s","秒");
        const label = prior + " → " + targetText(row.proposed,key);
        if (!reusable) return h("p", {}, label);
        return h("label", {className:"checkbox-field"}, h("input", {type:"checkbox",checked:!row.retain.has(key),"data-coach-change":key,onChange(event) {
          lock(true);
          if(event.target.checked) row.retain.delete(key);
          else row.retain.add(key);
          const source = event.target.checked ? row.proposed : row.baseline;
          for (const k of keys) {
            if (source[k] === undefined) delete row.chosen[k];
            else row.chosen[k] = source[k];
          }
          refreshSummary();
          sync();
        }}),label);
      }) ?? []);
      choices.hidden=summary.hidden=!row.included;
      return h("li", {},
        h("label",{className:"checkbox-field"}, h("input",{type:"checkbox",checked:row.included,"data-coach-include":row.proposed.catalogId,
          onChange(event) {
            lock(true);
            row.included = event.target.checked;
            choices.hidden = summary.hidden = !row.included;
            sync();
          }}),h("strong",{},name)),summary,
        gym && !gym.stations.includes(stationForExercise(entries.get(row.proposed.catalogId)).id)
          && h("p",{},t("Station outside current gym","当前健身房清单中没有此训练站")+" · "+gym.name),
        selected && !row.original && h("small",{},t("No matching exercise in the original plan.","原训练计划中无匹配动作。")),choices);
    }));
    output.replaceChildren(...(choiceField ? [choiceField] : []), heading, selected ? h("p",{},t("Compared with original targets","对比原定目标") + " · #" +
      selected.number + " · " + selected.trainingDate) : "",
      h("p",{},rows.some(row => row.changes?.some(c => c.reusable))
        ? t("Choose exercises to include. Uncheck a target change to keep its original value.","选择要保留的动作。取消勾选目标变更即可沿用原值。")
        : t("Choose exercises to include in the new plan.","选择要加入新计划的动作。")),list,
      selected?.snapshot.run?.segments?.length ? h("p",{},t("The original run has its own interval log in the export. Review any proposed running targets separately.",
        "原计划的跑步分段记录已包含在导出内容中。请单独核对新提案中的跑步目标。")) : "",
      comparison.omitted.length ? h("details",{},h("summary",{},t("Original exercises left out","未纳入的原计划动作")),
        h("ul",{},comparison.omitted.map(ex => h("li",{},term(ex.name))))) : "",
      h("p",{},(selected?"#"+selected.number+" · r"+selected.revision+" → ":"")+t("New plan","新计划")),finalPlan,
      ...(sameName?[h("label",{className:"checkbox-field"},acknowledge,t("Create a different plan with the same name","另建同名但内容不同的计划"))]:[]),
      confirm);
    sync();
    heading.focus();
  }
  return h("section", {className:"coach-handoff"}, button(t("Back", "返回"), back),
    h("h1", {}, t("Plan with an LLM", "用 LLM 制定训练计划")),
    controls,
    h("section", {className:"card","data-incoming":""}, h("h2", {}, t("Import next workout", "导入下次训练")),
      h("label",{className:"field"},t("Reply source","回复来源"),link),sourceNotice,
      h("div", {className:"field"}, h("label", {htmlFor:reply.id}, t("Paste the LLM reply", "粘贴 LLM 回复")), reply),
      previewBtn,clearHint,
      button(t("Clear pasted reply","清除粘贴的回复"),()=>{
        lock(false);reply.value="";feedback.textContent="";output.replaceChildren();savePanel.replaceChildren();refreshLinks();formCommitted();
      }), feedback, savePanel, output));
}

import { h } from "./dom.js";
import { t } from "./i18n.js";
import { term } from "./terms.js";
import { loadOffer,addressFor,entryFor,saveEntry,discardEntry,prepareSet,commitSet,undoSet,canUndoSet,resultCaption,
  changeEntryField,setEvidence,stageEquipment,stagePin } from "./set-entry.js";
import { effectiveExercise, canUndoSwap, undoSwap } from "./exercise-swaps.js";
import { pendingSets, PendingSetError } from "./pending-sets.js";
import { exerciseName, targetText, blockFields, isMeasuredBlock, testVenueChoices } from "./format.js";
import { liveExerciseId, liveKeys, liveNumber, repDetails } from "./live-effort.js";
import { fieldLabels } from "./live-station.js";
import { isChestPress, pinMarkings } from "./chest-press.js";
import { stationForExercise } from "./gym-layout.js";
import { equipmentProfile } from "./equipment-profiles.js";
import { renderEquipmentControl } from "./equipment-control.js";
import { equipmentSceneSetup, isDualCableSetup, switchPinUnit } from "./equipment-selection.js";
import { previewExerciseButton,repTargetButton,weightTargetButton,stationDialog } from "./station-editors.js";
import { settingGuide,stationPreviousSets,stationReferenceControls } from "./station-references.js";
import { adjustTimer, clockText, primeTimerAudio, skipTimer, watchTimer } from "./timer.js";

const btn=(label,onClick,props={})=>h("button",{type:"button",onClick,...props},label);
const field=(label,control)=>h("label",{className:"field"},h("span",{},label),control);
const setName=n=>t("Set "+n,"第 "+n+" 组");
const actual=(session,id)=>session.actual.exercises.find(item=>item.exerciseId===id);
const at=(entry,slot)=>entry.sets.find(row=>row.plannedSetId===slot.id);
function select(value,choices,change,props={}) {
  const node=h("select",{onChange:e=>change(e.target.value),...props},
    choices.map(([id,label])=>h("option",{value:id},label)));
  node.value=String(value ?? "");
  return node;
}
const requireChange=ok=>{if (!ok) throw new PendingSetError();};

export function visitSet(session,exerciseId,setId,layout="list") {
  const plan=session.snapshot.exercises.find(item=>item.id===exerciseId);
  if (!plan) throw new PendingSetError();
  const entry=actual(session,exerciseId);
  const pending=pendingSets(session).find(row=>row.exerciseId===exerciseId);
  const remembered=session.ui?.positions?.[exerciseId];
  const next=plan.sets.find(slot=>!at(entry,slot));
  const destination=setId ?? pending?.setId ?? remembered ?? next?.id ?? plan.sets.at(-1)?.id;
  const setIndex=plan.sets.findIndex(row=>row.id===destination);
  if (setIndex<0) throw new PendingSetError();
  const previous=session.snapshot.exercises.find(row=>row.id===session.cursor?.exerciseId);
  const slot=previous?.sets[session.cursor.setIndex];
  if (slot) ((session.ui ??= {}).positions ??= {})[previous.id]=slot.id;
  session.cursor={view:"exercise",exerciseId,setIndex,layout};
}

function indexPanel(session,actions,current) {
  const items=session.snapshot.exercises, pending=pendingSets(session);
  const index=items.indexOf(current);
  const jump=(row,setId)=>actions.update(draft=>visitSet(draft,row.id,setId));
  const numbered=(item,i)=> {
    const entry=actual(session,item.id);
    const open=item.sets.filter(slot=>!at(entry,slot)).length;
    const saved=item.sets.length-open;
    const awaiting=pending.find(row=>row.exerciseId===item.id);
    const destination=awaiting?.setId ?? session.ui?.positions?.[item.id] ?? item.sets.find(slot=>!at(entry,slot))?.id ?? item.sets.at(-1)?.id;
    const label=exerciseName(effectiveExercise(session,item,destination));
    const caption=awaiting ? t("Pending","待处理") : !open ? t("Recorded","已记录") :
      session.ui?.endedExercises?.includes(item.id) ? t("Deferred","已暂缓") : saved+" / "+item.sets.length;
    return btn([h("span",{},String(i+1)),h("span",{className:"jump-name"},label),
      h("span",{className:"jump-status"},caption),h("i",{"aria-hidden":"true"},awaiting?"•":!open?"✓":"")],
    ()=>jump(item),{"data-jump":item.id,"aria-current":item===current?"step":null,
      "aria-label":[i+1,label,caption,awaiting && setName(awaiting.ordinal)].filter(Boolean).join(" · ")});
  };
  const nav=h("nav",{className:"entry-jump","aria-label":t("Exercises","动作")},items.map(numbered));
  queueMicrotask(()=>{
    const inner=nav.children[index];
    if (inner?.isConnected && nav.scrollWidth>nav.clientWidth) nav.scrollLeft=inner.offsetLeft-(nav.clientWidth-inner.offsetWidth)/2;
  });
  return h("div",{className:"entry-heading"},
    h("header",{},h("strong",{},session.snapshot.workout?.name ?? term(session.day)),
      btn(t("Overview","概览"),actions.phoneOverview,{"data-overview":""})),nav,
    pending.filter(row=>row.exerciseId!==current.id && !row.orphan).map(row=>{
      const item=items[row.index];
      return btn([t("Pending","待处理"),(row.index+1)+". "+exerciseName(effectiveExercise(session,item,row.setId)),setName(row.ordinal)].join(" · "),
        ()=>jump(item,row.setId),{className:"entry-pending"});
    }));
}

function restControl(session,actions) {
  const timer=session.timer;
  if (timer?.kind!=="rest" || timer.skippedAt!=null) return null;
  const label=h("span",{"aria-live":"off","data-station-timer":""});
  const update=change=>actions.update(draft=>{
    if (timer.key===draft.timer?.key && timer.startedAt===draft.timer?.startedAt) draft.timer=change(draft.timer);
  });
  const control=h("details",{className:"entry-rest"},h("summary",{},label),
    h("div",{className:"entry-tools"},btn("−15 "+term("s"),()=>update(v=>adjustTimer(v,-15))),
      btn("+15 "+term("s"),()=>update(v=>adjustTimer(v,15))),
      btn(t("Skip rest","跳过休息"),()=>update(v=>skipTimer(v)))));
  let prior;
  watchTimer(timer,seconds=>{
    if (seconds===prior) return;
    prior=seconds;
    label.textContent=seconds ? t("Rest ","休息 ")+clockText(seconds) : t("Rest complete","休息结束");
  });
  return control;
}

let lastActivation=null;
let logging=false;
function guardAction(node,identity,activate) {
  let captured;
  node.addEventListener("pointerdown",()=>{captured=identity();});
  node.addEventListener("pointercancel",()=>{captured=null;});
  node.addEventListener("keydown",event=>{
    if (!["Enter"," "].includes(event.key)) return;
    if (event.repeat) {event.preventDefault();return;}
    captured=identity();
  });
  node.addEventListener("click",event=>{
    if (!node.isConnected || node.disabled || logging) return;
    const current=identity(), now=Date.now();
    const previous=captured;
    captured=undefined;
    if (!current || previous!==undefined && previous?.key!==current.key) return;
    const item=current.address.transferId+"/"+current.address.exerciseId;
    if (lastActivation?.item===item && performance.now()-lastActivation.at<380 &&
        !["correct","correct-partial"].includes(current.mode) && !["enter","partial"].includes(current.mode)) return;
    lastActivation={item,at:performance.now(),x:event.clientX,y:event.clientY};
    primeTimerAudio();
    logging=true;
    Promise.resolve(activate(current,now)).finally(()=>{logging=false;});
  });
}

// All surfaces share this editor and command. The gym adapters only stage
// physical selections and switch the view for the same addressed slot.
export function renderSetEntry(session,actions,original,slot,{route="list",pickPin}={}) {
  const plan=effectiveExercise(session,original,slot.id);
  const id=liveExerciseId(plan);
  let settings=actions.entrySettings ?? {};
  const address=addressFor(session,original.id,slot.id);
  const entry=actual(session,original.id),rows=entry.sets;
  const result=at(entry,slot);
  const prior=rows.find(row=>row.ordinal===slot.ordinal-1);
  const pending=session.ui?.setEntries?.[slot.id];
  const compatible=prior?.exercise===plan.name && prior.load?.basis===plan.target?.basis;
  const unit=plan.target?.value!=null ? plan.target.unit : (compatible && prior.load?.unit || actions.preferredLoadUnit);
  const raw=entryFor(session,address,unit);
  const correcting=!!pending?.before;
  if (session.cursor?.manualChange===slot.id) raw.changed=true;
  const compact=route==="chest";
  const root=h("section",{className:"set-workspace","data-set-entry":route,"data-current-slot":slot.id});
  root.addEventListener("click",event=>{
    const prior=lastActivation;
    if (event.detail>1 && prior && performance.now()-prior.at<380 &&
        prior.item===address.transferId+"/"+original.id && Math.hypot(event.clientX-prior.x,event.clientY-prior.y)<24) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },true);
  const slots=original.sets;
  const position=session.snapshot.exercises.indexOf(original);
  const next=session.snapshot.exercises.find((item,i)=>i>position && !session.ui?.endedExercises?.includes(item.id) &&
    item.sets.some(set=>!at(actual(session,item.id),set))) ?? session.snapshot.exercises.find(item=>item!==original &&
      !session.ui?.endedExercises?.includes(item.id) && item.sets.some(set=>!at(actual(session,item.id),set)));
  const visit=(item,setId,layout=route)=>actions.update(draft=>visitSet(draft,item.id,setId,layout));
  const edit=row=>actions.update(draft=>{
    const ref=addressFor(draft,original.id,row.plannedSetId);
    const record=actual(draft,original.id).sets.find(item=>item.plannedSetId===row.plannedSetId);
    requireChange(record && JSON.stringify(record)===JSON.stringify(row));
    if (!draft.ui?.setEntries?.[ref.setId]) requireChange(saveEntry(draft,ref,entryFor(draft,ref,unit,true)));
    visitSet(draft,original.id,ref.setId,"list");
  });
  const reviewed=btn(t("Review workout","核对训练记录"),actions.finish,{"data-review":"",className:"full"});
  const history=stationPreviousSets(id,actions.previousExercise);
  const historyButton=actions.previousExercise && btn(t("Last time","上次记录"),event=>stationDialog(event.currentTarget,t("Last time","上次记录"),history),
    {"data-live-action":"previous-sets","data-action":"previous-sets"});
  const list=()=>visit(original,slot.id,"list");
  const refs=stationReferenceControls(id,actions);
  const preview=previewExerciseButton(id,{"data-live-action":"preview"});
  preview.setAttribute("aria-label",t("Exercise preview","动作预览"));
  preview.textContent=t("Preview","预览");
  if (refs[0]) refs[0].textContent=actions.swapRemaining ? t("Swap","替换") : t("Similar","相似");
  const setup=btn(isChestPress(plan) && !plan.plannedName ? t("Move pin","调整插销") : t("Setup","器械设置"),
    ()=>visit(original,slot.id,"station"),{"data-open-machine":""});
  if (!compact) {
    root.append(indexPanel(session,actions,original),
      h("div",{className:"entry-title"},h("h1",{},exerciseName(plan)),h("small",{},
        t("Exercise "+(position+1)+" of "+session.snapshot.exercises.length,"动作 "+(position+1)+" / "+session.snapshot.exercises.length),
        " · ",setName(slot.ordinal)+" / "+slots.length)),
      h("div",{className:"entry-progress","aria-hidden":"true"},slots.map(item=>h("i",{"data-done":at(entry,item)?"yes":"no"}))),
      h("p",{className:"entry-target"},t("Target","目标")+" · "+targetText({...plan,setCount:1},undefined,{singleSet:true})),
      h("div",{className:"entry-tools"},
        route==="station" ? btn(t("List","列表"),list) : setup,preview,refs[0],
        btn(t("Gym","健身房"),()=>actions.update(draft=>{draft.cursor=null;}))));
    if (canUndoSwap(session)) root.append(btn(t("Undo swap","撤销替换"),()=>actions.update(draft=>requireChange(undoSwap(draft)))));
  }
  const why=actions.explain?.(original,slot);
  if(why) root.append(why);
  const receipt=h("div",{className:"entry-receipt",tabIndex:-1,"data-receipt":""});
  const recent=session.ui?.recentResult;
  const acknowledged=rows.find(row=>row.plannedSetId===recent?.setId);
  const latest=acknowledged ?? result ?? prior ?? rows.at(-1);
  const rest=restControl(session,actions);
  if (latest) {
    const proof=addressFor(session,original.id,latest.plannedSetId);
    const action=!acknowledged ? t("Recorded set "+latest.ordinal,"已记录第 "+latest.ordinal+" 组") :
      recent.corrected ? t("Corrected set "+latest.ordinal,"已更正第 "+latest.ordinal+" 组") :
      t("Set "+latest.ordinal+" saved","已保存第 "+latest.ordinal+" 组");
    const line=[action,latest.exercise && latest.exercise!==plan.name && term(latest.exercise),resultCaption(latest),
      latest.status==="skipped" && latest.reason].filter(Boolean).join(" · ");
    receipt.append(h("strong",{},line),btn(t("Correct","更正"),()=>edit(latest),{"data-correct":latest.ordinal}));
    if (proof && canUndoSet(session,proof)) receipt.append(btn(t("Undo","撤销"),()=>actions.update(draft=>{requireChange(undoSet(draft,proof));draft.cursor.layout=route;}),{"data-undo":""}));
  }
  if(latest?.status==="skipped") receipt.append(h("small",{},t(
    "Correct records a performed set. To edit just the skip reason, use History after finishing.",
    "更正会记录实际完成的组。如仅修改跳过原因，请在结束后使用历史记录。")));
  if (rest) receipt.append(rest);
  if (receipt.childElementCount) root.append(receipt);
  const bySlot=slots.filter(item=>at(entry,item));
  function records() {
    return h("details",{className:"entry-records"},h("summary",{},t(bySlot.length+" of "+slots.length+" recorded","已记录 "+bySlot.length+" / "+slots.length+" 组")),
      slots.map(item=>{
        const row=at(entry,item);
        return h("div",{className:"entry-record"},h("span",{},setName(item.ordinal)+" · "+(row ? resultCaption(row) :
          session.ui?.setEntries?.[item.id] ? t("Pending","待处理") : t("Not recorded","未记录"))),
          row ? btn(t("Correct","更正"),()=>edit(row),{"data-edit-row":row.ordinal}) :
            btn(t("Open","打开"),()=>visit(original,item.id)));
      }));
  }
  if (result && !correcting || !correcting && session.ui?.endedExercises?.includes(original.id)) {
    const missing=slots.find(item=>!at(entry,item));
    if (!missing && ["jumps","hold"].includes(plan.kind)) {
      const hold=plan.kind==="hold";
      const key=hold?"formConfirmation":"landingConfirmation";
      const label=hold?t("All holds clean except flagged?","除标记的组外，悬垂姿势均标准？"):
        t("All landings soft and stable except flagged?","除标记的次数外，落地均轻柔稳定？");
      root.append(field(label,truth(entry[key],value=>actions.update(draft=>{
        const current=actual(draft,original.id);
        requireChange(JSON.stringify(current.sets)===JSON.stringify(rows));
        current[key]=value;
        delete draft.ui.lastLog;
      }))));
    }
    if (missing) root.append(btn(t("Continue exercise","继续动作"),()=>actions.update(draft=>{
      if (draft.ui?.endedExercises) draft.ui.endedExercises=draft.ui.endedExercises.filter(id=>id!==original.id);
      visitSet(draft,original.id,missing.id,route);
    })));
    const nextSlot=next && (pendingSets(session).find(row=>row.exerciseId===next.id)?.setId ?? session.ui?.positions?.[next.id] ??
      next.sets.find(slot=>!at(actual(session,next.id),slot))?.id);
    if (next) root.append(btn(t("Next · ","下一个 · ")+(session.snapshot.exercises.filter(row=>exerciseName(row)===exerciseName(next)).length>1 ?
      (session.snapshot.exercises.indexOf(next)+1)+". ":"")+exerciseName(effectiveExercise(session,next,nextSlot)),()=>visit(next,null,"list"),{className:"primary full","data-next-exercise":""}));
    root.append(reviewed,records());
    return {root};
  }
  let changed=!!pending, composing=false;
  const manual=h("div",{className:"entry-form"});
  const inputs=new Map();
  const baseRepeat=raw.changed?null:prepareSet(session,address,"repeat",settings);
  const expanded=!!pending || !baseRepeat;
  const planned=raw.changed?null:prepareSet(session,address,"planned",settings,plan.reps?.aim);
  const log=btn("",null,{className:"entry-log primary full","data-log-set":""});
  const partial=btn("",null,{"data-log-partial":"",className:"full"});
  const skip=btn(t("Skip set","跳过本组"),null,{"data-skip":""});
  const exact=planned && btn(t("Done as planned","按计划完成")+" · "+planned.caption,null,{"data-as-planned":""});
  const warning=h("p",{className:"entry-warning"});
  const clear=btn(correcting?t("Cancel correction","取消更正"):t("Clear draft","清除草稿"),()=>{
    if (!changed) {manual.hidden=true;paint();return;}
    const confirm=btn(t("Discard these edits","放弃本次修改"),()=>{
      dialog.close();
      actions.update(draft=>requireChange(discardEntry(draft,address)),{reconfirm:true});
    },{className:"danger"});
    const dialog=stationDialog(clear,t("Discard changes to ","放弃更改")+setName(slot.ordinal)+"?",
      h("div",{},h("p",{},exerciseName(plan)),confirm));
  },{"data-clear-entry":""});
  const change=btn(t("Change values","更改数值"),()=>{
    manual.hidden=false;
    change.hidden=true;
    paint();
    inputs.values().next().value?.focus();
  },{"data-change":""});
  function prepare(mode) {
    if (composing) return null;
    const local=changed ? {...session,ui:{...session.ui,setEntries:{...session.ui?.setEntries,[slot.id]:raw}}} : session;
    return prepareSet(local,address,mode,settings,mode==="planned"?plan.reps?.aim:null);
  }
  const mainChoice=()=>correcting ? prepare("correct") : changed ? prepare("enter") : manual.hidden ? baseRepeat : null;
  const partialChoice=()=>changed && !mainChoice() && prepare(correcting ? "correct-partial" : "partial");
  function paint() {
    const cmd=mainChoice(),known=partialChoice();
    const label=correcting?t("Correct set "+slot.ordinal,"更正第 "+slot.ordinal+" 组"):t("Log set "+slot.ordinal,"记录第 "+slot.ordinal+" 组");
    log.textContent=label+(cmd ? " · "+cmd.caption : "");
    log.disabled=!cmd || composing;
    log.dataset.mode=cmd?.mode ?? "";
    skip.disabled=!prepare("skip");
    partial.hidden=!known || known.evidence!=="partial" && !raw.stoppedEarly;
    if (!partial.hidden) partial.textContent=t("Save partial","保存部分结果")+" · "+known.caption;
    if (exact) exact.hidden=changed;
    clear.hidden=!changed && (expanded || manual.hidden);
    if (!correcting && !clear.hidden) clear.textContent=changed ? t("Clear draft","清除草稿") : t("Cancel","取消");
    change.hidden=!manual.hidden;
    warning.hidden=!changed || !!cmd || !partial.hidden;
    warning.textContent=warning.hidden ? "" : t("Check the measurements. Only recorded values can be saved.","请检查数值。只能保存已记录的数据。");
  }
  const commit=(cmd,now)=>{
    root.inert=true;
    return actions.update((draft,current)=>{
      requireChange(commitSet(draft,cmd,current,now));
      draft.cursor.layout=route;
      if (correcting) {
        const open=slots.find(item=>!at(actual(draft,original.id),item));
        if (open) visitSet(draft,original.id,open.id,route);
      }
    },{after:()=>queueMicrotask(()=>{
      const latest=document.querySelector('[data-set-entry] [data-receipt]');
      if (!latest) return;
      latest.focus({preventScroll:true});
      const phone=latest.closest("#phone-content");
      if (phone) phone.scrollTop=0;
      const primary=document.querySelector("[data-log-set]") ?? latest;
      primary.scrollIntoView({block:"nearest",inline:"nearest"});
    })}).finally(()=>{root.inert=false;});
  };
  guardAction(log,mainChoice,commit);
  guardAction(partial,partialChoice,commit);
  guardAction(skip,()=>prepare("skip"),commit);
  if (exact) guardAction(exact,()=>prepare("planned"),commit);
  function stage(offer) {
    changed=true;
    refreshSetting();
    manual.hidden=false;
    const copy=structuredClone(raw);
    paint();
    actions.update(draft=>{
      if(offer) requireChange(loadOffer(draft,address,entryFor(draft,address,unit))?.key===offer.key);
      requireChange(saveEntry(draft,address,copy));
    },{refresh:false});
  }
  const syncInputs=()=>{
    for (const [key,input] of inputs) input.value=raw.fields[key] ?? "";
    for (const unit of manual.querySelectorAll("[data-unit]")) unit.value=raw.sideUnits?.[unit.dataset.unit] ?? raw.unit;
  };
  function chooseWeight(weight,unit,row,addOn) {
    if (row!=null) requireChange(stagePin(session,original,raw,row,addOn,unit));
    else {
      changeEntryField(plan,raw,"unit",unit);
      changeEntryField(plan,raw,"load",weight);
    }
    syncInputs();
    stage();
  }
  const station=stationForExercise(plan);
  // Chest pins are bound to the fitted stack and shared with Move pin.
  // The generic machine picker must not select a different profile for a row.
  const chest=isChestPress(plan) && !plan.plannedName;
  let priorSetup,emptyBeforeSetup;
  const undoSetting=btn(t("Undo setup change","撤销器械设置更改"),()=>{
    if (!priorSetup) return;
    if(emptyBeforeSetup) {
      priorSetup=null;
      actions.update(draft=>requireChange(discardEntry(draft,address)));
      return;
    }
    const restore=priorSetup;
    priorSetup=null;
    for(const key of Object.keys(raw)) delete raw[key];
    Object.assign(raw,restore);
    syncInputs();stage();
  },{"data-undo-setup":"",hidden:true});
  const equipment=!compact && !chest && renderEquipmentControl({stationId:station.id,exerciseId:id,selection:raw.equipmentSelection,unit:raw.unit,
    onChange:selection=>{
      const before=structuredClone(raw);
      if (!stageEquipment(plan,raw,selection)) return;
      emptyBeforeSetup=!changed;
      priorSetup=before;
      syncInputs();
      stage();
    }});
  const grid=h("div",{className:"entry-grid"});
  const fields=isMeasuredBlock(plan) ? blockFields(plan,raw).map(({key,label})=>[key,t(...label)]) :
    liveKeys(plan).map(key=>[key,t(...fieldLabels[key])]);
  const details=h("details",{className:"entry-details"},h("summary",{},t("More options","更多选项")));
  const basisCaption=h("small",{className:"basis","data-entry-basis":""});
  const readout=h("small",{className:"equipment-reading","data-entry-setting":""});
  const settingHelp=h("div",{});
  const reuse=h("div",{});
  let basisChoice;
  let previousSelection;
  const manualEquipment=btn(t("Different machine · exact entry","其他器械 · 手动输入"),()=>{
    emptyBeforeSetup=!changed;
    priorSetup=structuredClone(raw);
    if (raw.equipmentSelection) stageEquipment(plan,raw,null);
    delete raw.loadBasis;
    delete raw.chestPin;
    for (const key of ["load","assistanceKg"]) delete raw.fields[key];
    raw.changed=true;
    syncInputs();stage();
    (inputs.get("load") ?? inputs.get("assistanceKg"))?.focus();
  },{"data-exact-entry":""});
  function refreshSetting() {
    const selection=raw.equipmentSelection;
    undoSetting.hidden=!priorSetup;
    if (equipment) {
      equipment.syncSelection(selection);
      const identity=JSON.stringify(selection ?? null);
      if (identity!==previousSelection && route==="station")
        actions.previewEquipment?.(selection?equipmentSceneSetup(station.id,id,selection):null);
      previousSelection=identity;
    }
    const dual=isDualCableSetup(id,selection);
    const pin=pinMarkings(raw.chestPin);
    const marked=selection?.value;
    const value=a=>a==null?t("Not recorded","未记录"):a+" "+term(selection.unit);
    const basis=raw.loadBasis ?? plan.target?.basis;
    const offer=inputs.has("load") && loadOffer(session,address,raw);
    reuse.replaceChildren();
    if(offer) {
      const {load}=offer;
      const button=btn(t("Use previous load only","仅使用上一组重量")+" · "+load.value+" "+term(load.unit)+" "+term(load.basis),()=>{
        if(!button.isConnected || loadOffer(session,address,raw)?.key!==offer.key) return;
        changeEntryField(plan,raw,"load",String(load.value));
        syncInputs();stage(offer);
        inputs.get("reps")?.focus();
      },{"data-use-load":""});
      reuse.append(button);
    }
    const guide=settingGuide(plan,dual,basis);
    if(settingHelp.textContent!==(guide?.textContent ?? "")) settingHelp.replaceChildren(...(guide?[guide]:[]));
    basisCaption.textContent=term(basis);
    if(basisChoice) {
      basisChoice.value=basis;
      basisChoice.disabled=id==="leg-press" && !!selection;
    }
    readout.textContent=pin ? pin.lb+" "+term("lb")+" / "+pin.kg+" "+term("kg") :
      dual ? t("Stack 1","配重塔 1")+" · "+value(marked)+" / "+t("Stack 2","配重塔 2")+" · "+value(selection.secondStack?.value) :
      plan.kind==="assisted" && marked!=null ? t("Marked assistance","辅助刻度")+" · "+value(marked) :
      chest && raw.fields.load?.trim() ? t("Exact value, setup unconfirmed","手动数值，器械设置未确认") : "";
    readout.hidden=!readout.textContent;
    manualEquipment.hidden=compact || !((chest && (rows.length || pin)) || selection && (inputs.has("load") || inputs.has("assistanceKg")));
    if (inputs.has("load")) inputs.get("load").disabled=dual;
  }
  const units=side=>select(raw.sideUnits?.[side] ?? raw.unit,["kg","lb"].map(unit=>[unit,term(unit)]),value=>{
    priorSetup=undefined;
    if (!side && raw.chestPin) {
      const pin=raw.chestPin;
      requireChange(stagePin(session,original,raw,pin.row,pin.addOn,value));
      pickPin?.(raw.fields.load,raw.unit,raw.chestPin);
    } else if (!side && raw.equipmentSelection) {
      const profile=equipmentProfile(station.id,id,raw.equipmentSelection.profileId);
      const selection=switchPinUnit(profile,raw.equipmentSelection,value);
      if (selection) stageEquipment(plan,raw,selection);
      else {
        stageEquipment(plan,raw,null);
        changeEntryField(plan,raw,"unit",value);
      }
    } else changeEntryField(plan,raw,side || "unit",value);
    syncInputs();stage();
  },{"data-unit":side ?? "","aria-label":t("Unit","单位")});
  for (const [key,label] of fields) {
    const load=key.toLowerCase().endsWith("load");
    const isReps=key.toLowerCase().endsWith("reps");
    const side=key.startsWith("left")?"left":key.startsWith("right")?"right":null;
    const time=["elapsedS","holdS","loweringS"].includes(key);
    const input=h("input",{type:"text",inputMode:isReps?"numeric":time?"text":"decimal",autocomplete:"off",value:raw.fields[key] ?? "",
      ...(time && {placeholder:t("s or m:ss","秒或分:秒")}),
      "data-entry-field":key,"data-live-field":key,...(key==="reps" && compact && {"data-station-reps":""}),
      onCompositionstart(){composing=true;paint();},onCompositionend(){composing=false;paint();},
      onInput(event){
        priorSetup=undefined;
        changeEntryField(plan,raw,key,event.target.value);
        if (key==="load" && compact) pickPin?.(raw.fields.load,raw.unit);
        stage();
      }});
    inputs.set(key,input);
    const wrapper=h("div",{className:"entry-measure"},field(label,input),load && units(side));
    if (side && raw.omittedSides?.[side]!=null) input.disabled=true;
    grid.append(wrapper);
  }
  if (plan.target?.basis && liveKeys(plan).includes("load")) {
    const basis=plan.target.basis;
    const choices=[...new Set([basis,raw.loadBasis,...(id==="leg-press"?["added plates"]:[]),...(["barbell total","total with bar","added plates","total","plate load"].includes(basis) ?
      ["barbell total","added plates"] : [])].filter(Boolean))];
    if (choices.length>1) {
      basisChoice=select(raw.loadBasis ?? basis,choices.map(v=>[v,term(v)]),value=>{
        if(id==="leg-press" && raw.equipmentSelection) return;
        changeEntryField(plan,raw,"loadBasis",value);stage();
      });
      details.append(field(t("Weight refers to","重量指"),basisChoice));
    }
    grid.append(basisCaption);
  }
  grid.append(readout);
  const extra=h("div",{className:"entry-extra"});
  function more() {
    extra.replaceChildren();
    if (["negatives","jumps"].includes(plan.kind)) {
      const n=liveNumber(raw.fields.reps,true) ?? 0;
      const count=Math.max(n,raw.negatives?.length ?? 0,...(raw.landingFlags ?? []).map(f=>f.jump));
      for(let index=0;index<Math.min(1000,count);index++) {
        const update=(key,value)=>{if(repDetails(plan,raw,{index,key,value}))stage();};
        const rep=raw.negatives?.[index];
        const flag=raw.landingFlags?.find(f=>f.jump===index+1)?.kind;
        const row=h("fieldset",{},h("legend",{},t("Rep "+(index+1),"第 "+(index+1)+" 次")),
          plan.kind==="jumps" ? field(t("Landing","落地"),select(flag,[["",t("No flag","未标记")],["hard",t("Hard landing","落地过重")],["unstable",t("Unstable landing","落地不稳")]],v=>update("landing",v))) :
            [field(t("Lowering (s)","下放时间（秒）"),h("input",{inputMode:"decimal",value:rep?.lowering ?? "",onInput:e=>update("lowering",e.target.value)})),
            field(t("Clean form","动作标准"),truth(rep?.clean,v=>update("clean",v)))]);
        extra.append(row);
      }
    }
  }
  if (["jumps","negatives"].includes(plan.kind)) {
    const show=btn(plan.kind==="jumps"?t("Landing details","落地详情"):t("Lowering details","下放详情"),more);
    details.append(show,extra);
  }
  function truth(value,fn) {
    return select(value==null?"":value?"yes":"no",[["",t("Not recorded","未记录")],["yes",t("Yes","是")],["no",t("No","否")]],v=>fn(v===""?null:v==="yes"));
  }
  if (plan.kind==="sided") {
    const omitted=[];
    for (const side of ["left","right"]) {
      const key=side+"Load",reps=side+"Reps";
      const label=side==="left" ? t("Skip left side","跳过左侧") : t("Skip right side","跳过右侧");
      const reason=h("input",{value:raw.omittedSides?.[side] ?? "",onInput:e=>{
        raw.omittedSides[side]=e.target.value;stage();
      }});
      const skipReason=field(label+" · "+t("Reason (optional)","原因（选填）"),reason);
      const toggle=h("input",{type:"checkbox",checked:raw.omittedSides?.[side]!=null,"data-omit-side":side,onChange:e=>{
        if (toggle.checked && (raw.fields[key]?.trim() || raw.fields[reps]?.trim())) {
          toggle.checked=false;
          inputs.get(raw.fields[reps]?.trim()?reps:key)?.focus();
          warning.hidden=false;
          warning.textContent=t("Clear this side’s values before skipping it.","请先清空这一侧的数值再跳过。");
          return;
        }
        if (toggle.checked) (raw.omittedSides ??= {})[side]=reason.value;
        else {
          delete raw.omittedSides[side];
          if (!Object.keys(raw.omittedSides).length) delete raw.omittedSides;
        }
        for (const k of [key,reps]) if (inputs.has(k)) inputs.get(k).disabled=toggle.checked;
        skipReason.hidden=!toggle.checked;
        stage();
      }});
      skipReason.hidden=!toggle.checked;
      omitted.push(toggle);
      details.append(h("label",{className:"checkbox-field"},toggle,label),skipReason);
    }
    const same=btn(t("Use left values for both sides","将左侧数值用于两侧"),()=>{
      if (omitted.some(control=>control.checked)) return;
      const reps=raw.fields.leftReps,load=raw.fields.leftLoad;
      if (liveNumber(reps,true)==null || plan.target && liveNumber(load)==null) return;
      const confirm=btn(t("Confirm both sides","确认两侧"),()=>{
        changeEntryField(plan,raw,"rightReps",reps);
        if (load) changeEntryField(plan,raw,"rightLoad",load);
        changeEntryField(plan,raw,"right",raw.sideUnits?.left ?? raw.unit);
        syncInputs();stage();dialog.close();
      });
      const dialog=stationDialog(same,t("Use these for both sides?","两侧均使用以下数值？"),
        h("div",{},h("p",{},[load && load+" "+term(raw.sideUnits?.left ?? raw.unit),reps+" "+term("reps")].filter(Boolean).join(" × ")),confirm));
    });
    details.append(same);
  }
  if (plan.kind==="hold") grid.append(field(t("Form broke","动作变形"),truth(raw.formBreak,value=>{raw.formBreak=value;stage();})));
  if (plan.kind==="fitness-test") {
    const venues=testVenueChoices(plan,raw.venue);
    if (venues) grid.append(field(t("Test venue","测试场地"),select(raw.venue,venues,value=>{changeEntryField(plan,raw,"venue",value);stage();})));
    grid.append(field(t("Valid attempt?","这次测试有效吗？"),truth(raw.valid,value=>{raw.valid=value;stage();})));
  }
  const checkbox=(label,key)=>h("label",{className:"checkbox-field"},h("input",{type:"checkbox",checked:raw[key]===true,onChange:e=>{
    raw[key]=e.target.checked;stage();
  }}),label);
  details.append(field(t("Reason or note","原因或备注"),h("input",{value:raw.fields.reason ?? "",onInput:e=>{
    changeEntryField(plan,raw,"reason",e.target.value);stage();
  }})),checkbox(t("Stopped early","提前结束"),"stoppedEarly"));
  if (!correcting && plan.restS?.min>0) details.append(checkbox(t("Already rested","已完成休息"),"alreadyRested"));
  manual.append(grid);
  if (!compact && settingHelp) manual.append(settingHelp);
  if (!compact) manual.append(manualEquipment,undoSetting);
  manual.addEventListener("input",()=>{priorSetup=null;undoSetting.hidden=true;},true);
  details.addEventListener("input",()=>{priorSetup=null;undoSetting.hidden=true;},true);
  refreshSetting();
  manual.append(reuse);
  manual.hidden=!expanded;
  const card=h("div",{className:"entry-card"},correcting && h("strong",{},t("Correcting ","更正")+setName(slot.ordinal)),manual,
    log,warning,partial,exact,h("div",{className:"entry-tools"},change,!correcting && skip,clear));
  root.append(card);
  if (equipment) {equipment.open=route==="station";root.append(equipment);}
  const extras=h("div",{className:"entry-tools"});
  if (compact) extras.append(btn(t("List","列表"),list),btn(t("Overview","概览"),actions.phoneOverview));
  else {
    if (historyButton) extras.append(historyButton);
    if (refs[1]) extras.append(refs[1]);
  }
  if (plan.reps && !pending && !result) extras.append(repTargetButton(plan,slot,actions));
  if (plan.target?.unit && ["kg","lb"].includes(plan.target.unit) && !pending && !result)
    extras.append(weightTargetButton(plan,slot,actions,unit));
  if (!compact && actions.copyExercise) extras.append(btn(t("Copy exercise for Claude","复制这项训练给 Claude"),()=>actions.copyExercise(original.id)));
  if (actions.wrapUp) extras.append(btn(t("Finish exercise here","在此结束动作"),actions.wrapUp));
  details.append(extras);
  root.append(details,records());
  root.append(reviewed);
  paint();
  return {root,chooseWeight,log,hasEntry:()=>changed,
    setProfile(latest,currentSettings) {
      session=latest;
      settings=currentSettings;
      paint();
    }};
}

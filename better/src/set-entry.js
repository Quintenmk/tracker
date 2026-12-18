import { conflictingObservation } from "./result-quality.js";
import { chestStackProfile, isChestPress, validChestPin, pinValue, pinMarkings } from "./chest-press.js";
import { effectiveExercise } from "./exercise-swaps.js";
import { isDualCableSetup } from "./equipment-selection.js";
import { completeMeasuredResult, isMeasuredBlock } from "./format.js";
import { liveKeys, liveNumber, liveResultDiffers, measuredResult, setEquipment, updateField, validMeasurements, validRecordedEquipment } from "./live-effort.js";
import { pendingSets } from "./pending-sets.js";
import { clearSetRest, startSetRest } from "./timer.js";
import { t } from "./i18n.js";
import { term } from "./terms.js";

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=value=>value && typeof value==="object" && !Array.isArray(value);
const present=value=>value!=null && Number.isFinite(value);
export const ordinaryLift=plan=>!!plan && !isMeasuredBlock(plan) && plan.kind!=="hold";

export function setEvidence(plan,row) {
  if (!row?.status || ["missing","not-recorded"].includes(row.status)) return "missing";
  if (row.status==="skipped") return "skipped";
  if (row.stoppedEarly) return "interrupted";
  let complete;
  if (isMeasuredBlock(plan)) complete=completeMeasuredResult(plan,row);
  else if (plan.kind==="hold") complete=present(row.holdS);
  else if (plan.kind==="sided") complete=["left","right"].every(side=>{
    const value=row.sides?.[side];
    return value?.status!=="skipped" && present(value?.reps) && (!plan.target || present(value?.load?.value));
  });
  else if (plan.kind==="assisted") complete=present(row.reps) && (present(row.assistanceKg) || row.exercise!==plan.name);
  else if (plan.kind==="jumps") complete=present(row.reps) && present(row.heightCm);
  else if (row.equipmentStackCount===2 || isDualCableSetup(plan.catalogId ?? plan.variableId ?? plan.id,row.equipmentSelection))
    complete=present(row.reps) && present(row.equipmentSelection?.value) && present(row.equipmentSelection?.secondStack?.value);
  else complete=present(row.reps) && (!plan.target || present(row.load?.value));
  return complete ? "complete" : "partial";
}

export function addressFor(session,exerciseId,setId) {
  const plan=session?.snapshot.exercises.find(item=>item.id===exerciseId);
  const slot=plan?.sets.find(item=>item.id===setId);
  if (!slot || session.status!=="draft") return null;
  return {sessionId:session.id,transferId:session.transferId,exerciseId,setId,ordinal:slot.ordinal};
}

function resolve(session,address) {
  if (!address || !equal(address,addressFor(session,address.exerciseId,address.setId))) return null;
  const original=session.snapshot.exercises.find(item=>item.id===address.exerciseId);
  const slot=original.sets.find(item=>item.id===address.setId);
  const plan=effectiveExercise(session,original,slot.id);
  const entry=session.actual.exercises.find(item=>item.exerciseId===original.id);
  if (!entry) return null;
  const existing=entry.sets.find(row=>row.plannedSetId===slot.id || row.ordinal===slot.ordinal);
  const raw=session.ui?.setEntries?.[slot.id];
  return {original,slot,plan,entry,existing,raw,address};
}

export function entryFor(session,address,unit="kg",correct=false) {
  const resolved=resolve(session,address);
  if (!resolved) return null;
  const {existing,raw,plan}=resolved;
  if (raw) return structuredClone(raw);
  const value={...address,phase:"ready",unit:unit==="lb" ? "lb" : "kg",fields:{}};
  if (!correct) return value;
  if (!existing) return null;
  value.before=JSON.stringify(existing);
  if (existing.status==="skipped") return value;
  for (const key of liveKeys(plan)) {
    const side=key.startsWith("left") ? "left" : key.startsWith("right") ? "right" : null;
    const source=side ? existing.sides?.[side] : existing;
    const load=source?.load;
    const field=key.toLowerCase().endsWith("load") ? load?.value : side ? source?.reps : source?.[key];
    if (field!=null) value.fields[key]=String(field);
    if (load) {
      if (side) (value.sideUnits ??= {})[side]=load.unit;
      else {value.unit=load.unit;value.loadBasis=load.basis;}
    }
  }
  if (existing.reason) value.fields.reason=existing.reason;
  for (const side of ["left","right"]) if (existing.sides?.[side]?.status==="skipped")
    (value.omittedSides ??= {})[side]=existing.sides[side].reason ?? "";
  for (const key of ["chestPin","equipmentSelection","valid","venue","landingFlags"]) {
    if (existing[key]!=null) value[key]=structuredClone(existing[key]);
  }
  if (existing.negatives) value.negatives=existing.negatives.map(rep=>({lowering:String(rep.loweringS ?? ""),clean:rep.formClean ?? null}));
  if (existing.formBreakFlag!=null) value.formBreak=existing.formBreakFlag;
  if (existing.stoppedEarly) value.stoppedEarly=true;
  return value;
}

export function changeEntryField(plan,raw,key,value) {
  if (!updateField(plan,raw,key,value)) return false;
  if (["load","unit","loadBasis"].includes(key)) delete raw.chestPin;
  if (key==="unit") raw.unitChosen=true;
  return true;
}

export function stageEquipment(plan,raw,selection) {
  if (!setEquipment(plan,raw,selection)) return false;
  delete raw.chestPin;
  return true;
}

export function stagePin(session,plan,raw,row,addOn=false,unit=raw.unit) {
  if (!isChestPress(plan) || plan.plannedName || !["kg","lb"].includes(unit)) return false;
  const profile=chestStackProfile(session,plan);
  const value=pinValue(profile,row,addOn,unit);
  const pin={profileId:profile.id,row,addOn};
  if (!validChestPin(pin,profile,{unit,value})) return false;
  delete raw.equipmentSelection;
  delete raw.loadBasis;
  raw.chestPin=pin;
  raw.unit=unit;
  raw.fields.load=String(value);
  return true;
}

function validEditor(session,resolved,raw) {
  if (!object(raw) || !resolved || raw.phase!=="ready" ||
    Object.keys(raw).some(key=>!["sessionId","transferId","exerciseId","setId","ordinal","phase","unit","fields","before","loadBasis",
      "equipmentSelection","chestPin","venue","valid","negatives","landingFlags","formBreak","sideUnits","unitChosen","stoppedEarly",
      "alreadyRested","changed","omittedSides"].includes(key))) return false;
  const {address,existing,plan}=resolved;
  if (Object.entries(address).some(([key,value])=>raw[key]!==value) ||
    raw.before!==JSON.stringify(existing) || !validMeasurements(plan,raw) ||
    ["alreadyRested","unitChosen","stoppedEarly","changed"].some(k=>raw[k]!==undefined && typeof raw[k]!=="boolean")) return false;
  if (raw.omittedSides!==undefined && (!object(raw.omittedSides) || plan.kind!=="sided" ||
      !Object.entries(raw.omittedSides).every(([side,reason])=>["left","right"].includes(side) && typeof reason==="string" &&
        !raw.fields[side+"Load"]?.trim() && !raw.fields[side+"Reps"]?.trim()))) return false;
  if (raw.chestPin!==undefined && (!object(raw.chestPin) || raw.equipmentSelection || !isChestPress(plan) || plan.plannedName ||
    !validChestPin(raw.chestPin,chestStackProfile(session,plan),{unit:raw.unit,value:liveNumber(raw.fields.load)}))) return false;
  return true;
}

export function validSetEntries(session) {
  const drafts=session.ui?.setEntries;
  if (drafts===undefined) return true;
  return session.status==="draft" && object(drafts) && Object.entries(drafts).every(([id,raw])=>{
    const address=addressFor(session,raw?.exerciseId,id);
    return validEditor(session,resolve(session,address),raw);
  });
}

function occupied(session,slot) {
  return pendingSets(session).some(row=>row.source!=="entry" && (row.setId===slot.id || row.phase!=="ready")) ||
    Object.entries(session.inputs ?? {}).some(([key,value])=>key.startsWith("set/"+slot.id+"/") && value.trim());
}
export function saveEntry(session,address,raw) {
  const resolved=resolve(session,address);
  if (!resolved || occupied(session,resolved.slot) || !validEditor(session,resolved,raw)) return false;
  ((session.ui ??= {}).setEntries ??= {})[address.setId]=structuredClone(raw);
  return true;
}

export function discardEntry(session,address) {
  const resolved=resolve(session,address);
  if (!resolved?.raw) return false;
  delete session.ui.setEntries[address.setId];
  if (!Object.keys(session.ui.setEntries).length) delete session.ui.setEntries;
  return true;
}

const quickKind=plan=>plan.kind==null || plan.kind==="strength";
const hasText=raw=>raw && (raw.before || raw.unitChosen || raw.chestPin || raw.equipmentSelection || raw.changed ||
  Object.values(raw.fields).some(value=>value.trim()) || raw.stoppedEarly || raw.alreadyRested || raw.loadBasis!=null);
function exactTarget(resolved,aim) {
  const {plan,slot,raw}=resolved;
  if (hasText(raw) || !quickKind(plan) || !Number.isSafeInteger(aim) || aim<=0 ||
      !plan.reps || aim!==plan.reps.aim || aim<plan.reps.min || aim>plan.reps.max) return null;
  if (plan.target && (!present(plan.target.value) || !["kg","lb"].includes(plan.target.unit) || !plan.target.basis)) return null;
  return {plannedSetId:slot.id,ordinal:slot.ordinal,status:"completed",method:"done-as-planned",
    exercise:plan.name,equipment:plan.equipment,reps:aim,...(plan.target && {load:structuredClone(plan.target)}),
    ...(plan.plannedName && {actualCatalogId:plan.catalogId})};
}

function repeatResult(session,{plan,original,slot,entry,raw}) {
  if (hasText(raw) || !quickKind(plan) || slot.ordinal<2) return null;
  const priorSlot=original.sets.find(row=>row.ordinal===slot.ordinal-1);
  const source=entry.sets.find(row=>row.plannedSetId===priorSlot?.id);
  if (!source || !["completed","modified"].includes(source.status) || source.valid===false || source.stoppedEarly ||
      source.formBreakFlag || source.equipmentStackCount || source.sides || source.role || source.reps<=0 ||
      source.exercise!==plan.name || source.equipment!==plan.equipment || source.actualCatalogId!==(plan.plannedName ? plan.catalogId : undefined) ||
      setEvidence(plan,source)!=="complete" || session.ui?.setEntries?.[priorSlot.id]) return null;
  const prior=effectiveExercise(session,original,priorSlot.id);
  const prescription=p=>[p.catalogId,p.target,p.reps,p.restS,p.loadStepKg,p.role];
  if (!equal(prescription(plan),prescription(prior))) return null;
  if (plan.target && (!source.load || source.load.basis!==plan.target.basis || !["kg","lb"].includes(source.load.unit))) return null;
  if (!plan.target && source.load) return null;
  if (source.chestPin && (!isChestPress(plan) || !validChestPin(source.chestPin,chestStackProfile(session,plan),source.load))) return null;
  if (["machine setting","cable stack"].includes(plan.target?.basis) && !source.chestPin && source.equipmentSelection?.value==null) return null;
  if (source.equipmentStackCount===2 || isDualCableSetup(plan.catalogId ?? plan.id,source.equipmentSelection) || source.equipmentSelection?.secondStack || !validRecordedEquipment(original,source)) return null;
  const result={plannedSetId:slot.id,ordinal:slot.ordinal,status:"completed",method:"entered",exercise:plan.name,equipment:plan.equipment,reps:source.reps};
  for (const key of ["load","actualCatalogId","chestPin","equipmentSelection","equipmentModel"]) {
    if (source[key]!=null) result[key]=structuredClone(source[key]);
  }
  return {result,source};
}
export function resultCaption(result) {
  const count=n=>n==null ? "" : t(n+" reps",n+" 次");
  const amount=load=>load?.value==null ? "" : [load.value,term(load.unit),term(load.basis)].filter(Boolean).join(" ");
  const pair=part=>part?.load && part.reps!=null ? amount(part.load)+" × "+part.reps+t(""," 次") :
    [amount(part?.load),count(part?.reps)].filter(Boolean).join(" ");
  if (result.status==="skipped") return t("Skipped","已跳过");
  const shown=[];
  if (result.sides) {
    for (const [key,label] of [["left",t("Left","左侧")],["right",t("Right","右侧")]])
      shown.push(label+" "+(result.sides[key]?.status==="skipped" ? t("Skipped","已跳过") : pair(result.sides[key]) || t("not recorded","未记录")));
  } else if (result.equipmentStackCount===2) {
    const {value,secondStack,unit}=result.equipmentSelection;
    shown.push([value ?? "—",secondStack?.value ?? "—"].join(" / ")+" "+term(unit),count(result.reps));
  } else shown.push(pair(result));
  if (result.chestPin) {
    const pair=pinMarkings(result.chestPin);
    shown.push(t("Pin ","插销 ")+(result.chestPin.row+1)+(result.chestPin.addOn ? t(" + add-on"," + 附加配重") : ""));
    if (pair) shown.push(pair.lb+" "+term("lb")+" / "+pair.kg+" "+term("kg"));
  }
  if (result.equipmentSelection?.addOnIndex>0) shown.push(t("Add-on","附加配重"));
  if (result.assistanceKg!=null && result.equipmentSelection?.unit==="lb" && result.equipmentSelection.value!=null)
    shown.push(t("Marked ","标记 ")+result.equipmentSelection.value+" "+term("lb"));
  if (result.assistanceKg!=null) shown.push(t("Assistance ","辅助重量 ")+result.assistanceKg+" "+term("kg"));
  for (const [key,unit] of [["heightCm","cm"],["distanceCm","cm"],["distanceM","m"],["holdS","s"],["elapsedS","s"],
    ["loweringS","s"],["speedKmh","km/h"],["inclinePct","%"],["strictReps","reps"]]) {
    if (result[key]!=null) shown.push(result[key]+" "+term(unit));
  }
  if (result.qualifyingReps!=null) shown.push(t("Clean reps ","标准次数 ")+result.qualifyingReps);
  if (result.formBreakFlag) shown.push(t("Form break","动作变形"));
  if (result.valid!=null) shown.push(result.valid?t("Valid","有效"):t("Invalid","无效"));
  if (result.venue) shown.push(term(result.venue));
  if (result.stoppedEarly) shown.push(t("Stopped early","提前结束"));
  return shown.filter(Boolean).join(" · ");
}

function enteredResult(session,resolved,partial) {
  const {slot,plan,original,raw,existing}=resolved;
  if (!validEditor(session,resolved,raw)) return null;
  let result=measuredResult(plan,slot,raw,{partial});
  if (!result) return null;
  if (raw.omittedSides) {
    if (Object.keys(raw.omittedSides).length>1 || !result.sides) return null;
    for (const [key,reason] of Object.entries(raw.omittedSides))
      result.sides[key]={status:"skipped",...(reason.trim() && {reason:reason.trim()})};
    result.status="modified";
  }
  if (raw.chestPin) result.chestPin=structuredClone(raw.chestPin);
  if (raw.stoppedEarly) {
    if (!resultCaption(result)) return null;
    result.stoppedEarly=true;
  }
  if (raw.changed) result.userModified=true;
  if (existing) {
    // Corrections keep independent facts such as a prior measured window and notes.
    for (const key of ["timing","restWindow","note","userModified","attemptedAsPrescribed"]) {
      if (existing[key]!=null) result[key]=structuredClone(existing[key]);
    }
  }
  if (!resultCaption(result) || !validRecordedEquipment(original,result)) return null;
  const evidence=setEvidence(plan,result);
  if (!partial && evidence==="partial") return null;
  if (evidence==="partial" && partial) result.partialConfirmed=true;
  if (evidence==="partial" || result.stoppedEarly || result.userModified) result.status="modified";
  return result;
}

const preferences=settings=>[settings.loadUnit ?? "kg",settings.chestStackId,settings.autoRest!==false,settings.language];
// Scalar reuse has no authority to change a machine, marking or second tower.
export function loadOffer(session,address,raw) {
  const resolved=resolve(session,address);
  if (!resolved || !validEditor(session,resolved,raw) || resolved.existing ||
      raw.equipmentSelection || raw.chestPin || raw.fields.load || raw.before) return null;
  const {slot,entry,plan,original}=resolved;
  const prior=original.sets.find(row=>row.ordinal===slot.ordinal-1);
  const source=prior && entry.sets.find(row=>row.plannedSetId===prior.id && row.ordinal===prior.ordinal);
  const load=source?.load;
  if (!load || !(load.value>0) || !["completed","modified"].includes(source.status) ||
      source.exercise!==plan.name || source.equipmentSelection || source.chestPin || source.equipmentModel ||
      source.equipmentStackCount || session.ui?.setEntries?.[prior.id] ||
      effectiveExercise(session,original,prior.id).catalogId!==plan.catalogId ||
      load.unit!==raw.unit || load.basis!==plan.target?.basis || (raw.loadBasis ?? plan.target?.basis)!==load.basis ||
      !["per hand","barbell total","single dumbbell","total with bar","total","added plates"].includes(load.basis)) return null;
  return {load,key:JSON.stringify([address,source,plan,raw])};
}

export function prepareSet(session,address,mode="enter",settings={},aim=null) {
  const resolved=resolve(session,address);
  if (!resolved) return null;
  const {plan,original,slot,entry,raw,existing}=resolved;
  const correction=mode==="correct" || mode==="correct-partial";
  if (!!existing!==correction || occupied(session,slot) ||
      !correction && session.ui?.endedExercises?.includes(plan.id)) return null;
  let result,source;
  if (mode==="planned") result=exactTarget(resolved,aim);
  else if (mode==="repeat") ({result,source}=repeatResult(session,resolved) ?? {});
  else if (mode==="skip") {
    if (raw?.stoppedEarly || raw?.omittedSides || raw?.formBreak!=null || raw?.valid!=null) return null;
    if (hasText(raw) && (!raw.fields.reason || Object.keys(raw.fields).some(key=>key!=="reason" && raw.fields[key]) ||
        raw.equipmentSelection || raw.chestPin || raw.landingFlags?.length || raw.negatives?.length)) return null;
    result={plannedSetId:slot.id,ordinal:slot.ordinal,status:"skipped",
      ...(plan.plannedName && {actualCatalogId:plan.catalogId,exercise:plan.name,equipment:plan.equipment}),
      ...(raw?.fields.reason?.trim() && {reason:raw.fields.reason.trim()})};
  } else if (correction || mode==="enter" || mode==="partial") result=enteredResult(session,resolved,mode.endsWith("partial"));
  if (!result || conflictingObservation(result)) return null;
  if(plan.catalogId==="leg-press" && result.load && !["machine setting","added plates"].includes(result.load.basis)) return null;
  if (result.status!=="skipped" && (plan.plannedName || liveResultDiffers(plan,result) || liveResultDiffers(original,result))) result.status="modified";
  const evidence=setEvidence(plan,result);
  const caption=resultCaption(result);
  const key=JSON.stringify([address,mode,session.cursor,preferences(settings),original,plan,entry.chestStack,existing,source,raw,result,caption]);
  return {address,mode,aim,result,evidence,caption,key};
}

function placement(session,original,slot) {
  const entry=session.actual.exercises.find(item=>item.exerciseId===original.id);
  const position=original.sets.findIndex(item=>item.id===slot.id);
  const order=[...original.sets.slice(position+1),...original.sets.slice(0,position)];
  const next=order.find(item=>!entry.sets.some(row=>row.plannedSetId===item.id));
  const index=next ? original.sets.indexOf(next) : position;
  session.cursor={view:"exercise",exerciseId:original.id,setIndex:index};
}

export function commitSet(session,command,settings={},activatedAt=Date.now()) {
  if (!command || !Number.isSafeInteger(activatedAt) || activatedAt<0) return false;
  const prepared=prepareSet(session,command.address,command.mode,settings,command.aim);
  if (!prepared || !equal(command,prepared)) return false;
  const {entry,plan,original,existing,raw,slot}=resolve(session,command.address);
  const result=prepared.result;
  if (existing) entry.sets[entry.sets.indexOf(existing)]=result;
  else entry.sets.push(result);
  if (plan.kind==="hold") entry.formConfirmation=null;
  if (plan.kind==="jumps") entry.landingConfirmation=null;
  if (raw) discardEntry(session,command.address);
  if (!existing && result.status!=="skipped" && settings.autoRest!==false && !raw?.alreadyRested)
    startSetRest(session,plan,slot,activatedAt);
  const ui=session.ui ??= {};
  delete ui.swapUndo;
  ui.recentResult={setId:slot.id,...(existing && {corrected:true})};
  if (existing) delete ui.lastLog;
  else {
    ui.lastLog={address:{...command.address},key:JSON.stringify(result),dependencies:undoDependencies(session,{original,plan,entry})};
    placement(session,original,slot);
  }
  return true;
}

function undoDependencies(session,{original,plan,entry}) {
  return JSON.stringify([original,plan,entry.chestStack,session.setTargets,session.swaps,session.actual.exercises.map(
    item=>[item.exerciseId,item.sets.map(row=>[row.plannedSetId,row.ordinal])])]);
}

export function canUndoSet(session,address) {
  const resolved=resolve(session,address);
  const receipt=session.ui?.lastLog;
  if (!resolved?.existing || !receipt || !equal(receipt.address,address) ||
      receipt.dependencies!==undoDependencies(session,resolved) || receipt.key!==JSON.stringify(resolved.existing) || occupied(session,resolved.slot)) return false;
  return !pendingSets(session).length && !session.ui?.swapUndo && !session.ui?.endedExercises?.includes(address.exerciseId) &&
    !resolved.entry.sets.some(result=>result.ordinal>address.ordinal);
}
export function undoSet(session,address) {
  if (!canUndoSet(session,address)) return false;
  const {entry,existing,original,slot}=resolve(session,address);
  entry.sets.splice(entry.sets.indexOf(existing),1);
  clearSetRest(session,slot);
  delete session.ui.lastLog;
  delete session.ui.recentResult;
  session.cursor={view:"exercise",exerciseId:original.id,setIndex:original.sets.indexOf(slot)};
  return true;
}

// Preserve measurements a previous release staged before Start. Opening
// manual entry never starts a clock and never consumes a confirmation.
export function manualEntry(session,address) {
  const resolved=resolve(session,address);
  if (!resolved || resolved.existing) return false;
  const {plan,slot,original}=resolved;
  const chest=session.ui?.chestPress?.[slot.id];
  const live=session.ui?.liveEffort?.setId===slot.id ? session.ui.liveEffort : null;
  if (live && chest || live && live.phase!=="ready" || chest && chest.phase!=="ready" ||
      session.ui?.setEntries?.[slot.id] || pendingSets(session).some(row=>row.phase!=="ready")) return false;
  if (live || chest) {
    const raw=entryFor(session,address,(chest ?? live).unit);
    if (live) {
      for (const key of ["fields","loadBasis","equipmentSelection","venue","valid","negatives","landingFlags","formBreak","sideUnits","unitChosen"]) {
        if (live[key]!=null) raw[key]=structuredClone(live[key]);
      }
    } else {
      raw.fields.load=chest.weight;
      if (chest.pinRow!=null && !stagePin(session,original,raw,chest.pinRow,!!chest.addOn)) return false;
    }
    if (!validEditor(session,resolved,raw)) return false;
    if (live) delete session.ui.liveEffort;
    else delete session.ui.chestPress[slot.id];
    (session.ui.setEntries ??= {})[slot.id]=raw;
  }
  session.cursor={view:"exercise",exerciseId:plan.id,setIndex:original.sets.findIndex(row=>row.id===slot.id),layout:"list",manualEntry:true};
  return true;
}

import {loadClassifier} from "./progress.js";
import {classifyResult} from "./result-quality.js";
import {variationPlan} from "./exercise-swaps.js";
import {priorExcerpts} from "./coach-origin.js";
import { compareSessions, newestFirst, planIdentity } from "./chronology.js";
import { changeText, exerciseBlocks, painText, runLines, sampleText, testText } from "./format.js";
import { activeLanguage, t } from "./i18n.js";
import { exerciseCatalog } from "./programs.js";
import { stationForExercise } from "./gym-layout.js";
import { term } from "./terms.js";

const pick = (record,keys) => Object.fromEntries(keys.filter(key => record?.[key] != null).map(key => [key,record[key]]));
const identity = plan => plan.catalogId ?? plan.variableId ?? plan.id;
const isCustom = plan => Boolean(plan.catalogKey) || identity(plan)?.startsWith("custom-");
const performed = set => ["completed","modified"].includes(set.status) && set.valid !== false && !set.stoppedEarly;

function comparableWork(session,compareLoad) {
  const keys=new Map();
  for(const plan of session.snapshot.exercises) {
    const entry=session.actual.exercises.find(item=>item.exerciseId===plan.id);
    for(const set of entry?.sets ?? []) {
      const actual=variationPlan(plan,set.actualCatalogId);
      const quality=classifyResult(actual,set);
      if(!quality.eligible || set.negatives?.some(rep=>rep.formClean===false) || set.landingFlags?.length) continue;
      const weighted=["kg","lb"].includes(actual.target?.unit) || set.load || set.sides?.left?.load || set.sides?.right?.load;
      const evidence=weighted && compareLoad(plan,set);
      if(weighted && !evidence.eligible || !weighted && set.exercise && set.exercise!==actual.name) continue;
      const loads=evidence?.efforts?.map(e=>[e.load.unit,e.load.basis,e.side]);
      const name=evidence?.name ?? actual.name;
      keys.set(JSON.stringify([evidence?.movement?.id ?? identity(actual),actual.catalogKey,name,actual.kind,quality.protocol,
        loads,evidence?.model,set.equipmentSelection?.profileId ?? set.chestPin?.profileId,set.equipmentStackCount,
        set.venue,set.inclinePct,set.distanceM,actual.testKind]),name);
    }
  }
  return keys;
}

export function sharedMovement(state,session,other) {
  const compare=loadClassifier(state),selected=comparableWork(session,compare);
  for(const [key,name] of comparableWork(other,compare)) if(selected.has(key)) return name;
  return null;
}

export function coachSessions(state, session, scope = "selected") {
  if (session?.status !== "finished") return [];
  if (!["same","all","recent"].includes(scope)) return [session];
  const previous = state.sessions.filter(other => other.status === "finished" && other.id !== session.id &&
    compareSessions(other,session) < 0 && (scope === "all" || planIdentity(other) === planIdentity(session))).sort(newestFirst);
  if (scope !== "recent") return [session,...previous];
  const compare=loadClassifier(state),selected=comparableWork(session,compare);
  const recent=[session];
  if(selected.size) for(const other of previous) {
    if([...comparableWork(other,compare).keys()].some(key=>selected.has(key))) recent.push(other);
    if(recent.length===3) break;
  }
  return recent;
}

export function coachCatalogue(state, sessions, {gym,catalogueScope="full",customIds=[]}={}) {
  const ids = new Set();
  const custom = new Set();
  for (const session of sessions) {
    for (const plan of session.snapshot.exercises) {
      ids.add(identity(plan));
      if (isCustom(plan)) custom.add(plan.catalogKey ?? identity(plan));
    }
    for (const entry of session.actual.exercises) for (const row of entry.sets) if (row.actualCatalogId) ids.add(row.actualCatalogId);
    for (const id of Object.values(session.setVariations ?? {})) ids.add(id);
  }
  return exerciseCatalog(state).filter(entry => {
    if ((entry.id.startsWith("custom-") || entry.key) && (!custom.has(entry.key ?? entry.id) || !customIds.includes(entry.key ?? entry.id))) return false;
    return (!gym || gym.stations.includes(stationForExercise(entry).id)) && (catalogueScope !== "relevant" || ids.has(entry.id));
  });
}

// Never pass an entire saved session to an outgoing formatter. In particular,
// close.context, previousSession, audit revisions and input buffers are private.
const setKeys = ["plannedSetId","ordinal","exercise","actualCatalogId","status","equipmentModel","equipmentStackCount",
  "reps","strictReps","qualifyingReps","holdS","loweringS","assistanceKg","heightCm","distanceM","elapsedS","distanceCm",
  "speedKmh","inclinePct","valid","venue","formBreakFlag","stoppedEarly"];
const planKeys = ["id","catalogId","variableId","name","kind","setCount","sets","reps","sideUnit","target","metrics",
  "distanceM","durationS","inclinePct","loweringS","timeRangeS","equipment"];
const runKeys = ["status","scope","plannedSegmentId","distanceM","speedKmh","inclinePct","elapsedS","durationS","stopped",
  "slowed","heldRails","attemptedAsPrescribed","valid","venue","activity","covers"];
const projectLoad = value => pick(value,["unit","basis","value"]);

function projectSet(row, hideName, reasons) {
  const result = pick(row,setKeys);
  if (hideName) delete result.exercise;
  if (row.load) result.load = projectLoad(row.load);
  if (row.chestPin) result.chestPin = pick(row.chestPin,["row","profileId","addOn"]);
  if (row.equipmentSelection) result.equipmentSelection = pick(row.equipmentSelection,
    ["unit","row","addOnIndex","plates","bar","value","level","heightCm","speedKmh","inclinePct","secondStack"]);
  if (row.negatives) result.negatives = row.negatives.map(rep => pick(rep,["loweringS","formClean"]));
  if (row.landingFlags) result.landingFlags = row.landingFlags.map(flag => pick(flag,["jump","kind","stability"]));
  if (reasons) result.reason = row.reason;
  if (row.sides) {
    result.sides = {};
    for (const side of ["left","right"]) {
      const part = row.sides[side];
      if (!part) continue;
      const safe = result.sides[side] = pick(part,["status","reps"]);
      if (part.load) safe.load = projectLoad(part.load);
      if (reasons) safe.reason = part.reason;
    }
  }
  return result;
}

export function additiveOptions(state, session, language=activeLanguage()) {
  const tr = (en,zh) => t(en,zh,language);
  const items = [];
  if (!session) return items;
  for (const report of state.painReports ?? []) {
    if (report.settledDate || report.supersededAt || report.sourceDate > session.trainingDate) continue;
    const source = state.sessions.find(row => row.id === report.sourceSessionId);
    if (!source || compareSessions(source,session)>0) continue;
    items.push({id:"report/"+report.id,label:[tr("Open pain report","尚未缓解的疼痛"),report.sourceDate,
      "#"+report.sourceNumber,report.location || tr("Location not recorded","部位未记录")].join(" · ")});
  }
  for (const decision of session.close?.earlierSuggestions ?? []) {
    const source = state.sessions.find(row => row.id === decision.sourceSessionId);
    if (!source || compareSessions(source,session)>=0) continue;
    items.push({id:"decision/"+decision.id,label:[tr("Earlier suggestion","以往建议"),decision.sourceDate,
      "#"+decision.sourceNumber,term(decision.variableId,language),changeText(decision,language),term(decision.status,language)].join(" · ")});
  }
  return [...items,...priorExcerpts(state,session,language)];
}

export function customNames(sessions) {
  const names = new Map();
  for (const session of sessions) for (const plan of session.snapshot.exercises) {
    if (isCustom(plan)) names.set(plan.catalogKey ?? identity(plan),plan.name);
  }
  return names;
}

export function coachingRecord(session,language=activeLanguage(),options={}) {
  const tr = (en,zh) => t(en,zh,language);
  const {actual,snapshot} = session;
  const lines = [
    [session.trainingDate, "#"+session.number, snapshot.workout?.name ?? term(session.day,language),
      tr("Plan","计划")+" "+(snapshot.workout?.version ?? snapshot.program?.version ?? session.planVersion),
      tr("Revision","修订版")+" "+session.revision].join(" · "),
    tr("Started","开始时间")+" · "+session.startedAt
  ];
  if (actual.effort != null) lines.push(tr("Effort","训练强度")+" · "+actual.effort+"/10");
  if (snapshot.run?.segments?.length) {
    const fields = options.reasons ? [...runKeys,"reason"] : runKeys;
    const run = pick(actual.run,fields);
    run.segments = (actual.run.segments ?? []).map(segment=>pick(segment,fields));
    if (actual.run.asPlannedConfirmation) run.asPlannedConfirmation = pick(actual.run.asPlannedConfirmation,["confirmed","plannedSegmentIds"]);
    if (actual.run.replacement) run.replacement = pick(actual.run.replacement,fields);
    lines.push(...runLines(snapshot.run,run,language));
  }
  const plans = [],entries = [],targets = {},variations = {};
  for (const [index,plan] of snapshot.exercises.entries()) {
    const hide = isCustom(plan) && !options.customIds?.includes(plan.catalogKey ?? identity(plan));
    const safe = pick(plan,planKeys);
    if (hide) safe.name = tr("Custom exercise ","自定义动作 ")+(index+1);
    plans.push(safe);
    const original = actual.exercises.find(row=>row.exerciseId===plan.id);
    const entry = pick(original,["exerciseId","formConfirmation","landingConfirmation"]);
    entry.sets = (original?.sets ?? []).map(row=>projectSet(row,hide,options.reasons));
    if (original?.chestStack) entry.chestStack = pick(original.chestStack,["id"]);
    entries.push(entry);
    for (const slot of plan.sets) {
      const patch = session.setTargets?.[slot.id];
      const changed = pick(patch,["target","reps","durationS","inclinePct","distanceM"]);
      if (Object.keys(changed).length) targets[slot.id] = changed;
      if (session.setVariations?.[slot.id]) variations[slot.id] = session.setVariations[slot.id];
    }
  }
  lines.push(...exerciseBlocks({snapshot:{exercises:plans},actual:{exercises:entries},setTargets:targets,setVariations:variations},false,"###",language));
  for (const test of actual.tests ?? []) lines.push(testText(pick(test,["name","event","kind","elapsedS","durationS",
    "strictReps","reps","distanceCm","value","unit","venue","status","valid"]),null,language));
  if (options.pain) lines.push(tr("Session pain","本次疼痛")+" · "+painText(actual.pain,language));
  if (options.bodyweight && actual.bodyweightKg != null) lines.push(tr("Bodyweight","体重")+" · "+actual.bodyweightKg+" kg");
  if (options.biometrics) for (const sample of actual.biometricSamples ?? []) {
    if (sample.period === "rest") continue;
    const owner=plans.find(plan=>plan.sets.some(slot=>slot.id===sample.plannedSetId));
    const slot=owner?.sets.find(slot=>slot.id===sample.plannedSetId);
    lines.push([owner?.name,slot && tr("Set ","第 ")+slot.ordinal,sampleText(sample,language)].filter(Boolean).join(" · "));
  }
  if (options.notes) {
    if (actual.notes) lines.push(tr("Notes","备注")+" · "+actual.notes);
    for (const entry of actual.exercises) {
      const name=plans.find(plan=>plan.id===entry.exerciseId)?.name;
      if (entry.note) lines.push(name+" · "+entry.note);
      for (const row of entry.sets) if (row.note) lines.push(name+" · "+tr("Set ","第 ")+row.ordinal+" · "+row.note);
    }
  }
  return lines.join("\n");
}

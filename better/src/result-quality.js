import { exerciseCatalog } from "./programs.js";
import { t } from "./i18n.js";

const catalogue = new Map(exerciseCatalog({}).map(item=>[item.id,item]));
const positive = value=>Number.isFinite(value) && value>0;
const reasons = {
  skipped:["Skipped","已跳过"], unknown:["Missing measurement","缺少测量数据"],
  invalid:["Invalid attempt","无效尝试"], interrupted:["Stopped early","提前结束"],
  partial:["Incomplete sides","单侧记录不完整"], distance:["Different distance","距离不同"],
  protocol:["Different protocol","测试方式不同"], venue:["Venue or incline unconfirmed","场地或坡度未确认"],
  model:["Machine model unconfirmed","器械型号未确认"], stacks:["Unequal or missing stack settings","两侧配重不同或缺失"],
  assistance:["Assistance recorded separately","辅助重量单独记录"], units:["Unknown load basis","重量基准未确认"],
  movement:["Unconfirmed movement","动作未确认"], load:["Missing load or reps","缺少重量或次数"],
  modified:["Modified and comparable","已调整，可比较"], valid:["Comparable","可比较"]
};
export const comparisonText = quality=>t(...reasons[quality.reason]);
export const excluded = (kind,reason=kind)=>({kind,reason,eligible:false});
const comparable = (set,protocol="")=>{
  const kind=set.status==="modified" ? "modified" : "valid";
  return {kind,reason:kind,eligible:true,protocol};
};

export function conflictingObservation(set) {
  return !!set && (Object.values(set.sides ?? {}).some(side=>
    ["skipped","missing","not-recorded"].includes(side?.status) && (side.reps!=null || side.load?.value!=null)) ||
    set.reps!=null && (set.negatives?.length>set.reps || set.qualifyingReps>set.reps ||
      set.landingFlags?.some(flag=>flag.jump>set.reps)));
}

// The recorded value controls eligibility. Never fill a blank from a target.
export function classifyResult(plan, set) {
  if (conflictingObservation(set)) return excluded("invalid");
  if (set?.status==="skipped") return excluded("skipped");
  if (!["completed","modified"].includes(set?.status)) return excluded("unknown");
  if (set.stoppedEarly || set.stopped || set.interrupted) return excluded("interrupted");
  if (set.valid===false || set.formBreakFlag || set.heldRails || set.slowed) return excluded("invalid");
  const kind=plan.kind;
  if (kind==="fitness-test" || kind==="cardio") {
    const test=plan.testKind;
    if (set.actualCatalogId && plan.catalogId && set.actualCatalogId!==plan.catalogId ||
        set.exercise && plan.name && set.exercise!==plan.name) return excluded("incomparable","protocol");
    if (test==="pull-ups") {
      const n=set.strictReps ?? set.reps;
      return Number.isInteger(n) && n>=0 ? comparable(set,test) : excluded("unknown");
    }
    if (test==="long-jump") return positive(set.distanceCm) ? comparable(set,test) : excluded("unknown");
    if (!positive(set.distanceM) || !positive(set.elapsedS)) return excluded("unknown");
    const defaults=catalogue.get(plan.catalogId);
    const expected=test==="run-1000m" ? 1000 : test==="sprint-50m" ? 50 : defaults?.distanceM ?? plan.distanceM;
    if (expected!=null && set.distanceM!==expected) return excluded("incomparable","distance");
    if (test==="sprint-50m" && set.venue!=="track" ||
      test==="run-1000m" && set.venue!=="track" && !(set.venue==="treadmill" && set.inclinePct===1))
      return excluded("incomparable","venue");
    const venue=set.venue || plan.equipment;
    if (!venue || venue==="Treadmill or track" || /treadmill/i.test(venue) && !Number.isFinite(set.inclinePct))
      return excluded("unknown","venue");
    if (defaults?.inclinePct!=null && set.inclinePct!==defaults.inclinePct) return excluded("incomparable","protocol");
    if (defaults?.durationS!=null || plan.durationS!=null) return excluded("incomparable","protocol");
    return comparable(set,[plan.catalogId ?? test,venue,set.distanceM,set.inclinePct,plan.setCount].join("/"));
  }
  if (kind==="sided" || set.sides) {
    if (!["left","right"].every(side=>{
      const row=set.sides?.[side];
      return positive(row?.reps) && !row.stoppedEarly && (!row.status || ["completed","modified"].includes(row.status));
    })) return excluded("partial");
  } else if (kind==="hold" ? !positive(set.holdS) : !positive(set.reps)) return excluded("unknown");
  return comparable(set);
}

export function recordedWork(session) {
  const values = [...session.actual.exercises.flatMap(item=>item.sets),...(session.actual.run?.segments ?? []),...(session.actual.tests ?? [])];
  return values.some(row=>["completed","modified"].includes(row.status) &&
    [row.reps,row.sides?.left?.reps,row.sides?.right?.reps,row.holdS,row.strictReps,row.distanceCm,row.distanceM,
      row.elapsedS,row.durationS,row.loweringS].some(positive));
}

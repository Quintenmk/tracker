import { conflictingObservation } from "./result-quality.js";
import {originsFor} from "./coach-origin.js";
import {validOrigins} from "./coach-fields.js";
import {validFeedback} from "./coach-feedback.js";
import {transferId,validRequests} from "./coach-binding.js";
import { validSetEntries } from "./set-entry.js";
import { compareSessions, dateAtRevision, hasRecordedDate, validTrainingDate } from "./chronology.js";
import { localDate, linkedPainIssues, buildSessionClose, createState, DAYS, reconsiderSession, SCORE_STANDARD } from "./model.js";
import { DEFAULT_PROGRAM_ID, exerciseCatalog, validateProgramDays } from "./programs.js";
import { validateStoredWorkout } from "./workouts.js";
import { validGymInventory } from "./gym-inventory.js";
import { CHEST_STACK_IDS, isChestPress, snapshotChestStack, validChestDrafts, validChestPin, validChestStack } from "./chest-press.js";
import { validLiveEffort, validRecordedEquipment } from "./live-effort.js";
import { validSwapUndo, validDraftVariations, validSessionTargets, validVariation, variationPlan } from "./exercise-swaps.js";

const FORMAT = "workout-tracker-backup";
const WORKOUT_TRANSFER = "workout-tracker-session";
// File readers evolve independently of each other and of IndexedDB.
export const BACKUP_VERSION = 1;
export const TRANSFER_VERSION = 1;
const VARIABLES = new Map(createState().settings.variables.map((entry) => [entry.id, entry]));
const TEST_UNITS = new Map([["run-1000m", "s"], ["pull-ups", "reps"], ["long-jump", "cm"], ["sprint-50m", "s"]]);
const EFFORT_STATUSES = ["completed", "modified", "skipped"];
const SET_STATUSES = [...EFFORT_STATUSES, "not-recorded", "missing"];
const RUN_STATUSES = [...SET_STATUSES, "partial"];
const DECISION_STATUSES = ["pending", "accepted", "declined", "superseded"];
const ACTIVITY_METRICS = ["distanceM", "elapsedS", "speedKmh", "inclinePct", "distanceCm", "strictReps"];

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const string = value => typeof value === "string";
const text = value => string(value) && value.length > 0;
const number = value => Number.isFinite(value) && value >= 0;
const positive = value => number(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const ordinal = value => count(value) && value > 0;
const bool = value => typeof value === "boolean";
const optional = (value, check) => value == null || check(value);
const unique = values => new Set(values).size === values.length;
const timestamp = value => string(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const instant = value => timestamp(value) && /(?:Z|[+-]\d\d:\d\d)$/.test(value);
const calendarDate = value => string(value) && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function requireRecord(valid, description) {
  if (!valid) throw new RangeError(`Invalid workout backup or edit: ${description}.`);
}

function records(rows, predicate, description) {
  requireRecord(Array.isArray(rows) && rows.every(item => object(item) && predicate(item)), description);
}

function range(value, check = count) {
  return object(value) && check(value.min) && check(value.max) && value.min <= value.max
    && optional(value.aim, aim => check(aim) && aim >= value.min && aim <= value.max);
}

function setting(value, rules = VARIABLES) {
  const expected = rules.get(value.id);
  return expected && text(value.name) && value.name === expected.name && value.unit === expected.unit && value.basis === expected.basis
    && optional(value.value, ["kg", "lb"].includes(value.unit) ? number : positive) && value.value !== undefined
    && optional(value.catalogKey, key => key === expected.key)
    && optional(value.step, positive)
    && optional(value.availableKg, list => Array.isArray(list) && list.every(number) && unique(list))
    && optional(value.availableCm, list => Array.isArray(list) && list.every(positive) && unique(list));
}

function settings(variables, rules = VARIABLES, named = false) {
  records(variables, value => setting(value, rules), "variable units or values");
  if (named) for (const variable of variables) {
    const rule=rules.get(variable.id);
    requireRecord(rule && variable.value===rule.frozenValue && (variable.step??null)===rule.frozenStep,
      "named workout target and frozen variable");
  }
  requireRecord(unique(variables.map(value => value.id)) && (named || rules === VARIABLES
    ? variables.length === rules.size : variables.some(value => value.id === "run-speed")), "variable IDs");
}

function load(value, units = ["kg", "lb"]) {
  return object(value) && units.includes(value.unit) && optional(value.value, number)
    && value.value !== undefined && optional(value.basis, string);
}

function flags(record, fields) {
  return fields.every(field => optional(record[field], bool));
}

function metrics(record, decimal, integer = []) {
  return decimal.every(field => optional(record[field], number))
    && integer.every(field => optional(record[field], count));
}

function runEntry(entry) {
  return EFFORT_STATUSES.includes(entry.status) && text(entry.plannedSegmentId)
    && metrics(entry, ["distanceM", "speedKmh", "inclinePct", "elapsedS", "durationS"])
    && flags(entry, ["stopped", "slowed", "heldRails", "attemptedAsPrescribed", "valid"])
    && optional(entry.venue, string) && optional(entry.reason, string);
}

function actualRun(run, plan) {
  requireRecord(object(run) && RUN_STATUSES.includes(run.status), "run status");
  requireRecord(optional(run.scope, scope => scope === "whole-run") && optional(run.reason, string), "run scope or reason");
  if (plan.mode === "none") requireRecord(["missing", "not-recorded"].includes(run.status)
    && run.scope == null && run.replacement == null && run.asPlannedConfirmation == null, "unplanned run");
  const ids = new Set(plan.segments.map(item => item.id));
  const segments = run.segments ?? [];
  records(segments, runEntry, "recorded run measurements");
  const segmentIds = segments.map(entry => entry.plannedSegmentId);
  const confirmation = run.asPlannedConfirmation;
  const confirmed = confirmation?.plannedSegmentIds ?? [];
  if (confirmation != null) {
    requireRecord(object(confirmation) && bool(confirmation.confirmed) && Array.isArray(confirmation.plannedSegmentIds)
      && confirmed.every(id => plan.segments.some(segment => segment.id === id
        && ["warm-up", "recovery", "cool-down"].includes(segment.kind))), "run confirmation links");
  }
  const replacement = run.replacement;
  const covers = replacement?.covers ?? [];
  if (replacement != null) {
    requireRecord(object(replacement) && replacement.status === "modified" && Array.isArray(replacement.covers)
      && covers.length > 0 && metrics(replacement, ["distanceM", "speedKmh", "inclinePct", "durationS"])
      && optional(replacement.activity, string) && optional(replacement.reason, string), "replacement run");
  }
  const linked = [...segmentIds, ...confirmed, ...covers];
  requireRecord(unique(linked) && linked.every(id => ids.has(id)), "run segment links");
  requireRecord(run.scope !== "whole-run" || (run.status === "skipped" && linked.length === 0), "whole-run skip scope");
}

function actualSide(value) {
  return object(value) && optional(value.load, load) && optional(value.reps, count)
    && optional(value.status, status => SET_STATUSES.includes(status)) && optional(value.reason, string);
}

function observationWindow(value) {
  return object(value) && instant(value.startAt) && instant(value.endAt)
    && Date.parse(value.endAt) >= Date.parse(value.startAt)
    && optional(value.source, source => ["manual", "device-timer"].includes(source));
}

function biometricSample(value, sets) {
  return instant(value.at) && ["apple-health", "health-connect"].includes(value.source)
    && optional(value.plannedSetId, id => text(id) && sets.has(id))
    && optional(value.period, period => Boolean(value.plannedSetId) && ["effort", "rest"].includes(period))
    && (value.kind === "heart-rate" ? value.unit === "bpm" && positive(value.value)
      : value.kind === "active-energy" && value.unit === "kcal" && number(value.value));
}

function liftEntry(set) {
  return ordinal(set.ordinal) && SET_STATUSES.includes(set.status)
    && optional(set.reason, string) && optional(set.note, string)
    && optional(set.exercise, text) && optional(set.equipment, text)
    && optional(set.load, load)
    && optional(set.sides, sides => object(sides) && Object.keys(sides).every(side =>
      ["left", "right"].includes(side) && actualSide(sides[side])))
    && metrics(set, ["holdS", "loweringS", "assistanceKg", "heightCm", "restS",
      "distanceM", "elapsedS", "speedKmh", "distanceCm"], ["reps", "qualifyingReps", "strictReps"])
    && optional(set.inclinePct, Number.isFinite)
    && (set.reps == null || set.qualifyingReps == null || set.qualifyingReps <= set.reps)
    && flags(set, ["formBreakFlag", "userModified", "valid", "stoppedEarly", "partialConfirmed"])
    && optional(set.venue, string)
    && optional(set.timing, observationWindow) && optional(set.restWindow, observationWindow)
    && optional(set.landingFlags, entries => Array.isArray(entries) && entries.every(flag =>
      object(flag) && ordinal(flag.jump) && ["hard", "unstable"].includes(flag.kind) && optional(flag.heightCm, number))
      && unique(entries.map(flag => flag.jump)))
    && optional(set.negatives, entries => Array.isArray(entries) && entries.every(rep =>
      object(rep) && optional(rep.loweringS, number) && optional(rep.formClean, bool)));
}

function actualExercises(entries, exercises) {
  records(entries, entry => text(entry.exerciseId) && flags(entry, ["formConfirmation", "landingConfirmation"]), "recorded exercise IDs");
  requireRecord(entries.length === exercises.length && unique(entries.map(entry => entry.exerciseId)), "recorded exercise IDs");
  for (const entry of entries) {
    const plan = exercises.find(exercise => exercise.id === entry.exerciseId);
    requireRecord(plan, "recorded exercise reference");
    requireRecord(optional(entry.chestStack, profile => validChestStack(profile, plan)), "chest press equipment selection");
    records(entry.sets, liftEntry, "set values or units");
    requireRecord(unique(entry.sets.map(set => set.ordinal)), "set positions");
    for (const set of entry.sets) {
      if (set.actualCatalogId !== undefined) requireRecord(validVariation(plan,set.actualCatalogId) &&
        set.exercise === variationPlan(plan,set.actualCatalogId).name, "recorded exercise variation");
      requireRecord(validRecordedEquipment(plan,set), "recorded equipment setup");
      if (set.chestPin !== undefined) {
        const profile = entry.chestStack ?? plan.chestStack ?? snapshotChestStack(plan);
        requireRecord(isChestPress(plan) && validChestPin(set.chestPin, profile, set.load), "recorded chest press pin");
      }
      if (set.ordinal <= plan.setCount) {
        requireRecord(plan.sets.some(item => item.id === set.plannedSetId && item.ordinal === set.ordinal), "planned set reference");
      } else requireRecord(!plan.sets.some(item => item.id === set.plannedSetId), "extra set reference");
    }
  }
}

function testAttempt(test) {
  return TEST_UNITS.has(test.kind) && EFFORT_STATUSES.includes(test.status)
    && optional(test.date, calendarDate) && optional(test.venue, string) && optional(test.valid, bool)
    && optional(test.inclinePct, Number.isFinite)
    && metrics(test, ["elapsedS", "distanceCm", "distanceM"], ["strictReps"]);
}

function testSummary(test) {
  return TEST_UNITS.get(test.kind) === test.unit && text(test.name) && calendarDate(test.date)
    && (test.kind === "pull-ups" ? count(test.value) : positive(test.value))
    && optional(test.attemptCount, ordinal) && optional(test.score, score => count(score) && score <= 100)
    && optional(test.grade, string);
}

export function validateDraftMeasurements(session) {
  requireRecord(session?.status==="draft","active workout");
  actualMeasurements(session.actual,session.snapshot);
}

function actualMeasurements(actual, snapshot) {
  requireRecord(object(actual) && object(actual.pain)
    && optional(actual.pain.reported, bool) && optional(actual.pain.location, string)
    && optional(actual.pain.relatedItem, string) && optional(actual.pain.onset, string)
    && optional(actual.notes, string) && optional(actual.effort, effort => ordinal(effort) && effort <= 10)
    && optional(actual.bodyweightKg, positive), "session measurements");
  actualRun(actual.run, snapshot.run);
  actualExercises(actual.exercises, snapshot.exercises);
  records(actual.tests, testAttempt, "test attempts");
  if (actual.biometricSamples != null) {
    const recordedSets = new Set(actual.exercises.flatMap(entry => entry.sets.map(set => set.plannedSetId)));
    records(actual.biometricSamples, sample => biometricSample(sample, recordedSets), "supplied biometric measurements");
  }
}

function namedSnapshotRules(snapshot, catalogue) {
  const rules = new Map();
  records(snapshot.exercises, plan => /^item-[a-zA-Z0-9-]+$/.test(plan.id ?? "") && catalogue.has(plan.catalogId), "workout exercise identity");
  for (const plan of snapshot.exercises) {
    const source = catalogue.get(plan.catalogId);
    requireRecord(source.name === plan.name && (source.load ? plan.variableId === plan.id : plan.variableId == null)
      && optional(plan.catalogKey, key => key === source.key), "workout exercise reference");
    requireRecord((source.kind??null)===(plan.kind??null) && source.sideUnit===plan.sideUnit &&
      source.testKind===plan.testKind && sameBackupValue(source.metrics??null,plan.metrics??null),
      "named workout exercise type");
    if (!source.load) {
      requireRecord(plan.target==null && plan.loadStepKg==null,"unexpected named workout target");
      continue;
    }
    const [defaultUnit,basis]=source.load;
    const target=plan.target;
    const unit=defaultUnit==="kg" && basis!=="assistance" && target?.unit==="lb" ? "lb" : defaultUnit;
    requireRecord(object(target) && target.unit===unit && target.basis===basis && target.value!==undefined,
      "named workout target unit or basis");
    if (unit==="s") {
      requireRecord(target.value===(plan.durationS??null) && optional(target.value,v=>positive(v) && v<=86400),
        "named workout hold target");
    } else if (unit==="cm") {
      requireRecord(target.value===null,"named workout height target");
    } else {
      requireRecord(optional(target.value,v=>number(v) && v<=100000),"named workout load target");
    }
    requireRecord(optional(plan.loadStepKg,v=>defaultUnit==="kg" && v>=.0001 && v<=1000 && positive(v)),
      "named workout load step");
    rules.set(plan.id,{name:source.name,key:source.key,unit,basis,frozenValue:target.value,
      frozenStep:unit==="lb"?null:plan.loadStepKg??null});
  }
  return rules;
}

function validateSnapshot(snapshot, program, rules, catalogue, workout) {
  requireRecord(object(snapshot) && [1, 2, 3].includes(snapshot.pullUpPhase), "session plan snapshot");
  settings(snapshot.variables, rules, Boolean(workout));
  const ids = new Set(snapshot.variables.map(row => row.id));
  if (program) requireRecord(object(snapshot.program) && snapshot.program.id === program.id && text(snapshot.program.name)
    && ordinal(snapshot.program.version) && bool(snapshot.program.runEnabled)
    && (snapshot.program.key == null ? snapshot.program.version <= program.version
      : snapshot.program.key === program.key), "program snapshot");
  if (workout) requireRecord(object(snapshot.workout) && snapshot.workout.id === workout.id
    && text(snapshot.workout.name) && ordinal(snapshot.workout.version) && !snapshot.program, "workout snapshot");
  const run = snapshot.run;
  requireRecord(object(run) && ((program || workout) && run.mode === "none"
    || ["intervals", "test"].includes(run.mode) && number(run.inclinePct)), "run plan");
  requireRecord(!workout || run.mode === "none", "separate run in named workout");
  records(run.segments, segment => text(segment.id) && ["warm-up", "interval", "recovery", "cool-down", "test"].includes(segment.kind)
    && metrics(segment, ["distanceM", "speedKmh", "inclinePct", "durationS", "approxSpeedKmh"], ["ordinal"])
    && optional(segment.speedRangeKmh, value => range(value, number))
    && optional(segment.durationRangeS, value => range(value, number)), "planned run segments");
  requireRecord(unique(run.segments.map(item => item.id)) && (run.mode === "none"
    ? run.segments.length === 0 : run.segments.length > 0), "planned run IDs");
  records(snapshot.exercises, plan => text(plan.id) && text(plan.name) && text(plan.equipment) && ordinal(plan.setCount)
    && optional(plan.reps, range) && range(plan.restS) && optional(plan.variableId, id => ids.has(id))
    && optional(plan.target, target => load(target, workout ? ["kg", "lb", "cm", "s"] : ["kg", "cm", "s"]))
    && optional(plan.instruction, string) && optional(plan.loadStepKg, positive)
    && optional(plan.chestStack, profile => validChestStack(profile, plan))
    && optional(plan.metrics, fields => Array.isArray(fields) && unique(fields)
      && fields.every(field => ACTIVITY_METRICS.includes(field)))
    && optional(plan.testKind, kind => TEST_UNITS.has(kind))
    && (plan.kind !== "fitness-test" || TEST_UNITS.has(plan.testKind))
    && metrics(plan, ["distanceM", "durationS", "inclinePct"]), "exercise prescriptions");
  requireRecord(unique(snapshot.exercises.map(item => item.id))
    && (snapshot.exercises.length > 0 || program && run.mode !== "none"), "planned exercise IDs");
  for (const plan of snapshot.exercises) {
    if (program) {
      const source = catalogue.get(plan.id);
      requireRecord(source && source.name === plan.name && (source.load ? plan.variableId === plan.id : plan.variableId == null)
        && optional(plan.catalogKey, key => key === source.key), "program snapshot exercise reference");
    }
    records(plan.sets, (set) => text(set.id) && ordinal(set.ordinal), "planned set values");
    requireRecord(plan.sets.length === plan.setCount && unique(plan.sets.map(set => set.id))
      && plan.sets.every((set, index) => set.ordinal === index + 1 && (!workout || set.id===plan.id+"-"+set.ordinal)), "planned set IDs");
    if (plan.alternatives != null) records(plan.alternatives, option =>
      text(option.name) && text(option.equipment) && ids.has(option.variableId)
      && optional(option.instruction, text), "exercise alternatives");
    if (plan.substitutions != null) records(plan.substitutions, option =>
      text(option.name) && text(option.instruction), "exercise substitutions");
  }
  requireRecord(Array.isArray(snapshot.scheduledTests) && snapshot.scheduledTests.every(test => TEST_UNITS.has(test)), "scheduled tests");
}

function painReport(report, sessions) {
  const source = sessions.get(report.sourceSessionId);
  return source?.status === "finished" && source.number === report.sourceNumber && hasRecordedDate(source,report.sourceDate) && text(report.location)
    && optional(report.settledDate, date => calendarDate(date) && date >= report.sourceDate)
    && (report.supersededAt === undefined
      ? report.supersededRevision === undefined && report.supersededReason === undefined
      : !report.settledDate && timestamp(report.supersededAt) && text(report.supersededReason)
        && source.editHistory?.some(edit => edit.revision === report.supersededRevision
          && edit.at === report.supersededAt && edit.reason === report.supersededReason
          && edit.changes.some(change => change.path.startsWith("actual.pain."))));
}

function recommendation(entry, rules = VARIABLES) {
  return text(entry.id) && (rules.has(entry.variableId) || entry.variableId === "pull-up-phase")
    && optional(entry.from, number) && entry.from !== undefined && number(entry.to)
    && DECISION_STATUSES.includes(entry.status) && text(entry.evidence)
    && optional(entry.delta, Number.isFinite)
    && optional(entry.unit, unit => unit === rules.get(entry.variableId)?.unit)
    && optional(entry.nextWorkout, string);
}

function decision(entry) {
  return object(entry) && ["qualified", "blocked"].includes(entry.status) && timestamp(entry.evaluatedAt)
    && count(entry.finishedSessions) && count(entry.qualifyingSessions) && entry.qualifyingSessions <= entry.finishedSessions
    && text(entry.evidence) && optional(entry.recommendation, value => object(value) && recommendation(value));
}

const snapshotProgramId = session => session?.snapshot?.program?.id ?? DEFAULT_PROGRAM_ID;

function sessionClose(close, sessions, program, rules, workout) {
  requireRecord(object(close), "closing summary");
  settings(close.variables, rules, Boolean(workout));
  const ids = new Set(close.variables.map(row => row.id));
  const matchingScope = record => workout ? record?.snapshot?.workout?.id === workout.id
    : !record?.snapshot?.workout && snapshotProgramId(record) === (program?.id ?? DEFAULT_PROGRAM_ID);
  records(close.recommendations, entry => recommendation(entry, rules), "recommendations");
  records(close.earlierSuggestions, entry => recommendation(entry, rules)
    && sessions.get(entry.sourceSessionId)?.number === entry.sourceNumber
    && hasRecordedDate(sessions.get(entry.sourceSessionId),entry.sourceDate)
    && matchingScope(sessions.get(entry.sourceSessionId)), "earlier recommendations");
  records(close.blockedRules, entry => ids.has(entry.id) && text(entry.text), "blocked progression rules");
  requireRecord(Array.isArray(close.displayedVariableIds) && close.displayedVariableIds.every(id => ids.has(id)), "displayed variable IDs");
  const weekly = close.weeklyRun;
  requireRecord(((program || workout) && weekly == null) || (object(weekly) && ordinal(weekly.week) && calendarDate(weekly.anchorDate)
    && text(weekly.statusAtClose) && optional(weekly.decision, decision)
    && optional(weekly.recommendation, entry => object(entry) && recommendation(entry))), "weekly run decision");
  if (workout) requireRecord(weekly == null && !close.recommendations.length && !close.earlierSuggestions.length
    && !close.blockedRules.length, "stock progression in a named workout");
  const context = close.context;
  requireRecord(object(context) && (workout || [1, 2, 3, 4].includes(context.weekInCycle) && bool(context.testWeek))
    && optional(context.weekNumber, ordinal)
    && optional(context.selectedScoreStandard, standard => standard === SCORE_STANDARD)
    && optional(context.previousClosedWeekRunDecision, decision), "export context");
  records(context.latestTests, testSummary, "latest test results");
  if (context.openPainReports != null) records(context.openPainReports, item => painReport(item, sessions), "open pain report links");
  const previous = close.previousSession;
  if (previous != null) {
    const source = sessions.get(previous.sessionId);
    requireRecord(object(previous) && source && matchingScope(source) && source.status === "finished" && source.number === previous.number
      && dateAtRevision(source,previous.revision) === previous.trainingDate && ordinal(previous.revision) && previous.revision <= source.revision
      && optional(previous.runStatus, status => RUN_STATUSES.includes(status)), "previous session reference");
    records(previous.intervals, runEntry, "previous run intervals");
    records(previous.exercises, entry => text(entry.name) && Array.isArray(entry.sets) && entry.sets.every(liftEntry), "previous exercise records");
  }
}

function validateRevisionDates(session) {
  requireRecord(calendarDate(session.trainingDate) && Array.isArray(session.editHistory),"training date");
  let date=session.trainingDate;
  for (let i=session.editHistory.length-1;i>=0;i--) {
    const changes=session.editHistory[i]?.changes;
    requireRecord(Array.isArray(changes),"revision changes");
    const dates=changes.filter(item=>item?.path==="trainingDate");
    if (dates.length) {
      const row=dates[0];
      requireRecord(dates.length===1 && calendarDate(row.before) && row.before!==row.after && row.after===date &&
        row.hadValue===true && row.hasValue===true && session.revisions?.[i]?.trainingDate===row.before,"audited training date");
      date=row.before;
    }
    const saved=session.revisions?.[i];
    requireRecord(saved && (saved.trainingDate===undefined || saved.trainingDate===date),"revision training date");
  }
}

function validateSession(session, sessions, status, programs, customRules, catalogue, workouts) {
  const named = session.snapshot?.workout;
  requireRecord(session.status === status && (named ? session.day === "Workout" : DAYS.includes(session.day)) && calendarDate(session.trainingDate)
    && timestamp(session.startedAt) && optional(session.timeZone,text) && text(session.planVersion) && ordinal(session.revision)
    && optional(session.transferId, validTransferId), "session identity");
  const program = session.snapshot?.program && programs.get(session.snapshot.program.id);
  const workout = named && workouts.get(named.id);
  requireRecord(!session.snapshot?.program || program, "session program reference");
  requireRecord(!named || workout, "session workout reference");
  const rules = workout ? namedSnapshotRules(session.snapshot, catalogue) : program ? customRules : VARIABLES;
  validateSnapshot(session.snapshot, program, rules, catalogue, workout);
  actualMeasurements(session.actual, session.snapshot);
  requireRecord(validChestDrafts(session), "chest press station draft");
  requireRecord(validSetEntries(session), "set entry draft");
  requireRecord(validLiveEffort(session), "live station draft");
  requireRecord(validDraftVariations(session), "exercise variation choice");
  requireRecord(validSwapUndo(session), "previous exercise choice");
  requireRecord(validSessionTargets(session), "session target adjustment");
  records(session.editHistory, entry => ordinal(entry.revision) && timestamp(entry.editedAt)
    && optional(entry.reason, string) && Array.isArray(entry.changes) && entry.changes.length > 0
    && entry.changes.every(change => object(change) && text(change.path)), "historical edit audit");
  requireRecord(session.editHistory.length === session.revision - 1
    && session.editHistory.every((entry, index) => entry.revision === index + 2), "historical edit revisions");
  validateRevisionDates(session);
  if (status === "finished") {
    requireRecord(timestamp(session.finishedAt), "session finish timestamp");
    sessionClose(session.close, sessions, program, rules, workout);
  } else {
    requireRecord(session.finishedAt == null && session.close == null && session.revision === 1, "unfinished session status");
  }
  const revisions = session.revisions ?? [];
  records(revisions, entry => ordinal(entry.revision), "preserved session revisions");
  requireRecord(revisions.length === session.revision - 1 && revisions.every((entry, index) => entry.revision === index + 1), "preserved revision sequence");
  for (const revision of revisions) {
    actualMeasurements(revision.actual, session.snapshot);
    sessionClose(revision.close, sessions, program, rules, workout);
  }
  if (session.inputs != null) {
    requireRecord(object(session.inputs) && Object.values(session.inputs).every(string), "draft input text");
  }
  const cursor = session.cursor;
  if (cursor != null) {
    const exercise = session.snapshot.exercises.find(item => item.id === cursor.exerciseId);
    const runCursor = cursor.view === "run" && optional(cursor.runEditor,
      id => session.snapshot.run.segments.some(segment => segment.id === id));
    requireRecord(object(cursor) && (runCursor || cursor.view === "tests"
      || (cursor.view === "exercise" && exercise && count(cursor.setIndex) && cursor.setIndex < exercise.setCount)), "draft cursor");
  }
  const plannedSets = new Set(session.snapshot.exercises.flatMap(exercise => exercise.sets.map(set => set.id)));
  if (session.restStartedFor != null) {
    requireRecord(Array.isArray(session.restStartedFor)
      && session.restStartedFor.every(id => plannedSets.has(id)) && unique(session.restStartedFor), "rest timer set references");
  }
  const timer = session.timer;
  if (timer != null) {
    const linked = timer.kind === "rest" ? plannedSets.has(timer.key) : session.snapshot.run.segments.some(segment =>
      ["warm-up", "interval", "recovery", "cool-down"].includes(timer.kind) && segment.id === timer.key && segment.kind === timer.kind);
    requireRecord(object(timer) && linked && positive(timer.plannedSeconds) && number(timer.startedAt)
      && number(timer.endsAt) && timer.endsAt >= timer.startedAt && optional(timer.skippedAt, number), "active timer");
  }
}

function programRules(state) {
  const customs = state.customExercises ?? [];
  records(customs, entry => /^custom-[1-9]\d*$/.test(entry.id) && text(entry.name) && entry.name.length <= 80
    && optional(entry.key, text)
    && string(entry.instruction) && entry.instruction.length <= 240
    && bool(entry.weighted) && ((entry.weighted && entry.equipment === "Weights"
      && Array.isArray(entry.load) && entry.load.length === 2 && entry.load[0] === "kg" && entry.load[1] === "per hand")
      || (!entry.weighted && entry.equipment === "Bodyweight" && entry.load === null))
    && Array.isArray(entry.days) && entry.days.length === DAYS.length && DAYS.every(day => entry.days.includes(day))
    && ordinal(entry.sets) && ordinal(entry.repsMin) && ordinal(entry.repsMax) && entry.repsMax >= entry.repsMin
    && count(entry.restMinS) && count(entry.restMaxS) && entry.restMaxS >= entry.restMinS, "custom exercise catalog");
  requireRecord(unique(customs.map(entry => entry.id)), "unique custom exercise IDs");
  requireRecord(unique(customs.map(entry => entry.key).filter(Boolean)), "unique custom exercise keys");
  const catalogue = exerciseCatalog(state);
  requireRecord(unique(customs.map(entry => entry.name.trim().toLowerCase())), "unique custom exercise names");
  const rules = new Map([["run-speed", VARIABLES.get("run-speed")], ...catalogue.flatMap(({id, name, key, load}) =>
    load ? [[id, {name, key, unit: load[0], basis: load[1]}]] : [])]);
  const list = state.programs ?? [];
  records(list, program => /^program-[1-9]\d*$/.test(program.id) && text(program.name)
    && ordinal(program.version) && program.pullUpPhase === 1 && optional(program.key, text)
    && optional(program.anchorDate, calendarDate), "custom program profiles");
  requireRecord(unique(list.map(program => program.id)), "unique program IDs");
  requireRecord(unique(list.map(program => program.key).filter(Boolean)), "unique program keys");
  for (const program of list) {
    try { validateProgramDays(program.days, catalogue); }
    catch { requireRecord(false, "custom program days"); }
    settings(program.variables, rules);
    const programmed = Object.values(program.days).flatMap(day => day.exercises.map(slot => slot.catalogId));
    const ids = new Set(program.variables.map(variable => variable.id));
    requireRecord(programmed.every(id => !rules.has(id) || ids.has(id)), "program variable assignments");
  }
  return {
    programs: new Map(list.map(program => [program.id, program])),
    rules, catalogue: new Map(catalogue.map(entry => [entry.id, entry])),
  };
}

function validateState(state) {
  requireRecord(object(state) && object(state.settings) && object(state.settings.variants)
    && [1, 2, 3].includes(state.settings.pullUpPhase) && optional(state.settings.selectedScoreStandard, standard => standard === SCORE_STANDARD)
    && optional(state.settings.theme, theme => ["dark", "light"].includes(theme))
    && optional(state.settings.localHintDismissed,bool)
    && optional(state.settings.autoRest,bool)
    && optional(state.settings.loadUnit, unit => ["kg", "lb"].includes(unit))
    && optional(state.settings.chestStackId, id => CHEST_STACK_IDS.includes(id))
    && optional(state.settings.language, language => ["en", "zh-CN"].includes(language))
    && optional(state.settings.onboardingComplete, bool)
    && ["flat-bench", "chest-press"].includes(state.settings.variants.chest)
    && ["back-squat", "goblet-squat"].includes(state.settings.variants.squat), "plan settings");
  settings(state.settings.variables);
  requireRecord(state.gymInventory === undefined || validGymInventory(state.gymInventory),"gym inventory");
  const {programs, rules, catalogue} = programRules(state);
  const named = state.workouts ?? [];
  const entries = [...catalogue.values()];
  records(named, workout => {
    try { return Boolean(validateStoredWorkout(workout, entries)); }
    catch { return false; }
  }, "saved workouts");
  requireRecord(unique(named.map(({id}) => id)), "unique workout IDs");
  const workouts = new Map(named.map(workout => [workout.id, workout]));
  requireRecord(optional(state.settings.programId, id => id === DEFAULT_PROGRAM_ID || programs.has(id)), "selected program");
  requireRecord(Array.isArray(state.sessions) && optional(state.draft, object) && object(state.suggestionStates)
    && ordinal(state.nextSessionNumber) && optional(state.anchorDate, calendarDate), "workout index");
  requireRecord(state.pausedDrafts === undefined || Array.isArray(state.pausedDrafts), "paused workouts");
  const drafts = [...(state.draft ? [state.draft] : []), ...(state.pausedDrafts ?? [])];
  const sessions = new Map();
  for (const session of [...state.sessions, ...drafts]) {
    requireRecord(object(session) && ordinal(session.number) && session.id === `session-${session.number}`
      && session.number < state.nextSessionNumber && !sessions.has(session.id), "unique session IDs");
    sessions.set(session.id, session);
  }
  requireRecord(unique([...sessions.values()].map(session => session.transferId).filter(Boolean)), "unique workout transfer IDs");
  if (state.calendarSlots !== undefined) {
    const linked = new Map([...sessions.values()].filter(session=>session.transferId).map(session=>[session.transferId,session]));
    records(state.calendarSlots, slot => text(slot.id) && slot.id.length <= 100 && workouts.has(slot.workoutId)
      && calendarDate(slot.date) && slot.date >= "0001-01-01" && optional(slot.originalDate,calendarDate)
      && (slot.seriesId === undefined ? slot.weeks === undefined && slot.occurrence === undefined :
        text(slot.seriesId) && slot.seriesId.length <= 100 && ordinal(slot.weeks) && slot.weeks >= 2 && slot.weeks <= 52 &&
        ordinal(slot.occurrence) && slot.occurrence <= slot.weeks)
      && (slot.sessionTransferId === undefined || (validTransferId(slot.sessionTransferId)
        && linked.get(slot.sessionTransferId)?.snapshot?.workout?.id === slot.workoutId)), "training calendar slots");
    requireRecord(unique(state.calendarSlots.map(slot=>slot.id)) &&
      unique(state.calendarSlots.map(slot=>slot.sessionTransferId).filter(Boolean)), "unique training calendar links");
    const series = new Map();
    for (const slot of state.calendarSlots.filter(row=>row.seriesId)) {
      const block = series.get(slot.seriesId) ?? {workoutId:slot.workoutId,weeks:slot.weeks,occurrences:new Set()};
      requireRecord(block.workoutId === slot.workoutId && block.weeks === slot.weeks && !block.occurrences.has(slot.occurrence),
        "weekly calendar series");
      block.occurrences.add(slot.occurrence);
      series.set(slot.seriesId,block);
    }
  }
  for (const session of state.sessions) {
    validateSession(session, sessions, "finished", programs, rules, catalogue, workouts);
    if (session.snapshot.workout) continue;
    const program = snapshotProgramId(session);
    requireRecord(calendarDate(program === DEFAULT_PROGRAM_ID ? state.anchorDate : programs.get(program)?.anchorDate), "training cycle anchor");
  }
  for (const session of drafts) validateSession(session, sessions, "draft", programs, rules, catalogue, workouts);
  records(state.painReports, entry => text(entry.id) && painReport(entry, sessions), "pain report links");
  requireRecord(unique(state.painReports.map(({id}) => id)), "unique pain report IDs");
  records(state.weekDecisions, entry => ordinal(entry.week) && decision(entry)
    && optional(entry.programId, id => programs.has(id))
    && optional(entry.sessionId, id => sessions.get(id)?.status === "finished"
      && snapshotProgramId(sessions.get(id)) === (entry.programId ?? DEFAULT_PROGRAM_ID)), "weekly decisions");
  records(state.baselineTests, testSummary, "baseline test results");
  records(state.independentTests, entry => {
    if (!text(entry.id) || !calendarDate(entry.date)
      || !optional(entry.summary, summary => object(summary) && testSummary(summary))
      || !optional(entry.recommendation, value => object(value) && recommendation(value))) return false;
    records(entry.rows, testAttempt, "independent test attempts");
    return entry.rows.length > 0;
  }, "independent tests");
  requireRecord(unique(state.independentTests.map(({id}) => id)), "unique independent test IDs");
  const knownRecommendations = new Set([
    ...state.sessions.flatMap(session => [
      ...session.close.recommendations,
      ...(session.revisions ?? []).flatMap(revision => revision.close.recommendations),
    ]),
    ...state.weekDecisions.map(entry => entry.recommendation).filter(Boolean),
    ...state.independentTests.map(entry => entry.recommendation).filter(Boolean),
  ].map(({id}) => id));
  requireRecord(Object.entries(state.suggestionStates).every(([id, entry]) => knownRecommendations.has(id)
    && object(entry) && DECISION_STATUSES.includes(entry.status) && timestamp(entry.date)), "recommendation decision links");
  records(state.variableHistory, entry => {
    const applicable = entry.programId == null ? VARIABLES : rules;
    return timestamp(entry.date) && optional(entry.programId, id => programs.has(id)) && (
      entry.variableId === "pull-up-phase" ? [1, 2, 3].includes(entry.before) && [1, 2, 3].includes(entry.after)
        : object(entry.before) && object(entry.after) && setting(entry.before, applicable) && setting(entry.after, applicable)
          && entry.before.id === entry.variableId && entry.after.id === entry.variableId
    );
  }, "variable changes");
  requireRecord(validRequests(state),"private coaching requests");
  requireRecord(validFeedback(state),"saved advice and decisions");
  requireRecord(validOrigins(state),"target origins");
  if(state.startOrigins!==undefined) {
    const sessions=new Map([...state.sessions,...(state.pausedDrafts??[]),state.draft].filter(Boolean).map(s=>[s.transferId,s]));
    const seen=new Set();
    records(state.startOrigins,row=>{
      const session=sessions.get(row.transferId);
      const exercise=session?.snapshot.exercises.find(ex=>ex.id===row.itemId);
      const key=JSON.stringify([row.transferId,row.itemId,row.field]);
      if(!exercise || !text(row.transferId) || seen.has(key) || Object.keys(row).length!==6 ||
        session.snapshot.workout?.id!==row.workoutId || session.snapshot.workout?.version!==row.version) return false;
      seen.add(key);
      return originsFor(state,session,exercise).some(({origin})=>origin.decisionId===row.decisionId && origin.field===row.field);
    },"session target references");
  }
  return state;
}

function parseJSON(json) {
  if (!string(json)) throw new TypeError("Choose a JSON backup file.");
  return JSON.parse(json, (key, value) => {
    requireRecord(!["__proto__", "prototype", "constructor"].includes(key), "unsupported object key");
    return value;
  });
}

// Last-resort local preservation of an existing device record that fails the
// current reader. Never accept this diagnostic envelope as a restorable backup.
export function encodeRecoveryCopy(state) {
  return JSON.stringify({format:"workout-tracker-recovery",version:1,state},null,2)+"\n";
}

function needsCurrentReader(state) {
  return [state?.draft,...(Array.isArray(state?.pausedDrafts)?state.pausedDrafts:[])].some(item=>
    item?.ui?.setEntries!=null || item?.ui?.liveEffort?.uncertain===true ||
    Object.values(item?.ui?.chestPress ?? {}).some(set=>set?.uncertain===true || set?.interrupted===true));
}

const dated=session=>Array.isArray(session?.editHistory) && session.editHistory.some(edit=>
  Array.isArray(edit?.changes) && edit.changes.some(change=>change?.path==="trainingDate"));
function backupVersion(state) {
  if(state?.startOrigins!==undefined || Array.isArray(state?.coachFeedback) && state.coachFeedback.some(row=>row?.rebound)) return 7;
  if (state?.coachOrigins!==undefined || Array.isArray(state?.coachDecisions) && state.coachDecisions.some(d=>d?.mapping) ||
      Array.isArray(state?.coachRequests) && state.coachRequests.some(r=>r?.preferences?.protocol) ||
      Array.isArray(state?.coachReviews) && state.coachReviews.some(review=>Array.isArray(review?.choices) &&
        review.choices.some(c=>c?.edit || Array.isArray(c?.rows) && c.rows.some(r=>r?.source)))) return 6;
  if (state?.coachFeedback!==undefined) return 5;
  if (state?.coachRequests!==undefined) return 4;
  if (Array.isArray(state?.sessions) && state.sessions.some(dated)) return 3;
  return needsCurrentReader(state) ? 2 : BACKUP_VERSION;
}
const fileVersion=session=>dated(session) ? 2 : TRANSFER_VERSION;

export function encodeBackup(state) {
  validateState(state);
  const version=backupVersion(state);
  return JSON.stringify({format: FORMAT, version, state}, null, 2) + "\n";
}

export function decodeBackup(json) {
  const envelope = parseJSON(json);
  requireRecord(object(envelope) && envelope.format === FORMAT &&
    envelope.version === backupVersion(envelope.state), "backup version");
  return validateState(envelope.state);
}

// JSON object keys can be reordered when someone moves a backup between tools.
// Array order is meaningful for plan items, set records and edit history.
function sameBackupValue(a,b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i=0;i<a.length;i++) if (!sameBackupValue(a[i] ?? null,b[i] ?? null)) return false;
    return true;
  }
  // JSON.stringify omits optional undefined object properties from the exported file.
  const keys = Object.keys(a).filter(key=>a[key] !== undefined);
  return keys.length === Object.keys(b).filter(key=>b[key] !== undefined).length &&
    keys.every(key => Object.hasOwn(b,key) && sameBackupValue(a[key],b[key]));
}

function backupSessions(state) {
  return [...state.sessions.map(record => ({status:"finished",record})),
    ...(state.draft ? [{status:"active",record:state.draft}] : []),
    ...(state.pausedDrafts ?? []).map(record => ({status:"paused",record}))];
}

export function inspectBackup(local, incoming) {
  const groups = {removed:[], changed:[], added:[], identical:[]};
  function compare(kind, before, after, identity) {
    const remaining = new Map(before.map(row => [identity(row),row]));
    for (const row of after) {
      const id = identity(row), old = remaining.get(id);
      remaining.delete(id);
      const group = old == null ? "added" : sameBackupValue(old,row) ? "identical" : "changed";
      groups[group].push({kind,before:old,after:row});
    }
    for (const old of remaining.values()) groups.removed.push({kind,before:old});
  }
  compare("plan",local.workouts ?? [],incoming.workouts ?? [],row => row.id);
  compare("calendar",local.calendarSlots ?? [],incoming.calendarSlots ?? [],row => row.id);
  // Older program and exercise files may have only a device-local ID.
  const catalogueId = row => row.key ? "key:"+row.key : "legacy:"+row.id;
  compare("program",local.programs ?? [],incoming.programs ?? [],catalogueId);
  compare("exercise",local.customExercises ?? [],incoming.customExercises ?? [],catalogueId);
  const sessions = backupSessions(incoming);
  compare("session",backupSessions(local),sessions,row => transferId(row.record));
  const dates = sessions.map(row => row.record.trainingDate).sort();
  const otherChanges = ["startOrigins","coachFeedback","coachReviews","coachDecisions","coachOrigins","coachRequests","gymInventory","settings","baselineTests","independentTests","painReports","weekDecisions",
    "suggestionStates","variableHistory","anchorDate","nextSessionNumber"].filter(key=>!sameBackupValue(local[key],incoming[key]));
  return {groups,firstDate:dates[0],lastDate:dates.at(-1),otherChanges};
}

function replaceContents(state, replacement) {
  for (const key of Object.keys(state)) delete state[key];
  return Object.assign(state, replacement);
}

export function replaceState(state, restored) {
  const ready = decodeBackup(encodeBackup(restored));
  return replaceContents(state, ready);
}

export function resetState(state) {
  return replaceContents(state, createState());
}

function validTransferId(id) {
  return text(id) && id.length <= 255 && !/\s/.test(id);
}

export function encodeWorkoutTransfer(session) {
  requireRecord(session?.status === "finished" && validTransferId(transferId(session)), "finished workout transfer");
  return JSON.stringify({format: WORKOUT_TRANSFER, version: fileVersion(session), sourceId: transferId(session), session}, null, 2) + "\n";
}

export function inspectWorkoutTransfer(state, json) {
  let envelope;
  try { envelope=parseJSON(json); }
  catch (error) {
    if (error instanceof SyntaxError) throw new RangeError("Invalid workout backup or edit: workout transfer JSON.");
    throw error;
  }
  requireRecord(object(envelope) && envelope.format === WORKOUT_TRANSFER && envelope.version === fileVersion(envelope.session)
    && validTransferId(envelope.sourceId), "workout transfer version or ID");
  const source = envelope.session;
  requireRecord(object(source) && source.status === "finished" && source.id === `session-${source.number}`
    && ordinal(source.number) && ordinal(source.revision) && timestamp(source.finishedAt)
    && envelope.sourceId === transferId(source), "finished workout transfer");
  const workout = (state.workouts ?? []).find(row => row.id === source.snapshot?.workout?.id);
  validateRevisionDates(source);
  validateTransferContent(source,programRules(state),workout);
  if ([...state.sessions, ...(state.pausedDrafts ?? []), ...(state.draft ? [state.draft] : [])]
    .some(session => transferId(session) === envelope.sourceId)) return null;
  return source;
}

export function importWorkoutTransfer(state, json) {
  const source = inspectWorkoutTransfer(state,json);
  if (!source) return null;
  const next = structuredClone(state);
  const session = appendTransferredSession(next,source);
  validateState(next);
  replaceContents(state, next);
  return session;
}

function validateTransferContent(source,{programs,rules,catalogue},workout) {
  const originProgram = source.snapshot?.program;
  const program = originProgram && programs.get(originProgram.id);
  if (originProgram && !(program && (originProgram.key
    ? originProgram.key === program.key : originProgram.name === program.name))) {
    throw new RangeError("Restore a backup that includes this workout’s program before importing the workout.");
  }
  if (source.snapshot?.workout && !workout) {
    throw new RangeError("Restore a backup that includes this workout before importing the session.");
  }
  const variableRules = workout ? namedSnapshotRules(source.snapshot, catalogue) : program ? rules : VARIABLES;
  validateSnapshot(source.snapshot, program, variableRules, catalogue, workout);
  actualMeasurements(source.actual, source.snapshot);
  const validateTransferClose = close => {
    requireRecord(object(close), "transferred closing variables");
    settings(close.variables, variableRules, Boolean(workout));
  };
  validateTransferClose(source.close);
  records(source.revisions ?? [], revision => {
    actualMeasurements(revision.actual, source.snapshot);
    validateTransferClose(revision.close);
    return ordinal(revision.revision);
  }, "transferred revisions");
}

function appendTransferredSession(next,source) {
  const number = next.nextSessionNumber++;
  const session = {
    ...source, id: `session-${number}`, number, transferId: transferId(source),
    close: null,
  };
  session.close = buildSessionClose(next, session, {historyOnly:true});
  session.close.variables = source.close.variables;
  if (source.revisions?.length) session.revisions = source.revisions.map(revision => {
    const close = buildSessionClose(next, {...session, trainingDate:dateAtRevision(session,revision.revision), actual:revision.actual, revision:revision.revision}, {historyOnly:true});
    close.variables = revision.close.variables;
    close.recommendations = close.recommendations.map(entry => ({
      ...entry, id: `${entry.id}-imported-r${revision.revision}`, status: "superseded",
    }));
    return {...revision, close};
  });
  next.sessions.push(session);
  next.sessions.sort(compareSessions);
  return session;
}

// Import may assign another local session number and recompute comparisons.
// User-entered measurements, notes, original targets and audit edits still
// distinguish an identical transfer from a competing version.
function transferRecording({id,number,transferId:identity,close,revisions,...record}) {
  return {...record,variables:close?.variables,
    revisions:(revisions ?? []).map(({close,...revision}) => ({...revision,variables:close?.variables}))};
}

export function inspectFinishedAdditions(local,backup) {
  const localRecords = new Map(backupSessions(local).map(({record}) => [transferId(record),record]));
  const localPlans = new Map((local.workouts ?? []).map(plan => [plan.id,plan]));
  const backupPlans = new Map((backup.workouts ?? []).map(plan => [plan.id,plan]));
  const context = programRules(local);
  return backup.sessions.map(session => {
    const id = transferId(session);
    const existing = localRecords.get(id);
    if (existing) {
      const same = existing.status === "finished" && sameBackupValue(transferRecording(existing),transferRecording(session));
      return {id,session,status:same ? "identical" : "conflict"};
    }
    const planId = session.snapshot.workout?.id;
    const localPlan = localPlans.get(planId);
    const requiredPlan = !localPlan && backupPlans.get(planId);
    try {
      if (requiredPlan) {
        // Only stage a missing template whose custom catalogue items have the
        // same identity and load definition on both devices.
        for (const {catalogId} of requiredPlan.items.filter(item => item.catalogId.startsWith("custom-"))) {
          const incoming = backup.customExercises?.find(entry => entry.id === catalogId);
          const here = context.catalogue.get(catalogId);
          requireRecord(incoming && here && incoming.key === here.key && incoming.name === here.name &&
            sameBackupValue(incoming.load,here.load),"custom exercise dependency");
        }
        validateStoredWorkout(requiredPlan,[...context.catalogue.values()]);
      }
      validateTransferContent(session,context,localPlan || requiredPlan);
      return {id,session,status:"ready",requiredPlan};
    } catch (error) {
      if (!(error instanceof RangeError || error.name === "BackupError")) throw error;
      return {id,session,status:"unavailable"};
    }
  });
}

export function addFinishedFromBackup(state,backup,selectedIds) {
  requireRecord(Array.isArray(selectedIds) && unique(selectedIds) && selectedIds.length,"selected finished workouts");
  const selected = new Set(selectedIds);
  const rows = inspectFinishedAdditions(state,backup).filter(row => selected.has(row.id));
  requireRecord(rows.length === selected.size && rows.every(row => ["ready","identical"].includes(row.status)),
    "selected workouts changed or have unavailable dependencies");
  const ready = rows.filter(row => row.status === "ready").sort((a,b) => compareSessions(a.session,b.session));
  if (!ready.length) return 0;
  const next = structuredClone(state);
  for (const {session,requiredPlan} of ready) {
    if (requiredPlan && !next.workouts?.some(plan => plan.id === requiredPlan.id))
      (next.workouts ??= []).push({...structuredClone(requiredPlan),archived:true});
    appendTransferredSession(next,structuredClone(session));
  }
  validateState(next);
  replaceContents(state,next);
  return ready.length;
}

function auditChanges(before, after, path = "actual") {
  if (Object.is(before, after)) return [];
  if ((object(before) && object(after)) || (Array.isArray(before) && Array.isArray(after))) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].flatMap(key => auditChanges(before[key], after[key], `${path}.${key}`));
  }
  return [{
    path, before: before === undefined ? null : structuredClone(before),
    after: after === undefined ? null : structuredClone(after),
    hadValue: before !== undefined, hasValue: after !== undefined,
  }];
}

export function editSession(state, id, actual, {reason = "", now = new Date(), supersedeReportId=null, trainingDate} = {}) {
  const index = state.sessions.findIndex(item => item.id === id);
  if (index < 0) throw new RangeError("Choose a finished workout to edit.");
  const before = state.sessions[index];
  requireRecord(optional(reason, string), "edit reason");
  const corrected = structuredClone(actual);
  actualMeasurements(corrected, before.snapshot);
  for(const entry of corrected.exercises) for(const set of entry.sets) {
    if(!conflictingObservation(set)) continue;
    const prior=before.actual.exercises.find(item=>item.exerciseId===entry.exerciseId)?.sets.find(row=>row.ordinal===set.ordinal);
    requireRecord(JSON.stringify(prior)===JSON.stringify(set),"contradictory set observations");
  }
  const changes = auditChanges(before.actual, corrected);
  if (trainingDate!==undefined && trainingDate!==before.trainingDate) {
    requireRecord(validTrainingDate(trainingDate,localDate(now)),"training date");
    changes.push(...auditChanges(before.trainingDate,trainingDate,"trainingDate"));
  }
  const correctingPain = changes.some(change=>change.path.startsWith("actual.pain."));
  if (correctingPain) requireRecord(reason?.trim(), "reason for changed pain report");
  if (supersedeReportId != null) {
    requireRecord(correctingPain && linkedPainIssues(state,before).some(item=>item.id===supersedeReportId)
      && !(corrected.pain.reported === true && (corrected.pain.location?.trim() || "Location not recorded").toLowerCase() ===
        state.painReports.find(item=>item.id===supersedeReportId).location.trim().toLowerCase()), "related open report");
  }
  if (changes.length === 0) return before;
  const at = now.toISOString();
  const next = structuredClone(state);
  const session = next.sessions[index];
  const prior = {revision: session.revision, actual: session.actual, close: structuredClone(session.close)};
  if (trainingDate!==undefined && trainingDate!==session.trainingDate) {
    prior.trainingDate=session.trainingDate;
    session.trainingDate=trainingDate;
  }
  (session.revisions ??= []).push(prior);
  session.revision += 1;
  session.actual = corrected;
  if (session.inputs) {
    if (prior.trainingDate!==undefined) delete session.inputs.trainingDate;
    for(const key of ["effort","bodyweightKg"]) if(corrected[key]!==prior.actual[key]) delete session.inputs[key];
  }
  session.editHistory.push({revision: session.revision, at, editedAt: at, changes, ...(reason?.trim() ? {reason: reason.trim()} : {})});
  if (supersedeReportId != null) Object.assign(next.painReports.find(item=>item.id===supersedeReportId), {
    supersededAt:at, supersededRevision:session.revision, supersededReason:reason.trim()
  });
  next.sessions.sort(compareSessions);
  reconsiderSession(next, session, prior, now);
  validateRevisionDates(session);
  replaceContents(state, next);
  return session;
}

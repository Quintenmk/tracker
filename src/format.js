const header = "Workout log from my tracker. Please review and advise.";
const missing = "Not recorded";
const separator = " · ";
const smallNumbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const testNames = {
  "1000m": "1000 m run",
  "pull-ups": "Strict pull-ups",
  "long-jump": "Standing long jump",
  "sprint-50m": "50 m sprint"
};

function titleCase(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : missing;
}

function measure(value, unit, fallback = missing) {
  return value == null ? fallback : `${value} ${unit}`;
}

function parts(...values) {
  return values.filter(Boolean).join(separator);
}

function list(lines) {
  return lines.map(line => `- ${line}`).join("\n");
}

function words(items) {
  if (items.length < 2) return items[0] ?? "";
  if (items.length === 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function seconds(value) {
  if (value == null) return missing;
  return value % 60 === 0 && value > 0 ? `${value / 60} min` : `${value} s`;
}

function durationRange({ min, max }) {
  if (min === max) return seconds(min);
  if (min % 60 === 0 && max % 60 === 0) return `${min / 60}–${max / 60} min`;
  return `${min}–${max} s`;
}

function countRange({ min, max }) {
  return min === max ? String(min) : `${min}–${max}`;
}

function loadText(load, fallback = missing) {
  if (load?.value == null) return fallback;
  return [load.value, load.unit, load.basis].filter(value => value != null && value !== "").join(" ");
}

function testText(result, selectedScoreStandard) {
  const name = result.name ?? result.event ?? testNames[result.kind] ?? "Test";
  const elapsed = result.elapsedS ?? result.durationS;
  const reps = result.strictReps ?? result.reps;
  const measured = result.result ?? (
    elapsed != null ? `${elapsed} s` :
    reps != null ? measure(reps, "reps") :
    result.distanceCm != null ? measure(result.distanceCm, "cm") :
    result.value != null ? measure(result.value, result.unit ?? "") : missing
  );
  const score = selectedScoreStandard && result.score != null ? `Score ${result.score}` : null;
  const status = result.status === "skipped" ? "Skipped" : result.valid === false ? "Invalid" : null;
  return parts(`${name} — ${measured}`, result.date ?? result.trainingDate, result.venue, status, score, score && result.grade);
}

function contextLines(session) {
  const { actual, close } = session;
  const context = close?.context ?? {};
  const week = context.weekInCycle ?? close?.weeklyRun?.week ?? 1;
  const continuous = Number.isInteger(context.weekNumber) && context.weekNumber > 0;
  const previous = context.previousClosedWeekRunDecision;
  const latestTests = context.latestTests ?? [];
  const lines = [
    continuous
      ? "Program — Push/Pull/Legs, three sessions suggested each week. Regular sessions start with 4 × 400 m at run speed, 1% incline."
      : "Program — 3 days/week (Push/Pull/Legs), each starting with 4 × 400 m at run speed, 1% incline.",
    parts(continuous ? `Training week ${context.weekNumber}` : `Week ${week} of the 4-week cycle`,
      context.testWeek ? "Test week" : "Regular week"),
    ...(latestTests.length
      ? latestTests.map(test => `Latest test — ${testText(test, context.selectedScoreStandard)}`)
      : ["Latest tests — No tests recorded yet"]),
    `Session effort — ${actual.effort == null ? missing : `${actual.effort}/10`}`,
    `Bodyweight — ${measure(actual.bodyweightKg, "kg")}`
  ];
  for (const report of context.openPainReports ?? []) {
    if (report.settledDate) continue;
    lines.push(`Open pain report: ${report.location || "location not recorded"} since session #${report.sourceNumber} (${report.sourceDate}), not marked settled`);
  }
  if (previous) {
    const change = previous.status === "blocked" ? "Increase blocked" : "Increase qualified";
    const qualified = smallNumbers[previous.qualifyingSessions] ?? String(previous.qualifyingSessions);
    const finished = smallNumbers[previous.finishedSessions] ?? String(previous.finishedSessions);
    const tally = `${titleCase(qualified)} of ${finished} finished runs qualified.`;
    const evidence = previous.contextEvidence ?? previous.evidence?.replace("included a modified run", "had a modified run");
    lines.push([`Week ${previous.week} run decision — ${change} on ${previous.evaluatedAt.slice(0, 10)}.`, tally, evidence].filter(Boolean).join(" "));
  }
  return list(lines);
}

function describeNumbers(numbers) {
  const min = numbers[0];
  const max = numbers.at(-1);
  if (numbers.length > 1 && max - min + 1 === numbers.length) return `${min}–${max}`;
  return words(numbers.map(String));
}

function segmentScope(segments, lowercase = false) {
  const descriptions = [];
  for (const segment of segments) {
    if (descriptions.some(item => item.kind === segment.kind)) continue;
    const ordinals = segments.filter(item => item.kind === segment.kind).map(item => item.ordinal);
    const labels = {
      "warm-up": "warm-up",
      "cool-down": "cool-down",
      interval: ordinals.length === 1 ? "interval" : "intervals",
      recovery: ordinals.length === 1 ? "recovery" : "recoveries",
      test: "1000 m test"
    };
    const name = labels[segment.kind] ?? segment.kind;
    descriptions.push({
      kind: segment.kind,
      label: segment.ordinal != null ? `${name} ${describeNumbers(ordinals)}` : name
    });
  }
  const result = words(descriptions.map(item => item.label));
  return lowercase ? result : titleCase(result);
}

function runPlanText(plan) {
  const segments = plan.segments ?? [];
  const intervals = segments.filter(segment => segment.kind === "interval");
  const interval = intervals[0];
  const warmup = segments.find(segment => segment.kind === "warm-up");
  const recovery = segments.find(segment => segment.kind === "recovery");
  const cooldown = segments.find(segment => segment.kind === "cool-down");
  const incline = plan.inclinePct == null ? "" : ` at ${plan.inclinePct}% incline`;
  const prescription = interval
    ? `${intervals.length} × ${measure(interval.distanceM, "m")} @ ${measure(interval.speedKmh, "km/h", "speed not set")} on a treadmill${incline}.`
    : `1000 m test on a treadmill${incline} or a track.`;
  const support = [];
  if (warmup) {
    const speed = warmup.speedRangeKmh ? ` @ ${countRange(warmup.speedRangeKmh)} km/h` : "";
    support.push(`warm up ${seconds(warmup.durationS)}${speed}`);
  }
  if (recovery) {
    const speed = recovery.approxSpeedKmh == null ? "" : ` @ about ${recovery.approxSpeedKmh} km/h`;
    support.push(`walk ${seconds(recovery.durationS)}${speed} between intervals`);
  }
  if (cooldown) {
    const duration = cooldown.durationRangeS ? durationRange(cooldown.durationRangeS) : seconds(cooldown.durationS);
    support.push(`cool down with a ${duration} walk`);
  }
  const instructions = support.length === 3
    ? `${support[0]}, ${support[1]}, and ${support[2]}`
    : words(support);
  return `Planned — ${prescription}${instructions ? ` ${titleCase(instructions)}.` : ""}`;
}

function speedText(segment) {
  return segment.speedKmh == null ? "" : ` @ ${segment.speedKmh} km/h`;
}

function inclineText(segment) {
  return segment.inclinePct == null ? null : `${segment.inclinePct}% incline`;
}

function intervalObservations(segment) {
  const observations = [
    ["stopped", "stop", "stopped"],
    ["slowed", "slowdown", "slowed"],
    ["heldRails", "rail hold", "held the rails"]
  ];
  const negative = observations.filter(([key]) => segment[key] === false);
  const texts = observations.filter(([key]) => segment[key] === true).map(([, , actual]) => actual);
  if (negative.length === 3) return "no stop, slowdown or rail hold";
  if (negative.length) texts.push(`no ${words(negative.map(([, term]) => term))}`);
  return texts.length ? texts.join(", ") : null;
}

function segmentResultText(planned, actual) {
  const scope = segmentScope([planned]);
  if (!actual) return parts(scope, missing);
  if (actual.status === "skipped") return `${parts(scope, "Skipped")}${actual.reason ? ` — ${actual.reason}` : ""}`;
  const isInterval = planned.kind === "interval";
  const isTest = planned.kind === "test";
  const elapsed = actual.elapsedS ?? actual.durationS;
  const duration = elapsed == null ? null : seconds(elapsed);
  const headline = isInterval ? `${measure(actual.distanceM, "m", "Distance not recorded")} @ ${measure(actual.speedKmh, "km/h", "speed not recorded")}` :
    isTest ? parts(duration, actual.location ?? actual.venue) :
      duration ? `${duration} ${actual.activity?.toLowerCase() || (planned.kind === "warm-up" ? "jog" : "walk")}${speedText(actual)}` :
        actual.speedKmh == null ? missing : measure(actual.speedKmh, "km/h");
  const detail = parts(
    headline || missing,
    inclineText(actual) ?? (isInterval ? "incline not recorded" : null),
    isInterval && duration,
    isInterval && intervalObservations(actual),
    isTest && actual.distanceM != null && measure(actual.distanceM, "m"),
    actual.reason
  );
  return `${parts(scope, titleCase(actual.status))} — ${detail}`;
}

function runLines(plan, result = {}) {
  const blocks = [runPlanText(plan)];
  const segments = plan.segments ?? [];
  if (result.status === "skipped" && (!result.scope || result.scope === "whole-run")) {
    return [...blocks, `Skipped whole run (${segmentScope(segments, true)})${result.reason ? ` — ${result.reason}` : ""}`];
  }
  if (result.status && result.status !== "not-recorded" && result.status !== "missing") blocks.push(`**${titleCase(result.status)}**`);

  const actuals = new Map((result.segments ?? []).map(segment => [segment.plannedSegmentId, segment]));
  const replacement = result.replacement;
  const replaced = new Set((replacement?.covers ?? []).filter(id => !actuals.has(id)));
  const ids = result.asPlannedConfirmation?.confirmed ? result.asPlannedConfirmation.plannedSegmentIds ?? [] : [];
  const confirmed = new Set(ids.filter(id => !actuals.has(id) && !replaced.has(id)));
  const auxiliary = segments.filter(segment => ["warm-up", "recovery", "cool-down"].includes(segment.kind));
  const confirmAll = auxiliary.length > 0 && auxiliary.every(segment => confirmed.has(segment.id));
  if (confirmAll) {
    const caption = auxiliary.some(segment => segment.kind === "recovery")
      ? "Warm-up, recoveries, cool-down" : segmentScope(auxiliary);
    blocks.push(`${caption}: as planned (confirmed)`);
  }

  const items = [];
  let describedConfirmed = confirmAll;
  let describedReplacement = false;
  for (const segment of segments) {
    if (confirmed.has(segment.id)) {
      if (!describedConfirmed) {
        items.push(`${segmentScope(segments.filter(item => confirmed.has(item.id)))}: as planned (confirmed)`);
        describedConfirmed = true;
      }
    } else if (replaced.has(segment.id)) {
      if (!describedReplacement) {
        const scope = segmentScope(segments.filter(item => replaced.has(item.id)));
        const activity = replacement.activity?.toLowerCase() ?? "activity";
        const detail = parts(`${seconds(replacement.durationS)} ${activity}${speedText(replacement)}`, inclineText(replacement));
        items.push(`${parts(scope, "Modified")} — Replaced with ${detail}.${replacement.reason ? ` ${replacement.reason}` : ""}`);
        describedReplacement = true;
      }
    } else {
      items.push(segmentResultText(segment, actuals.get(segment.id)));
    }
  }
  if (items.length) blocks.push(list(items));
  return blocks;
}

export function targetText(exercise) {
  const { kind, reps, restS, target, setCount } = exercise;
  const load = loadText(target, "not set");
  const rest = restS ? `${durationRange(restS)} rest` : null;
  if (kind === "hold") return parts(`${setCount} × 1 hold at ${load}`, rest);
  const count = reps ? `${countRange(reps)} reps` : "max strict reps";
  const side = exercise.sideUnit ? ` per ${exercise.sideUnit}` : "";
  const sets = `${setCount} × ${count}${side}`;
  const loading = target || exercise.variableId ? `${sets} at ${load}` : parts(sets, "bodyweight");
  const loweringTarget = exercise.loweringS ?? exercise.timeRangeS;
  const lowering = loweringTarget == null ? null : (
    typeof loweringTarget === "number" ? `${loweringTarget} s lowering` : `${durationRange(loweringTarget)} lowering`
  );
  return parts(loading, rest, lowering);
}

function sideResult(label, side, hasLoad) {
  if (side?.status === "skipped") return `${label} skipped${side.reason ? ` (${side.reason})` : ""}`;
  if (!side || (side.reps == null && side.load?.value == null)) return `${label} not recorded`;
  const reps = measure(side.reps, "reps", "reps not recorded");
  const load = hasLoad || side.load ? `${loadText(side.load, "load not recorded")} × ` : "";
  return `${label} ${load}${reps}`;
}

function setMetrics(result, plan, entry) {
  const reps = measure(result.reps, "reps", "reps not recorded");
  if (plan.kind === "hold") {
    const form = result.formBreakFlag ? "form break" :
      entry.formConfirmation === true ? "clean form" : "form not recorded";
    return parts(measure(result.holdS, "s", "hold not recorded"), result.loweringS != null && `${result.loweringS} s lowering`, form);
  }
  if (plan.kind === "sided") {
    const hasLoad = Boolean(plan.variableId);
    return parts(sideResult("Left", result.sides?.left, hasLoad), sideResult("right", result.sides?.right, hasLoad));
  }
  if (plan.kind === "jumps") {
    const flags = (result.landingFlags ?? []).map(flag => `jump ${flag.jump} ${flag.kind}${flag.stability ? ` and ${flag.stability}` : ""}`);
    const confirmed = entry.landingConfirmation === true
      ? flags.length ? "other landings soft and stable" : "all landings soft and stable"
      : "landing confirmation not recorded";
    return parts(`${measure(result.heightCm, "cm", "height not recorded")} × ${reps}`, ...flags, confirmed);
  }
  if (plan.kind === "assisted" && !result.load) {
    const assistance = measure(result.assistanceKg, "kg assistance", "assistance not recorded");
    const count = result.qualifyingReps == null ? null : `${result.qualifyingReps} clean`;
    const lowering = result.loweringS == null ? null : `${result.loweringS} s lowering`;
    return parts(`${assistance} × ${reps}`, [count, lowering].filter(Boolean).join(" with "));
  }
  if (plan.kind === "negatives") {
    const negatives = (result.negatives ?? []).map((rep, index) => {
      const form = rep.formClean === true ? "clean form" : rep.formClean === false ? "form break" : "form not recorded";
      return `rep ${index + 1} ${measure(rep.loweringS, "s", "lowering not recorded")} (${form})`;
    });
    return parts(reps, ...negatives);
  }
  if (result.load || plan.variableId) return `${loadText(result.load, "load not recorded")} × ${reps}`;
  return parts(reps, "bodyweight");
}

export function setLine(ordinal, result, plan, entry, history) {
  const isMissing = !result?.status || ["not-recorded", "missing"].includes(result.status);
  const title = parts(`Set ${ordinal}`, isMissing ? missing : titleCase(result.status));
  if (isMissing) return title;
  if (result.status === "skipped") return `${title}${result.reason ? ` — ${result.reason}` : ""}`;
  const actualExercise = result.exercise && result.exercise !== plan.name ? `${plan.name} → ${result.exercise}` : null;
  const method = history && result.method === "done-as-planned" ? "Done as planned" : null;
  return `${title} — ${parts(actualExercise, setMetrics(result, plan, entry), result.reason, method)}`;
}

function exerciseBlocks(session, history, heading) {
  const blocks = session.day === "Pull" ? [`Pull-up phase — ${session.snapshot.pullUpPhase ?? 1}`] : [];
  for (const plan of session.snapshot.exercises) {
    const entry = session.actual.exercises.find(item => item.exerciseId === plan.id) ?? {};
    blocks.push(`${heading} ${plan.name}`, `Planned — ${targetText(plan)}`);
    if (history && plan.reps && plan.reps.min !== plan.reps.max) {
      const side = plan.sideUnit ? ` per ${plan.sideUnit}` : "";
      blocks.push(`One-tap rep aim — ${plan.reps.aim}${side}`);
    }
    if (plan.kind === "hold") blocks.push(`Form confirmation — ${entry.formConfirmation === true ? "Confirmed, except flagged" : missing}`);
    if (plan.kind === "jumps") blocks.push(`Landing confirmation — ${entry.landingConfirmation === true ? "Confirmed, except flagged" : missing}`);
    const ordinals = new Set([
      ...Array.from({ length: plan.setCount }, (_, index) => index + 1),
      ...(entry.sets ?? []).map(set => set.ordinal)
    ]);
    const sets = new Map((entry.sets ?? []).map(set => [set.ordinal, set]));
    blocks.push(list([...ordinals].sort((a, b) => a - b).map(ordinal =>
      setLine(ordinal, sets.get(ordinal), plan, entry, history))));
  }
  return blocks;
}

function painText(pain) {
  if (pain?.reported === false) return "No";
  if (pain?.reported !== true) return missing;
  return parts("Yes", pain.location, pain.onset?.toLowerCase());
}

function changeText(recommendation) {
  const { from, to, unit, delta } = recommendation;
  const value = amount => amount == null ? "Not set" : unit ? measure(amount, unit) : String(amount);
  const change = delta == null ? "" : ` (${delta < 0 ? "−" : "+"}${value(Math.abs(delta))})`;
  return `${value(from)} → ${value(to)}${change}`;
}

function variableBlocks(session) {
  const close = session.close ?? {};
  const ids = close.displayedVariableIds ?? ["run-speed", ...session.snapshot.exercises.map(exercise => exercise.variableId)];
  const variables = close.variables ?? session.snapshot.variables ?? [];
  const name = rec => rec.name ?? variables.find(variable => variable.id === rec.variableId)?.name
    ?? (rec.variableId === "pull-up-phase" ? "Pull-up phase" : rec.variableId);
  const blocks = [
    "Values at session close before accepting recommendations.",
    list(variables.filter(variable => ids.includes(variable.id)).map(variable =>
      `${variable.name} — ${loadText(variable, "Not set")}`))
  ];
  const recommendations = close.recommendations ?? [];
  if (recommendations.length) {
    blocks.push("Recommendations awaiting approval.", list(recommendations.map(rec =>
      `${name(rec)} — ${changeText(rec)}.${rec.evidence ? ` ${rec.evidence}` : ""}`)));
    for (const rec of recommendations) {
      if (rec.nextWorkout) blocks.push(`Next ${session.day} if accepted: ${rec.nextWorkout}`);
    }
  } else {
    blocks.push("No immediate progression change suggested.");
  }
  if (close.blockedRules?.length) blocks.push("**Blocked changes**", list(close.blockedRules.map(rule => rule.text)));
  if (close.earlierSuggestions?.length) {
    blocks.push("**Pending suggestions and earlier decisions**", list(close.earlierSuggestions.map(rec =>
      parts(`${name(rec)} — ${changeText(rec)}`, `Session #${rec.sourceNumber}, ${rec.sourceDate}`, titleCase(rec.status)))));
  }
  const weekly = close.weeklyRun;
  if (weekly) {
    const status = weekly.statusAtClose === "pending" ? "Pending at session close." : `${titleCase(weekly.statusAtClose)} at session close.`;
    blocks.push(`Week ${weekly.week} run speed check — ${status}${weekly.knownBlocker ? ` ${weekly.knownBlocker}` : ""}`);
    const decision = weekly.decision;
    if (decision) {
      const evidence = decision.evidence ? ` ${decision.evidence}` : "";
      blocks.push(`${decision.evaluatedAt.slice(0, 10)} update — Week ${weekly.week} increase ${decision.status}. ${decision.qualifyingSessions} of ${decision.finishedSessions} finished runs qualified.${evidence}`);
    }
  }
  return blocks.filter(Boolean);
}

function previousBlocks(session) {
  const previous = session.close?.previousSession;
  if (!previous) return [`No previous ${session.day} session`];
  const completed = (previous.intervals ?? []).filter(segment => segment.status === "completed");
  const first = completed[0];
  const identical = previous.runStatus === "completed" && first && completed.length === previous.intervals.length &&
    first.distanceM != null && first.speedKmh != null && first.inclinePct != null &&
    completed.every(segment => segment.distanceM === first.distanceM &&
    segment.speedKmh === first.speedKmh && segment.inclinePct === first.inclinePct &&
    segment.stopped === false && segment.slowed === false && segment.heldRails === false);
  const run = identical
    ? `Run ${previous.runStatus} with ${completed.length} qualifying ${measure(first.distanceM, "m")} intervals${speedText(first)}${first.inclinePct == null ? "" : ` at ${inclineText(first)}`}.`
    : `Run ${previous.runStatus ?? "not recorded"}.`;
  const lead = `${parts(`Session #${previous.number}`, previous.trainingDate, `Revision ${previous.revision}`)}. ${run} Pain — ${painText(previous.pain)}.`;
  const exercises = (previous.exercises ?? []).map(exercise => {
    const sets = exercise.sets.map(set => {
      if (set.status === "skipped") return `set ${set.ordinal} skipped`;
      if (set.status === "not-recorded") return `set ${set.ordinal} not recorded`;
      const plan = {
        name: exercise.name,
        kind: exercise.kind ?? (set.holdS != null ? "hold" : set.sides ? "sided" : set.heightCm != null ? "jumps" : set.assistanceKg != null ? "assisted" : null),
        variableId: exercise.variableId ?? (set.sides?.left?.load || set.sides?.right?.load ? "sided-load" : null)
      };
      return `set ${set.ordinal} ${setMetrics(set, plan, exercise)}`;
    });
    return `${exercise.name} — ${parts(...sets)}`;
  });
  const intervalRows = !identical && previous.intervals?.length
    ? list(previous.intervals.map((segment, index) => segmentResultText({
      kind: "interval", ordinal: Number(segment.plannedSegmentId?.split("-").at(-1)) || index + 1
    }, segment))) : null;
  return [lead, intervalRows, exercises.length ? list(exercises) : null].filter(Boolean);
}

function formatSession(session, history) {
  const { day, trainingDate, number, planVersion, actual } = session;
  const depth = history ? "###" : "##";
  const identity = history
    ? [`# History\n## ${parts(day, trainingDate, `Session #${number}`)}`,
      list([`Plan version — ${planVersion}`, parts(`Status — ${titleCase(session.status)}`, `Revision ${session.revision}`)])]
    : [header, list([`Date — ${trainingDate}`, `Day — ${day}`, `Session — #${number}`, `Plan version — ${planVersion}`])];
  const edits = session.editHistory ?? [];
  if (edits.length) {
    const latest = edits.at(-1);
    identity.push(`Edited after finishing · Revision ${session.revision}${latest.editedAt ? ` · ${latest.editedAt}` : ""}`);
  }
  const tests = (actual.tests ?? []).map(test => `Test — ${testText(test, session.close?.context?.selectedScoreStandard)}`);
  const blocks = [
    ...identity,
    `${depth} Context`, contextLines(session),
    `${depth} Run`, ...runLines(session.snapshot.run, actual.run),
    `${depth} Exercises`, ...exerciseBlocks(session, history, `${depth}#`),
    `${depth} Tests, pain and notes`,
    list([...(tests.length ? tests : ["Tests — None recorded"]),
      `New pain this session — ${painText(actual.pain)}`, `Notes — ${actual.notes || "None recorded"}`]),
    `${depth} Variables and recommendations`, ...variableBlocks(session),
    `${depth} Previous session of the same day type`, ...previousBlocks(session)
  ];
  if (history) blocks.push("**Actions** · Edit session · Copy for Claude · Share");
  return `${blocks.join("\n\n")}\n`;
}

export function formatClaude(session) {
  return formatSession(session, false);
}

export function formatHistory(session) {
  return formatSession(session, true);
}

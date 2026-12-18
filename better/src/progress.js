import { classifyResult, comparisonText, excluded, recordedWork } from "./result-quality.js";
import { h } from "./dom.js";
import { compareSessions } from "./chronology.js";
import { isBetterEdition, t } from "./i18n.js";
import { MUSCLES, MUSCLE_PROFILES } from "./muscle-profiles.js";
import { exerciseCatalog } from "./programs.js";
import { variationPlan } from "./exercise-swaps.js";
import { listTestResults, localDate } from "./model.js";
import { term } from "./terms.js";
import { equipmentProfile, equipmentProfiles } from "./equipment-profiles.js";
import { stationForExercise } from "./gym-layout.js";
import { isDualCableSetup, supportsSecondStack } from "./equipment-selection.js";

const DAY_MS = 86400000;
const closed = set => set?.status === "completed" || set?.status === "modified";
const measured = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const dayIndex = date => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const unitKey = load => `${load.unit}/${load.basis ?? ""}`;

function metricsFor(exercise, sets) {
  const loadGroups = [];
  const repGroups = [];
  const measures = [];
  if (exercise.kind === "sided") {
    for (const [side, title] of [["left", "Left"], ["right", "Right"]]) {
      loadGroups.push({ label: `${title} top-set load`, loads: sets.map(set => set.sides?.[side]?.load) });
      repGroups.push({ label: `${title} total reps`, reps: sets.map(set => set.sides?.[side]?.reps) });
    }
  } else if (exercise.kind === "hold") {
    measures.push({ label: "Longest hold", unit: "s", values: sets.map(set => set.holdS) });
  } else if (exercise.kind === "cardio" || exercise.kind === "fitness-test") {
    const applicable = [
      ["elapsedS", "Fastest recorded effort", "s", true],
      ["distanceM", "Longest recorded distance", "m"],
      ["distanceCm", "Longest recorded distance", "cm"],
      ["speedKmh", "Highest recorded speed", "km/h"],
      ["strictReps", "Most strict reps", "reps"]
    ];
    for (const [key, label, unit, least] of applicable) {
      if (exercise.metrics.includes(key) && sets.some(set => measured(set[key]))) {
        measures.push({ label, unit, least, values: sets.map(set => set[key]) });
      }
    }
  } else {
    repGroups.push({ label: "Total reps", reps: sets.map(set => set.reps) });
    if (exercise.kind === "assisted" && sets.every(set => set.assistanceKg != null)) {
      measures.push({ label: "Lowest assistance for a set", unit: "kg", values: sets.map(set => set.assistanceKg), least: true });
    } else if (exercise.kind === "jumps") {
      measures.push({ label: "Highest box", unit: "cm", values: sets.map(set => set.heightCm) });
    } else if (sets.some(set => isDualCableSetup(exercise.catalogId ?? exercise.variableId ?? exercise.id,set.equipmentSelection))) {
      for (const [label,second] of [["Stack 1 top setting",false],["Stack 2 top setting",true]]) {
        loadGroups.push({label,loads:sets.map(set => {
          const selection = set.equipmentSelection;
          const value = second ? selection?.secondStack?.value : selection?.value;
          return value == null ? null : {value,unit:selection.unit,basis:"per stack"};
        })});
      }
    } else if (exercise.variableId || sets.some(set => set.load)) {
      loadGroups.push({ label: "Top-set load", loads: sets.map(set => set.load) });
    }
  }
  const allLoads = loadGroups.flatMap(group => group.loads.filter(load => load?.unit && measured(load.value)));
  if (new Set(allLoads.map(unitKey)).size > 1) {
    return { metrics: [], issue: "Mixed units or load bases" };
  }

  const metrics = [];
  let incomplete = false;
  for (const { label, loads } of loadGroups) {
    if (loads.some(load => !load?.unit || !measured(load.value))) {
      incomplete = true;
      continue;
    }
    const { unit, basis } = loads[0];
    metrics.push({ label, unit, basis, value: Math.max(...loads.map(load => load.value)) });
  }
  for (const { label, reps } of repGroups) {
    if (reps.some(value => !Number.isInteger(value) || !measured(value))) {
      incomplete = true;
      continue;
    }
    metrics.push({ label, unit: "reps", value: reps.reduce((total, value) => total + value, 0) });
  }
  for (const { label, unit, values, least } of measures) {
    if (!values.every(measured)) {
      incomplete = true;
      continue;
    }
    metrics.push({ label, unit, value: least ? Math.min(...values) : Math.max(...values) });
  }
  return { metrics, issue: incomplete ? "Some measurements not recorded" : null };
}

function measuredObservation(row,exercise,sets,incomplete) {
  const groups=new Map();
  row.attempts=sets.map(set=>{
    const quality=classifyResult(exercise,set);
    if (quality.eligible) {
      const group=groups.get(quality.protocol) ?? [];
      group.push(set);
      groups.set(quality.protocol,group);
    }
    return {set,quality};
  });
  const result=[];
  for (const [protocol,attempts] of groups) {
    const {metrics}=metricsFor(exercise,attempts);
    for (const metric of metrics) {
      const key={"s":"elapsedS","m":"distanceM","cm":"distanceCm","km/h":"speedKmh","reps":"strictReps"}[metric.unit];
      const ties=attempts.filter(set=>set[key]===metric.value).map(set=>set.ordinal);
      const first=attempts[0];
      const context=[first.distanceM && first.distanceM+" m",first.venue && term(first.venue),
        first.inclinePct!=null && first.inclinePct+"%"].filter(Boolean).join(" · ");
      result.push({...metric,protocol,context,ties});
    }
  }
  row.metrics=result;
  if (incomplete) row.issue=sets.length ? "Partial or skipped set entries" : "No completed sets recorded";
  else if (row.attempts.some(row=>!row.quality.eligible)) row.issue="Some attempts excluded";
  return row;
}

function exerciseObservation(session, exercise, entry, compareLoad) {
  const sets = entry?.sets ?? [];
  const planned = exercise.sets ?? [];
  const performed = sets.filter(closed);
  const observed = new Set(performed.map(set => set.plannedSetId));
  const missing = planned.length
    ? planned.some(set => !observed.has(set.id))
    : performed.length < exercise.setCount;
  const labels = new Set(performed.map(set => set.exercise ?? exercise.name));
  const name = labels.size === 1 ? [...labels][0] : exercise.name;
  const incomplete = missing || sets.length !== performed.length || performed.length === 0 ||
    performed.some(set => set.stoppedEarly);
  const row = { name, date: session.trainingDate, number: session.number, sessionId:session.id, exerciseId:exercise.id, metrics: [] };
  if (["cardio","fitness-test"].includes(exercise.kind)) return measuredObservation(row,exercise,sets,incomplete);
  const movement=variationPlan(exercise,performed[0]?.actualCatalogId);
  row.attempts=sets.map(set=>({set,quality:(set.load || set.equipmentSelection || set.chestPin || set.sides || set.assistanceKg!=null)
    ? compareLoad(exercise,set) : classifyResult(variationPlan(exercise,set.actualCatalogId),set)}));
  if (labels.size > 1) return { ...row, issue: "Different exercise variations in the session" };
  if (incomplete) {
    return { ...row, issue: performed.length ? "Partial or skipped set entries" : "No completed sets recorded" };
  }
  const machines = new Set(performed.map((set,index) => row.attempts[index].quality.model ?? set.equipmentModel ??
    (set.chestPin && equipmentProfile("chest-press","chest-press",set.chestPin.profileId)?.model) ?? null));
  if (machines.size > 1) return {...row, issue:"Different equipment models in the session"};
  row.machine = machines.values().next().value;
  const summary=metricsFor(movement,performed);
  if (row.attempts.some(({quality})=>["invalid","interrupted"].includes(quality.kind)))
    return {...row,issue:"Some attempts excluded"};
  const charts=summary.metrics.filter(metric=>!["kg","lb"].includes(metric.unit));
  if (summary.metrics.length) {
    const best=new Map();
    for (const {quality,set} of row.attempts) {
      for (const {load,reps,side} of quality.efforts ?? []) {
        const {unit,basis,value}=load;
        const protocol=JSON.stringify([quality.movement.key ?? quality.movement.id,side,reps,unit,basis,quality.model]);
        const label=side ? (side==="left" ? "Left top-set load" : "Right top-set load") : "Top-set load";
        const context=t(reps+" reps",reps+" 次");
        const current=best.get(protocol);
        if (!current || value>current.value) best.set(protocol,{label,context,protocol,unit,basis,value,ties:[set.ordinal]});
        else if (value===current.value) current.ties.push(set.ordinal);
      }
    }
    charts.unshift(...best.values());
  }
  return {...row,...summary,charts};
}

function intervalSpeed(session) {
  const planned = (session.snapshot.run.segments ?? []).filter(segment => segment.kind === "interval");
  if (!planned.length) return null;
  const recorded = new Map((session.actual.run.segments ?? []).map(segment => [segment.plannedSegmentId, segment]));
  const speeds = planned.map(segment => {
    const actual = recorded.get(segment.id);
    return actual?.status === "completed" && actual.distanceM === segment.distanceM && actual.heldRails === false &&
      actual.stopped === false && actual.slowed === false && measured(actual.speedKmh) ? actual.speedKmh : null;
  });
  return speeds[0] != null && speeds.every(speed => speed === speeds[0]) ? speeds[0] : null;
}

function consistencySummary(sessions, anchor, today) {
  const days = new Set(sessions.map(session => session.trainingDate));
  const end = dayIndex(today);
  const recent = [...days].filter(day => dayIndex(day) >= end - 27 && dayIndex(day) <= end).length;
  const start = dayIndex(anchor ?? today);
  const currentWeek = Math.floor((end - start) / 7);
  const daysInWeek = new Map();
  for (const day of days) {
    const week = Math.floor((dayIndex(day) - start) / 7);
    daysInWeek.set(week, (daysInWeek.get(week) ?? 0) + 1);
  }
  const thisWeek = daysInWeek.get(currentWeek) ?? 0;
  let week = thisWeek > 0 ? currentWeek : currentWeek - 1;
  let streak = 0;
  while (week >= 0 && (daysInWeek.get(week) ?? 0) > 0) {
    streak += 1;
    week -= 1;
  }
  return { streak, thisWeek, last28Days: recent, totalFinished: sessions.length };
}

export function summarizeProgress(state, today = localDate()) {
  const sessions = (state.sessions ?? []).filter(session => session.status === "finished" && session.trainingDate <= today)
    .sort(compareSessions);
  const compareLoad=loadClassifier(state);
  const exercises = new Map();
  const runs = [];
  for (const session of sessions) {
    const date = session.trainingDate;
    const number = session.number;
    const target = session.snapshot.variables.find(variable => variable.id === "run-speed")?.value;
    const actual = intervalSpeed(session);
    if (session.snapshot.run.mode !== "none") runs.push({ date, number, target: measured(target) ? target : null, actual });
    const entries = new Map(session.actual.exercises.map(entry => [entry.exerciseId, entry]));
    for (const [index,plan] of session.snapshot.exercises.entries()) {
      const row = exerciseObservation(session, plan, entries.get(plan.id),compareLoad);
      row.position = index + 1;
      const series = exercises.get(row.name) ?? [];
      series.push(row);
      exercises.set(row.name, series);
    }
  }
  return {
    exercises: [...exercises].map(([name, rows]) => ({ name, rows })).sort((a, b) => a.name.localeCompare(b.name)),
    runs,
    tests: listTestResults(state,null,true).filter(result => result.date <= today),
    activity: activityCounts(state,sessions),
    consistency: consistencySummary(sessions, state.anchorDate ?? sessions[0]?.trainingDate, today),
  };
}

function activityCounts(state,sessions) {
  const byTransfer=new Set(sessions.map(s=>s.transferId).filter(Boolean));
  const worked=sessions.filter(recordedWork);
  return {linked:(state.calendarSlots ?? []).filter(slot=>byTransfer.has(slot.sessionTransferId)).length,
    trainingDates:new Set(sessions.map(s=>s.trainingDate)).size,withWork:worked.length,empty:sessions.length-worked.length};
}

const svgNamespace = "http://www.w3.org/2000/svg";

function shape(name, attributes, children = []) {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.append(...children);
  return element;
}

function formatValue(value, unit, basis) {
  return [value, term(unit), term(basis)].filter(item => item != null && item !== "").join(" ");
}

function chart(title, unit, basis, rows, machine, openSession) {
  const plotted = rows.slice(-40);
  const width = openSession ? Math.max(300,plotted.length * 48) : 300;
  const height = 88;
  const margin = 12;
  const values = plotted.map(row => row.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = index => openSession ? (index + .5) * width / plotted.length :
    plotted.length === 1 ? width / 2 : margin + index * (width - margin * 2) / (plotted.length - 1);
  const y = value => high === low ? height / 2 : (height - margin) - (value - low) * (height - margin * 2) / (high - low);
  const coordinates = plotted.map((row, index) => [x(index), y(row.value)]);
  const heading = [term(title),machine].filter(Boolean).join(" · ");
  const latest = formatValue(plotted.at(-1).value, unit, basis);
  const label = t(`${heading}. Latest ${latest}.`, `${heading}，最新记录为 ${latest}。`);
  const trend = shape("svg", {
    class: "progress-chart", viewBox: `0 0 ${width} ${height}`, width: "100%", height: "auto",
    role: openSession ? "group" : "img", "aria-label": label
  });
  trend.append(
    shape("line", { x1: margin, x2: width - margin, y1: height - margin, y2: height - margin, stroke: "var(--divider)" }),
    shape("line", { x1: margin, x2: width - margin, y1: margin, y2: margin, stroke: "var(--divider)" }),
    shape("polyline", { points: coordinates.map(point => point.join(",")).join(" "), fill: "none", stroke: "var(--brand)", "stroke-width": 2 }),
    ...coordinates.map(([cx, cy], index) => shape("circle", {
      cx, cy, r: 3.5, fill: "var(--brand)", stroke: "var(--card)", "stroke-width": 1.1
    }, [shape("title", {}, [`${plotted[index].date} · ${formatValue(plotted[index].value, unit, basis)}`])]))
  );
  if (openSession) {
    trend.style.minWidth = plotted.length * 48 + "px";
    plotted.forEach((point,index) => {
      const left = index === 0 ? 0 : (x(index-1) + x(index)) / 2;
      const right = index === plotted.length-1 ? width : (x(index) + x(index+1)) / 2;
      const target = shape("rect",{x:left,y:0,width:right-left,height,fill:"transparent",tabindex:0,role:"button",
        "aria-label":point.sourceLabel + " · " + formatValue(point.value,unit,basis)});
      target.setAttribute("data-progress-link",JSON.stringify(["chart",title,point.sessionId,point.exerciseId,point.ordinal,point.protocol]));
      const open = () => openSession(point.sessionId,point.exerciseId,point.ordinal,target);
      target.addEventListener("click",open);
      target.addEventListener("keydown",event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
      });
      trend.append(target);
    });
  }
  const summary = plotted.length === 1
    ? `${plotted[0].date} · ${formatValue(plotted[0].value, unit, basis)}`
    : `${plotted[0].date} ${t("to", "至")} ${plotted.at(-1).date} · ${formatValue(low, unit, basis)} ${t("to", "至")} ${formatValue(high, unit, basis)}`;
  return h("figure", { className: "progress-figure" }, h("figcaption", {},
    h("h3", {}, heading), h("small", { className: "muted" }, summary)),
    openSession ? h("div",{className:"progress-chart-scroll"},trend) : trend);
}

function dataTable(caption, headings, rows) {
  return h("details", {}, h("summary", {}, t("View recorded values", "查看记录")),
    h("div", { className: "progress-table", style: "overflow-x:auto" },
      h("table", {}, h("caption", {}, caption),
        h("thead", {}, h("tr", {}, headings.map(label => h("th", { scope: "col" }, label)))),
        h("tbody", {}, rows.map(row => h("tr", {}, row.map((value, index) =>
          index === 0 ? h("th", { scope: "row" }, value) : h("td", {}, value))))))));
}

function rawAttempt(row,set,quality,openSession) {
  const label=[t("Set "+set.ordinal,"第 "+set.ordinal+" 组"),set.distanceM!=null ? set.distanceM+" m" :
    set.elapsedS!=null ? t("Distance unknown","距离未记录") : null,
    set.elapsedS!=null && set.elapsedS+" s",set.distanceCm!=null && set.distanceCm+" cm",
    set.strictReps!=null && t(set.strictReps+" reps",set.strictReps+" 次"),
    set.load?.value!=null && formatValue(set.load.value,set.load.unit,set.load.basis),comparisonText(quality)].filter(Boolean).join(" · ");
  if (!openSession) return h("div",{},label);
  return h("button",{type:"button","data-progress-link":JSON.stringify(["raw",row.sessionId,row.exerciseId,set.ordinal]),
    onClick:e=>openSession(row.sessionId,row.exerciseId,set.ordinal,e.currentTarget)},label);
}

function exerciseCharts({ name, rows }, openSession) {
  const seriesByMetric = new Map();
  const rowsPerSession = new Map();
  for (const {sessionId} of rows) rowsPerSession.set(sessionId,(rowsPerSession.get(sessionId) ?? 0)+1);
  const sourceLabel = row => [t("View sets","查看各组"),row.date,"#"+row.number,
    rowsPerSession.get(row.sessionId)>1 && t("Exercise "+row.position,"第 "+row.position+" 个动作")].filter(Boolean).join(" · ");
  for (const row of rows) {
    const {date, machine, sessionId, exerciseId} = row;
    for (const metric of row.charts ?? row.metrics) {
      const {label,unit,basis,value,protocol,context,ties}=metric;
      const key = JSON.stringify([label,unit,basis,machine,protocol]);
      const series = seriesByMetric.get(key) ?? { label, unit, basis, machine:[machine,context].filter(Boolean).join(" · "), points: [] };
      for (const ordinal of ties ?? [undefined]) {
        const link=[sourceLabel(row),ordinal && t("Set "+ordinal,"第 "+ordinal+" 组")].filter(Boolean).join(" · ");
        series.points.push({date,value,sessionId,exerciseId,ordinal,protocol,sourceLabel:link});
      }
      seriesByMetric.set(key, series);
    }
  }
  return [
    !seriesByMetric.size && h("p", { className: "muted" }, t("No complete measurements for this exercise yet.", "这个动作还没有完整记录。")),
    [...seriesByMetric.values()].map(({ label, unit, basis, points, machine }) =>
      chart(label, unit, basis, points, machine, openSession)),
    dataTable(term(name), [term("Workout"), t("Recorded values", "记录值")], rows.map(row => [
      openSession ? h("button",{type:"button","data-progress-link":JSON.stringify(["row",row.sessionId,row.exerciseId]),onClick:e=>openSession(row.sessionId,row.exerciseId,null,e.currentTarget)},
        [sourceLabel(row),row.machine].filter(Boolean).join(" · ")) :
        [`${row.date} · #${row.number}`,row.machine].filter(Boolean).join(" · "),
      h("div", {}, (row.charts ?? row.metrics).map(metric => h("div", {}, [term(metric.label),metric.context,
        formatValue(metric.value, metric.unit, metric.basis)].filter(Boolean).join(" · "))),
        row.attempts?.filter(({set,quality})=>!quality.eligible || set.elapsedS!=null || set.distanceCm!=null || set.strictReps!=null)
          .map(({set,quality})=>rawAttempt(row,set,quality,openSession)),
        row.issue && h("small", { className: "muted" }, term(row.issue)))
    ]))
  ];
}

function exerciseSection(exercises, openSession) {
  const output = h("div", {}, exercises.length ? exerciseCharts(exercises[0],openSession)
    : h("p", { className: "muted" }, t("Finish a workout to see exercise trends.", "完成一次训练后即可查看动作趋势。")));
  const selector = exercises.length ? h("label", { className: "field" }, t("Exercise", "动作"), h("select", {
    "data-progress-filter":"exercise",onChange: event => output.replaceChildren(...exerciseCharts(exercises[Number(event.target.value)],openSession).flat().filter(Boolean))
  }, exercises.map(({ name }, index) => h("option", { value: String(index) }, term(name))))) : null;
  return h("section", { className: "card" }, h("h2", {}, t("Exercise trends", "动作趋势")), selector,
    openSession && exercises.length > 0 && h("p",{className:"muted"},t("Select a chart point or recorded workout to see its sets.","点选图表上的记录点或训练记录，查看对应的各组。")),output);
}

function testsSection(tests, standard, openSession) {
  const sources=new Map();
  for (const test of tests) {
    // Older independent summaries lack attempt identity or protocol. Keep their recorded score in the table.
    if (!test.sessionId || test.unit==="s" && !test.distanceM) continue;
    const protocol=JSON.stringify([test.kind,test.distanceM,test.venue]);
    const rows=sources.get(protocol) ?? [];
    rows.push({...test,protocol,sourceLabel:[test.date,"#"+test.number,test.ordinal && t("Attempt "+test.ordinal,"第 "+test.ordinal+" 次")].filter(Boolean).join(" · ")});
    sources.set(protocol,rows);
  }
  const charts=[...sources.values()].map(rows=>chart(rows[0].name,rows[0].unit,null,rows,term(rows[0].venue),openSession));
  return h("section", { className: "card" }, h("h2", {}, t("Fitness tests", "体能测试")),
    tests.length ? [
      standard && h("p", { className: "muted" }, `${t("Score standard", "评分标准")} · ${term(standard)}`),
      charts,
      dataTable(t("Fitness test results", "体能测试成绩"), [t("Date", "日期"), t("Result", "成绩"), ...(standard ? [t("Score", "分数")] : [])],
        tests.map(test => [
          test.sessionId && openSession ? h("button",{type:"button","data-progress-link":JSON.stringify(["test",test.sessionId,test.kind]),
            onClick:e=>openSession(test.sessionId,test.exerciseId,test.ordinal,e.currentTarget)},test.date+" · #"+test.number) : test.date,
          [term(test.name),test.venue && term(test.venue),formatValue(test.value, test.unit)].filter(Boolean).join(" · "),
          ...(standard ? [test.score == null ? term(test.grade ?? "Not scored") : `${test.score} · ${term(test.grade)}`] : [])
        ]))
    ] : h("p", { className: "muted" }, t("No tests recorded yet.", "暂未记录体能测试。")));
}

const exercisesByName = new Map(exerciseCatalog({}).map(exercise => [exercise.name,exercise.id]));

export function loadClassifier(state) {
  const catalogue=exerciseCatalog(state);
  const byId=new Map(catalogue.map(item=>[item.id,item]));
  const byName=new Map(catalogue.map(item=>[item.name,item]));
  return (plan,set)=>{
    const name=set.exercise ?? plan.name;
    const movement=set.actualCatalogId ? byId.get(set.actualCatalogId) :
      name!==plan.name ? byName.get(name) : byId.get(plan.catalogId ?? plan.variableId) ?? byName.get(name);
    const quality=classifyResult(variationPlan(plan,set.actualCatalogId),set);
    if (!quality.eligible) return quality;
    if (!movement || movement.name!==name || plan.catalogKey && !set.actualCatalogId && movement.key!==plan.catalogKey)
      return excluded("unknown","movement");
    if (movement.load?.[0]!=="kg") return excluded("unknown","units");
    if (movement.load[1]==="assistance") return excluded("incomparable","assistance");
    let model, profile, expectedBasis=movement.load[1];
    if (["machine setting","cable stack"].includes(expectedBasis)) {
      const station=stationForExercise(movement.id);
      const id=set.equipmentSelection?.profileId ?? set.chestPin?.profileId;
      const profiles=station ? equipmentProfiles(station.id,movement.id) ?? [] : [];
      profile=id ? profiles.find(p=>p.id===id) : profiles.find(p=>p.model===set.equipmentModel);
      if (!profile || ["manual","reference"].includes(profile.id) ||
        profile.kind==="stack" && !set.chestPin && set.equipmentSelection?.value==null ||
        set.equipmentModel && profile.model!==set.equipmentModel ||
        set.chestPin?.profileId && set.chestPin.profileId!==profile.id) return excluded("unknown","model");
      model=profile.model;
      expectedBasis=profile.basis;
    }
    let efforts;
    if (supportsSecondStack(profile,movement.id)) {
      const {value,unit,secondStack}=set.equipmentSelection ?? {};
      if (!secondStack || value!==secondStack.value || secondStack.unit && secondStack.unit!==unit)
        return excluded("incomparable","stacks");
      expectedBasis="per stack";
      efforts=[{reps:set.reps,load:{value,unit,basis:expectedBasis}}];
    } else if (movement.kind==="sided") {
      efforts=["left","right"].map(side=>({...set.sides?.[side],side}));
    } else efforts=[set];
    if (efforts.some(e=>!Number.isInteger(e.reps) || e.reps<=0 || !measured(e.load?.value) ||
        !["kg","lb"].includes(e.load.unit) || e.load.basis!==expectedBasis || (e.status && !closed(e))))
      return excluded("partial","load");
    return {...quality,model,movement,name,efforts};
  };
}

export function bestComparableSets(state, today = localDate()) {
  const compareLoad=loadClassifier(state);
  const groups = new Map();
  for (const session of state.sessions) {
    if (session.status !== "finished" || session.trainingDate > today) continue;
    const entries = new Map(session.actual.exercises.map(entry => [entry.exerciseId,entry]));
    for (const plan of session.snapshot.exercises) {
      for (const set of entries.get(plan.id)?.sets ?? []) {
        const {eligible,name,movement,model,efforts}=compareLoad(plan,set);
        if (!eligible) continue;
        for (const {reps,load,side} of efforts) {
          const {unit,basis,value} = load;
          const key = JSON.stringify([movement.key ?? movement.id,reps,unit,basis,model,side]);
          const source = {sessionId:session.id,exerciseId:plan.id,ordinal:set.ordinal,number:session.number,date:session.trainingDate};
          const best = groups.get(key);
          if (!best || value > best.value) groups.set(key,{name,reps,unit,basis,model,side,value,sources:[source]});
          else if (value === best.value) best.sources.push(source);
        }
      }
    }
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name) || a.reps-b.reps);
}

function bestSetSection(state, openSession) {
  const records = bestComparableSets(state);
  const names = [...new Set(records.map(record=>record.name))];
  const output = h("div",{});
  function display(name) {
    output.replaceChildren(...records.filter(row => row.name === name).map(row => {
      const side = row.side === "left" ? t("Left","左侧") : row.side === "right" ? t("Right","右侧") : null;
      return h("details",{},h("summary",{},[t(row.reps+" reps",row.reps+" 次"),formatValue(row.value,row.unit,row.basis),
        side,row.model,row.sources.length > 1 && t(row.sources.length+" tied sets",row.sources.length+" 组并列")].filter(Boolean).join(" · ")),
        row.sources.map(source=>h("button",{type:"button","data-progress-link":JSON.stringify(["best",source.sessionId,source.exerciseId,source.ordinal,row.side]),
          onClick:e=>openSession(source.sessionId,source.exerciseId,source.ordinal,e.currentTarget)},
          [source.date,"#"+source.number,t("Set "+source.ordinal,"第 "+source.ordinal+" 组")].join(" · "))));
    }));
  }
  if (names.length) display(names[0]);
  return h("section",{className:"card","data-best-sets":""},h("h2",{},t("Best comparable sets","可比较的最佳训练组")),
    h("p",{className:"muted"},t("Highest recorded load for the same movement, reps, unit and load basis. A changed weight or exercise counts when its reps and load were recorded. Early stops and incomplete sets are excluded. Machine comparisons use the same known model, dual cables use equal stack settings, and left and right are separate.",
      "比较相同动作、次数、单位和重量基准下的最高实测重量。更换重量或动作后，已记录次数和重量的组也计入。提前结束或数据不完整的组除外。器械按相同已知型号比较，双塔仅比较两侧配重相同的记录，左右侧分别比较。")),
    names.length ? h("label",{className:"field"},t("Compare sets for","选择比较动作"),h("select",{"data-progress-filter":"best",onChange:e=>display(e.target.value)},
      names.map(name=>h("option",{value:name},term(name))))) : h("p",{},t("No comparable sets recorded yet.","尚无可比较的训练组。")),output);
}

export function muscleSetCounts(sessions, today = localDate()) {
  const groups = new Map();
  for (const session of sessions) {
    const age = dayIndex(today) - dayIndex(session.trainingDate);
    if (session.status !== "finished" || age < 0 || age >= 7) continue;
    for (const plan of session.snapshot.exercises) {
      if (["cardio","fitness-test"].includes(plan.kind)) continue;
      const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
      for (const set of entry?.sets ?? []) {
        if (!closed(set) || ![set.reps,set.holdS,set.sides?.left?.reps,set.sides?.right?.reps].some(value => value > 0)) continue;
        const id = set.actualCatalogId ?? (set.exercise && set.exercise !== plan.name ? exercisesByName.get(set.exercise)
          : plan.catalogId ?? plan.variableId ?? exercisesByName.get(plan.name));
        const profile = MUSCLE_PROFILES[id];
        if (!profile) continue;
        const oneSided = !!set.sides && !(set.sides.left?.reps > 0 && set.sides.right?.reps > 0);
        const partial = set.stoppedEarly || oneSided;
        for (const muscle of profile.primary) {
          const row = groups.get(muscle) ?? {muscle,sets:0,partial:0,early:0,oneSided:0,sessions:new Map(),sources:[]};
          if (set.stoppedEarly) row.early++;
          if (oneSided) row.oneSided++;
          row.sources.push({session,plan,set});
          if (partial) row.partial++;
          else row.sets++;
          row.sessions.set(session.id,session);
          groups.set(muscle,row);
        }
      }
    }
  }
  return [...groups.values()].sort((a,b) => b.sets-a.sets || b.partial-a.partial || a.muscle.localeCompare(b.muscle));
}

function muscleSection(state, openSession) {
  const groups = muscleSetCounts(state.sessions);
  return h("section",{className:"card"},h("h2",{},t("Sets by muscle group","各肌群训练组数")),
    h("p",{className:"muted"},t("Last 7 days. A strength set can count toward several primary muscles. Early stops and one-sided sets are shown separately.",
      "过去 7 天。一组力量训练可计入多个主要肌群，提前结束或仅记录单侧的组单独列出。")),
    groups.length ? groups.map(row => h("details",{},h("summary",{},t(...MUSCLES[row.muscle].name) + " · " +
      t(row.sets+" sets",row.sets+" 组") + (row.partial ? t(" · "+row.partial+" partial"," · 部分完成 "+row.partial+" 组") : "")),
      row.early>0 && h("p",{},t(row.early+" stopped early",row.early+" 组提前结束")),
      row.oneSided>0 && h("p",{},t(row.oneSided+" one-sided",row.oneSided+" 组单侧")),
      row.sources.map(({session,plan,set}) => h("button",{type:"button",
        "data-progress-link":JSON.stringify(["muscle",row.muscle,session.id,plan.id,set.ordinal]),
        onClick:e=>openSession(session.id,plan.id,set.ordinal,e.currentTarget)},
        [session.trainingDate,"#"+session.number,term(set.exercise ?? plan.name),t("Set "+set.ordinal,"第 "+set.ordinal+" 组")].join(" · ")))))
      : h("p",{},t("No mapped strength sets recorded in this period.","这段时间未记录有肌群资料的力量训练组。")));
}

export function renderProgress(state, openSession) {
  const { consistency, exercises, tests, activity } = summarizeProgress(state);
  return h("div", {}, h("h1", {}, t("Progress", "训练进展")),
    h("section", { className: "card" }, h("h2", {}, t("Consistency", "训练规律")),
      h("ul", {}, [
        t(`${consistency.thisWeek} training days this week`, `本周已训练 ${consistency.thisWeek} 天`),
        t(`${consistency.streak} consecutive weeks with training`, `已连续训练 ${consistency.streak} 周`),
        t(`${consistency.last28Days} training days in the last 28 days`, `过去 28 天共训练 ${consistency.last28Days} 天`),
        t(`${consistency.totalFinished} finished workouts`, `已完成 ${consistency.totalFinished} 次训练`),
        t(`${activity.linked} linked calendar completions · ${activity.trainingDates} training dates`,`关联日历完成 ${activity.linked} 次 · 共 ${activity.trainingDates} 个训练日`),
        t(`${activity.withWork} workouts with recorded work · ${activity.empty} closed without measured work`,`已记录实际训练量 ${activity.withWork} 次 · 无测量数据 ${activity.empty} 次`)
      ].map(text => h("li", {}, text)))),
    isBetterEdition() && muscleSection(state,openSession),
    isBetterEdition() && bestSetSection(state,openSession),
    exerciseSection(exercises,isBetterEdition() ? openSession : undefined),
    testsSection(tests, state.settings.selectedScoreStandard,isBetterEdition() ? openSession : null));
}

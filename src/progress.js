import { h } from "./dom.js";
import { t } from "./i18n.js";
import { listTestResults, localDate } from "./model.js";
import { term } from "./terms.js";
import { equipmentProfile } from "./equipment-profiles.js";
import { isDualCableSetup } from "./equipment-selection.js";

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

function exerciseObservation(session, exercise, entry) {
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
  const row = { name, date: session.trainingDate, number: session.number, metrics: [] };
  if (labels.size > 1) return { ...row, issue: "Different exercise variations in the session" };
  if (incomplete) {
    return { ...row, issue: performed.length ? "Partial or skipped set entries" : "No completed sets recorded" };
  }
  const machines = new Set(performed.map(set => set.equipmentModel ??
    (set.chestPin && equipmentProfile("chest-press","chest-press",set.chestPin.profileId)?.model) ?? null));
  if (machines.size > 1) return {...row, issue:"Different equipment models in the session"};
  row.machine = machines.values().next().value;
  return { ...row, ...metricsFor(exercise, performed) };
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
    .sort((a, b) => a.trainingDate.localeCompare(b.trainingDate) || a.number - b.number);
  const exercises = new Map();
  const runs = [];
  for (const session of sessions) {
    const date = session.trainingDate;
    const number = session.number;
    const target = session.snapshot.variables.find(variable => variable.id === "run-speed")?.value;
    const actual = intervalSpeed(session);
    if (session.snapshot.run.mode !== "none") runs.push({ date, number, target: measured(target) ? target : null, actual });
    const entries = new Map(session.actual.exercises.map(entry => [entry.exerciseId, entry]));
    for (const plan of session.snapshot.exercises) {
      const row = exerciseObservation(session, plan, entries.get(plan.id));
      const series = exercises.get(row.name) ?? [];
      series.push(row);
      exercises.set(row.name, series);
    }
  }
  return {
    exercises: [...exercises].map(([name, rows]) => ({ name, rows })).sort((a, b) => a.name.localeCompare(b.name)),
    runs,
    tests: listTestResults(state).filter(result => result.date <= today),
    consistency: consistencySummary(sessions, state.anchorDate ?? sessions[0]?.trainingDate, today),
  };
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

function chart(title, unit, basis, rows, machine) {
  const width = 300;
  const height = 88;
  const margin = 12;
  const plotted = rows.slice(-40);
  const values = plotted.map(row => row.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = index => plotted.length === 1 ? width / 2 : margin + index * (width - margin * 2) / (plotted.length - 1);
  const y = value => high === low ? height / 2 : (height - margin) - (value - low) * (height - margin * 2) / (high - low);
  const coordinates = plotted.map((row, index) => [x(index), y(row.value)]);
  const heading = [term(title),machine].filter(Boolean).join(" · ");
  const latest = formatValue(plotted.at(-1).value, unit, basis);
  const label = t(`${heading}. Latest ${latest}.`, `${heading}，最新记录为 ${latest}。`);
  const trend = shape("svg", {
    class: "progress-chart", viewBox: `0 0 ${width} ${height}`, width: "100%", height: "auto",
    role: "img", "aria-label": label
  });
  trend.append(
    shape("line", { x1: margin, x2: width - margin, y1: height - margin, y2: height - margin, stroke: "var(--divider)" }),
    shape("line", { x1: margin, x2: width - margin, y1: margin, y2: margin, stroke: "var(--divider)" }),
    shape("polyline", { points: coordinates.map(point => point.join(",")).join(" "), fill: "none", stroke: "var(--brand)", "stroke-width": 2 }),
    ...coordinates.map(([cx, cy], index) => shape("circle", {
      cx, cy, r: 3.5, fill: "var(--brand)", stroke: "var(--card)", "stroke-width": 1.1
    }, [shape("title", {}, [`${plotted[index].date} · ${formatValue(plotted[index].value, unit, basis)}`])]))
  );
  const summary = plotted.length === 1
    ? `${plotted[0].date} · ${formatValue(plotted[0].value, unit, basis)}`
    : `${plotted[0].date} ${t("to", "至")} ${plotted.at(-1).date} · ${formatValue(low, unit, basis)} ${t("to", "至")} ${formatValue(high, unit, basis)}`;
  return h("figure", { className: "progress-figure" }, h("figcaption", {},
    h("h3", {}, heading), h("small", { className: "muted" }, summary)), trend);
}

function dataTable(caption, headings, rows) {
  return h("details", {}, h("summary", {}, t("View recorded values", "查看记录")),
    h("div", { className: "progress-table", style: "overflow-x:auto" },
      h("table", {}, h("caption", {}, caption),
        h("thead", {}, h("tr", {}, headings.map(label => h("th", { scope: "col" }, label)))),
        h("tbody", {}, rows.map(row => h("tr", {}, row.map((value, index) =>
          index === 0 ? h("th", { scope: "row" }, value) : h("td", {}, value))))))));
}

function exerciseCharts({ name, rows }) {
  const seriesByMetric = new Map();
  for (const { metrics, date, machine } of rows) {
    for (const { label, unit, basis, value } of metrics) {
      const key = JSON.stringify([label,unit,basis,machine]);
      const series = seriesByMetric.get(key) ?? { label, unit, basis, machine, points: [] };
      series.points.push({ date, value });
      seriesByMetric.set(key, series);
    }
  }
  return [
    !seriesByMetric.size && h("p", { className: "muted" }, t("No complete measurements for this exercise yet.", "这个动作还没有完整记录。")),
    [...seriesByMetric.values()].map(({ label, unit, basis, points, machine }) =>
      chart(label, unit, basis, points, machine)),
    dataTable(term(name), [term("Workout"), t("Recorded values", "记录值")], rows.map(row => [
      [`${row.date} · #${row.number}`,row.machine].filter(Boolean).join(" · "),
      h("div", {}, row.metrics.map(metric => h("div", {}, `${term(metric.label)} · ${formatValue(metric.value, metric.unit, metric.basis)}`)),
        row.issue && h("small", { className: "muted" }, term(row.issue)))
    ]))
  ];
}

function exerciseSection(exercises) {
  const output = h("div", {}, exercises.length ? exerciseCharts(exercises[0])
    : h("p", { className: "muted" }, t("Finish a workout to see exercise trends.", "完成一次训练后即可查看动作趋势。")));
  const selector = exercises.length ? h("label", { className: "field" }, t("Exercise", "动作"), h("select", {
    onChange: event => output.replaceChildren(...exerciseCharts(exercises[Number(event.target.value)]).flat().filter(Boolean))
  }, exercises.map(({ name }, index) => h("option", { value: String(index) }, term(name))))) : null;
  return h("section", { className: "card" }, h("h2", {}, t("Exercise trends", "动作趋势")), selector, output);
}

function testsSection(tests, standard) {
  const names = new Set(tests.map(test => test.name));
  const charts = [...names].map(name => {
    const rows = tests.filter(test => test.name === name);
    return chart(name, rows[0].unit, null, rows);
  });
  return h("section", { className: "card" }, h("h2", {}, t("Fitness tests", "体能测试")),
    tests.length ? [
      standard && h("p", { className: "muted" }, `${t("Score standard", "评分标准")} · ${term(standard)}`),
      charts,
      dataTable(t("Fitness test results", "体能测试成绩"), [t("Date", "日期"), t("Result", "成绩"), ...(standard ? [t("Score", "分数")] : [])],
        tests.map(test => [
          test.date, `${term(test.name)} · ${formatValue(test.value, test.unit)}`,
          ...(standard ? [test.score == null ? term(test.grade ?? "Not scored") : `${test.score} · ${term(test.grade)}`] : [])
        ]))
    ] : h("p", { className: "muted" }, t("No tests recorded yet.", "暂未记录体能测试。")));
}

export function renderProgress(state) {
  const { consistency, exercises, tests } = summarizeProgress(state);
  return h("div", {}, h("h1", {}, t("Progress", "训练进展")),
    h("section", { className: "card" }, h("h2", {}, t("Consistency", "训练规律")),
      h("ul", {}, [
        t(`${consistency.thisWeek} training days this week`, `本周已训练 ${consistency.thisWeek} 天`),
        t(`${consistency.streak} consecutive weeks with training`, `已连续训练 ${consistency.streak} 周`),
        t(`${consistency.last28Days} training days in the last 28 days`, `过去 28 天共训练 ${consistency.last28Days} 天`),
        t(`${consistency.totalFinished} finished workouts`, `已完成 ${consistency.totalFinished} 次训练`)
      ].map(text => h("li", {}, text)))),
    exerciseSection(exercises),
    testsSection(tests, state.settings.selectedScoreStandard));
}

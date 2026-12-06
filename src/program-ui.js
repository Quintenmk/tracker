import { h } from "./dom.js";
import { translatedInstruction } from "./exercise-zh.js";
import { t } from "./i18n.js";
import {
  createCustomExercise, createProgram, exerciseCatalog, isProgramDayConfigured, listPrograms,
  PROGRAM_DAYS, saveProgram, selectedProgram, selectProgram
} from "./programs.js";
import { term } from "./terms.js";

const button = (label, onClick, className) => h("button", { type: "button", className, onClick }, label);
const field = (label, input) => h("label", { className: "field" }, h("span", {}, label), input);
const displayName = program => program.builtIn ? t("Original Push / Pull / Legs", "原始推 / 拉 / 腿计划") : program.name;
let draft;
let activeDay = "Push";
let query = "";

export function closePrograms() {
  draft = null;
  activeDay = "Push";
  query = "";
}

function openEditor(program, refresh) {
  closePrograms();
  draft = structuredClone(program);
  activeDay = PROGRAM_DAYS.find(day => isProgramDayConfigured(program, day)) ?? "Push";
  refresh();
}

function programList(state, { save, refresh }) {
  const active = selectedProgram(state);
  const name = h("input", { type: "text", required: true, maxLength: 80 });
  const copy = h("input", { type: "checkbox" });
  return [
    h("h1", {}, t("Programs", "训练计划")),
    h("p", { className: "muted" }, t("Choose a program before starting your next workout.", "开始下次训练前，先选择训练计划。")),
    h("div", { className: "stack" }, listPrograms(state).map(program => h("article", { className: "card" },
      h("h2", {}, displayName(program)),
      h("p", { className: "muted" }, PROGRAM_DAYS.filter(day => isProgramDayConfigured(program, day)).map(day => term(day)).join(" / ")
        || t("No days set up", "尚未设置训练日")),
      h("div", { className: "buttons" },
        program.id === active.id ? h("span", { className: "status-chip", "data-status": "completed" }, t("✓ Active", "✓ 使用中"))
          : button(t("Use program", "使用此计划"), () => save(next => selectProgram(next, program.id)), "primary"),
        program.builtIn ? null : button(t("Edit program", "编辑计划"), () => openEditor(program, refresh)))))),
    h("form", { className: "card", onSubmit: event => {
      event.preventDefault();
      const title = name.value;
      const copyDefault = copy.checked;
      let newProgram;
      save(next => { newProgram = createProgram(next, title, { copyDefault }); },
        { refresh: false, after: () => openEditor(newProgram, refresh) });
    } },
    h("h2", {}, t("New program", "新建计划")),
    field(t("Program name", "计划名称"), name),
    h("label", { className: "checkbox-field" }, copy, t("Copy the original program", "从原始计划开始")),
    h("button", { type: "submit", className: "primary full" }, t("Create program", "创建计划")))
  ];
}

function numberField(label, value, min, max, change) {
  return field(label, h("input", { type: "number", inputMode: "numeric", min, max, value, required: true,
    onInput: event => change(event.target.valueAsNumber) }));
}

function exerciseEditor(entry, workout, index, refresh) {
  const item = workout.exercises[index];
  const move = direction => {
    const destination = index + direction;
    [workout.exercises[index], workout.exercises[destination]] = [workout.exercises[destination], item];
    refresh();
  };
  const restText = item.restMinS === item.restMaxS ? String(item.restMinS) : `${item.restMinS}–${item.restMaxS}`;
  const reps = item.repsMin == null ? "" : ` × ${item.repsMin}${item.repsMin === item.repsMax ? "" : `–${item.repsMax}`}`;
  return h("li", {}, h("details", { className: "program-exercise" },
    h("summary", {}, h("strong", {}, term(entry.name)), h("span", { className: "muted" }, t(`${item.sets} sets${reps}`, `${item.sets} 组${reps}`))),
    entry.instruction ? h("p", { className: "muted" }, translatedInstruction(entry.instruction, entry.id, entry.name)) : null,
    h("div", { className: "program-fields" },
      numberField(t("Sets", "组数"), item.sets, 1, 50, value => { item.sets = value; }),
      entry.repsMin == null ? null : numberField(t("Min reps", "最少次数"), item.repsMin, 1, 500, value => { item.repsMin = value; }),
      entry.repsMin == null ? null : numberField(t("Max reps", "最多次数"), item.repsMax, 1, 500, value => { item.repsMax = value; })),
    h("details", {}, h("summary", {}, t(`Rest · ${restText} s`, `休息 · ${restText} 秒`)),
      h("div", { className: "program-fields" },
        numberField(t("Min rest (s)", "最短休息（秒）"), item.restMinS, 0, 3600, value => { item.restMinS = value; }),
        numberField(t("Max rest (s)", "最长休息（秒）"), item.restMaxS, 0, 3600, value => { item.restMaxS = value; }))),
    h("div", { className: "buttons" },
      index > 0 ? button(t("Move up", "上移"), () => move(-1)) : null,
      index < workout.exercises.length - 1 ? button(t("Move down", "下移"), () => move(1)) : null,
      button(t("Remove exercise", "移除动作"), () => { workout.exercises.splice(index, 1); refresh(); }, "danger"))));
}

function exercisePicker(catalogue, workout, { save, refresh }) {
  const results = h("ul", { className: "catalog-results" });
  const search = h("input", { type: "search", value: query, placeholder: t("Search by exercise or equipment", "按动作或器械搜索"),
    onInput: event => { query = event.target.value; renderResults(); } });
  const add = entry => {
    const {id: catalogId, sets, repsMin, repsMax, restMinS, restMaxS} = entry;
    workout.exercises.push({ catalogId, sets, repsMin, repsMax, restMinS, restMaxS });
    query = "";
  };
  function renderResults() {
    const searchText = query.trim().toLocaleLowerCase();
    const matches = catalogue.filter(entry =>
      (searchText || entry.days.includes(activeDay)) && !workout.exercises.some(item => item.catalogId === entry.id)
      && searchText.split(/\s+/u).every(word => [
        entry.name, entry.equipment, term(entry.name), term(entry.equipment), ...entry.days
      ].join(" ").toLocaleLowerCase().includes(word)));
    results.replaceChildren(...matches.slice(0, searchText ? 30 : 8).map(entry => h("li", {},
      h("div", {}, h("strong", {}, term(entry.name)), h("small", { className: "muted" }, term(entry.equipment))),
      h("button", { type: "button", "aria-label": t(`Add ${entry.name}`, `添加${term(entry.name)}`),
        onClick: () => { add(entry); refresh(); } }, t("Add", "添加")))));
    if (!matches.length) results.append(h("li", {}, t("No matching exercises", "没有匹配的动作")));
    else if (!searchText && matches.length > 8) results.append(h("li", { className: "muted" },
      t("Search to see more exercises.", "搜索可查看更多动作。")));
  }
  renderResults();
  const name = h("input", { type: "text", required: true, maxLength: 80 });
  const instruction = h("textarea", { maxLength: 240, rows: 2 });
  const weighted = h("input", { type: "checkbox", checked: true });
  return h("section", { className: "card" },
    h("h2", {}, t("Add exercises", "添加动作")),
    h("form", { className: "catalog-search", role: "search", onSubmit: event => {
      event.preventDefault();
      query = search.value;
      renderResults();
    } },
    field(t("Search exercises", "搜索动作"), search),
    h("button", { type: "submit" }, t("Search", "搜索"))),
    results,
    h("details", {}, h("summary", {}, t("Create a custom exercise", "创建自定义动作")),
      h("form", { onSubmit: event => {
        event.preventDefault();
        const values = { name: name.value, instruction: instruction.value, weighted: weighted.checked };
        let exercise;
        save(next => { exercise = createCustomExercise(next, values); },
          { refresh: false, after: () => { add(exercise); refresh(); } });
      } },
      field(t("Exercise name", "动作名称"), name),
      field(t("Short instructions (optional)", "简短说明（可选）"), instruction),
      h("label", { className: "checkbox-field" }, weighted, t("Log weight as well as reps", "记录重量和次数")),
      h("button", { type: "submit" }, t("Create and add", "创建并添加")))));
}

function programEditor(state, { save, refresh }) {
  const workout = draft.days[activeDay];
  const catalogue = exerciseCatalog(state);
  const byId = new Map(catalogue.map(entry => [entry.id, entry]));
  const name = h("input", { type: "text", value: draft.name, maxLength: 80, required: true,
    onInput: event => { draft.name = event.target.value; } });
  return [
    h("h1", {}, t("Edit program", "编辑训练计划")),
    h("form", { className: "card", onSubmit: event => {
      event.preventDefault();
      const form = structuredClone(draft);
      save(next => {
        const current = listPrograms(next).find(program => program.id === form.id);
        if (current?.version !== form.version) throw new RangeError(t("This program changed. Reopen it before editing.",
          "此计划已更改，请重新打开后再编辑。"));
        saveProgram(next, form.id, form);
        selectProgram(next, form.id);
      }, { after: closePrograms });
    } },
    field(t("Program name", "计划名称"), name),
    h("div", { className: "program-tabs", "aria-label": t("Workout day", "训练日") },
      PROGRAM_DAYS.map(day => h("button", { type: "button", "aria-pressed": String(day === activeDay),
        className: day === activeDay ? "selected" : "", onClick: () => { activeDay = day; query = ""; refresh(); } }, term(day)))),
    h("label", { className: "checkbox-field" }, h("input", { type: "checkbox", checked: workout.run,
      onChange: event => { workout.run = event.target.checked; } }), t("Start with a run", "先跑步")),
    workout.exercises.length ? h("ol", { className: "program-exercises" },
      workout.exercises.map((item, index) => exerciseEditor(byId.get(item.catalogId), workout, index, refresh)))
      : h("p", { className: "muted" }, t("No exercises on this day yet.", "这一天还没有动作。")),
    h("div", { className: "buttons" },
      button(t("Cancel", "取消"), () => { closePrograms(); refresh(); }),
      h("button", { type: "submit", className: "primary" }, t("Save and use program", "保存并使用计划")))),
    exercisePicker(catalogue, workout, { save, refresh })
  ];
}

export function renderPrograms(state, actions) {
  return h("section", { className: "programs" },
    button(t("Back to Home", "返回首页"), actions.back),
    draft ? programEditor(state, actions) : programList(state, actions));
}

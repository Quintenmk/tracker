import { h } from "./dom.js";
import { translatedInstruction } from "./exercise-zh.js";
import { isBetterEdition, t } from "./i18n.js";
import { createCustomExercise, exerciseCatalog } from "./programs.js";
import { hasMuscleProfile, primaryMuscleNames, showSimilarWorkouts } from "./similar-workouts.js";
import { createWorkout, createWorkoutItem, removeWorkout, updateWorkout, workoutLoadOptions } from "./workouts.js";
import { term } from "./terms.js";

const categories = [
  ["Push", "推"], ["Pull", "拉"], ["Legs", "腿"], ["Cardio", "有氧"], ["Fitness test", "体能测试"]
];
const button = (label, onClick, className) => h("button", { type: "button", className, onClick }, label);
const field = (label, control) => h("label", { className: "field" }, h("span", {}, label), control);
const catalogueName = entry => entry.id.startsWith("custom-") ? entry.name : term(entry.name);

let draft;
let category;
let query;
let openedItem;
let removed;
const futureLoads=new Map();
let notifyChange=()=>{};
let customDraft={};

export function editWorkoutTemplate(template) {
  removed=null;
  futureLoads.clear();
  customDraft={};
  draft = template ? structuredClone(template) : { name: "", items: [] };
  category = null;
  query = "";
  openedItem = null;
}

export function closeWorkoutEditor() {
  draft = null;
}

function isTimed(entry) {
  return entry.kind === "cardio" || entry.kind === "fitness-test";
}

function addExercise(entry, refresh) {
  if(draft.items.length>=40) {
    const feedback=document.querySelector(".catalog-feedback");
    if (feedback) feedback.textContent=t("A plan can contain up to 40 exercises.","计划最多可包含 40 个动作。");
    return;
  }
  draft.items.push(createWorkoutItem(entry));
  notifyChange();
  openedItem = null;
  if (!isBetterEdition()) query = "";
  refresh();
}

function numeric(item, name, label, { min, max, step = 1, required = false } = {}) {
  return field(label, h("input", { type: "number", inputMode: step === 1 ? "numeric" : "decimal",
    min, max, step, required, value: item[name] ?? "", onInput: event => {
      const { value, valueAsNumber } = event.target;
      if (!value) {
        if (required) item[name] = null;
        else delete item[name];
      } else item[name] = valueAsNumber;
    } }));
}

function itemSummary(item, entry) {
  if (isTimed(entry)) return [
    item.sets > 1 ? t(`${item.sets} efforts`, `${item.sets} 次`) : null,
    item.distanceM != null ? t(`${item.distanceM} m`, `${item.distanceM} 米`) : null,
    item.durationS != null ? t(`${item.durationS} s`, `${item.durationS} 秒`) : null
  ].filter(Boolean).join(" · ");
  const reps = item.repsMin == null ? "" : ` × ${item.repsMin}${item.repsMin === item.repsMax ? "" : `–${item.repsMax}`}`;
  return t(`${item.sets} sets${reps}`, `${item.sets} 组${reps}`);
}

export function latestKg(state, entry) {
  for (const session of [...state.sessions].reverse()) {
    for (const log of [...session.actual.exercises].reverse()) {
      const plan = session.snapshot.exercises.find(exercise => exercise.id === log.exerciseId);
      if (!plan) continue;
      const plannedId = plan.catalogId ?? plan.variableId ?? plan.id;
      for (const set of [...log.sets].reverse()) {
        const matches = set.actualCatalogId ? set.actualCatalogId === entry.id
          : plannedId === entry.id ? !set.exercise || set.exercise === plan.name
          : hasMuscleProfile(entry.id) && set.exercise === entry.name && set.equipment === entry.equipment;
        if (!matches || set.status === "skipped") continue;
        const loads = [set.load, set.sides?.left?.load, set.sides?.right?.load];
        const values = [...new Set(loads.filter(load => load?.unit === "kg" && load.value != null &&
          (!entry.load?.[1] || !load.basis || load.basis === entry.load[1])).map(load => load.value))];
        if (values.length) return values.length === 1 ? values[0] : null;
      }
    }
  }
  return null;
}

function futureWeight(item,entry) {
  const basis=entry.load[1];
  const options=basis==="assistance"?["kg"]:["kg","lb"];
  const record=futureLoads.get(item.id) ?? {text:String(item.targetLoad?.value ?? ""),unit:item.targetLoad?.unit ?? "kg"};
  const amount=h("input",{type:"text",inputMode:"decimal",value:record.text,autocomplete:"off",
    "data-future-weight":item.id,placeholder:t("Optional","可选"),onInput(){record.text=amount.value;update();}});
  const unit=h("select",{"aria-label":t("Future target unit","未来目标单位"),onChange(){record.unit=unit.value;update();}},
    options.map(value=>h("option",{value,selected:record.unit===value},term(value))));
  function update() {
    futureLoads.set(item.id,record);
    const raw=record.text.normalize("NFKC").trim().replace(",",".");
    const numeric=/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) && Number(raw)<=100000;
    amount.setCustomValidity(!raw || numeric ? "" : t("Enter a valid future target.","请填写有效的未来目标。"));
    if (!raw) delete item.targetLoad;
    else if (numeric) item.targetLoad={value:Number(raw),unit:record.unit,basis};
  }
  update();
  return h("div",{className:"future-load"},field(t("Future target (optional)","未来目标（可选）"),amount),unit,
    h("small",{className:"muted"},term(basis)),
    button(t("Clear target weight","清除目标重量"),()=>{amount.value="";record.text="";update();notifyChange();amount.focus();}));
}

function itemEditor(state, entry, item, index, refresh) {
  const move = direction => {
    const destination = index + direction;
    notifyChange();
    [draft.items[index], draft.items[destination]] = [draft.items[destination], item];
    refresh();
    const row = document.querySelectorAll(".program-exercises > li")[destination];
    (row.querySelector(`[data-move="${direction}"]`) ?? row.querySelector("[data-move]")).focus();
  };
  const timed = isTimed(entry);
  const count = timed ? t("Attempts or intervals", "尝试或间歇次数") : t("Sets", "组数");
  const metrics = entry.metrics ?? [];
  const summary = h("span", { className: "muted" }, itemSummary(item, entry));
  const weights = h("p", { className: "muted", role: "status" });
  const updateWeights = () => {
    const options = workoutLoadOptions(latestKg(state, entry), item.loadStepKg);
    weights.textContent = options?.length
      ? t(`Nearby weights (kg) · ${options.join(", ")}`, `附近可用重量（公斤） · ${options.join("、")}`)
      : t("Log a weight and enter a step to see nearby loads. For example, 10 kg with a 2 kg step gives 2, 4, 6, 8 and 10 kg, and continues upward.",
        "记录重量并填写每档增量后，会显示附近可用的重量。例如，用 10 公斤训练、每档相差 2 公斤时，可用重量为 2、4、6、8、10 公斤，并可继续向上增加。");
  };
  if (entry.load?.[0] === "kg") updateWeights();
  const arrow = (direction, label, symbol) => h("button", {type:"button", "data-move":direction,
    title:label, "aria-label":label, onClick:() => move(direction)}, symbol);
  return h("li", {className: draft.items.length > 1 ? "reorderable" : ""}, h("details", { className: "program-exercise", open: openedItem === item.id,
    onInput: () => { summary.textContent = itemSummary(item, entry); },
    onToggle: event => {
      if (!event.currentTarget.isConnected) return;
      if (event.currentTarget.open) openedItem = item.id;
      else if (openedItem === item.id) openedItem = null;
    } },
    h("summary", {}, h("strong", {}, catalogueName(entry)), summary),
    isBetterEdition() && hasMuscleProfile(entry.id) && h("p", {className:"target-muscles"},
      h("strong", {}, t("Muscles targeted", "目标肌群")), " · ", primaryMuscleNames(entry.id)),
    entry.instruction ? h("p", { className: "muted" }, translatedInstruction(entry.instruction, entry.id, entry.name)) : null,
    isBetterEdition() && entry.load?.[0]==="kg" ? futureWeight(item,entry) : item.targetLoad && h("div", {className:"buttons"},
      h("span", {}, t("Target weight", "目标重量") + " · " + item.targetLoad.value + " " +
        term(item.targetLoad.unit) + " " + term(item.targetLoad.basis)),
      button(t("Clear target weight", "清除目标重量"), () => { delete item.targetLoad; refresh(); })),
    h("div", { className: "program-fields" },
      numeric(item, "sets", count, { min: 1, max: 50, required: true }),
      !timed && entry.repsMin != null ? [
        numeric(item, "repsMin", t("Min reps", "最少次数"), { min: 1, max: 500, required: true }),
        numeric(item, "repsMax", t("Max reps", "最多次数"), { min: 1, max: 500, required: true })
      ] : null,
      timed && metrics.includes("distanceM") ? numeric(item, "distanceM", t("Target distance (m)", "目标距离（米）"), { min: 1, max: 1000000, step: "any" }) : null,
      (timed && metrics.includes("elapsedS")) || entry.kind === "hold" ?
        numeric(item, "durationS", t("Target time (s)", "目标用时（秒）"), { min: 1, max: 86400, step: "any" }) : null,
      timed && metrics.includes("inclinePct") ? numeric(item, "inclinePct", t("Target incline (%)", "目标坡度（%）"), { min: 0, max: 40, step: "any" }) : null,
      numeric(item, "restS", t("Rest timer (s)", "休息计时（秒）"), { min: 0, max: 3600, required: true })),
    entry.load?.[0] === "kg" ? h("details", {}, h("summary", {}, t("Equipment weight step", "器械重量增量")),
      h("p", { className: "muted" }, t("This is the difference between adjacent weights on your equipment.", "这是器械相邻两档之间的重量差。")),
      h("div", { onInput: updateWeights }, numeric(item, "loadStepKg", t("Step (kg)", "每档增量（公斤）"), { min: ".01", max: 1000, step: "any" })),
      weights) : null,
    h("div", { className: "buttons" },
      isBetterEdition() && hasMuscleProfile(entry.id) && button(t("Similar exercises", "相似动作"), () => showSimilarWorkouts(entry.id, {
        actionLabel: t("Replace in this plan", "替换计划中的动作"),
        onChoose: id => {
          const replacement = exerciseCatalog(state).find(exercise => exercise.id === id);
          const next = createWorkoutItem(replacement, {id: item.id, sets: item.sets, restS: item.restS});
          if (entry.repsMin != null && replacement.repsMin != null) {
            next.repsMin = item.repsMin;
            next.repsMax = item.repsMax;
          }
          if (entry.equipment === replacement.equipment && entry.load?.[1] === replacement.load?.[1]) {
            next.loadStepKg = item.loadStepKg;
          }
          notifyChange();
          futureLoads.delete(item.id);
          draft.items[index] = next;
          openedItem = item.id;
          refresh();
        }
      })),
      button(t("Remove exercise", "移除动作"), () => { removed={index,item}; draft.items.splice(index, 1); notifyChange(); refresh(); }, "danger"))),
    draft.items.length > 1 && h("div", {className:"exercise-order", role:"group",
      "aria-label":t(`Reorder ${catalogueName(entry)}, ${index + 1} of ${draft.items.length}`, `调整${catalogueName(entry)}顺序，第${index + 1}项，共${draft.items.length}项`)},
      index > 0 && arrow(-1, t("Move up", "上移"), "↑"),
      index < draft.items.length - 1 && arrow(1, t("Move down", "下移"), "↓")));
}

function cataloguePicker(catalogue, { save, refresh }) {
  const results = h("ul", { id: "catalogue-results", className: "catalog-results" });
  const feedback = h("p", { className: "catalog-feedback muted", role: "status" });
  const search = h("input", { type: "search", value: query,
    "aria-controls": results.id,
    onInput: event => { query = event.target.value; renderResults(); } });
  const clear=button(t("Clear filters","清除筛选"),()=>{
    category=null;query="";search.value="";renderResults();search.focus();
  });
  const filters = categories.map(([key, chinese]) => h("button", {
    type: "button", "data-category": key, "aria-controls": results.id,
    onClick: () => { category = category === key ? null : key; renderResults(); }
  }, t(key, chinese)));
  function renderResults() {
    for (const filter of filters) {
      const selected = filter.dataset.category === category;
      filter.setAttribute("aria-pressed", String(selected));
      filter.classList.toggle("selected", selected);
    }
    clear.hidden=!isBetterEdition() || !category && !query;
    custom.hidden = category === "Cardio" || category === "Fitness test";
    const normalize = value => value.normalize("NFKC").toLocaleLowerCase().replace(/[-‐‑]/gu," ").replace(/\s*[×x]\s*(?=\d)/gu, "x");
    const words = normalize(query).trim().split(/\s+/u).filter(Boolean);
    if (!category && !words.length) {
      results.replaceChildren();
      results.hidden = true;
      feedback.textContent = t("Search all exercises or choose a category.", "搜索全部动作或选择类别。");
      return;
    }
    const matches = catalogue.filter(entry => {
      if (category && (entry.category ? entry.category !== category : !entry.days.includes(category))) return false;
      const description = normalize([entry.name, entry.equipment, catalogueName(entry), term(entry.equipment), ...(entry.keywords ?? [])].join(" "));
      const compact = description.replace(/\s+/gu, "");
      return words.every(word => description.includes(word) || compact.includes(word));
    });
    results.replaceChildren(...matches.map(entry => h("li", {},
      h("div", {}, h("strong", {}, catalogueName(entry)), h("small", { className: "muted" }, term(entry.equipment)),
        isBetterEdition() && hasMuscleProfile(entry.id) && button(t("Similar exercises", "相似动作"), () => showSimilarWorkouts(entry.id, {
          actionLabel: t("Add to workout", "添加到训练计划"),
          onChoose: id => addExercise(catalogue.find(candidate => candidate.id === id), refresh)
        }), "catalog-compare")),
      h("button", { type: "button", "aria-label": t(`Add ${entry.name}`, `添加${catalogueName(entry)}`),
        onClick: () => addExercise(entry, refresh) }, t("Add", "添加")))));
    results.hidden = matches.length === 0;
    feedback.textContent = matches.length ? "" : t("No matching exercises", "没有匹配的动作");
  }
  const name = h("input", { type: "text", required: true, maxLength: 80, value:customDraft.name ?? "",
    onInput:()=>{customDraft.name=name.value;} });
  const instruction = h("textarea", { maxLength: 240, rows: 2,value:customDraft.instruction ?? "",
    onInput:()=>{customDraft.instruction=instruction.value;} });
  const weighted = h("input", { type: "checkbox", checked: customDraft.weighted ?? true,
    onChange:()=>{customDraft.weighted=weighted.checked;} });
  const custom = h("details", {},
    h("summary", {}, t("Create a custom exercise", "创建自定义动作")),
      h("form", { onSubmit: event => {
        event.preventDefault();
        let exercise;
        const values = { name: name.value, instruction: instruction.value, weighted: weighted.checked };
        save(next => { exercise = createCustomExercise(next, values); },
          { refresh: false, after: () => { if (draft) {customDraft={};addExercise(exercise, refresh);} } });
      } },
      field(t("Exercise name", "动作名称"), name),
      field(t("Short instructions (optional)", "简短说明（可选）"), instruction),
      h("label", { className: "checkbox-field" }, weighted, t("Log weight as well as reps", "记录重量和次数")),
      h("button", { type: "submit" }, t("Create and add", "创建并添加"))));
  renderResults();
  return h("section", { className: "card" },
    h("h2", {}, t("Add exercises", "添加动作")),
    h("form", { className: "catalog-search", role: "search", onSubmit: event => {
      event.preventDefault();
      query = search.value;
      renderResults();
    } },
    field(t("Search exercises", "搜索动作"), search),
    h("button", { type: "submit" }, t("Search", "搜索"))),
    h("div", { className: "catalog-tabs", role: "group", "aria-label": t("Exercise categories", "动作类别") }, filters),
    clear,feedback,results,custom);
}

export function renderWorkoutEditor(state, {save,refresh,back,dirty=()=>{},done=back}) {
  notifyChange=dirty;
  const better=isBetterEdition();
  const catalogue = exerciseCatalog(state);
  const byId = new Map(catalogue.map(entry => [entry.id, entry]));
  const name = h("input", { type: "text", value: draft.name, maxLength: 80, required: true,
    placeholder: t("e.g. Monday gym", "例如：周一健身"),
    onInput: event => { draft.name = event.target.value; } });
  const submit=h("button",{type:"submit",className:"primary full",disabled:!draft.items.length},
    t("Save workout plan","保存训练计划"));
  if (better) submit.setAttribute("form","workout-builder");
  const undo=removed && button(t("Undo removal","撤销移除"),()=>{
    if (draft.items.length>=40) return;
    draft.items.splice(removed.index,0,removed.item);openedItem=removed.item.id;removed=null;dirty();refresh();
  });
  return h("section", { className: "programs" },
    button(t("Back to Home", "返回首页"), back),
    h("h1", {}, draft.id ? t("Edit workout plan", "编辑训练计划") : t("New workout", "新建训练")),
    better && h("div",{className:"builder-toolbar"},h("strong",{},t("Selected ","已选 ")+draft.items.length+" / 40"),submit),
    better && h("p",{className:"muted"},t("Future workouts only. Existing sessions keep their own targets.","仅适用于未来的训练。已有训练保留自己的目标。")),
    h("form", { id:"workout-builder", className: "card", onSubmit: event => {
      event.preventDefault();
      const form = structuredClone(draft);
      if (submit.disabled) return;
      submit.disabled=true;
      save(next => form.id ? updateWorkout(next, form.id, form, form.version) : createWorkout(next, form), { after: done })
        .finally(()=>{submit.disabled=false;});
    } },
    field(t("Workout name", "训练名称"), name),
    h("section", { className: "builder-exercises", "aria-labelledby": "builder-exercises-heading" },
      h("h2", { id: "builder-exercises-heading" }, t("Exercises", "动作")),
      draft.items.length ? h("ol", { className: "program-exercises" },
        draft.items.map((item, index) => itemEditor(state, byId.get(item.catalogId), item, index, refresh))) :
        h("p", { className: "muted" }, t("No exercises added yet", "尚未添加动作"))),
    better ? undo : submit),
    draft.id && !better ? h("details", {}, h("summary", {}, t("Delete workout plan", "删除训练计划")),
      h("p", { className: "muted" }, t("Remove this plan from your workouts? You can still view its sessions in History.", "从训练计划中移除？已记录的训练仍可在历史中查看。")),
      button(t("Delete this plan", "删除此计划"), () => {
        const {id} = draft;
        save(next => removeWorkout(next, id), { reconfirm:true, after: done });
      }, "danger")) : null,
    cataloguePicker(catalogue, { save, refresh }));
}

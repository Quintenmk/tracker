import { h } from "./dom.js";
import { setLine, targetText } from "./format.js";

const missing = "Not recorded";
const statuses = [["not-recorded", missing], ["completed", "Completed"], ["modified", "Modified"], ["skipped", "Skipped"]];
const field = (label, control) => h("label", { className: "field" }, label, control);

function options(choices, selected) {
  const control = h("select", {}, choices.map(([value, name]) => h("option", { value }, name)));
  control.value = selected;
  return control;
}

function rowsFor(plan, entry) {
  const actual = new Map((entry?.sets ?? []).map(set => [set.ordinal, set]));
  const positions = new Set([...plan.sets.map(set => set.ordinal), ...actual.keys()]);
  return [...positions].sort((a, b) => a - b).map(ordinal => ({
    ordinal, result: actual.get(ordinal), slot: plan.sets.find(set => set.ordinal === ordinal),
  }));
}

function auditValue(value, present = true) {
  if (!present || value == null) return missing;
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value)) return value.length ? value.map(item => auditValue(item)).join(", ") : "None";
  if ("value" in value && "unit" in value) {
    return value.value == null ? missing : [value.value, value.unit, value.basis].filter(item => item != null).join(" ");
  }
  return Object.entries(value).map(([field, item]) => `${auditField(field)} ${auditValue(item)}`).join(", ");
}

function auditField(field) {
  const labels = {
    reps: "Reps", holdS: "Hold (s)", loweringS: "Lowering (s)", load: "Load", unit: "Unit",
    assistanceKg: "Assistance (kg)", heightCm: "Height (cm)", qualifyingReps: "Clean reps",
    value: "Amount", exercise: "Exercise", status: "Status", notes: "Notes", reason: "Reason", method: "Entry method",
  };
  return labels[field] ?? field.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function auditPath(session, revision, path) {
  const [category, section, exerciseIndex, collection, setIndex, ...tail] = path.split(".");
  if (category !== "actual" || section !== "exercises") return path.split(".").slice(1).map(auditField).join(" · ");
  const plan = session.snapshot.exercises[Number(exerciseIndex)];
  if (!plan) return path;
  if (collection !== "sets") return [plan.name, auditField(collection ?? "exercise")].join(" · ");
  const currentActual = session.revision === revision ? session.actual
    : session.revisions?.find(entry => entry.revision === revision)?.actual;
  const previousActual = session.revisions?.find(entry => entry.revision === revision - 1)?.actual;
  const lookup = (actual) => actual?.exercises.find(entry => entry.exerciseId === plan.id)?.sets[Number(setIndex)];
  const ordinal = lookup(currentActual)?.ordinal ?? lookup(previousActual)?.ordinal ?? Number(setIndex) + 1;
  return [plan.name, `Set ${ordinal}`, ...tail.map(auditField)].join(" · ");
}

function renderAudit(session) {
  if (!session.editHistory?.length) return null;
  const format = new Intl.DateTimeFormat(undefined, {dateStyle: "medium", timeStyle: "short"});
  return h("section", { className: "card" }, h("h3", {}, "Edit history"),
    [...session.editHistory].reverse().map(edit => {
      const at = edit.editedAt ?? edit.at;
      return h("details", {},
        h("summary", {}, `Revision ${edit.revision} · `, h("time", {dateTime: at}, format.format(new Date(at)))),
        edit.reason ? h("p", {}, edit.reason) : null,
        h("ul", {}, edit.changes.map(change => h("li", {},
          h("strong", {}, auditPath(session, edit.revision, change.path)),
          h("p", {}, `Before: ${auditValue(change.before, change.hadValue)}`),
          h("p", {}, `After: ${auditValue(change.after, change.hasValue)}`)))));
    }));
}

export function renderHistorySets(session) {
  return h("section", { className: "history-set-list" }, h("h2", {}, "Planned and actual sets"),
    session.snapshot.exercises.map(plan => {
      const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
      return h("article", {className: "card"}, h("h3", {}, plan.name),
        h("p", {className: "muted"}, targetText(plan)),
        h("div", {className: "history-sets"}, rowsFor(plan, entry).map(({ordinal, result, slot}) =>
          h("div", {className: "history-set-row"},
            h("div", {}, h("strong", {}, `Set ${ordinal}`), " · ", slot ? targetText({...plan, setCount: 1}) : "Extra set"),
            h("div", {}, setLine(ordinal, result, plan, entry ?? {}, true))))));
    }),
    renderAudit(session));
}

function numberField(label, initial, whole = false) {
  const input = h("input", {type: "number", min: "0", step: whole ? "1" : "any", inputMode: whole ? "numeric" : "decimal",
    value: initial ?? ""});
  return {input, view: field(label, input), changed: () => input.value !== String(initial ?? ""),
    value: () => input.value === "" ? null : input.valueAsNumber};
}

function loadFields(label, prior, knownUnit) {
  const value = numberField(label, prior?.value);
  const initialUnit = prior?.unit ?? knownUnit ?? "kg";
  const unit = options([["kg", "kg"], ["lb", "lb"]], initialUnit);
  return {
    view: h("div", {className: "entry-fields"}, value.view, field(`${label} unit`, unit)),
    changed: () => value.changed() || unit.value !== initialUnit,
    setUnit(next) { unit.value = next ?? "kg"; },
    clear() { value.input.value = ""; },
    value: basis => ({value: value.value(), unit: unit.value, basis: basis ?? null}),
    inputs: [value.input, unit],
  };
}

function setEditor(session, plan, row) {
  const {ordinal, result, slot} = row;
  const before = result ?? {};
  const startStatus = statuses.some(([status]) => status === before.status) ? before.status : "not-recorded";
  const status = options(statuses, startStatus);
  let statusPicked = false;
  status.addEventListener("change", () => { statusPicked = true; });
  const note = h("input", {type: "text", value: before.reason ?? ""});
  const variants = [plan, ...(plan.alternatives ?? [])];
  if (before.exercise && !variants.some(variant => variant.name === before.exercise)) {
    variants.push({name: before.exercise, equipment: before.equipment, variableId: null});
  }
  const exercise = options(variants.map(variant => [variant.name, variant.name]), before.exercise ?? plan.name);
  const chosen = () => variants.find(variant => variant.name === exercise.value);
  const measures = new Map();
  const metric = (key, label, whole = false) => measures.set(key, numberField(label, before[key], whole));
  const level = plan.kind;
  if (level === "hold") {
    metric("holdS", "Actual hold (s)");
    if (plan.id === "flexed-hang" || before.loweringS != null) metric("loweringS", "Actual lowering time (s)");
  } else if (level !== "sided") metric("reps", "Actual reps", true);
  if (level === "assisted" && before.load == null) {
    metric("assistanceKg", "Actual assistance (kg)");
    metric("qualifyingReps", "Clean reps at target lowering time", true);
    metric("loweringS", "Actual lowering time (s)");
  }
  if (level === "jumps") metric("heightCm", "Actual box height (cm)");
  const weighted = level == null && (plan.target || before.load) || level === "assisted" && before.load;
  const load = weighted ? loadFields("Actual load", before.load, "kg") : null;
  const sides = level === "sided" ? ["left", "right"].map(side => {
    const previous = before.sides?.[side];
    const name = side === "left" ? "Left" : "Right";
    return {side, previous, load: loadFields(`${name} load`, previous?.load, "kg"),
      reps: numberField(`${name} reps`, previous?.reps, true)};
  }) : [];
  function markStarted() {
    if (!statusPicked && ["not-recorded", "skipped"].includes(status.value)) status.value = "completed";
  }
  for (const control of [...measures.values()].map(item => item.input).concat(load?.inputs ?? [],
    sides.flatMap(side => [...side.load.inputs, side.reps.input]))) {
    control.addEventListener("input", markStarted);
  }
  exercise.addEventListener("change", () => {
    load?.clear();
    load?.setUnit("kg");
    status.value = exercise.value === plan.name ? "completed" : "modified";
  });
  const view = h("details", {},
    h("summary", {}, `Edit set ${ordinal}`),
    h("p", {className: "muted"}, `Original target — ${slot ? targetText({...plan, setCount: 1}) : "Extra set"}`),
    field("Set status", status),
    variants.length > 1 ? field("Exercise performed", exercise) : null,
    [...measures.values()].map(item => item.view),
    load?.view,
    sides.map(({side, load, reps}) => h("fieldset", {}, h("legend", {}, side === "left" ? "Left" : "Right"), load.view, reps.view)),
    field("Set reason or note", note));
  function read() {
    const variantChanged = exercise.value !== (before.exercise ?? plan.name);
    const statusChanged = status.value !== startStatus;
    const noteChanged = note.value !== (before.reason ?? "");
    const measured = [...measures.values()].some(item => item.changed()) || load?.changed()
      || sides.some(side => side.load.changed() || side.reps.changed());
    if (!variantChanged && !statusChanged && !noteChanged && !measured) return result;
    if (status.value === "not-recorded") return undefined;
    const pick = chosen();
    const identity = {ordinal, plannedSetId: slot?.id ?? before.plannedSetId};
    const reason = note.value.trim();
    if (status.value === "skipped") return {...identity, status: "skipped", ...(reason ? {reason} : {})};
    const updated = {...before, ...identity, exercise: pick.name, equipment: pick.equipment,
      method: measured || statusChanged || variantChanged ? "entered" : before.method, status: status.value};
    if (reason) updated.reason = reason;
    else delete updated.reason;
    for (const [key, measure] of measures) if (measure.changed()) updated[key] = measure.value();
    const targetUnit = plan.target?.unit ?? "kg";
    const targetValue = plan.target?.value;
    if (load && (load.changed() || variantChanged)) {
      const variant = session.snapshot.variables.find(value => value.id === pick.variableId);
      updated.load = load.value(variant?.basis ?? before.load?.basis ?? plan.target?.basis);
    }
    for (const side of sides) {
      if (!side.load.changed() && !side.reps.changed()) continue;
      const existing = (updated.sides ??= {})[side.side] ??= {};
      if (side.load.changed()) existing.load = side.load.value(side.previous?.load?.basis ?? plan.target?.basis);
      if (side.reps.changed()) existing.reps = side.reps.value();
    }
    const loadDiffers = value => value?.value != null && targetValue != null
      && (value.value !== targetValue || value.unit !== targetUnit);
    if (updated.exercise !== plan.name || loadDiffers(updated.load) || sides.some(side => loadDiffers(updated.sides?.[side.side]?.load))
      || (targetValue != null && ((updated.assistanceKg != null && updated.assistanceKg !== targetValue)
        || (updated.heightCm != null && updated.heightCm !== targetValue)))) updated.status = "modified";
    if (updated.reps != null && updated.qualifyingReps > updated.reps) updated.qualifyingReps = null;
    if (updated.reps != null && updated.landingFlags) updated.landingFlags = updated.landingFlags.filter(flag => flag.jump <= updated.reps);
    return updated;
  }
  return { view, read };
}

export function renderHistoricalEditor(session, { save, cancel }) {
  const edited = structuredClone(session.actual);
  const reason = h("textarea", {rows: 2});
  const notes = h("textarea", {rows: 3, value: edited.notes ?? ""});
  const exercises = session.snapshot.exercises.map(plan => {
    const entry = edited.exercises.find(item => item.exerciseId === plan.id);
    const editors = rowsFor(plan, entry).map(row => setEditor(session, plan, row));
    return { plan, entry, editors };
  });
  return h("form", {className: "logger-stack", onSubmit(event) {
    event.preventDefault();
    for (const {plan, entry, editors} of exercises) {
      const old = entry.sets;
      const byPosition = new Map(editors.map(editor => editor.read()).filter(Boolean).map(set => [set.ordinal, set]));
      const retained = old.flatMap(set => {
        const replacement = byPosition.get(set.ordinal);
        byPosition.delete(set.ordinal);
        return replacement ? [replacement] : [];
      });
      entry.sets = [...retained, ...byPosition.values()];
      const fields = plan.kind === "hold" ? ["status", "holdS", "loweringS"] : ["status", "reps", "heightCm"];
      const values = rows => JSON.stringify(rows.map(item => [item.ordinal, ...fields.map(key => item[key])]));
      if (values(old) !== values(entry.sets)) {
        if (plan.kind === "hold") entry.formConfirmation = null;
        if (plan.kind === "jumps") entry.landingConfirmation = null;
      }
    }
    if (notes.value !== (edited.notes ?? "")) edited.notes = notes.value.trim() || null;
    save(structuredClone(edited), reason.value.trim());
  }},
  h("h1", {}, "Edit workout"),
  h("p", {className: "muted"}, `${session.day} · ${session.trainingDate} · Session #${session.number}`),
  exercises.map(({plan, editors}) => h("section", {className: "card"}, h("h2", {}, plan.name),
    h("p", {className: "muted"}, `Original target — ${targetText(plan)}`), editors.map(editor => editor.view))),
  h("section", {className: "card"}, field("Session notes", notes), field("Reason for edit (optional)", reason)),
  h("div", {className: "buttons"},
    h("button", {type: "button", onClick: cancel}, "Cancel edit"),
    h("button", {type: "submit", className: "primary"}, "Save historical edit")));
}

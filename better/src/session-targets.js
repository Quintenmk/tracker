// Targets entered during a workout belong to its individual planned slots.
// The original snapshot and the athlete's confirmed measurements stay independent.
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const nonnegative = value => Number.isFinite(value) && value >= 0;
const allowed = ["reps", "target", "distanceM", "durationS", "inclinePct", "restSeconds"];

function validField(plan, key, value) {
  if (!allowed.includes(key)) return false;
  if (value === null) return true;
  if (key === "reps") return !["hold", "cardio", "fitness-test"].includes(plan.kind) &&
    Number.isSafeInteger(value) && value > 0;
  if (key === "target") return object(value) && !!plan.target && nonnegative(value.value) &&
    (["kg", "lb"].includes(plan.target.unit) && plan.kind !== "assisted"
      ? ["kg", "lb"].includes(value.unit) : value.unit === plan.target.unit) &&
    (value.basis == null || typeof value.basis === "string" && value.basis.length <= 120);
  if (key === "restSeconds") return Number.isSafeInteger(value) && value >= 0;
  const metric = key === "durationS" ? "elapsedS" : key;
  return plan.metrics?.includes(metric) && (key === "inclinePct" ? Number.isFinite(value) : nonnegative(value));
}

export function validTargetPatch(plan, patch) {
  return object(patch) && Object.entries(patch).every(([key, value]) => validField(plan, key, value));
}

export function applySessionTarget(plan, patch) {
  if (!patch) return plan;
  const {reps, restSeconds, ...metrics} = patch;
  return {...plan, ...metrics,
    ...(reps != null && {reps:{min:reps, max:reps, aim:reps}}),
    ...(restSeconds != null && {restS:{min:restSeconds, max:restSeconds}})};
}

export function canEditSessionTarget(session, plan, slot) {
  if (session.status !== "draft" || !slot) return false;
  const entry = session.actual.exercises.find(item => item.exerciseId === plan.id);
  const live = session.ui?.liveEffort;
  return !!entry && !session.ui?.setEntries?.[slot.id] && !entry.sets.some(set => set.plannedSetId === slot.id) &&
    !(live?.setId === slot.id && live.phase !== "ready") &&
    !["active","confirm"].includes(session.ui?.chestPress?.[slot.id]?.phase);
}

export function storeSessionTarget(session, plan, setId, patch) {
  const slot = plan?.sets.find(set => set.id === setId);
  if (!plan || !canEditSessionTarget(session, plan, slot) || !validTargetPatch(plan, patch)) return false;
  const next = {...session.setTargets?.[setId]};
  for (const [key, value] of Object.entries(patch)) {
    if (value == null) delete next[key];
    else next[key] = structuredClone(value);
  }
  if (Object.keys(next).length) (session.setTargets ??= {})[setId] = next;
  else if (session.setTargets) delete session.setTargets[setId];
  return true;
}

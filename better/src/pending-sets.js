// Only inspect stored attempts. The station can also display an unaccepted
// suggestion from the plan or a prior result, which is not an entry.
export class PendingSetError extends Error {
  name = "PendingSetError";
}

function populated(value) {
  if (value && typeof value === "object") return Object.values(value).some(populated);
  return value != null && value !== "";
}

export function pendingSets(session) {
  if (!session?.ui) return [];
  const entries = [];
  function add(source, setId, raw) {
    if (!raw) return;
    const {phase,unit,startedAt,finishedAt,exerciseId,setId:ignored,...values} = raw;
    if (phase === "ready" && !populated(values)) return;
    const index = session.snapshot.exercises.findIndex(item =>
      (source === "chest" || item.id === exerciseId) && item.sets.some(set => set.id === setId));
    const plan = session.snapshot.exercises[index];
    const setIndex = plan?.sets.findIndex(set => set.id === setId);
    const set = plan?.sets[setIndex];
    const actual = session.actual.exercises.find(row => row.exerciseId === plan?.id);
    const recorded = actual?.sets.find(row => row.plannedSetId === setId);
    const orphan = !set || !actual || source === "chest" &&
      ((plan.catalogId ?? plan.variableId ?? plan.id) !== "chest-press" || session.ui.setVariations?.[setId]);
    entries.push({source,sessionId:session.id,transferId:session.transferId,exerciseId:plan?.id ?? exerciseId,
      index,setIndex,setId,ordinal:set?.ordinal,phase,unit,raw,recorded,orphan:!!orphan,
      setup:source === "chest" ? actual?.chestStack ?? plan?.chestStack : raw.equipmentSelection});
  }
  const live = session.ui.liveEffort;
  if (live) add("live",live.setId,live);
  for (const [id,entry] of Object.entries(session.ui.chestPress ?? {})) add("chest",id,entry);
  for (const [id,entry] of Object.entries(session.ui.setEntries ?? {})) add("entry",id,entry);
  for (const entry of entries) entry.duplicate = entries.some(other => other !== entry && other.setId === entry.setId);
  return entries.sort((a,b) => a.index-b.index || a.setIndex-b.setIndex);
}

export function requireClear(session, exerciseId, setId) {
  if (pendingSets(session).some(entry => (!exerciseId || entry.exerciseId === exerciseId) &&
      (!setId || entry.setId === setId))) throw new PendingSetError();
}

// A reviewed command may run much later, including on Retry. Bind it to the
// exact saved draft and its scheduled occurrence, even if a local ID is reused.
export function reviewKey(state) {
  const draft = state.draft;
  return JSON.stringify([draft,state.calendarSlots?.find(slot => slot.sessionTransferId === draft?.transferId)]);
}

export function requireReview(state, key) {
  if (!state.draft || reviewKey(state) !== key) throw new PendingSetError();
}

// A phone lock leaves a running effort intact. Only a deliberate change of
// workout crosses this boundary. Historic paused records lack a pause time.
export function activeClock(session) {
  return pendingSets(session).find(item=>item.phase==="active" && !item.orphan && !item.recorded);
}

export function recoverPausedClock(session) {
  const running=activeClock(session);
  if (!running) return;
  const {raw,exerciseId,setIndex}=running;
  raw.phase="confirm";
  raw.finishedAt=raw.startedAt;
  raw.uncertain=true;
  raw.interrupted=true;
  session.cursor={view:"exercise",exerciseId,setIndex};
}

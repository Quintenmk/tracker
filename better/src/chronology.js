// The destination's local session number reflects arrival order for imports.
// Use it only to break ties within the same training date and start instant.
export const compareSessions = (a,b) => a.trainingDate.localeCompare(b.trainingDate)
  || Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.number - b.number;
export const newestFirst = (a,b) => compareSessions(b,a);

export function planIdentity(session) {
  const {workout,program} = session.snapshot;
  return JSON.stringify(workout ? ["workout",workout.id] : ["program",program?.key ?? program?.id ?? null,session.day]);
}

// A later edit is not evidence that an earlier comparison used today's date.
// Older revisions do not store a separate date. The next date change records it.
export function dateAtRevision(session,revision) {
  if (!session || !Number.isSafeInteger(revision) || revision<1 || revision>session.revision) return;
  for (const edit of Array.isArray(session.editHistory) ? session.editHistory : []) {
    if (edit?.revision<=revision || !Array.isArray(edit?.changes)) continue;
    const change=edit.changes.find(row=>row?.path==="trainingDate");
    if (change) return change.before;
  }
  return session.trainingDate;
}
export function hasRecordedDate(session,date) {
  return !!session && (session.trainingDate===date ||
    Array.isArray(session.editHistory) && session.editHistory.some(edit=>Array.isArray(edit?.changes) &&
      edit.changes.some(change=>change?.path==="trainingDate" && change.before===date)));
}
export function validTrainingDate(date,today) {
  return typeof date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date>="0001-01-01" && date<=today &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
}
export function effortValue(value) {
  const clean=String(value ?? "").normalize("NFKC").trim();
  return clean==="" ? null : /^(?:[1-9]|10)$/.test(clean) ? Number(clean) : undefined;
}

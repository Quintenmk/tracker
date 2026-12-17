// The destination's local session number reflects arrival order for imports.
// Use it only to break ties within the same training date and start instant.
export const compareSessions = (a,b) => a.trainingDate.localeCompare(b.trainingDate)
  || Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.number - b.number;
export const newestFirst = (a,b) => compareSessions(b,a);

export function planIdentity(session) {
  const {workout,program} = session.snapshot;
  return JSON.stringify(workout ? ["workout",workout.id] : ["program",program?.key ?? program?.id ?? null,session.day]);
}

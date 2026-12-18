// Timers are advisory. A timer never marks a run segment or set as performed.
export function startTimer(kind, key, plannedSeconds, now = Date.now()) {
  if (!Number.isFinite(plannedSeconds) || plannedSeconds <= 0) return null;
  return { key, kind, plannedSeconds, startedAt: now, endsAt: now + plannedSeconds * 1000 };
}

export function remainingSeconds(timer, now = Date.now()) {
  if (!timer || timer.skippedAt != null || !Number.isFinite(timer.endsAt)) return 0;
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

export function adjustTimer(timer, seconds, now = Date.now()) {
  if (!remainingSeconds(timer, now) || !Number.isFinite(seconds)) return timer;
  return { ...timer, endsAt: Math.max(now, timer.endsAt + seconds * 1000) };
}

export function skipTimer(timer, now = Date.now()) {
  if (!remainingSeconds(timer, now)) return timer;
  return { ...timer, skippedAt: now };
}

export function startSetRest(session, exercise, set, now = Date.now()) {
  if (session.restStartedFor?.includes(set.id) || session.timer && session.timer.kind!=="rest") return;
  const timer = startTimer("rest", set.id, exercise.restS?.min, now);
  if (!timer) return;
  (session.restStartedFor ??= []).push(set.id);
  session.timer = timer;
}

export function clearSetRest(session, set) {
  if (session.timer?.kind==="rest" && session.timer.key === set.id) delete session.timer;
  if (session.restStartedFor) session.restStartedFor = session.restStartedFor.filter(id => id !== set.id);
}

export function clockText(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes + ":" + String(seconds % 60).padStart(2, "0");
}

let audio;
let watcher;

export function primeTimerAudio() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ??= new Audio();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
  } catch {
    // Audio may be disabled or require a gesture on the current browser.
  }
}

function alertReady() {
  try {
    globalThis.navigator?.vibrate?.([140, 80, 140]);
  } catch {
    // Some mobile browsers omit vibration or reject it in the background.
  }
  if (audio?.state !== "running") return;
  try {
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    const now = audio.currentTime;
    oscillator.frequency.value = 670;
    volume.gain.setValueAtTime(0.08, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    oscillator.connect(volume);
    volume.connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.33);
  } catch {
    // The visible countdown still works when sound is blocked.
  }
}

export function stopWatchingTimer() {
  watcher?.stop();
  watcher = null;
}

// Keep a single ticker per app window. After a reload or suspension, the clock
// shows the real time left and does not play an old alarm.
export function watchTimer(timer, paint) {
  const previous = watcher;
  const alarmDue = previous?.timer?.startedAt === timer?.startedAt &&
    previous?.timer?.key === timer?.key && remainingSeconds(previous?.timer) > 0;
  stopWatchingTimer();
  if (!timer) {
    paint(0);
    return;
  }
  let wasRunning = remainingSeconds(timer) > 0 || alarmDue;
  let interval;
  const stop = () => {
    clearInterval(interval);
    globalThis.document?.removeEventListener("visibilitychange", tick);
  };
  const tick = () => {
    const seconds = remainingSeconds(timer);
    paint(seconds);
    if (seconds > 0) return;
    if (wasRunning && timer.skippedAt == null && !globalThis.document?.hidden && Date.now() - timer.endsAt < 1000) alertReady();
    wasRunning = false;
    stop();
  };
  interval = setInterval(tick, 200);
  globalThis.document?.addEventListener("visibilitychange", tick);
  watcher = { timer, stop };
  tick();
}
export function intervalCountdownSeconds(distanceM, speedKmh) {
  if (!(distanceM > 0) || !(speedKmh > 0)) return null;
  const seconds = (distanceM * 3.6) / speedKmh;
  return Number.isFinite(seconds) ? Math.ceil(seconds) : null;
}

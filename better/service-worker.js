const RELEASE = "b1450cb674be60fe";
const PREFIX = `tracker:${self.registration.scope}:`;
const CACHE = `${PREFIX}${RELEASE}`;
const UPDATE_FLOW = new URL("./.tracker-update-flow", self.registration.scope).href;
const BETTER_PATH = new URL("./better/", self.registration.scope).pathname;
const APP_SHELL = ["./src/three.js", "./src/three-chest.js", "./src/chest-stack-asset.js", "./assets/chest/selector.glb", "./src/three-mannequin.js", "./src/three-gym.js", "./assets/gym/mannequin.glb", "./src/three-crossover.js", "./assets/gym/cable-crossover.glb",
  "./src/gym-inventory.js", "./src/workout-archive.js", "./src/training-calendar.js",
  "./src/session-targets.js", "./src/session-overview.js", "./src/coach-handoff.js", "./src/coach-plan.js",
  "./src/save-recovery.js", "./src/chronology.js", "./src/coach-request.js", "./src/coach-context.js", "./src/coach-origin-ui.js", "./src/coach-origin.js", "./src/coach-amend-ui.js", "./src/coach-amend.js", "./src/coach-fields.js", "./src/coach-protocol.js", "./src/coach-review-ui.js", "./src/coach-review.js", "./src/advice-ui.js", "./src/coach-feedback.js", "./src/coach-binding.js",
  "./src/demo-poses.js", "./src/exercise-demo.js", "./src/station-editors.js", "./src/muscle-catalogue.js",
  "./src/exercise-swaps.js", "./src/similar-workouts.js", "./src/muscle-profiles.js",
  "./src/station-references.js", "./src/chest-how-to.js",
  "./assets/chest/setup.webp", "./assets/chest/select.webp", "./assets/chest/seat.webp", "./assets/chest/pin-demo.webm",
  "./", "./index.html", "./styles.css", "./gym-scene.css", "./station.css", "./manifest.webmanifest",
  "./icons/workout-180.png", "./icons/workout-192.png", "./icons/workout-512.png",
  "./icons/splash-750x1334.png", "./icons/splash-1125x2436.png", "./icons/splash-1170x2532.png",
  "./icons/splash-1179x2556.png", "./icons/splash-1290x2796.png", "./icons/splash-1320x2868.png",
  "./src/app.js", "./src/db.js", "./src/dom.js", "./src/model.js",
  "./src/gym-scene.js", "./src/gym-equipment.js", "./src/gym-layout.js", "./src/gym-guide.js",
  "./src/chest-press.js", "./src/chest-station.js",
  "./src/gym-motion.js", "./src/motion-review.js",
  "./src/equipment-profiles.js", "./src/equipment-selection.js", "./src/equipment-control.js", "./src/gym-replay.js",
  "./src/live-effort.js", "./src/live-station.js", "./src/pending-sets.js", "./src/set-entry.js", "./src/set-entry-ui.js", "./src/today.js", "./src/session-receipt.js", "./src/pending-review.js",
  "./src/logger.js", "./src/format.js", "./src/timer.js", "./src/progress.js", "./src/result-quality.js", "./src/records.js", "./src/history.js", "./src/info.js",
  "./src/i18n.js", "./src/terms.js", "./src/exercise-zh.js", "./src/programs.js", "./src/workouts.js", "./src/workout-ui.js"
];

async function olderCaches() {
  const keys = await caches.keys();
  return keys.filter(key => key.startsWith(PREFIX) && key !== CACHE);
}

async function usesNewUpdateFlow(key) {
  return Boolean(await (await caches.open(key)).match(UPDATE_FLOW));
}

async function preservePreviousShell(cache) {
  const marker = await cache.match(UPDATE_FLOW);
  return marker && await marker.text() === "upgrade";
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const alreadyReady = await cache.match(UPDATE_FLOW);
    let upgrade;
    try {
      await cache.addAll(APP_SHELL.map(path => new Request(new URL(path, self.registration.scope), { cache: "reload" })));
      const previous = await Promise.all((await olderCaches()).map(usesNewUpdateFlow));
      upgrade = Boolean(self.registration.active) && !previous.some(Boolean);
      await cache.put(UPDATE_FLOW, new Response(upgrade ? "upgrade" : "ready"));
    } catch (error) {
      // addAll is atomic. The readiness marker can still fail after those
      // bytes land, leaving an unusable release taking up device storage.
      if (!alreadyReady) await caches.delete(CACHE);
      throw error;
    }
    // Older pages can keep editing. Their next navigation receives the new shell.
    if (upgrade) await self.skipWaiting();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
  if (event.data?.type === "ACTIVATE_SAVED_UPDATE" && event.source) {
    event.waitUntil((async () => {
      // The active worker still controls these pages while this worker waits.
      const windows = await self.clients.matchAll({type: "window", includeUncontrolled: true});
      if (windows.some(client => client.id !== event.source.id && client.url.startsWith(self.registration.scope))) {
        event.source.postMessage({type: "UPDATE_OTHER_TABS"});
        return;
      }
      await self.skipWaiting();
    })());
  }
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    if (!await preservePreviousShell(cache)) {
      await Promise.all((await olderCaches()).map(key => caches.delete(key)));
    }
    await self.clients.claim();
  })());
});

// Safari requests local video in byte ranges, including during offline replay.
async function cachedVideoRange(response, range) {
  const bytes = await response.arrayBuffer();
  const size = bytes.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});
  const start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]),size-1) : size-1;
  if (start > end || start >= size) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});
  return new Response(bytes.slice(start,end+1),{status:206,headers:{"Content-Type":"video/webm","Accept-Ranges":"bytes",
    "Content-Length":String(end-start+1),"Content-Range":`bytes ${start}-${end}/${size}`}});
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  if (url.pathname === BETTER_PATH.slice(0, -1)) {
    if (request.mode === "navigate") {
      url.pathname = BETTER_PATH;
      event.respondWith(Response.redirect(url.href, 308));
    }
    return;
  }
  // The nested app installs its own shell. First visits still go through the parent worker.
  if (url.pathname.startsWith(BETTER_PATH)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const asset = request.mode === "navigate" ? new URL("./index.html", self.registration.scope).href : request.url;
    const response = await cache.match(new Request(asset), { ignoreSearch: true });
    if (response && url.pathname.endsWith("/assets/chest/pin-demo.webm") && request.headers?.has("Range"))
      return cachedVideoRange(response,request.headers.get("Range"));
    if (response) return response;
    if (await preservePreviousShell(cache)) {
      // Requests from tabs opened before the upgrade may still use retired paths.
      for (const key of (await olderCaches()).reverse()) {
        const previous = await (await caches.open(key)).match(request, { ignoreSearch: true });
        if (previous) return previous;
      }
    }
    // A browser can evict part of the shell. Repair only a known file from
    // this release so a running workout cannot acquire incompatible modules.
    const path = new URL(asset);
    path.search = "";
    if (APP_SHELL.some(entry => new URL(entry, self.registration.scope).href === path.href)) {
      try {
        const worker = await fetch(new URL("./service-worker.js", self.registration.scope), {cache: "no-store"});
        if (worker.ok && (await worker.text()).startsWith(`const RELEASE = "${RELEASE}";`)) {
          const restored = await fetch(path.href, {cache: "no-store"});
          if (restored.ok) {
            await cache.put(path.href, restored.clone());
            return restored;
          }
        }
      } catch { /* The device may be offline. */ }
      return new Response("Tracker needs to reconnect to restore this file.", {status: 503});
    }
    return new Response("", { status: 404 });
  })());
});

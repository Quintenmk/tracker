const RELEASE = "14c0e7380f33be84";
const PREFIX = `tracker:${self.registration.scope}:`;
const CACHE = `${PREFIX}${RELEASE}`;
const UPDATE_FLOW = new URL("./.tracker-update-flow", self.registration.scope).href;
const APP_SHELL = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./icons/workout-180.png", "./icons/workout-192.png", "./icons/workout-512.png",
  "./icons/splash-750x1334.png", "./icons/splash-1125x2436.png", "./icons/splash-1170x2532.png",
  "./icons/splash-1179x2556.png", "./icons/splash-1290x2796.png", "./icons/splash-1320x2868.png",
  "./src/app.js", "./src/db.js", "./src/dom.js", "./src/model.js",
  "./src/logger.js", "./src/format.js", "./src/timer.js", "./src/progress.js", "./src/records.js", "./src/history.js", "./src/info.js",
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
    await cache.addAll(APP_SHELL.map(path => new Request(new URL(path, self.registration.scope), { cache: "reload" })));
    const previous = await Promise.all((await olderCaches()).map(usesNewUpdateFlow));
    const upgrade = Boolean(self.registration.active) && !previous.some(Boolean);
    await cache.put(UPDATE_FLOW, new Response(upgrade ? "upgrade" : "ready"));
    // Older pages can keep editing. Their next navigation receives the new shell.
    if (upgrade) await self.skipWaiting();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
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

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.mode === "navigate") return cache.match("./index.html");
    const response = await cache.match(request, { ignoreSearch: true });
    if (response) return response;
    if (await preservePreviousShell(cache)) {
      // Requests from tabs opened before the upgrade may still use retired paths.
      for (const key of (await olderCaches()).reverse()) {
        const previous = await (await caches.open(key)).match(request, { ignoreSearch: true });
        if (previous) return previous;
      }
    }
    return new Response("", { status: 404 });
  })());
});

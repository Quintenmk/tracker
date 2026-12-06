const RELEASE = "cf23a6c96d874199";
const PREFIX = `tracker:${self.registration.scope}:`;
const CACHE = `${PREFIX}${RELEASE}`;
const APP_SHELL = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./icons/workout-180.png", "./icons/workout-192.png", "./icons/workout-512.png",
  "./icons/splash-750x1334.png", "./icons/splash-1125x2436.png", "./icons/splash-1170x2532.png",
  "./icons/splash-1179x2556.png", "./icons/splash-1290x2796.png", "./icons/splash-1320x2868.png",
  "./src/app.js", "./src/db.js", "./src/dom.js", "./src/model.js",
  "./src/logger.js", "./src/format.js", "./src/timer.js", "./src/progress.js", "./src/records.js", "./src/history.js", "./src/info.js",
  "./src/i18n.js", "./src/terms.js", "./src/exercise-zh.js", "./src/programs.js", "./src/workouts.js", "./src/workout-ui.js"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(APP_SHELL.map(path => new Request(new URL(path, self.registration.scope), { cache: "reload" })))));
});

self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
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
    return (await cache.match(request, { ignoreSearch: true })) ?? new Response("", { status: 404 });
  })());
});

/**
 * Keeps a copy of the app on the device, so that it opens without a connection.
 *
 * `build.py` fills in the list of files and their version. A new version is downloaded in the
 * background and takes over when the app is next opened, so that an open page never mixes two.
 * Only files of the app are kept: an export is never requested, so it cannot end up here.
 */
const VERSION = "development";
const FILES = [];

const PREFIX = "strapsight-";
const CACHE = PREFIX + VERSION;

addEventListener("install", (event) => {
  const files = FILES.map((file) => new Request(file, { cache: "no-cache" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(files)));
});

addEventListener("activate", (event) => {
  const removeOld = caches
    .keys()
    .then((names) => names.filter((name) => name.startsWith(PREFIX) && name !== CACHE))
    .then((names) => Promise.all(names.map((name) => caches.delete(name))));
  event.waitUntil(removeOld.then(() => clients.claim()));
});

addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches
      .match(event.request, { cacheName: CACHE, ignoreSearch: true })
      .then((copy) => copy ?? fetch(event.request)),
  );
});

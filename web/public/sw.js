/* DoneStudio-AI : service worker.
 * Met en cache uniquement l'enveloppe publique (fichiers JS/CSS de Next, icônes, page hors ligne).
 * Jamais : /api, les vidéos et l'audio, les requêtes partielles (Range), les autres domaines
 * (Supabase, liens signés), ni les pages (privées) : celles-ci passent toujours par le réseau,
 * avec la page « Hors ligne » en secours. */
const VERSION = "donestudio-shell-v1";
const OFFLINE = "/offline.html";
const SHELL = [OFFLINE, "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-touch-icon.png", "/manifest.webmanifest"];
const MEDIA = /\.(mp4|webm|mov|m4v|mp3|wav|m4a|ogg)$/i;

/** Décide quoi faire d'une requête : "page" (réseau, secours hors ligne), "cache" (enveloppe) ou "network" (jamais en cache). */
function strategy(url, method, hasRange, mode) {
  if (method !== "GET" || hasRange) return "network";
  if (url.origin !== self.location.origin) return "network";
  if (url.pathname.startsWith("/api/") || url.pathname === "/api") return "network";
  if (MEDIA.test(url.pathname)) return "network";
  if (mode === "navigate") return "page";
  if (url.search.includes("_rsc")) return "network"; // données des pages privées
  if (url.pathname.startsWith("/_next/static/")) return "cache";
  if (SHELL.includes(url.pathname)) return "cache";
  return "network";
}

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const s = strategy(new URL(req.url), req.method, req.headers.has("range"), req.mode);
  if (s === "page") {
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
  } else if (s === "cache") {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
  // "network" : le navigateur traite la requête normalement, sans cache du service worker.
});

/*
 * Service worker : un petit script que le navigateur garde en arrière-plan.
 * Il met les fichiers de l'app en cache pour qu'elle s'ouvre même sans réseau.
 * Les données de la cave, elles, sont gardées par app.js (localStorage).
 *
 * Quand tu modifies un fichier de l'app, augmente le numéro de VERSION :
 * le téléphone saura qu'il doit recharger les fichiers.
 */
const VERSION = "cave-v6";
const FICHIERS = ["./", "index.html", "style.css", "app.js", "scan.js", "manifest.webmanifest", "icon.svg", "icon-192.png"];

// Installation : on met les fichiers en cache.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FICHIERS)));
  self.skipWaiting();
});

// Activation : on supprime les anciens caches.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((noms) =>
      Promise.all(noms.filter((n) => n !== VERSION).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

// Chaque requête : fichiers de l'app -> cache d'abord. L'API Google -> toujours le réseau.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // l'API : on ne s'en mêle pas
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});

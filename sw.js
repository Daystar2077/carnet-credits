/*
 * sw.js : garde une copie des fichiers pour ouvrir l'outil sans Internet.
 * IMPORTANT : changer VERSION à chaque publication, sinon les personnes
 * qui utilisent déjà l'outil gardent l'ancienne version.
 */
const VERSION = "2.0.2";
const PREFIXE = "carnet-credits-";
const CACHE = PREFIXE + VERSION;
const FICHIERS = [
  "./", "index.html", "confidentialite.html", "style.css", "calculs.js", "app.js", "base.js", "config.js", "firebase/firebase.js", "manifest.webmanifest",
  "polices/figtree.woff2", "icones/icone.svg", "icones/icone-192.png", "icones/icone-180.png", "icones/icone-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: "reload" }))))
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((noms) =>
      Promise.all(noms.filter((n) => n.startsWith(PREFIXE) && n !== CACHE).map((n) => caches.delete(n)))
    )
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((copie) => copie || fetch(e.request))
  );
});

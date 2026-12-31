// Lets the installed app open without internet. Online, the newest files from GitHub are always used.
const CACHE = 'omr-18', FILES = ['./', 'index.html', 'app.js', 'report.js', 'engine.js', 'letters.js', 'google-backup.js', 'manifest.webmanifest', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/pdf-lib.min.js', 'vendor/fontkit.min.js', 'vendor/qrcode.js', 'assets/figtree-400.ttf', 'assets/figtree-650.ttf', 'assets/league-spartan-700.ttf', 'assets/league-spartan.woff2', 'assets/figtree.woff2', 'assets/hero.jpg', 'assets/sample.jpg', 'assets/sheet-1.png', 'assets/sheet-2.png', 'assets/sheet-template.pdf', 'assets/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('omr-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // no-cache: always ask GitHub whether the file has changed, so a new version or a new school link shows at once
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});

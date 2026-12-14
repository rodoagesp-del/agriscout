const CACHE_NAME = 'agriscout-cache-v12'; // v12 para marcado directo de árboles/huecos y generación inteligente del eje opuesto

const urlsToCache = [
    './',
    './index.html',
    './style.css',
    './js/data.js',
    './js/ui.js',
    './js/map.js',
    './js/grid.js',
    './js/config.js',
    './js/evaluation.js',
    './js/reports.js',
    './js/main.js',
    'https://unpkg.com/@turf/turf@6/turf.min.js'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache))
    );
    self.skipWaiting(); // Activa el nuevo SW inmediatamente sin esperar a que se cierren las pestañas
});

self.addEventListener('fetch', event => {
    event.respondWith(
        caches.match(event.request).then(response => response || fetch(event.request))
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    if (cacheName !== CACHE_NAME) {
                        console.log('Eliminando caché antiguo:', cacheName);
                        return Promise.all([
                            caches.delete(cacheName)
                        ]);
                    }
                })
            );
        }).then(() => self.clients.claim()) // Toma control de las pestañas abiertas
    );
});
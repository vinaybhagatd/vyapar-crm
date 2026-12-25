// sw.js - Resilient Offline-First Service Worker
const CACHE_NAME = 'clienthub-v39-cache';
const CORE_ASSETS = [
    "./",
    "./index.html",
    "./manifest.json",
    "./Icon-ClientHub-v1.1.png",
    "./src/styles/v2.css",
    "./clienthub-v2-core.js",
    "./clienthub-v2-ui.js",
    "./vendor/tailwind.css",
    "./hubspot-tokens.css",
    "./src/styles/tokens.css",
    "./vendor/alpine.min.js",
    "./vendor/ort/ort-wasm-simd-threaded.asyncify.mjs",
    "./vendor/ort/ort-wasm-simd-threaded.jsep.mjs",
    "./vendor/ort/ort-wasm-simd-threaded.jspi.mjs",
    "./vendor/ort/ort-wasm-simd-threaded.mjs",
    "./vendor/ort/ort.min.js",
    "./ocr-review-workflow.js",
    "./ocr.worker.js",
    "./ocr-character-dict.js",
    "./ocr-image-preprocess.js",
    "./crm-lead-schema.js",
    "./crm-lead-store.js",
    "./crm-lead-dedup.js",
    "./crm-lead-export.js",
    "./crm-lead-import.js",
    "./crm-whatsapp-presets.js",
    "./crm-whatsapp-link.js",
    "./crm-whatsapp-queue.js",
    "./google-reviews.js",
    "./voice-capture.js"
];
const HEAVY_ASSETS = [
    // Only the jsep WASM variant is ever requested by the shipped ORT build.
    // Precaching the asyncify / jspi / plain variants added 61.4 MB of install
    // traffic that competed with the worker's own model fetches on a cold load.
    // They remain in the artifact, so an online runtime fetch still works.
    "./vendor/ort/ort-wasm-simd-threaded.jsep.wasm",
    "./models/det_ppocr_v4.onnx",
    "./models/rec_ppocr_v4_int8.onnx"
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            // Core UI, CRM, and JS assets must cache cleanly for guaranteed offline boot
            await cache.addAll(CORE_ASSETS);

            // Large WASM/ONNX binaries cache best-effort so a slow connection never aborts SW install
            await Promise.allSettled(
                HEAVY_ASSETS.map((asset) =>
                    cache.add(asset).catch((err) => {
                        console.warn('[SW] Deferred heavy asset cache:', asset, err);
                    })
                )
            );
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : null)))
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/sw.js')) {
        return;
    }

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            const fetchPromise = fetch(event.request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        caches.open(CACHE_NAME).then((cache) => {
                            cache.put(event.request, networkResponse.clone());
                        });
                    }
                    return networkResponse;
                })
                .catch(() => cachedResponse);

            return cachedResponse || fetchPromise;
        })
    );
});




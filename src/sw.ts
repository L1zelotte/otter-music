/// <reference lib="webworker" />
import { createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { clientsClaim } from "workbox-core";

declare let self: ServiceWorkerGlobalScope;

// Auto-update: 立即激活新版本 Service Worker
self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);

// Keep the HTML entry and its hashed assets in the same precache manifest.
// An independently cached page may point to chunks removed by a newer worker.
// Vite's development worker has no precache manifest; leave dev HTML to Vite.
if (import.meta.env.PROD) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL("/index.html"), {
      denylist: [
        /^\/(?:api|assets|auth|health|music-api|podcast-api|proxy|sync|update)(?:[/?]|$)/,
        // One startup retry must hit the network, not the same cached shell.
        /[?&]__otter_startup_retry=1(?:&|$)/,
      ],
    })
  );
}

registerRoute(
  ({ request }) => {
    // 代理备用线路 URL 不参与缓存（路径为 /proxy 的请求视为瞬时中转）
    const url = new URL(request.url, self.location.origin);
    if (url.pathname === "/proxy" || url.hostname === "api.audius.co") {
      return false;
    }

    const isAudioDestination = request.destination === "audio";
    const hasAudioExt = /\.(mp3|m4a|ogg|wav|flac|aac|mpe?g)(\?|$)/i.test(
      request.url
    );

    if (isAudioDestination || hasAudioExt) return true;

    const secFetchDest = request.headers.get("Sec-Fetch-Dest");
    if (secFetchDest === "empty") return false;
    if (!secFetchDest && request.destination === "") return false;

    return false;
  },
  new CacheFirst({
    cacheName: "audio-stream-cache",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      }),
      new CacheableResponsePlugin({
        statuses: [200],
      }),
      {
        cacheWillUpdate: async ({ response }) => {
          if (response.status === 200) {
            return response;
          }
          return null;
        },
      },
    ],
    // ! 严禁使用 ignoreSearch， 避免B站音源缓存失效
  })
);

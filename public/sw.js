const CACHE = "portfoliopilot-v4";
const CACHE_PREFIX = "portfoliopilot-";
const MAX_SHELL_ASSETS = 128;

// The first visit is uncontrolled. Prime the public static app shell before
// claiming clients so one successful online visit is enough for an offline
// launch. No holdings, local storage, or market data are part of this preload.
function shellAssetUrls(html, scope) {
  const prefix = scope.pathname + "_next/static/";
  const assets = new Set();
  for (const match of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    let url;
    try { url = new URL(match[1], scope); } catch { continue; }
    if (url.origin === scope.origin && url.pathname.startsWith(prefix) &&
        /\.(?:js|css)$/i.test(url.pathname) && !url.username && !url.password) assets.add(url.href);
  }
  if (!assets.size || assets.size > MAX_SHELL_ASSETS ||
      ![...assets].some((value) => new URL(value).pathname.endsWith(".js"))) {
    throw new Error("Unexpected app shell asset manifest");
  }
  return [...assets];
}

const SHELL_FETCH_OPTIONS = { cache: "reload", credentials: "omit", redirect: "error" };

async function cacheAppShell(shell, scope) {
  const cache = await caches.open(CACHE);
  const shellRequest = new Request(scope.href);
  if (!shell.ok || !shell.headers.get("content-type")?.includes("text/html")) {
    throw new Error("App shell unavailable");
  }
  const assets = shellAssetUrls(await shell.clone().text(), scope);
  // Bound network concurrency and only commit the shell after every versioned
  // dependency succeeds. A failed install leaves the existing worker active.
  for (let start = 0; start < assets.length; start += 6) {
    await Promise.all(assets.slice(start, start + 6).map(async (url) => {
      const request = new Request(url);
      const hit = await cache.match(request);
      if (hit?.ok && !hit.headers.get("content-type")?.includes("text/html")) return;
      const response = await fetch(request, SHELL_FETCH_OPTIONS);
      if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
        throw new Error("App shell asset unavailable");
      }
      await cache.put(request, response);
    }));
  }
  await cache.put(shellRequest, shell);
}

self.addEventListener("install", (event) => {
  const scope = new URL(self.registration.scope);
  event.waitUntil(fetch(new Request(scope.href), SHELL_FETCH_OPTIONS)
    .then((shell) => cacheAppShell(shell, scope))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
    ])
  );
});

function canonicalDataRequest(request) {
  const url = new URL(request.url);
  return new Request(`${url.origin}${url.pathname}`, {
    method: "GET",
    headers: { accept: request.headers.get("accept") ?? "*/*" },
    credentials: "same-origin"
  });
}

// A cached response is useful offline, but must never be mistaken for a
// freshly fetched official market dataset by the manual Sync action.
async function offlineDataFallback(request) {
  const cached = await caches.match(request);
  if (!cached) return undefined;
  const headers = new Headers(cached.headers);
  headers.set("x-portfoliopilot-data-cache", "offline");
  return new Response(cached.body, {
    status: cached.status,
    statusText: cached.statusText,
    headers
  });
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/data/")) {
    const canonical = canonicalDataRequest(event.request);
    event.respondWith(
      fetch(event.request, { cache: "no-store" })
        .then(async (response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(canonical, copy)).catch(() => {}));
            return response;
          }
          if (response.status === 429 || response.status >= 500) {
            return (await offlineDataFallback(canonical).catch(() => undefined)) ?? response;
          }
          return response;
        })
        .catch(async () => (await offlineDataFallback(canonical).catch(() => undefined)) ??
          new Response("Market data unavailable offline", { status: 503, headers: { "content-type": "text/plain" } }))
    );
    return;
  }

  // A fresh navigation can refer to a newer release's versioned chunks.
  // Return the online page immediately, but keep the last complete offline
  // shell until all of the new shell's assets have been cached successfully.
  const scope = new URL(self.registration.scope);
  if (event.request.mode === "navigate" && url.pathname === scope.pathname) {
    event.respondWith(fetch(event.request)
      .then((response) => {
        if (response.ok && !url.search) event.waitUntil(cacheAppShell(response.clone(), scope).catch(() => {}));
        return response;
      })
      .catch(async () => (await caches.match(new Request(scope.href))) ??
        new Response("App shell unavailable offline", {status:503,headers:{"content-type":"text/plain"}})));
    return;
  }

  // Do not let non-navigation fetches for the root replace its HTML cache.
  if (url.pathname === scope.pathname) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

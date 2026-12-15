const CACHE_NAME = 'nix-pwa-v3';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Network-first strategy so live Supabase data & fresh deployments are never blocked by stale cache
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// Strict event.waitUntil push handler supporting update-in-place tags & Staff "I'm on it" action
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Nix Staff • Interpol Cebu',
    body: 'New live update from your VIP station.',
    url: '/',
    tag: '',
    renotify: false,
    type: 'general',
    requestId: null,
    tableId: null,
    staffId: null,
    actions: null,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // Use default fallback payload
      }
    }
  }

  const title =
    (typeof payload.title === 'string' && payload.title.trim()) ||
    'Nix Staff • Interpol Cebu';
  const body =
    (typeof payload.body === 'string' && payload.body.trim()) ||
    'New live update from your VIP station.';

  const targetUrl =
    payload.type === 'table_request' && payload.requestId
      ? `/?ackRequestId=${encodeURIComponent(String(payload.requestId))}`
      : payload.url || '/';

  const options = {
    body,
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    data: {
      url: targetUrl,
      requestId: payload.requestId || null,
      tableId: payload.tableId || null,
      staffId: payload.staffId || null,
    },
  };

  if (payload.tag) {
    options.tag = String(payload.tag);
    options.renotify = Boolean(payload.renotify !== false);
  }

  if (payload.type === 'table_request') {
    options.actions =
      Array.isArray(payload.actions) && payload.actions.length > 0
        ? payload.actions
        : [{ action: 'ack_request', title: "I'm on it" }];
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

// Background ack_request handler (Android/Chrome) + 1-tap open ?ackRequestId= fallback (iOS)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};

  if (event.action === 'ack_request' && data.requestId) {
    event.waitUntil(
      fetch('/api/requests/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: data.requestId,
          staffId: data.staffId || null,
          tableId: data.tableId || null,
        }),
      }).catch(() => {})
    );
    return;
  }

  const targetUrl = data.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (targetUrl && 'navigate' in client) {
            try {
              const targetAbsolute = new URL(targetUrl, self.location.origin).href;
              if (client.url !== targetAbsolute) {
                client.navigate(targetAbsolute);
              }
            } catch {
              // Ignore cross-origin or unsupported navigate errors
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

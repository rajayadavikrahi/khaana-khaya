/* Khaana Khaya service worker: push notifications for calls, dodge alerts and Sunday notes. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {};
  }
  const title = data.title || "Mummy (AI) is calling";
  const isCall = data.kind === "call";
  const options = {
    body: data.body || "",
    tag: data.tag || (isCall ? "kk-call" : "kk-note"),
    renotify: true,
    requireInteraction: isCall,
    vibrate: isCall ? [400, 200, 400, 200, 400, 200, 400] : [200],
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    data: { url: data.url || "/app", kind: data.kind || "note", callId: data.callId || null, laterUrl: data.laterUrl || null },
    actions: isCall
      ? [
          { action: "answer", title: "Answer" },
          { action: "later", title: "Later" },
        ]
      : [],
  };
  event.waitUntil(
    (async () => {
      // If the app is open, let it ring full screen with sound as well.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) w.postMessage({ type: "kk-push", data });
      await self.registration.showNotification(title, options);
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  const d = event.notification.data || {};
  event.notification.close();
  event.waitUntil(
    (async () => {
      if (event.action === "later" && d.laterUrl) {
        await fetch(d.laterUrl, { method: "POST", credentials: "same-origin" }).catch(() => undefined);
        return;
      }
      const target = new URL(d.url || "/app", self.location.origin);
      if (d.kind === "call") target.searchParams.set("answer", "1");
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) {
          await w.navigate(target.href).catch(() => undefined);
          return w.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })(),
  );
});

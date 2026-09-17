/*
 * Notifications, loaded into the generated service worker (vite.config.ts,
 * workbox.importScripts). Plain JS: it runs in the worker, outside the bundle.
 *
 * iOS requires every push to show a notification, so this always does, even
 * when the message cannot be read.
 */
self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : "" }
  }
  const title = data.title || "Crewcut"
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag || undefined,
      icon: "/pwa-192.png",
      badge: "/pwa-192.png",
      data: { url: data.url || "/" },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  // Only ever this app's own pages, whatever the message said.
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin)
  const url = target.origin === self.location.origin ? target.href : self.location.origin + "/"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (w.url.startsWith(self.location.origin)) return w.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})

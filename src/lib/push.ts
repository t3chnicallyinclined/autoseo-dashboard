/**
 * "Tell me when my clips are ready" for this browser.
 *
 * The server keeps one VAPID key pair; the browser subscribes with its public
 * half and sends back where and how to reach it. See `src/push.rs`.
 *
 * On iPhone and iPad, web notifications only exist for an app added to the
 * Home Screen (iOS 16.4 and later). In a Safari tab `PushManager` is simply
 * missing, so that case is told apart and explained rather than hidden.
 */
import { liveApi } from "@/lib/live"

export type PushState =
  /** This browser has no web notifications at all. */
  | "unsupported"
  /** iPhone or iPad in a browser tab: add to Home Screen first. */
  | "needs-install"
  /** The person, or their browser settings, said no. */
  | "denied"
  | "off"
  | "on"

export function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)
}

export function isInstalled(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null
  // `ready` never settles when no worker is registered (a dev build).
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>(resolve => setTimeout(() => resolve(null), 4000)),
  ])
  return reg
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return isIos() && !isInstalled() ? "needs-install" : "unsupported"
  if (Notification.permission === "denied") return "denied"
  const reg = await registration()
  if (!reg) return "unsupported"
  const sub = await reg.pushManager.getSubscription()
  return sub && Notification.permission === "granted" ? "on" : "off"
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Call from a click: browsers only ask for permission after a gesture. */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return pushState()
  const permission = await Notification.requestPermission()
  if (permission !== "granted") return permission === "denied" ? "denied" : "off"
  const reg = await registration()
  if (!reg) return "unsupported"
  const { publicKey } = await liveApi.pushKey()
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  }
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  await liveApi.pushSubscribe({
    endpoint: json.endpoint ?? sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
  })
  return "on"
}

export async function disablePush(): Promise<PushState> {
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await liveApi.pushUnsubscribe(sub.endpoint).catch(() => undefined)
    await sub.unsubscribe()
  }
  return "off"
}

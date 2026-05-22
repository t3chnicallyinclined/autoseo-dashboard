/**
 * Dashboard-side helpers for the optional bearer token the autoseo backend
 * gates protected routes on (see `src/api/auth.rs`). When the backend has
 * `DASHBOARD_TOKEN` set, every `/api/*`, `/ws`, and `/media/clipper/*`
 * request must carry the same token. We keep it in `localStorage` so the
 * user enters it once per browser.
 */

const STORAGE_KEY = "autoseo_token"
const COOKIE_KEY = "autoseo_token"

/** Event fired by `client.ts` when an /api/* call returns 401. The
 *  `<AuthGate>` listens for this and opens the token-prompt dialog. */
export const AUTH_EVENT = "autoseo:auth-required"

export function getToken(): string | null {
  if (typeof window === "undefined") return null
  try {
    const t = window.localStorage.getItem(STORAGE_KEY)
    return t && t.length > 0 ? t : null
  } catch {
    return null
  }
}

export function setToken(token: string): void {
  if (typeof window === "undefined") return
  const trimmed = token.trim()
  if (!trimmed) {
    clearToken()
    return
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, trimmed)
  } catch { /* private mode — accept loss */ }
  // Mirror to cookie so plain navigation requests (e.g. `<img>` to a
  // /media/clipper path) succeed without us having to rewrite every URL.
  try {
    // SameSite=Lax keeps the cookie usable across the same origin while
    // refusing to leak in cross-site contexts. No `Secure` flag so the
    // local-http dev path keeps working; the cloudflared tunnel is https
    // and the cookie attribute gets set there by the browser anyway.
    document.cookie = `${COOKIE_KEY}=${encodeURIComponent(trimmed)}; path=/; max-age=2592000; SameSite=Lax`
  } catch { /* harmless */ }
}

export function clearToken(): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch { /* */ }
  try {
    document.cookie = `${COOKIE_KEY}=; path=/; max-age=0; SameSite=Lax`
  } catch { /* */ }
}

/** Inject `Authorization: Bearer <token>` into a fetch `init` when the user
 *  has stored a token. Returns a new headers object so caller-supplied
 *  headers aren't mutated. */
export function withAuthHeaders(init?: RequestInit): RequestInit {
  const token = getToken()
  if (!token) return init ?? {}
  const headers = new Headers(init?.headers)
  if (!headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`)
  }
  return { ...(init ?? {}), headers }
}

/** Append `?token=...` to a WebSocket URL. Browsers can't set custom
 *  headers on a `new WebSocket()` handshake, so the URL is the only
 *  channel. The `autoseo_token` cookie is also accepted server-side as a
 *  fallback when same-origin. */
export function withAuthQuery(url: string): string {
  const token = getToken()
  if (!token) return url
  const sep = url.includes("?") ? "&" : "?"
  return `${url}${sep}token=${encodeURIComponent(token)}`
}

/** Fired by client.ts on any 401 response so the `<AuthGate>` can prompt. */
export function notifyAuthRequired(): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(AUTH_EVENT))
}

/** Short masked preview for UI display ("Bearer …abcd"). */
export function tokenPreview(): string | null {
  const t = getToken()
  if (!t) return null
  if (t.length <= 6) return "•".repeat(t.length)
  return `${t.slice(0, 3)}••${t.slice(-3)}`
}

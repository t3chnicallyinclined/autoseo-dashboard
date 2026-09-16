/**
 * Single-use tokens that arrive in a link.
 *
 * They ride in the URL's `#fragment`, which a browser never sends to a server.
 * That keeps them out of the web server's access log, where a token in the
 * path is written to disk in clear and stays there — replayable by anyone who
 * can read the file.
 *
 * A fragment does not survive a sign-in round trip through the identity
 * provider, so the first thing a page does is move it into `sessionStorage`
 * (this tab only, gone when the tab closes) and strip it from the address bar,
 * where it would otherwise sit in history, in a screenshot, and in whatever
 * the person pastes when they ask for help.
 */

export type LinkKind = "claim" | "invite"

const key = (kind: LinkKind) => `crewcut.link.${kind}`

/**
 * The token for this kind of link: out of the fragment on the first load, out
 * of session storage on the way back from signing in. Reading it also takes it
 * out of the address bar.
 */
export function takeLinkToken(kind: LinkKind): string | null {
  const fromHash = window.location.hash.replace(/^#/, "").trim()
  if (fromHash) {
    try {
      sessionStorage.setItem(key(kind), fromHash)
    } catch {
      /* private mode: the token still works for this page load */
    }
    // Same entry, no fragment: the address bar and history stop holding it.
    window.history.replaceState(null, "", window.location.pathname)
    return fromHash
  }
  try {
    return sessionStorage.getItem(key(kind))
  } catch {
    return null
  }
}

/** Forget the token once it has been spent, or once it turned out to be bad. */
export function clearLinkToken(kind: LinkKind): void {
  try {
    sessionStorage.removeItem(key(kind))
  } catch {
    /* nothing was stored */
  }
}

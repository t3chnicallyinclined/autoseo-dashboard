/**
 * What each role in a campaign can open.
 *
 * Clippers get the live room and their own posts, nothing else: no settings,
 * no other people's numbers, no studio. Admins and owners get everything.
 * The server enforces the same split; this only keeps people from landing on
 * a page that would refuse them.
 */
import { BETA_PAGES, isBetaVisible } from "@/lib/beta"
import type { Role } from "@/lib/live"

/** Only reachable once the crew release turns those pages back on. */
export const CLIPPER_PAGES = ["live-room", "my-posts"] as const

export function isAdmin(role: Role | null | undefined): boolean {
  return role === "admin" || role === "owner"
}

/** Settings reaches API keys; only the owner changes those. */
export const OWNER_PAGES = ["settings"] as const

export function canOpen(page: string, role: Role | null | undefined): boolean {
  if ((OWNER_PAGES as readonly string[]).includes(page)) return role === "owner"
  return isAdmin(role) || (CLIPPER_PAGES as readonly string[]).includes(page)
}

/**
 * Where someone lands when the app opens.
 *
 * It has to be a page they can both open AND see in the nav. A member used to
 * land on the live room, which `canOpen` allows but the current release hides
 * — an empty sidebar and a page that is not there. While the crew is off
 * there are no members, but this is the kind of trap that only shows up on
 * the day the feature returns.
 */
export function homePage(role: Role | null | undefined): string {
  // One list of clips is the product; everything else serves it.
  const first = BETA_PAGES.find(p => canOpen(p, role))
  if (isAdmin(role)) return isBetaVisible("clips") ? "clips" : (first ?? "settings")
  return first ?? "live-room"
}

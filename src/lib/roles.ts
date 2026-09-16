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

/**
 * Pages about running the server rather than using it: the API keys, spend
 * across everyone.
 *
 * Not "the owner's". With open sign-up everybody who registers owns a campaign
 * of their own, so gating this on the owner role would show every newcomer a
 * Settings page that the server then refuses. The server decides who runs it
 * (`Accounts::is_platform_admin`) and says so in `/api/account`; this just
 * keeps the page out of the nav for everyone else.
 */
export const PLATFORM_PAGES = ["settings"] as const

export function canOpen(page: string, role: Role | null | undefined, platformAdmin = false): boolean {
  if ((PLATFORM_PAGES as readonly string[]).includes(page)) return platformAdmin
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

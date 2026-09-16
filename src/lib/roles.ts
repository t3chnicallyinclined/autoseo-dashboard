/**
 * What each role in a campaign can open.
 *
 * Clippers get the live room and their own posts, nothing else: no settings,
 * no other people's numbers, no studio. Admins and owners get everything.
 * The server enforces the same split; this only keeps people from landing on
 * a page that would refuse them.
 */
import type { Role } from "@/lib/live"

export const CLIPPER_PAGES = ["live-room", "my-posts"] as const

export function isAdmin(role: Role | null | undefined): boolean {
  return role === "admin" || role === "owner"
}

export function canOpen(page: string, role: Role | null | undefined): boolean {
  return isAdmin(role) || (CLIPPER_PAGES as readonly string[]).includes(page)
}

/** Where someone lands when the app opens. */
export function homePage(role: Role | null | undefined): string {
  return isAdmin(role) ? "campaign" : "live-room"
}

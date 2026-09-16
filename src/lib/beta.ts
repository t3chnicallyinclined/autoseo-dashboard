/**
 * Which pages a beta user can reach.
 *
 * The app has fifteen pages. Ten of them are mock data, permanently-empty
 * stubs, or posting surfaces that beta deliberately does not ship — and the
 * nav is declared three separate times (`AppSidebar`, `MobileBottomNav`,
 * `CommandPalette`), so trimming it by hand means editing three lists and
 * watching them drift apart afterwards.
 *
 * Every page, route and backend endpoint still exists. Only the ways in are
 * withheld, which keeps this reversible: put a page id back in this array and
 * it returns everywhere at once.
 *
 * Beta has two halves. Live clipping for a creator's team of clippers, and
 * the studio: submit an mp4, YouTube link or Google Drive link, get clips
 * plus SEO suggestions back.
 *
 *   live-room      — the clipper's feed, instant clips, edit and post
 *   my-posts       — a clipper's own posts, views and earnings
 *   campaign       — the admin's live view and steering
 *   clippers       — per-clipper totals and the payout export
 *   campaign-setup — Twitch, the Brief and rules, invites
 *   live-tuning    — how the agent decides what is a moment
 *   work           — the studio queue, plus anything that needs a person
 *   clips          — the library
 *   copy-desk      — every platform's copy for one clip
 *   settings       — the one required key
 *
 * Which of these a person sees also depends on their role; see `roles.ts`.
 *
 * Dashboard, Pipeline and Jobs collapsed into Work. Dashboard's two largest
 * sections were a copy of the Pipeline stage list and a copy of the Jobs list,
 * and Pipeline could only ever show one job — `/api/pipeline/status` is
 * `ORDER BY updated_at DESC LIMIT 1`, which cannot represent a queue.
 */
export const BETA_PAGES = [
  "live-room",
  "my-posts",
  "campaign",
  "clippers",
  "campaign-setup",
  "live-tuning",
  "work",
  // The show's standing direction. It reaches the three prompts that decide
  // what gets clipped and how it is written about, which makes it the one
  // surface that changes output without touching a single number.
  "brief",
  "clips",
  "copy-desk",
  // The prompt editor was finished and gated off. It is the one surface that
  // lets a power user change what the pipeline actually asks the models for --
  // the ranking rubric, the per-platform copy rules, the SEO brief -- and the
  // backend (list/get/save/revert, with per-prompt revert-to-shipped) has been
  // working the whole time.
  "prompts",
  "settings",
] as const

export type BetaPage = (typeof BETA_PAGES)[number]

/**
 * Whether publishing controls are shown.
 *
 * Beta does everything except the actual posting. Worth knowing: the backend's
 * `POST /api/clips/{id}/post` never published anything either — it only
 * recorded the user's intent in the database — so hiding these removes a
 * button that already did not do what it said.
 *
 * Approve and veto go with it. Both exist to gate publishing, and without a
 * publish step they are a workflow with no downstream.
 */
export const BETA_POSTING_ENABLED = false

/**
 * Money is off for the beta: rates, estimated earnings, what a clipper is
 * owed, and the payout exports.
 *
 * Not only because the payout platform isn't wired up. A post's owner can
 * only be checked where the URL carries a handle — TikTok and X. On
 * Instagram, YouTube Shorts, Threads and Bluesky anyone can paste a
 * stranger's viral post and the view counts that accrue against it look
 * real, because they are. Showing a number next to that would be showing a
 * number we cannot stand behind.
 *
 * Views, links and approve/reject all stay on: they are the workflow. It is
 * the money on top of them that waits for a way to prove a post is yours.
 */
export const PAYOUTS_ENABLED = false

/** Whether `page` is reachable in this build. */
export function isBetaVisible(page: string): boolean {
  return (BETA_PAGES as readonly string[]).includes(page)
}

/**
 * Filter a nav list down to the reachable pages.
 *
 * Takes anything with a `page` field so the three nav declarations can share
 * it despite having different item shapes (icons, shortcuts, sections).
 */
export function visibleNavItems<T extends { page: string }>(items: T[]): T[] {
  return items.filter(item => isBetaVisible(item.page))
}

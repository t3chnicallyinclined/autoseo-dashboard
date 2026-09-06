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
 * Beta's promise is narrow on purpose — submit an mp4, YouTube link or Google
 * Drive link, get clips plus SEO suggestions back. These five pages are what
 * that needs:
 *
 *   work      — the queue, plus anything that needs a person
 *   clips     — the library
 *   copy-desk — every platform's copy for one clip, the core loop
 *   settings  — the one required key
 *
 * Dashboard, Pipeline and Jobs collapsed into Work. Dashboard's two largest
 * sections were a copy of the Pipeline stage list and a copy of the Jobs list,
 * and Pipeline could only ever show one job — `/api/pipeline/status` is
 * `ORDER BY updated_at DESC LIMIT 1`, which cannot represent a queue.
 */
export const BETA_PAGES = [
  "work",
  "clips",
  "copy-desk",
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

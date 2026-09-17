/**
 * Which pages a beta user can reach.
 *
 * ── The shape of the product ────────────────────────────────────────────
 *
 * Point Crewcut at something and clips come out. That is the whole idea, and
 * the nav is now five things: Sources, Clips, Copy & post, Rules, Settings.
 *
 * It used to be twelve, because there were two products in here. Live ran
 * sessions -> moments -> claims -> versions -> posts; the studio ran jobs ->
 * clips -> renders -> copy. Two vocabularies and two sets of screens,
 * producing the same thing: a clip with a hook, captions, a 9:16 render and
 * copy for each platform. A live stream is not a different product, it is a
 * source that keeps producing.
 *
 * The crew — inviting clippers, who claimed what, what each is owed — is
 * DEFERRED, not deleted. Claims, memberships and roles stay in the database
 * and the server still enforces them, so turning the crew back on is
 * un-hiding it rather than rebuilding it.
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
  "clips",
  "copy-desk",
  "sources",
  "rules",
  "settings",
] as const

/** Pages the crew release brings back. Kept here so the list is one edit. */
export const CREW_PAGES = [
  "live-room",
  "my-posts",
  "campaign",
  "clippers",
  "campaign-setup",
  "live-tuning",
  "work",
  "brief",
  "prompts",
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

/**
 * The crew: inviting clippers, claiming a moment before someone else does,
 * per-person posts and totals.
 *
 * Off for this release. One person pointing the agent at a stream needs none
 * of it — a moment nobody competes for does not need claiming, and a clipper
 * who does not exist does not need inviting. Every route behind it still
 * works and the server still enforces who may call what.
 */
export const CREW_ENABLED = false

/**
 * YouTube live: parked (ADR 0003). YouTube refuses to hand this server a live
 * stream, so the option is shown greyed with that reason instead of a form
 * that saves a channel nothing will ever record. The code path stays.
 */
export const LIVE_YOUTUBE_ENABLED = false

/**
 * Live clipping for everyone, or only for whoever runs the server.
 *
 * Off for the first testers: Twitch clipping is built but has never run
 * against a real stream, and a tester's first live stream is the wrong place
 * to find out. They see it greyed as coming soon; the operator keeps it, to
 * run that first real test. Rules stays open: it shapes files too, and the
 * panels that only mean something for a live stream hide with live.
 */
export const LIVE_FOR_EVERYONE = false

/**
 * Job options the hosted server cannot honour yet. Shown greyed with the
 * reason, never sent as on: a switch that changes nothing is worse than none.
 *
 * - Video re-rank needs a vision model key the server does not have.
 * - Audio clean-up needs the server built with the `enhance` feature.
 */
export const JOB_VIDEO_RERANK_AVAILABLE = false
export const JOB_AUDIO_CLEANUP_AVAILABLE = false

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

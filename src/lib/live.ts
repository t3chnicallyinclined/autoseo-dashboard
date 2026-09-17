/**
 * The live clipping API: the campaign, the moment feed, claims, versions,
 * posts, and signing in.
 *
 * Talks to the Rust server's `/api/live/*`, `/api/auth*`, `/api/workspace/*`
 * and `/api/invites/*` routes. Requests carry the session cookie; a 401 opens
 * the sign-in prompt. Errors carry the server's own sentence, which is written
 * for the person using the page, so screens show `error.message` as it is.
 */
import { notifyAuthRequired } from "@/lib/auth"

export class LiveError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "LiveError"
    this.status = status
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new LiveError(0, "Couldn't reach the server. Check your connection and try again.")
  }
  if (res.status === 401) notifyAuthRequired()
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new LiveError(res.status, data?.error ?? `Something went wrong (${res.status}).`)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

const enc = encodeURIComponent

// ── Accounts ───────────────────────────────────────────────────────────────

export type Role = "member" | "admin" | "owner"

export interface Membership {
  workspaceId: string
  workspaceName: string
  role: Role
}

export interface AccountUser {
  id: string
  email: string
  name: string
  emailVerified: boolean
}

export interface AccountStatus {
  /** `open`: a local install with no sign-in. */
  mode: "open" | "required"
  signedIn: boolean
  loginUrl?: string
  user?: AccountUser | null
  workspaces?: Membership[]
  currentWorkspaceId?: string | null
  role?: Role | null
  canCreateWorkspaces?: boolean
  /** Runs the server, not just a campaign on it. Decided by the server. */
  platformAdmin?: boolean
}

/** One piece of beta feedback, as the operator reads it. */
export interface FeedbackItem {
  id: string
  createdAt: number
  email: string | null
  workspaceId: string | null
  page: string
  message: string
  userAgent: string | null
}

export interface PendingInvite {
  id: string
  email: string | null
  role: Role
  createdAt: number
  expiresAt: number
}

export interface InvitePreview {
  workspaceName: string
  email: string | null
  role: Role
}

// ── Campaign ───────────────────────────────────────────────────────────────

export type TypeLevel = "off" | "normal" | "boost"
export type SignalLevel = "off" | "low" | "normal" | "high"

export interface SignalWeights {
  chatSpeed: SignalLevel
  clipRequests: SignalLevel
  viewerClips: SignalLevel
  raidsHype: SignalLevel
  bitsSubs: SignalLevel
  loudness: SignalLevel
  briefMatch: SignalLevel
}

export interface CampaignSettings {
  brief: { angle: string; lean_into: string[]; keep_out: string[]; audience: string }
  rules: {
    requiredMentions: string[]
    bannedTopics: string[]
    minSecs: number
    maxSecs: number
    platforms: string[]
    clippersPerMoment: number
    ratePer1kCents: number | null
    payoutBudgetCents: number | null
    claimMinutes: number
  }
  tuning: {
    momentTypes: Record<string, TypeLevel>
    alwaysCatch: string[]
    examples: { url: string; note: string }[]
    sensitivity: number
    capPerHour: number
    signals: SignalWeights
    trends: { twitchCategory: boolean; redditNews: boolean }
    autoStart: boolean
  }
  source: StreamSource
}

export interface StreamSource {
  platform: "twitch" | "youtube"
  youtubeChannel: string
}

export interface CampaignResponse {
  settings: CampaignSettings
  minScore: number
  momentTypes: { id: string; label: string; example: string }[]
  platforms: { id: string; label: string }[]
  captionStyles: string[]
}

// ── Live stream and moments ────────────────────────────────────────────────

export interface RunningView {
  sessionId: string
  platform: "twitch" | "youtube"
  videoId: string | null
  channel: string
  title: string
  category: string
  startedAt: number
  recordedSecs: number
  moments: number
  triggers: number
}

export interface LiveStatus {
  configured: boolean
  connected: { login: string; displayName: string } | null
  source: StreamSource
  /** The server has a YouTube API key, so YouTube chat feeds the agent. */
  youtubeChatEnabled: boolean
  running: RunningView | null
  latest: {
    id: string
    title: string
    category: string | null
    status: "recording" | "ended" | "failed"
    startedAt: number
    endedAt: number | null
    error: string | null
  } | null
  notes: string[]
  role: Role
}

export interface Moment {
  id: string
  sessionId: string | null
  source: "live" | "instant" | "vod" | "admin"
  startMs: number
  endMs: number
  quote: string
  why: string
  hook: string
  momentType: string
  score: number
  signals: string
  slots: number
  private: boolean
  pinned: boolean
  hidden: boolean
  draftStatus: "pending" | "rendering" | "ready" | "failed" | string
  createdAt: number
  taken: number
  openSlots: number
  myClaimId: string | null
  myClaimExpiresAt: number | null
  myClaimPosted: boolean
}

export interface Claimant {
  momentId: string
  userId: string
  name: string
  posted: boolean
}

export interface ClaimView {
  id: string
  momentId: string
  expiresAt: number
  posted: boolean
}

export interface VersionView {
  startMs: number
  endMs: number
  hook: string
  captionsOn: boolean
  captionStyle: string
  layout: "follow" | "center" | string
  renderStatus: "none" | "queued" | "rendering" | "ready" | "failed" | string
  videoReady: boolean
}

export type VersionEdit = Pick<VersionView, "startMs" | "endMs" | "hook" | "captionsOn" | "captionStyle" | "layout">

export interface ClaimDetail {
  claim: ClaimView
  moment: { startMs: number; endMs: number; quote: string; hook: string; draftReady: boolean }
  version: VersionView
  rules: { minSecs: number; maxSecs: number; platforms: string[]; requiredMentions: string[] }
  /** How far the live recording has got, when this moment's stream is still running. */
  recordedUntilMs: number | null
  handles: Record<string, string>
  captionStyles: string[]
}

export interface PlatformCopy {
  platform: string
  label: string
  caption: string
  hashtags: string[]
  required: string[]
  text: string
}

export interface PostView {
  id: string
  claimId: string
  platform: string
  url: string
  status: "tracking" | "approved" | "rejected" | string
  reason: string | null
  views: number
  viewsSource: string
  viewsUpdatedAt: number | null
  createdAt: number
  hook: string
  momentSource: string
  momentStartMs: number
}

export interface MyPosts {
  posts: PostView[]
  totalViews: number
  ratePer1kCents: number | null
  earnedCents: number | null
}

export interface ClipperRow {
  userId: string
  email: string
  name: string
  role: Role
  claims: number
  posts: number
  views: number
  lastActive: number | null
  earnedCents: number | null
}

/** A clipper's post as the campaign admin sees it. */
export interface CampaignPost {
  id: string
  claimId: string
  userId: string
  clipper: string
  email: string
  platform: string
  url: string
  status: "tracking" | "approved" | "rejected" | string
  reason: string | null
  views: number
  viewsSource: string
  createdAt: number
  hook: string
}

export const liveApi = {
  // Accounts
  account: () => call<AccountStatus>("GET", "/api/auth"),
  sendFeedback: (message: string, page: string) => call<{ ok: boolean }>("POST", "/api/feedback", { message, page }),
  listFeedback: () => call<{ feedback: FeedbackItem[] }>("GET", "/api/feedback"),
  pushKey: () => call<{ publicKey: string }>("GET", "/api/push/key"),
  pushSubscribe: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    call<{ ok: boolean }>("POST", "/api/push/subscribe", sub),
  pushUnsubscribe: (endpoint: string) => call<{ ok: boolean }>("POST", "/api/push/unsubscribe", { endpoint }),
  logout: () => call<{ logoutUrl: string | null }>("POST", "/api/auth/logout"),
  switchWorkspace: (workspaceId: string) => call<void>("POST", "/api/auth/workspace", { workspaceId }),
  invites: () => call<{ invites: PendingInvite[] }>("GET", "/api/workspace/invites"),
  createInvite: () => call<{ link: string; invite: PendingInvite }>("POST", "/api/workspace/invites", { email: null, role: "member" }),
  revokeInvite: (id: string) => call<void>("DELETE", `/api/workspace/invites/${enc(id)}`),
  // The token goes in the body, never the URL: a request line is written to
  // the web server's access log in clear, a POST body is not.
  previewInvite: (token: string) => call<InvitePreview>("POST", "/api/invites/preview", { token }),
  acceptInvite: (token: string) => call<{ workspaceId: string }>("POST", "/api/invites/accept", { token }),
  claimOwner: (token: string) => call<{ ok: boolean }>("POST", "/api/claim", { token }),

  // Campaign (admin)
  campaign: () => call<CampaignResponse>("GET", "/api/live/campaign"),
  saveCampaign: (settings: CampaignSettings) => call<{ settings: CampaignSettings; minScore: number }>("PUT", "/api/live/campaign", settings),
  disconnectTwitch: () => call<{ connected: null }>("DELETE", "/api/live/twitch"),
  start: () => call<{ sessionId: string }>("POST", "/api/live/start"),
  stop: () => call<{ stopped: boolean }>("POST", "/api/live/stop"),
  setNotes: (notes: string[]) => call<{ notes: string[] }>("PUT", "/api/live/notes", { notes }),
  flagMoment: (id: string, flags: { pinned?: boolean; hidden?: boolean }) => call<{ ok: boolean }>("PATCH", `/api/live/moments/${enc(id)}`, flags),
  clippers: () => call<{ clippers: ClipperRow[]; ratePer1kCents: number | null; payoutBudgetCents: number | null }>("GET", "/api/live/clippers"),

  // Everyone in the campaign
  status: () => call<LiveStatus>("GET", "/api/live/status"),
  moments: () => call<{ moments: Moment[]; claimants: Claimant[] }>("GET", "/api/live/moments"),
  claim: (momentId: string) => call<{ claim: ClaimView }>("POST", `/api/live/moments/${enc(momentId)}/claim`),
  clipNow: (secs: number, forTeam = false) => call<{ momentId: string; claim: ClaimView | null }>("POST", "/api/live/clip", { secs, forTeam }),
  getClaim: (claimId: string) => call<ClaimDetail>("GET", `/api/live/claims/${enc(claimId)}`),
  release: (claimId: string) => call<{ released: boolean }>("DELETE", `/api/live/claims/${enc(claimId)}`),
  saveVersion: (claimId: string, v: VersionEdit) => call<{ version: VersionView }>("PUT", `/api/live/claims/${enc(claimId)}/version`, v),
  render: (claimId: string) => call<{ renderStatus: string }>("POST", `/api/live/claims/${enc(claimId)}/render`),
  copy: (claimId: string) => call<{ posts: PlatformCopy[] }>("POST", `/api/live/claims/${enc(claimId)}/copy`),
  addPost: (claimId: string, platform: string, url: string) => call<{ postId: string; url: string }>("POST", `/api/live/claims/${enc(claimId)}/posts`, { platform, url }),
  myPosts: () => call<MyPosts>("GET", "/api/live/my/posts"),
  setMyViews: (postId: string, views: number) => call<{ ok: boolean }>("PUT", `/api/live/my/posts/${enc(postId)}/views`, { views }),
  handles: () => call<{ handles: Record<string, string> }>("GET", "/api/live/my/handles"),
  setHandles: (handles: Record<string, string>) => call<{ handles: Record<string, string> }>("PUT", "/api/live/my/handles", { handles }),

  // Posts across the campaign (admin)
  campaignPosts: () => call<{ posts: CampaignPost[] }>("GET", "/api/live/posts"),
  setPostStatus: (postId: string, status: "tracking" | "approved" | "rejected", reason?: string) =>
    call<{ ok: boolean }>("PUT", `/api/live/posts/${enc(postId)}/status`, { status, reason: reason ?? null }),
}

export const TWITCH_CONNECT_URL = "/api/live/twitch/connect"
export const CLIPPERS_CSV_URL = "/api/live/clippers.csv"
/** One row per post with its link, for the payout platform. */
export const POSTS_CSV_URL = "/api/live/posts.csv"

export function draftUrl(momentId: string, download = false): string {
  return `/api/live/moments/${enc(momentId)}/draft${download ? "?download=1" : ""}`
}

/** `bust` changes when a new render lands, so the browser never shows the old edit. */
export function versionUrl(claimId: string, opts: { download?: boolean; bust?: number } = {}): string {
  const q = new URLSearchParams()
  if (opts.download) q.set("download", "1")
  if (opts.bust) q.set("v", String(opts.bust))
  const qs = q.toString()
  return `/api/live/claims/${enc(claimId)}/video${qs ? `?${qs}` : ""}`
}

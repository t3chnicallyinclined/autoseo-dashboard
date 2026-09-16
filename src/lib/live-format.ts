/**
 * Small, pure helpers for the live clipping screens: clocks, "3 min ago",
 * money, the chip a moment shows, and whether a cut fits the campaign.
 * Kept free of React so they are tested directly.
 */
import type { Moment, CampaignSettings } from "@/lib/live"

/** Stream time as `h:mm:ss`. */
export function streamClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

/** A countdown as `m:ss`. */
export function countdown(secs: number): string {
  const v = Math.max(0, Math.floor(secs))
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`
}

/** `unixSecs` relative to now, in plain words. */
export function ago(unixSecs: number, nowMs: number = Date.now()): string {
  const d = Math.max(0, Math.round(nowMs / 1000 - unixSecs))
  if (d < 45) return "just now"
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))} min ago`
  if (d < 86_400) return `${Math.round(d / 3600)} h ago`
  const days = Math.round(d / 86_400)
  return days === 1 ? "yesterday" : `${days} days ago`
}

export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(Math.max(0, Math.round(n)))
}

export function money(cents: number | null | undefined): string {
  if (cents == null) return "—"
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** `"12.50"` → 1250. Empty → `null`. Anything that isn't a positive amount → `undefined`. */
export function dollarsToCents(input: string): number | null | undefined {
  const t = input.replace(/[$,\s]/g, "")
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined
}

export function centsToDollars(cents: number | null | undefined): string {
  return cents == null ? "" : (cents / 100).toFixed(2)
}

/** Eight status tones. Each hue means one thing; nothing else on screen is
 * coloured, so a pill is never read as a button. `red` is "on air" (it is the
 * only thing that pulses); `error` shares the hue but never moves and always
 * carries a sentence. `new` is chalk: a moment that just landed, or a pin. */
export type Tone = "green" | "blue" | "grey" | "amber" | "red" | "violet" | "error" | "new"

export const TONE_CLASS: Record<Tone, string> = {
  green: "bg-emerald-500/15 text-emerald-400",
  blue: "bg-blue-500/15 text-blue-300",
  grey: "bg-surface-3 text-off",
  amber: "bg-amber-500/15 text-amber-300",
  red: "bg-red-500/12 text-red-400",
  violet: "bg-violet-500/15 text-violet-300",
  error: "bg-red-500/12 text-red-400",
  new: "border border-primary/35 bg-primary/[0.08] text-foreground",
}

type ChipInput = Pick<Moment, "myClaimId" | "myClaimPosted" | "myClaimExpiresAt" | "openSlots" | "slots">

/** What a moment card says about who has it. */
export function momentChip(m: ChipInput, nowSecs: number): { label: string; tone: Tone } {
  if (m.myClaimId && m.myClaimPosted) return { label: "Posted · tracking views", tone: "green" }
  if (m.myClaimId) {
    const left = (m.myClaimExpiresAt ?? nowSecs) - nowSecs
    return left > 0 ? { label: `Yours · ${countdown(left)} left`, tone: "green" } : { label: "Your claim ran out", tone: "amber" }
  }
  if (m.openSlots > 0) {
    return { label: `Open · ${m.openSlots} of ${m.slots} spot${m.slots === 1 ? "" : "s"} left`, tone: "blue" }
  }
  return { label: "Taken", tone: "grey" }
}

/** Whether a cut's length fits the campaign (half a second of slack, as the server allows). */
export function lengthCheck(ms: number, minSecs: number, maxSecs: number): { secs: number; ok: boolean; note: string } {
  const secs = Math.round(ms / 100) / 10
  const ok = secs >= minSecs - 0.5 && secs <= maxSecs + 0.5
  return { secs, ok, note: ok ? "fits the campaign" : `outside the campaign's ${minSecs}–${maxSecs}s` }
}

export const PLATFORM_IDS = ["tiktok", "instagram_reels", "youtube_shorts", "x", "threads", "bluesky"] as const

const PLATFORM_LABELS: Record<string, string> = {
  tiktok: "TikTok",
  instagram_reels: "Instagram Reels",
  youtube_shorts: "YouTube Shorts",
  x: "X",
  threads: "Threads",
  bluesky: "Bluesky",
}

export function platformLabel(id: string): string {
  return PLATFORM_LABELS[id] ?? id
}

/** Longest post each platform takes (YouTube Shorts: the title). Matches the server. */
export function platformLimit(id: string): number {
  return ({ x: 280, bluesky: 300, threads: 500, youtube_shorts: 100 } as Record<string, number>)[id] ?? 2200
}

/** The minimum agent score at each sensitivity. Matches the server. */
export function minScoreFor(sensitivity: number): number {
  return [0, 45, 55, 65, 75, 85][Math.min(5, Math.max(1, Math.round(sensitivity)))]
}

/**
 * A rough expectation for the tuning page. Deliberately labelled as a guess
 * on screen: the real number depends entirely on the stream.
 */
export function expectedPerHour(tuning: CampaignSettings["tuning"]): number {
  const active = Object.values(tuning.momentTypes).filter(l => l !== "off").length
  const base = [0, 16, 12, 8, 5, 3][Math.min(5, Math.max(1, Math.round(tuning.sensitivity)))]
  return Math.min(tuning.capPerHour, Math.max(1, Math.round((base * active) / 7)))
}

export function sourceLabel(source: string): string {
  switch (source) {
    case "instant": return "Your clip"
    case "admin": return "Dropped by the admin"
    case "vod": return "From a VOD"
    default: return "Live moment"
  }
}

/** Which signals the agent hears on this platform, for the info panel. */
export function agentSignals(platform: "twitch" | "youtube", youtubeChat: boolean): { label: string; on: boolean; note?: string }[] {
  if (platform === "youtube") {
    return [
      { label: "Chat speed and \"clip it\"", on: youtubeChat, note: youtubeChat ? undefined : "needs a YouTube API key on the server" },
      { label: "Super Chats and memberships", on: youtubeChat, note: youtubeChat ? undefined : "needs a YouTube API key on the server" },
      { label: "Loud moments and laughter", on: true },
      { label: "Matches the Brief", on: true },
      { label: "Viewers clipping", on: false, note: "YouTube doesn't share these" },
      { label: "Raids and hype trains", on: false, note: "no equivalent on YouTube" },
    ]
  }
  return [
    { label: "Chat speed and \"clip it\"", on: true },
    { label: "Viewers clipping on Twitch", on: true },
    { label: "Raids and hype trains", on: true },
    { label: "Bits and gift subs", on: true },
    { label: "Loud moments and laughter", on: true },
    { label: "Matches the Brief", on: true },
  ]
}

export function initials(nameOrEmail: string | null | undefined): string {
  const s = (nameOrEmail ?? "").trim()
  if (!s) return "?"
  const base = s.includes("@") && !s.includes(" ") ? s.split("@")[0] : s
  const parts = base.split(/[\s._-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : base.slice(0, 2)
  return letters.toUpperCase()
}

import * as sample from "@/data/sample"
import type { Clip, ClipStatus, ClipScores, ClipSocial, ClipVariant, PlatformPostStatus } from "./types"
import { withAuthHeaders, notifyAuthRequired } from "@/lib/auth"

const BASE_URL = import.meta.env.VITE_API_URL ?? ""
const USE_SAMPLE = import.meta.env.VITE_USE_SAMPLE === "true"

class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${BASE_URL}${path}`
  // withAuthHeaders is a no-op when no token is stored, so this stays
  // backward-compatible with deployments that don't set DASHBOARD_TOKEN.
  const authed = withAuthHeaders(init)
  const res = await fetch(url, {
    ...authed,
    headers: {
      "Content-Type": "application/json",
      ...authed.headers,
    },
  })

  if (res.status === 401) {
    // Surface to the AuthGate so the user can paste a token. We still throw
    // so the caller's catch path runs — the gate handles retry on its own
    // by reloading queries after the token is stored.
    notifyAuthRequired()
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "")
    // The server answers errors as {"error": "..."}: show the sentence, not
    // the JSON around it.
    let message = body
    try {
      const parsed = JSON.parse(body) as { error?: unknown }
      if (typeof parsed?.error === "string" && parsed.error) message = parsed.error
    } catch { /* not JSON; keep the text */ }
    throw new ApiError(res.status, message || `${res.status} ${res.statusText}`)
  }

  return res.json()
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
}

// Raw Rust /api/clips response shape — what the autoseo backend returns.
interface RustClipPost {
  platform: string
  status: string
  external_url?: string | null
}
interface RustClipRender {
  variant: string
  path: string
  bytes?: number | null
  duration_ms?: number | null
}
interface RustClipVariant {
  variant: string
  url?: string | null
  bytes?: number | null
  duration_ms?: number | null
}
/**
 * A readable name for an episode tab.
 *
 * Jobs submitted through the dashboard carry a real name. Runs started from
 * the CLI store the absolute path of the source file, which renders as
 * `C:\\Users\\...\\work\\uploads\\...` and tells the reader nothing at tab
 * width. Take the final path segment in that case.
 */
function episodeLabel(mediaName: string | null | undefined, jobId: string): string {
  const name = mediaName?.trim()
  if (!name) return jobId
  const leaf = name.split(/[\\/]/).pop()?.trim()
  if (!leaf) return name
  // Strip a trailing extension only when it looks like one.
  return leaf.replace(/\.(mp4|mov|mkv|webm|m4v|wav|mp3|m4a)$/i, "")
}

interface RustClip {
  id: string
  job_id: string
  start_ms: number
  end_ms: number
  rank?: number | null
  score?: number | null
  hook?: string | null
  hook_type?: string | null
  status?: string | null
  reasoning_json?: string | null
  posts?: RustClipPost[] | null
  renders?: RustClipRender[] | null
  // Enriched-from-manifest fields (when manifest.json exists next to renders)
  variants?: RustClipVariant[] | null
  cover_url?: string | null
  social?: ClipSocial | null
  /** The job this clip came from. The API has always sent it; the mapper
   *  used to drop everything but the id, which left the Clips page unable
   *  to say which episode a clip belonged to. */
  job?: { id: string; media_name?: string | null; status?: string | null; created_at?: number | null } | null
  overlay_hook?: string | null
  hook_source?: string | null
  scores?: ClipScores | null
  has_captionable_words?: boolean
}

const KNOWN_STATUSES: ClipStatus[] = ["posted", "approved", "generated", "vetoed"]

/** Convert a Rust clip row into the dashboard's expected Clip shape. */
function adaptRustClip(c: RustClip): Clip {
  const durSecs = Math.max(0, Math.floor((c.end_ms - c.start_ms) / 1000))
  const mm = Math.floor(durSecs / 60)
  const ss = String(durSecs % 60).padStart(2, "0")
  const platforms: Record<string, PlatformPostStatus> = {}
  for (const p of c.posts ?? []) {
    platforms[p.platform] = (p.status as PlatformPostStatus) ?? "pending"
  }
  const status: ClipStatus = KNOWN_STATUSES.includes(c.status as ClipStatus)
    ? (c.status as ClipStatus)
    : "generated"

  // Prefer the enriched `variants` (which include /media URLs); fall back to
  // raw `renders` (path-only) so older API responses still produce something.
  const variants: ClipVariant[] = (c.variants ?? []).map(v => ({
    variant: v.variant,
    url: v.url ?? null,
    bytes: v.bytes ?? null,
    duration_ms: v.duration_ms ?? null,
  }))
  if (variants.length === 0) {
    for (const r of c.renders ?? []) {
      variants.push({
        variant: r.variant,
        url: null,
        bytes: r.bytes ?? null,
        duration_ms: r.duration_ms ?? null,
      })
    }
  }

  // Prefer the manifest's lane-specific LLM score when present; the DB-level
  // `score` is the post-blend "winner" value and collapses LLM / VLM into one
  // number, so without the manifest it's the best we can show.
  const llmScore = c.scores?.llm ?? c.score ?? 0
  const vlmScore = c.scores?.vlm ?? 0

  return {
    id: c.id,
    episodeId: c.job_id,
    // Falls back to the job id so a clip is never unattributed -- an ugly
    // header beats an anonymous one when you are trying to find a clip.
    sourceName: episodeLabel(c.job?.media_name, c.job_id),
    sourceStatus: c.job?.status ?? null,
    sourceCreatedAt: c.job?.created_at ?? 0,
    rank: c.rank ?? 0,
    hook: c.hook ?? "",
    duration: `${mm}:${ss}`,
    llmScore,
    vlmScore,
    status,
    thumbnail: c.cover_url ?? "",
    platforms,
    views: 0,
    ctr: 0,
    watchPct: 0,
    variants,
    social: c.social ?? null,
    overlayHook: c.overlay_hook ?? null,
    hookSource: c.hook_source ?? null,
    reasoning: c.reasoning_json ?? null,
    scores: c.scores ?? null,
    sourceStartMs: c.start_ms,
    sourceEndMs: c.end_ms,
    hookType: c.hook_type ?? null,
    hasCaptionableWords: c.has_captionable_words ?? false,
  }
}

/** What `withFallback` is allowed to do when the API is unavailable. */
export type FixturePolicy = "always" | "on-error" | "never"

/**
 * Decide whether the fixtures in `src/data/sample.ts` may stand in for real
 * API data.
 *
 * Pulled out as a pure function for two reasons: it is the whole of the
 * decision, and it is the part that must never regress. A production build
 * returns "never" unconditionally — `VITE_USE_SAMPLE` is honoured only in dev.
 *
 * Previously `useSample` short-circuited before any build-mode check, so a
 * production build made from a `.env` copied off `.env.example` (which shipped
 * `VITE_USE_SAMPLE=true`) rendered fabricated clips, costs and analytics as
 * though they were real, with nothing on screen saying so.
 */
export function fixturePolicy(env: { useSample: boolean; dev: boolean }): FixturePolicy {
  if (!env.dev) return "never"
  return env.useSample ? "always" : "on-error"
}

// Fallback helper: tries the API first, and may substitute fixtures per
// `fixturePolicy`. Never substitutes in a production build.
export function withFallback<T>(
  apiFn: () => Promise<T>,
  sampleData: T,
): () => Promise<T> {
  const policy = fixturePolicy({
    useSample: USE_SAMPLE,
    dev: import.meta.env.DEV,
  })

  if (policy === "always") {
    return () => Promise.resolve(sampleData)
  }
  return async () => {
    try {
      return await apiFn()
    } catch (err) {
      if (policy === "on-error") {
        console.warn("[api] Falling back to sample data:", err)
        return sampleData
      }
      throw err
    }
  }
}

// Pre-built fetchers with sample fallback
export const fetchers = {
  getShows: withFallback(
    () => api.get("/api/shows"),
    sample.shows,
  ),
  getEpisodes: withFallback(
    () => api.get("/api/episodes"),
    sample.episodes,
  ),
  // The Rust /api/clips endpoint wraps the list in `{ clips: [...] }` and uses
  // a different shape than the dashboard's older Clip type (snake_case + a
  // `posts` array vs the sample's camelCase + `platforms` map). Adapt the
  // Rust shape to what the dashboard pages expect, filling unknown fields
  // with neutral defaults.
  getClips: withFallback<Clip[]>(
    async () => {
      const data = await api.get<{ clips: RustClip[] }>("/api/clips")
      return data.clips.map(adaptRustClip)
    },
    sample.clips as unknown as Clip[],
  ),
  getClip: (id: string) =>
    withFallback<Clip>(
      async () => {
        const data = await api.get<{ clip: RustClip }>(`/api/clips/${id}`)
        return adaptRustClip(data.clip)
      },
      (sample.clips.find((c) => c.id === id) ?? sample.clips[0]) as unknown as Clip,
    )(),
  getJobs: withFallback(
    () => api.get("/api/jobs"),
    sample.jobs,
  ),
  getJob: (id: string) =>
    withFallback(
      () => api.get(`/api/jobs/${id}`),
      sample.jobs.find((j) => j.id === id) ?? sample.jobs[0],
    )(),
  getPlatforms: withFallback(
    () => api.get("/api/platforms"),
    sample.platforms,
  ),
  getTrends: withFallback(
    () => api.get("/api/trends"),
    sample.trendingTopics,
  ),
  getAgents: withFallback(
    () => api.get("/api/agents"),
    sample.agents,
  ),
  getCostData: withFallback(
    () => api.get("/api/cost"),
    sample.costData,
  ),
  getAnalytics: withFallback(
    () => api.get("/api/analytics"),
    sample.analyticsData,
  ),
  getPipelineStatus: withFallback(
    () => api.get("/api/pipeline/status"),
    sample.pipelineStages,
  ),
}

export { ApiError }

import type { Clip } from "@/api/types"

/**
 * Episode picker, shared by Clips and Copy desk.
 *
 * Both pages had the same problem: once more than one job had run, every clip
 * from every episode arrived in a single undifferentiated list, and finding
 * the run you just finished meant recognising the footage. Both need the same
 * control, so it lives here rather than in two places that drift.
 *
 * Tabs are derived from the clips themselves, never from the jobs list. That
 * guarantees a tab can never lead to an empty page — every tab shown has at
 * least one clip behind it by construction, so a job that completed having
 * rendered nothing simply does not appear.
 */

export interface EpisodeTab {
  jobId: string
  name: string
  count: number
  createdAt: number
}

/**
 * Episodes that produced clips, newest first, with counts.
 *
 * Ordering is explicit rather than inherited from the clip list: `/api/clips`
 * sorts by rank, which interleaves every job's clips, so arrival order says
 * nothing about recency. Trusting it put the oldest episode — once a failed
 * one — in front of the run the user had just watched finish.
 */
export function episodeTabs(clips: Clip[]): EpisodeTab[] {
  const seen = new Map<string, EpisodeTab>()
  for (const c of clips) {
    const existing = seen.get(c.episodeId)
    if (existing) {
      existing.count += 1
    } else {
      seen.set(c.episodeId, {
        jobId: c.episodeId,
        name: c.sourceName || c.episodeId,
        count: 1,
        createdAt: c.sourceCreatedAt ?? 0,
      })
    }
  }
  // Newest first. Ties fall back to the id so the order is at least stable
  // across renders rather than depending on Map iteration.
  return [...seen.values()].sort(
    (a, b) => b.createdAt - a.createdAt || a.jobId.localeCompare(b.jobId),
  )
}

/**
 * Resolve which episode is showing.
 *
 * Before the user picks anything, default to the newest episode rather than
 * to everything — `episodeTabs` sorts by job creation time, so the first tab
 * is the run they just watched finish.
 */
export function resolveActiveEpisode(
  episodes: EpisodeTab[],
  selected: string | null,
  touched: boolean,
): string | null {
  return touched ? selected : (episodes[0]?.jobId ?? null)
}

export function EpisodeTabs({ episodes, active, onSelect }: {
  episodes: EpisodeTab[]
  active: string | null
  onSelect: (jobId: string | null) => void
}) {
  if (episodes.length === 0) return null
  const total = episodes.reduce((n, e) => n + e.count, 0)

  const cls = (on: boolean) =>
    `shrink-0 px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors border ${
      on
        ? "bg-accent text-foreground border-border"
        : "text-muted-foreground border-transparent hover:bg-accent/40"
    }`

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
      <button onClick={() => onSelect(null)} className={cls(active === null)}>
        All episodes
        <span className="ml-1.5 font-mono text-[10.5px] text-muted-foreground/70">{total}</span>
      </button>

      {episodes.map(ep => (
        <button
          key={ep.jobId}
          onClick={() => onSelect(ep.jobId)}
          title={ep.name}
          className={cls(active === ep.jobId)}
        >
          <span className="truncate inline-block max-w-[20ch] align-bottom">{ep.name}</span>
          <span className="ml-1.5 font-mono text-[10.5px] text-muted-foreground/70">{ep.count}</span>
        </button>
      ))}
    </div>
  )
}

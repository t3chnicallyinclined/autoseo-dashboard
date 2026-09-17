import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Check, Copy, ChevronLeft, ChevronRight } from "lucide-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { useClips } from "@/api/hooks"
import { EpisodeTabs, episodeTabs, resolveActiveEpisode } from "@/components/EpisodeTabs"
import { useMarkPlatform } from "@/api/mutations"
import { QueryBoundary } from "@/components/QueryBoundary"
import { SaveVideoButton } from "@/components/SaveVideoButton"
import { useRenderClip } from "@/api/mutations"
import type { Clip, ClipSocialEntry } from "@/api/types"

/**
 * Per-platform copy for one clip, all seven visible at once.
 *
 * The clipper already writes copy for every platform into `manifest.json`, and
 * `GET /api/clips` already returns it — it was just buried behind a tab strip
 * that showed one platform at a time. For someone whose job is posting the
 * same clip to seven places, working down a list beats seven clicks per clip.
 */

/** A platform's shape: which fields it has, and what the copy is written against. */
interface PlatformSpec {
  /** Key in `clip.social` and in the `posts` table. */
  key: string
  label: string
  color: string
  /**
   * Fields in the order they are used when posting, with the character
   * targets the copy is generated against. These come from
   * `prompts/clips/social_system.txt` — the same constraints the model is
   * given — so a count that reads red here means the copy genuinely missed
   * its brief, not that the UI invented a limit.
   */
  fields: { prop: keyof ClipSocialEntry; label: string; min?: number; max: number }[]
}

const PLATFORMS: PlatformSpec[] = [
  {
    key: "youtube_shorts",
    label: "YouTube Shorts",
    color: "#ef4444",
    fields: [
      { prop: "title", label: "Title", max: 100 },
      { prop: "description", label: "Description", min: 300, max: 800 },
      { prop: "pinned_comment", label: "Pinned comment", max: 200 },
    ],
  },
  { key: "tiktok", label: "TikTok", color: "#06b6d4",
    fields: [{ prop: "caption", label: "Caption", min: 80, max: 180 }] },
  { key: "instagram_reels", label: "Instagram Reels", color: "#8b5cf6",
    fields: [{ prop: "caption", label: "Caption", min: 150, max: 400 }] },
  { key: "threads", label: "Threads", color: "#22c55e",
    // Hard-capped at 500 in src/platforms/browser/mod.rs; 400 is the target.
    fields: [{ prop: "text", label: "Text", min: 100, max: 400 }] },
  { key: "linkedin", label: "LinkedIn", color: "#3b82f6",
    fields: [{ prop: "post_text", label: "Post", max: 1500 }] },
  { key: "x", label: "X", color: "#94a3b8",
    // Hard-capped at 280 in src/platforms/browser/mod.rs; 240 is the target.
    fields: [{ prop: "text", label: "Text", max: 240 }] },
  { key: "bluesky", label: "Bluesky", color: "#06b6d4",
    fields: [{ prop: "text", label: "Text", max: 280 }] },
]

/** Amber approaching the ceiling, red past it, amber below a stated floor. */
function countColor(len: number, min: number | undefined, max: number): string {
  if (len > max) return "#ef4444"
  if (min && len < min) return "#f59e0b"
  if (len > max * 0.92) return "#f59e0b"
  return "#22c55e"
}

async function toClipboard(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    // Clipboard access is refused in some embeddings; say so rather than
    // silently doing nothing.
    toast.error("Couldn't reach the clipboard")
  }
}

function PlatformCard({
  spec, entry, hashtags, posted, onToggle, onSaveLink, busy,
}: {
  spec: PlatformSpec
  entry: ClipSocialEntry | undefined
  hashtags: string[]
  posted: boolean
  onToggle: () => void
  onSaveLink: (url: string) => void
  busy: boolean
}) {
  const [link, setLink] = useState("")
  const [linkSaved, setLinkSaved] = useState(false)
  const values = spec.fields
    .map(f => ({ ...f, value: (entry?.[f.prop] as string | undefined) ?? "" }))
    .filter(f => f.value.length > 0)

  // Nothing generated for this platform — say so instead of rendering an
  // empty card that looks like a loading state.
  if (values.length === 0) {
    return (
      <Card className="bg-card border-border gap-0 py-0">
        <CardContent className="p-4 flex items-center gap-2.5">
          <span className="size-2 rounded-sm shrink-0" style={{ background: spec.color }} />
          <span className="text-[13px] font-semibold">{spec.label}</span>
          <span className="text-xs text-muted-foreground ml-1">no copy generated for this clip</span>
        </CardContent>
      </Card>
    )
  }

  const tagLine = hashtags.map(h => (h.startsWith("#") ? h : `#${h}`)).join(" ")
  // What you actually paste: the main field plus its hashtags.
  const primary = values[values.length - 1]
  const full = tagLine ? `${primary.value}\n\n${tagLine}` : primary.value
  const head = values[values.length - 1]
  const headLen = head.value.length

  return (
    <Card className={`bg-card border-border gap-0 py-0 transition-opacity ${posted ? "opacity-60" : ""}`}>
      <CardContent className="p-4">
        {/* On a phone the two actions drop under the name and share the
            width: in one row they pushed Mark posted off the card and folded
            the count into three lines. */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2.5 mb-3">
          <span className="size-2 rounded-sm shrink-0" style={{ background: spec.color }} />
          <span className="text-[13px] font-semibold">{spec.label}</span>
          <span className="text-[10.5px] font-mono whitespace-nowrap" style={{ color: countColor(headLen, head.min, head.max) }}>
            {headLen} / {head.max}
          </span>
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            <Button variant="outline" size="sm" className="h-11 flex-1 sm:h-7 sm:flex-none text-[12.5px] sm:text-[11.5px] gap-1.5"
                    onClick={() => toClipboard(full, spec.label)}>
              <Copy className="size-3" /> Copy
            </Button>
            <Button size="sm" variant={posted ? "default" : "outline"} disabled={busy}
                    className="h-11 flex-1 sm:h-7 sm:flex-none text-[12.5px] sm:text-[11.5px] gap-1.5 sm:min-w-[104px]" onClick={onToggle}>
              {posted && <Check className="size-3" />}
              {posted ? "Posted" : "Mark posted"}
            </Button>
          </div>
        </div>

        {/* The link is how this clip's real performance gets back into the
            ranker. Shown only once the platform is marked posted, because
            before that there is nothing to link to -- and left optional, so
            marking posted never becomes a two-step chore. */}
        {posted && (
          <div className="flex items-center gap-2 mb-3">
            <Input
              value={link}
              onChange={(e) => { setLink(e.target.value); setLinkSaved(false) }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && link.trim()) {
                  onSaveLink(link.trim())
                  setLinkSaved(true)
                }
              }}
              placeholder={`Paste the ${spec.label} link (optional — teaches the ranker what worked)`}
              className="h-10 sm:h-7 text-[11.5px]"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !link.trim()}
              className="h-10 sm:h-7 text-[11.5px] shrink-0"
              onClick={() => { onSaveLink(link.trim()); setLinkSaved(true) }}
            >
              {linkSaved ? <Check className="size-3" /> : "Save link"}
            </Button>
          </div>
        )}

        <div className="space-y-2.5">
          {values.map(f => (
            <div key={String(f.prop)}>
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  {f.label}
                </span>
                <span className="text-[10px] font-mono"
                      style={{ color: countColor(f.value.length, f.min, f.max) }}>
                  {f.value.length} / {f.max}
                </span>
              </div>
              <div className="text-[12.5px] leading-relaxed text-foreground/90 whitespace-pre-line">
                {f.value}
              </div>
            </div>
          ))}
        </div>

        {hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {hashtags.map(h => (
              <span key={h} className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                {h.startsWith("#") ? h : `#${h}`}
              </span>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function CopyDesk() {
  const clipsQuery = useClips()
  const mark = useMarkPlatform()
  const render = useRenderClip()
  const [index, setIndex] = useState(0)
  // Which episode's copy to work through. See components/EpisodeTabs.
  const [episodeFilter, setEpisodeFilter] = useState<string | null>(null)
  const [episodeTouched, setEpisodeTouched] = useState(false)

  return (
    <QueryBoundary query={clipsQuery}>
      {(all: Clip[]) => {
        // Best first — this is a work queue, and the top clips are the ones
        // worth a manager's time. Sorted inline rather than memoised: this
        // body runs inside QueryBoundary's render prop, so a hook here would
        // break the rules of hooks, and the list is a few dozen items.
        const episodes = episodeTabs(all)
        const activeEpisode = resolveActiveEpisode(episodes, episodeFilter, episodeTouched)

        const clips = [...all]
          .filter(c => !activeEpisode || c.episodeId === activeEpisode)
          .sort((a, b) => (b.llmScore ?? 0) - (a.llmScore ?? 0))

        if (clips.length === 0) {
          return (
            <div className="md:p-8">
              <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Copy &amp; post</h1>
              <div className="mt-4">
                <EpisodeTabs
                  episodes={episodes}
                  active={activeEpisode}
                  onSelect={(id) => { setEpisodeFilter(id); setEpisodeTouched(true); setIndex(0) }}
                />
              </div>
              <div className="mt-6 border border-dashed border-border rounded-xl px-6 py-12 md:p-12 text-center">
                <p className="text-sm text-muted-foreground">No clips yet.</p>
                <p className="text-xs text-muted-foreground/70 mt-1.5">
                  Add a file or link on Sources, and captions for every platform land here.
                </p>
              </div>
            </div>
          )
        }

        const safeIndex = Math.min(index, clips.length - 1)
        const clip = clips[safeIndex]
        const social = clip.social ?? undefined
        const doneCount = PLATFORMS.filter(p => clip.platforms?.[p.key] === "posted").length

        return (
          <div className="md:p-6 lg:p-8 max-w-[1400px]">
            <div className="mb-4">
              {/* Switching episode resets the position: index 3 of one
                  episode has nothing to do with index 3 of another, and
                  carrying it over lands on an unrelated clip. */}
              <EpisodeTabs
                episodes={episodes}
                active={activeEpisode}
                onSelect={(id) => { setEpisodeFilter(id); setEpisodeTouched(true); setIndex(0) }}
              />
            </div>
            {/* Stacks on a phone: side by side, the counters and buttons kept
                their width and the title was drawn underneath them. */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-5 mb-5">
              <div className="min-w-0">
                <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Copy &amp; post</h1>
                <p className="text-[12.5px] text-muted-foreground mt-1 truncate">
                  {clip.hook || "Untitled clip"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
                <span className="text-[11.5px] font-mono text-muted-foreground">
                  {doneCount} of {PLATFORMS.length} marked
                </span>
                <span className="text-[11.5px] font-mono text-muted-foreground/60">
                  clip {safeIndex + 1} of {clips.length}
                </span>
                <Button variant="outline" size="sm" className="h-11 w-11 sm:h-8 sm:w-auto ml-auto sm:ml-0" disabled={safeIndex === 0} aria-label="Previous clip"
                        onClick={() => setIndex(safeIndex - 1)}>
                  <ChevronLeft className="size-3.5" />
                </Button>
                <Button size="sm" className="h-11 sm:h-8 gap-1 px-4 sm:px-2.5"
                        disabled={safeIndex >= clips.length - 1}
                        onClick={() => setIndex(safeIndex + 1)}>
                  Next clip <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] gap-4 items-start">
              {/* The clip: watch it and take the file without leaving the page */}
              <Card className="bg-card border-border gap-0 py-0 lg:sticky lg:top-4">
                <CardContent className="p-3.5">
                  {clip.thumbnail ? (
                    <img src={clip.thumbnail} alt=""
                         className="mx-auto w-full max-w-[200px] lg:max-w-none rounded-lg aspect-[9/16] object-cover bg-secondary" />
                  ) : (
                    <div className="mx-auto w-full max-w-[200px] lg:max-w-none rounded-lg aspect-[9/16] bg-secondary" />
                  )}
                  <div className="text-[13.5px] font-semibold leading-snug mt-3">
                    {clip.hook || "Untitled clip"}
                  </div>
                  <div className="flex items-center gap-2 mt-2 text-[11px]">
                    <span className="font-mono text-emerald-400">{clip.llmScore ?? "—"} / 100</span>
                    <span className="text-border">·</span>
                    <span className="font-mono text-muted-foreground">{clip.duration}</span>
                  </div>

                  {clip.overlayHook && (
                    <div className="mt-3 pt-3 border-t border-border">
                      <div className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase mb-1.5">
                        On-screen hook
                      </div>
                      <div className="text-[12.5px]">“{clip.overlayHook}”</div>
                    </div>
                  )}

                  {(!clip.variants || clip.variants.length === 0) && (
                    // Only the first few clips get a video with the job; the
                    // rest are made on request, from here or the Clips page.
                    <div className="mt-3 pt-3 border-t border-border">
                      <Button size="sm" variant="outline" className="h-10 md:h-7 w-full text-[11px]"
                              disabled={render.isPending} onClick={() => render.mutate(clip.id)}>
                        {render.isPending ? "Making the video…" : "Make the video"}
                      </Button>
                      {render.isError && <p className="mt-1.5 text-[11px] text-red-300">{render.error.message}</p>}
                    </div>
                  )}
                  {clip.variants && clip.variants.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-border">
                      <div className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase mb-1.5">
                        Download
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {clip.variants.map(v => (
                          v.url ? (
                            <SaveVideoButton key={v.variant} url={v.url} label={v.variant}
                                             filename={`${(clip.hook || "clip").replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}-${v.variant}.mp4`}
                                             className="flex-1 text-[11px]" />
                          ) : (
                            <Button key={v.variant} variant="outline" size="sm" disabled
                                    className="h-10 md:h-7 flex-1 text-[11px]">{v.variant}</Button>
                          )
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <div className="space-y-2.5">
                {PLATFORMS.map(spec => {
                  const entry = social?.[spec.key as keyof typeof social] as ClipSocialEntry | undefined
                  const posted = clip.platforms?.[spec.key] === "posted"
                  return (
                    <PlatformCard
                      key={spec.key}
                      spec={spec}
                      entry={entry}
                      hashtags={entry?.hashtags ?? entry?.tags ?? []}
                      posted={posted}
                      busy={mark.isPending}
                      onToggle={() =>
                        mark.mutate({ clipId: clip.id, platform: spec.key, posted: !posted })
                      }
                      onSaveLink={(url) =>
                        mark.mutate({ clipId: clip.id, platform: spec.key, posted: true, url })
                      }
                    />
                  )
                })}
              </div>
            </div>
          </div>
        )
      }}
    </QueryBoundary>
  )
}

import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ExternalLink, Pencil } from "lucide-react"
import { PageIntro } from "@/components/live/page-intro"
import { PAYOUTS_ENABLED } from "@/lib/beta"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Chip, Eyebrow, Hint, Panel, StatusPill } from "@/components/live/controls"
import { liveKeys, useHandles, useMyPosts } from "@/hooks/use-live"
import { useNow } from "@/hooks/use-hotkey"
import { liveApi, type PostView } from "@/lib/live"
import { ago, compactNumber, money, PLATFORM_IDS, platformLabel, sourceLabel, streamClock, type Tone } from "@/lib/live-format"
import { cn } from "@/lib/utils"

/** A clipper's own posts, views and estimated earnings. Nobody else sees this page's numbers. */

type Filter = "all" | "tracking" | "approved" | "rejected"

const STATUS: Record<string, { label: string; tone: Tone }> = {
  tracking: { label: "Tracking", tone: "blue" },
  approved: { label: "Approved", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
}

const FILTERS: Filter[] = ["all", "tracking", "approved", "rejected"]

/**
 * The row template, with and without the estimate column the beta hides.
 *
 * Both spellings are written out in full, and the `md:` variants separately,
 * because Tailwind reads the source as text: a class name assembled at
 * runtime is never generated and the row silently loses its layout.
 */
const HEAD_COLS = PAYOUTS_ENABLED
  ? "grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.7fr)]"
  : "grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1fr)]"
const ROW_COLS = PAYOUTS_ENABLED
  ? "md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.7fr)]"
  : "md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1fr)]"

export default function MyPosts({ onNavigate }: { onNavigate: (page: string) => void }) {
  const posts = useMyPosts()
  const now = useNow(60_000)
  const [filter, setFilter] = useState<Filter>("all")
  const [sort, setSort] = useState<"newest" | "views">("newest")
  const data = posts.data
  const all = data?.posts ?? []

  const rows = useMemo(() => {
    const list = all.filter(p => filter === "all" || p.status === filter)
    return [...list].sort((a, b) => (sort === "views" ? b.views - a.views : b.createdAt - a.createdAt))
  }, [all, filter, sort])

  const rate = data?.ratePer1kCents ?? null
  const counted = all.filter(p => p.status !== "rejected")
  const lastUpdate = Math.max(0, ...counted.map(p => p.viewsUpdatedAt ?? 0))
  const rejected = all.length - counted.length

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4">
      <div>
        <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">My posts</h1>
      </div>

      <PageIntro
        id="my-posts"
        lead="Everything you've posted for this campaign, and how they're doing. Only you see this page."
        steps={[
          {
            label: "Post your rendered clip on your own accounts",
            done: all.length > 0,
            action: { label: "Live room", onClick: () => onNavigate("live-room") },
          },
          {
            label: "Paste the link back on the clip",
            note: "That link is how the campaign knows the post is yours.",
          },
          {
            label: "Type your view count where the platform doesn't report one",
            note: "YouTube Shorts counts itself. TikTok, Instagram and X you enter by hand.",
          },
        ]}
      />

      <div className={cn("grid gap-3.5", PAYOUTS_ENABLED ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {PAYOUTS_ENABLED && (
          <Stat
            label="Estimated earnings"
            value={rate == null ? "—" : money(data?.earnedCents)}
            valueClass="text-emerald-400"
            note={rate == null ? "The campaign hasn't set a rate yet" : `${money(rate)} per 1,000 views`}
          />
        )}
        <Stat
          label="Views"
          value={compactNumber(data?.totalViews ?? 0)}
          note={`across ${counted.length} post${counted.length === 1 ? "" : "s"}${lastUpdate ? ` · updated ${ago(lastUpdate, now)}` : ""}`}
        />
        <Stat label="Posts" value={String(all.length)} note={rejected ? `${rejected} rejected by the campaign` : "none rejected"} />
      </div>

      <section className="rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          {FILTERS.map(f => (
            <Chip key={f} on={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : STATUS[f].label}</Chip>
          ))}
          <button
            type="button"
            onClick={() => setSort(s => (s === "views" ? "newest" : "views"))}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground"
          >
            Sort: {sort === "views" ? "most views" : "newest"}
          </button>
        </div>
        {posts.isPending ? (
          <p className="p-6 text-sm text-text-3">Loading…</p>
        ) : posts.isError ? (
          <p className="p-6 text-sm text-red-400">{posts.error.message}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-[13px] text-text-3">
            {filter === "all" ? "No posts yet. Paste a link after you post a clip and it shows up here." : "Nothing here."}
          </p>
        ) : (
          <>
            <div className={cn("hidden gap-3 border-b border-border px-4 py-2 text-[11px] text-text-3 md:grid", HEAD_COLS)}>
              <span>Clip</span><span>Platform</span><span>Posted</span><span>Status</span><span className="text-right">Views</span>{PAYOUTS_ENABLED && <span className="text-right">Est.</span>}
            </div>
            <div className="divide-y divide-border">
              {rows.map(p => <PostRow key={p.id} post={p} rate={rate} now={now} />)}
            </div>
          </>
        )}
      </section>

      <Handles />
    </div>
  )
}

function Stat({ label, value, note, valueClass }: { label: string; value: string; note: string; valueClass?: string }) {
  return (
    <div className="relative rounded-lg border border-border bg-card px-4 py-4">
      <Eyebrow>{label}</Eyebrow>
      <div className={cn("mt-1.5 tabular-nums text-2xl font-medium", valueClass)}>{value}</div>
      <div className="mt-0.5 text-xs text-text-3">{note}</div>
    </div>
  )
}

function PostRow({ post, rate, now }: { post: PostView; rate: number | null; now: number }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(String(post.views))
  const save = useMutation({
    mutationFn: (views: number) => liveApi.setMyViews(post.id, views),
    onSuccess: () => {
      setEditing(false)
      void qc.invalidateQueries({ queryKey: liveKeys.myPosts })
    },
    onError: e => toast.error(e.message),
  })
  // YouTube counts update by themselves; the other platforms don't share views, so clippers enter them.
  const auto = post.viewsSource === "youtube"
  const status = STATUS[post.status] ?? { label: post.status, tone: "grey" as Tone }
  const est = post.status === "rejected" || rate == null ? null : Math.floor((post.views * rate) / 1000)

  return (
    <div className={cn("grid grid-cols-1 gap-1.5 px-4 py-3 text-[12.5px] md:items-center md:gap-3", ROW_COLS)}>
      <div className="min-w-0">
        <div className="truncate">{post.hook || "Untitled clip"}</div>
        <div className="mt-0.5 text-[11px] text-text-3">{sourceLabel(post.momentSource)} · {streamClock(post.momentStartMs)}</div>
      </div>
      <a href={post.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-foreground hover:text-foreground">
        {platformLabel(post.platform)} <ExternalLink className="size-3" />
      </a>
      <span className="text-muted-foreground">{ago(post.createdAt, now)}</span>
      <div className="min-w-0">
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
        {post.reason && <div className="mt-1 text-[11px] text-red-400">{post.reason}</div>}
      </div>
      <div className="md:text-right">
        {editing ? (
          <form
            className="flex items-center gap-1.5 md:justify-end"
            onSubmit={e => {
              e.preventDefault()
              const n = Number(value.replace(/[,\s]/g, ""))
              if (Number.isFinite(n) && n >= 0) save.mutate(Math.round(n))
              else toast.error("Enter the view count as a number.")
            }}
          >
            <Input autoFocus inputMode="numeric" value={value} onChange={e => setValue(e.target.value)} className="h-7 w-24 text-right tabular-nums text-xs" />
            <Button type="submit" size="sm" className="h-7 text-xs" disabled={save.isPending}>Save</Button>
          </form>
        ) : (
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            {compactNumber(post.views)}
            {auto ? (
              <span className="text-[10.5px] text-text-3">auto</span>
            ) : (
              <button
                type="button"
                aria-label="Update views"
                title="Enter the views the app shows"
                onClick={() => { setValue(String(post.views)); setEditing(true) }}
                className="text-text-3 hover:text-foreground"
              >
                <Pencil className="size-3" />
              </button>
            )}
          </span>
        )}
      </div>
      {PAYOUTS_ENABLED && <span className={cn("tabular-nums md:text-right", est == null ? "text-text-3" : "text-emerald-400")}>{est == null ? "—" : money(est)}</span>}
    </div>
  )
}

function Handles() {
  const qc = useQueryClient()
  const handles = useHandles()
  const [draft, setDraft] = useState<Record<string, string> | null>(null)
  const values = draft ?? handles.data?.handles ?? {}
  const save = useMutation({
    mutationFn: (h: Record<string, string>) => liveApi.setHandles(h),
    onSuccess: r => {
      qc.setQueryData(liveKeys.handles, r)
      setDraft(null)
      toast.success("Saved your accounts.")
    },
    onError: e => toast.error(e.message),
  })
  return (
    <Panel title="Your accounts" note="used to check a pasted link is really yours">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PLATFORM_IDS.map(id => (
          <label key={id} className="block">
            <Eyebrow className="mb-1">{platformLabel(id)}</Eyebrow>
            <Input value={values[id] ?? ""} onChange={e => setDraft({ ...values, [id]: e.target.value })} placeholder="@yourhandle" className="h-8 text-[13px]" />
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="sm" disabled={!draft || save.isPending} onClick={() => draft && save.mutate(draft)}>Save accounts</Button>
        <Hint className="mt-0">Leave a platform empty if you don't post there.</Hint>
      </div>
    </Panel>
  )
}

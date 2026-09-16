import { Fragment, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ChevronRight, Download, ExternalLink, UserPlus } from "lucide-react"
import { PageIntro } from "@/components/live/page-intro"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StatusPill } from "@/components/live/controls"
import { liveKeys, useCampaignPosts, useClippers } from "@/hooks/use-live"
import { useNow } from "@/hooks/use-hotkey"
import { CLIPPERS_CSV_URL, POSTS_CSV_URL, liveApi, type CampaignPost } from "@/lib/live"
import { ago, compactNumber, money, platformLabel, type Tone } from "@/lib/live-format"
import { cn } from "@/lib/utils"

/**
 * Per-clipper totals, each clipper's posts with approve and reject, and the
 * exports a payout platform can take.
 */

const ROLE = {
  member: { label: "Clipper", tone: "blue" },
  admin: { label: "Admin", tone: "violet" },
  owner: { label: "Owner", tone: "violet" },
} as const

const POST_STATUS: Record<string, { label: string; tone: Tone }> = {
  tracking: { label: "Tracking", tone: "blue" },
  approved: { label: "Approved", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
}

// `onNavigate` returns with the Invite button once invite links are switched on.
export default function Clippers({ onNavigate }: { onNavigate: (page: string) => void }) {
  const q = useClippers()
  const posts = useCampaignPosts()
  const now = useNow(60_000)
  const [open, setOpen] = useState<string | null>(null)
  const rows = q.data?.clippers ?? []
  const owed = rows.reduce((sum, r) => sum + (r.earnedCents ?? 0), 0)
  const postsBy = new Map<string, CampaignPost[]>()
  for (const p of posts.data?.posts ?? []) postsBy.set(p.userId, [...(postsBy.get(p.userId) ?? []), p])
  const rate = q.data?.ratePer1kCents ?? null

  return (
    <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Clippers</h1>
        </div>
        <div className="flex flex-col items-start">
          <Button variant="outline" className="gap-1.5 disabled:opacity-45" disabled>
            <UserPlus className="size-4" /> Invite
          </Button>
          {/* A greyed-out control says why on screen, not only in a tooltip. */}
          <span className="mt-1 text-[11px] text-text-3">Invite links are coming soon</span>
        </div>
        <Button asChild variant="outline" className="gap-1.5">
          <a href={CLIPPERS_CSV_URL} download><Download className="size-4" /> Totals (CSV)</a>
        </Button>
        <Button asChild className="gap-1.5">
          <a href={POSTS_CSV_URL} download><Download className="size-4" /> Export links for payout</a>
        </Button>
      </div>

      <PageIntro
        id="clippers"
        lead="Everyone clipping for this campaign, what they've posted, and what they're owed. Open a row to see that person's posts."
        steps={[
          {
            label: "Open a link and check the post is really up",
            done: rows.length > 0,
          },
          {
            label: "Approve it, or reject it with a reason",
            note: "A rejected post stops counting toward what they're owed, and they're told why.",
          },
          {
            label: "Export the links when it's time to pay",
            note: "Every number here is an estimate — your payout platform's count is the one that settles it.",
          },
          {
            label: "Change the rate or the budget",
            action: { label: "Setup & rules", onClick: () => onNavigate("campaign-setup") },
          },
        ]}
      />

      {q.data && (
        <p className="text-xs text-muted-foreground">
          {rate == null
            ? "No pay rate set yet. Set one in Setup & rules to see what's owed."
            : `${money(rate)} per 1,000 views · ${money(owed)} owed so far${q.data.payoutBudgetCents != null ? ` of a ${money(q.data.payoutBudgetCents)} budget` : ""} · rejected posts don't count`}
        </p>
      )}

      <section className="overflow-x-auto rounded-lg border border-border bg-card">
        {q.isPending ? (
          <p className="p-6 text-sm text-text-3">Loading…</p>
        ) : q.isError ? (
          <p className="p-6 text-sm text-red-400">{q.error.message}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-[13px] text-text-3">Nobody here yet. Make invite links in Setup &amp; rules.</p>
        ) : (
          <table className="w-full min-w-[760px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] text-text-3">
                <th className="px-4 py-2.5 font-normal">Clipper</th>
                <th className="py-2.5 font-normal">Role</th>
                <th className="py-2.5 text-right font-normal">Claims</th>
                <th className="py-2.5 text-right font-normal">Posts</th>
                <th className="py-2.5 text-right font-normal">Views</th>
                <th className="py-2.5 text-right font-normal">Est. owed</th>
                <th className="px-4 py-2.5 text-right font-normal">Last active</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const theirs = postsBy.get(r.userId) ?? []
                const expanded = open === r.userId && theirs.length > 0
                return (
                  <Fragment key={r.userId}>
                    <tr
                      className={cn("border-b border-border", theirs.length > 0 && "cursor-pointer hover:bg-accent/30", expanded && "bg-raised")}
                      onClick={() => theirs.length > 0 && setOpen(o => (o === r.userId ? null : r.userId))}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <ChevronRight className={cn("size-3 text-text-3 transition-transform", expanded && "rotate-90", theirs.length === 0 && "opacity-0")} />
                          <div>
                            <div>{r.name || r.email}</div>
                            {r.name && <div className="text-[11px] text-text-3">{r.email}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5"><StatusPill tone={ROLE[r.role].tone}>{ROLE[r.role].label}</StatusPill></td>
                      <td className="py-2.5 text-right tabular-nums text-foreground">{r.claims}</td>
                      <td className="py-2.5 text-right tabular-nums text-foreground">{r.posts}</td>
                      <td className="py-2.5 text-right tabular-nums">{compactNumber(r.views)}</td>
                      <td className="py-2.5 text-right tabular-nums text-emerald-400">{money(r.earnedCents)}</td>
                      <td className="px-4 py-2.5 text-right text-xs text-muted-foreground">{r.lastActive ? ago(r.lastActive, now) : "Not yet"}</td>
                    </tr>
                    {expanded && (
                      <tr className="border-b border-border bg-raised">
                        <td colSpan={7} className="px-4 py-2">
                          <div className="flex flex-col divide-y divide-border">
                            {theirs.map(p => <PostLine key={p.id} post={p} now={now} />)}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

function PostLine({ post, now }: { post: CampaignPost; now: number }) {
  const qc = useQueryClient()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")
  const status = POST_STATUS[post.status] ?? { label: post.status, tone: "grey" as Tone }
  const setStatus = useMutation({
    mutationFn: (p: { status: "approved" | "rejected" | "tracking"; reason?: string }) => liveApi.setPostStatus(post.id, p.status, p.reason),
    onSuccess: () => {
      setRejecting(false)
      setReason("")
      for (const key of [liveKeys.posts, liveKeys.clippers]) void qc.invalidateQueries({ queryKey: key })
    },
    onError: e => toast.error(e.message),
  })

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2 text-xs">
      <span className="min-w-[160px] flex-1 truncate text-foreground">{post.hook || "Untitled clip"}</span>
      <span className="w-28 text-muted-foreground">{platformLabel(post.platform)}</span>
      <a href={post.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="flex w-56 min-w-0 items-center gap-1 text-foreground underline underline-offset-2 hover:text-white">
        <span className="truncate">{post.url.replace(/^https?:\/\/(www\.)?/, "")}</span>
        <ExternalLink className="size-3 shrink-0" />
      </a>
      <span className="w-24 text-right tabular-nums" title={post.viewsSource === "youtube" ? "Counted from YouTube" : post.viewsSource === "manual" ? "Typed in by the clipper" : post.viewsSource === "admin" ? "Set by an admin" : "No views yet"}>
        {compactNumber(post.views)}
        <span className="ml-1 text-[10px] text-text-3">{post.viewsSource === "youtube" ? "auto" : post.viewsSource === "manual" ? "typed" : post.viewsSource === "admin" ? "admin" : ""}</span>
      </span>
      <span className="w-20 text-text-3">{ago(post.createdAt, now)}</span>
      <StatusPill tone={status.tone}>{status.label}</StatusPill>
      {post.reason && <span className="max-w-[220px] truncate text-red-400" title={post.reason}>{post.reason}</span>}
      <div className="ml-auto flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
        {rejecting ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={e => {
              e.preventDefault()
              setStatus.mutate({ status: "rejected", reason: reason.trim() || undefined })
            }}
          >
            <Input autoFocus value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason the clipper sees" maxLength={200} className="h-7 w-52 text-xs" />
            <Button type="submit" size="sm" variant="destructive" className="h-7 text-xs" disabled={setStatus.isPending}>Reject</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setRejecting(false)}>Cancel</Button>
          </form>
        ) : (
          <>
            {post.status !== "approved" && (
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ status: "approved" })}>Approve</Button>
            )}
            {post.status !== "rejected" ? (
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={setStatus.isPending} onClick={() => setRejecting(true)}>Reject</Button>
            ) : (
              <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ status: "tracking" })}>Undo</Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

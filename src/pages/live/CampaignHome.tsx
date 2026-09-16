import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Eye, EyeOff, Pin, PinOff, Play, Scissors, Square, TriangleAlert, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AgentSignals, DraftThumb, Hint, Kbd, LiveDot, Panel, TwitchPlayer, YouTubePlayer } from "@/components/live/controls"
import { PageIntro } from "@/components/live/page-intro"
import { PAYOUTS_ENABLED } from "@/lib/beta"
import { liveKeys, useCampaign, useClippers, useLiveStatus, useMoments } from "@/hooks/use-live"
import { useHotkey, useNow } from "@/hooks/use-hotkey"
import { liveApi, type Claimant, type LiveStatus, type Moment } from "@/lib/live"
import { agentSignals, compactNumber, money, streamClock } from "@/lib/live-format"
import { cn } from "@/lib/utils"

/**
 * The campaign admin's live view: is it recording, what the agent is finding,
 * who took what, and a way to steer tonight without touching the settings.
 */
export default function CampaignHome({ onNavigate }: { onNavigate: (page: string) => void }) {
  const qc = useQueryClient()
  const status = useLiveStatus()
  const feed = useMoments()
  const clippers = useClippers()
  const campaign = useCampaign()
  const now = useNow(1000)

  const s = status.data
  const running = s?.running ?? null
  const youtube = s?.source?.platform === "youtube"
  const channel = youtube
    ? (s?.source?.youtubeChannel ? { login: s.source.youtubeChannel.replace(/^https?:\/\/(www\.)?/, ""), displayName: running?.channel ?? "YouTube" } : null)
    : s?.connected ?? null

  const start = useMutation({
    mutationFn: liveApi.start,
    onSuccess: () => {
      toast.success("Listening. Moments will start landing in the feed.")
      void qc.invalidateQueries({ queryKey: liveKeys.status })
    },
    onError: e => toast.error(e.message),
  })
  const stop = useMutation({
    mutationFn: liveApi.stop,
    onSuccess: () => void qc.invalidateQueries({ queryKey: liveKeys.status }),
    onError: e => toast.error(e.message),
  })
  const [note, setNote] = useState("")
  const notes = useMutation({
    mutationFn: (list: string[]) => liveApi.setNotes(list),
    onSuccess: r => {
      qc.setQueryData<LiveStatus>(liveKeys.status, old => (old ? { ...old, notes: r.notes } : old))
      setNote("")
    },
    onError: e => toast.error(e.message),
  })
  const flag = useMutation({
    mutationFn: (p: { id: string; pinned?: boolean; hidden?: boolean }) => liveApi.flagMoment(p.id, { pinned: p.pinned, hidden: p.hidden }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: liveKeys.moments }),
    onError: e => toast.error(e.message),
  })
  const drop = useMutation({
    mutationFn: () => liveApi.clipNow(30, true),
    onSuccess: () => {
      toast.success("Dropped the last 30 seconds into the team's feed.")
      void qc.invalidateQueries({ queryKey: liveKeys.moments })
    },
    onError: e => toast.error(e.message),
  })
  useHotkey("c", () => { if (!drop.isPending) drop.mutate() }, !!running)

  const moments = feed.data?.moments ?? []
  const claimantsBy = new Map<string, Claimant[]>()
  for (const c of feed.data?.claimants ?? []) claimantsBy.set(c.momentId, [...(claimantsBy.get(c.momentId) ?? []), c])
  const rows = clippers.data?.clippers ?? []
  const owed = rows.reduce((sum, r) => sum + (r.earnedCents ?? 0), 0)
  const budget = clippers.data?.payoutBudgetCents ?? null
  const team = [...rows].filter(r => r.role === "member" || r.posts > 0).sort((a, b) => b.views - a.views).slice(0, 12)
  const clockSecs = running ? running.recordedSecs + Math.max(0, (now - status.dataUpdatedAt) / 1000) : 0
  const currentNotes = s?.notes ?? []
  const addNote = () => {
    const n = note.trim()
    if (n) notes.mutate([...currentNotes, n])
  }

  const health = [
    { label: "Recording", detail: running ? `${streamClock(clockSecs * 1000)} so far` : "Not recording", on: !!running },
    { label: "Moments tonight", detail: running ? `${running.moments} found from ${running.triggers} spikes checked` : "—", on: !!running && running.moments > 0 },
    { label: youtube ? "YouTube" : "Twitch", detail: channel ? (youtube ? channel.login : `twitch.tv/${channel.login}`) : youtube ? "No channel yet" : "Not connected", on: !!channel },
    {
      label: "Starts",
      detail: campaign.data ? (campaign.data.settings.tuning.autoStart ? "by itself when the channel goes live" : "when you press Start") : "—",
      on: !!campaign.data?.settings.tuning.autoStart,
    },
  ]

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-border px-4 py-3 md:px-6">
        {running ? (
          <div className="flex items-center gap-2">
            <LiveDot />
            <span className="text-xs font-semibold text-red-500">LIVE</span>
            <span className="tabular-nums text-sm text-foreground">{streamClock(clockSecs * 1000)}</span>
          </div>
        ) : (
          <span className="rounded-full bg-surface-3 px-2.5 py-0.5 text-[11px] font-semibold text-off">OFFLINE</span>
        )}
        {channel && <span className="text-sm text-muted-foreground">{youtube ? channel.login : `twitch.tv/${channel.login}`}</span>}
        {running?.title && <span className="hidden max-w-[28ch] truncate text-sm text-text-3 lg:inline">{running.title}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          {PAYOUTS_ENABLED && budget != null && (
            <span>Payout <span className="tabular-nums text-foreground">{money(owed)}</span> of {money(budget)}</span>
          )}
          {running ? (
            <Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={stop.isPending} onClick={() => stop.mutate()}>
              <Square className="size-3.5" /> Stop listening
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button size="sm" className="h-8 gap-1.5 disabled:opacity-45" disabled={!channel || start.isPending} onClick={() => start.mutate()}>
                <Play className="size-3.5" /> {start.isPending ? "Starting…" : "Start listening"}
              </Button>
              {!channel && <span className="text-[11px] text-text-3">Add a channel in Setup first</span>}
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-1 flex-col gap-4 p-4 md:p-6 xl:flex-row">
        <div className="flex min-w-0 flex-col gap-4 xl:flex-[1.6]">
          <PageIntro
            id="campaign"
            title="Campaign home"
            lead="Your side of tonight's stream: what the agent is finding, and who on the crew is working on it."
            steps={[
              {
                label: "Add the creator's channel",
                done: !!channel,
                note: "A YouTube channel is just a link — nobody has to sign in.",
                action: { label: "Set up", onClick: () => onNavigate("campaign-setup") },
              },
              {
                label: "Start listening while they're live",
                done: !!running,
                note: "It also starts by itself within a minute of them going live.",
              },
              {
                label: "Steer what gets clipped",
                note: "Pin a moment to the top, hide one, or nudge the agent mid-stream.",
                action: { label: "Live tuning", onClick: () => onNavigate("live-tuning") },
              },
            ]}
          />
          {s && !s.configured && !youtube && (
            <Banner tone="amber">Live clipping isn't switched on for this server yet. The server needs its Twitch app keys.</Banner>
          )}
          {youtube && !channel && (
            <Banner tone="blue" action={<Button size="sm" className="h-7" onClick={() => onNavigate("campaign-setup")}>Add the channel</Button>}>
              Add the creator's YouTube channel to start finding moments.
            </Banner>
          )}
          {s?.configured && !youtube && !channel && (
            <Banner tone="blue" action={<Button size="sm" className="h-7" onClick={() => onNavigate("campaign-setup")}>Connect Twitch</Button>}>
              Connect the creator's Twitch channel to start finding moments.
            </Banner>
          )}
          {!running && s?.latest?.status === "failed" && s.latest.error && (
            <Banner tone="red">The last stream stopped: {s.latest.error}</Banner>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr]">
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-border bg-raised">
              {youtube && running?.videoId ? (
                <YouTubePlayer videoId={running.videoId} className="absolute inset-0 size-full" />
              ) : !youtube && channel ? (
                <TwitchPlayer channel={channel.login} className="absolute inset-0 size-full" />
              ) : null}
            </div>
            <Panel title="What the agent hears" note={youtube ? "YouTube gives fewer hints than Twitch" : undefined}>
              <div className="mb-3 border-b border-border pb-3">
                <AgentSignals items={agentSignals(youtube ? "youtube" : "twitch", !!s?.youtubeChatEnabled)} />
              </div>
              <ul className="flex flex-col gap-2 text-[12.5px]">
                {health.map(h => (
                  <li key={h.label} className="flex items-center gap-2">
                    <span className={cn("size-[7px] shrink-0 rounded-full", h.on ? "bg-emerald-500" : "bg-line-strong")} />
                    <span className="text-foreground">{h.label}</span>
                    <span className="ml-auto truncate text-right text-text-3">{h.detail}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Panel title="Steer tonight" note="added to the agent's instructions for this stream only">
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); addNote() }}>
              <Input
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="e.g. focus on the donation reactions"
                disabled={!running}
                maxLength={200}
                className="h-8 text-[13px]"
              />
              <Button type="submit" size="sm" className="h-8" disabled={!running || !note.trim() || notes.isPending}>Nudge</Button>
            </form>
            {currentNotes.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {currentNotes.map((n, i) => (
                  <span key={`${n}-${i}`} className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/[0.08] px-2.5 py-1 text-[11.5px] text-foreground">
                    {n}
                    <button type="button" aria-label={`Remove ${n}`} onClick={() => notes.mutate(currentNotes.filter((_, j) => j !== i))} className="opacity-60 hover:opacity-100">
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {!running && <Hint>Available while the stream is live.</Hint>}
          </Panel>

          <Panel
            title="Moments"
            note="what clippers see, with who took each"
            action={
              <div className="flex items-center gap-2">
                {!running && <span className="text-[11px] text-text-3">While the stream is live</span>}
                <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs disabled:opacity-45" disabled={!running || drop.isPending} onClick={() => drop.mutate()}>
                  <Scissors className="size-3.5" /> Drop a moment for the team <Kbd>C</Kbd>
                </Button>
              </div>
            }
          >
            {feed.isPending ? (
              <p className="text-xs text-text-3">Loading…</p>
            ) : moments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-4 text-center text-[12.5px] text-text-3">No moments yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {moments.map(m => (
                  <MomentRow
                    key={m.id}
                    m={m}
                    claimants={claimantsBy.get(m.id) ?? []}
                    busy={flag.isPending && flag.variables?.id === m.id}
                    onPin={() => flag.mutate({ id: m.id, pinned: !m.pinned })}
                    onHide={() => flag.mutate({ id: m.id, hidden: !m.hidden })}
                  />
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-4 xl:flex-1">
          <Panel
            title="Team"
            note={`${rows.filter(r => r.role === "member").length} clipper${rows.filter(r => r.role === "member").length === 1 ? "" : "s"}`}
            action={<Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => onNavigate("clippers")}>All clippers</Button>}
          >
            {team.length === 0 ? (
              <p className="text-[12.5px] text-text-3">No clippers yet. Make invite links in Setup &amp; rules.</p>
            ) : (
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] text-text-3">
                    <th className="pb-1.5 font-normal">Clipper</th>
                    <th className="pb-1.5 text-right font-normal">Posts</th>
                    <th className="pb-1.5 text-right font-normal">Views</th>
                  </tr>
                </thead>
                <tbody>
                  {team.map(r => (
                    <tr key={r.userId} className="border-b border-border last:border-0">
                      <td className="max-w-0 truncate py-2">{r.name || r.email}</td>
                      <td className="py-2 text-right tabular-nums text-foreground">{r.posts}</td>
                      <td className="py-2 text-right tabular-nums">{compactNumber(r.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}

function Banner({ tone, children, action }: { tone: "amber" | "blue" | "red"; children: React.ReactNode; action?: React.ReactNode }) {
  const styles = {
    amber: "border-amber-500/25 bg-amber-500/5 text-amber-200",
    blue: "border-primary/25 bg-primary/[0.05] text-foreground",
    red: "border-red-500/25 bg-red-500/5 text-red-200",
  }[tone]
  return (
    <div className={cn("flex flex-wrap items-center gap-2.5 rounded-lg border px-3.5 py-3 text-[12.5px]", styles)}>
      <TriangleAlert className="size-4 shrink-0" />
      <span className="flex-1">{children}</span>
      {action}
    </div>
  )
}

function MomentRow({ m, claimants, busy, onPin, onHide }: {
  m: Moment
  claimants: Claimant[]
  busy: boolean
  onPin: () => void
  onHide: () => void
}) {
  const spots = m.openSlots > 0 ? `${m.openSlots} of ${m.slots} spot${m.slots === 1 ? "" : "s"} left` : "full"
  const who = claimants.map(c => `${c.name} ${c.posted ? "posted" : "editing"}`).join(" · ")
  const line = m.hidden ? "Hidden from clippers" : who ? `${who} · ${spots}` : `Open · ${spots}`
  return (
    <div className={cn(
      "flex items-center gap-3 rounded-lg border bg-raised px-3 py-2.5",
      m.pinned ? "border-primary/35" : "border-border",
      m.hidden && "opacity-50",
    )}>
      <DraftThumb momentId={m.id} status={m.draftStatus} className="h-[46px] w-[26px]" />
      <span className="w-14 shrink-0 tabular-nums text-[11px] text-muted-foreground">{streamClock(m.startMs)}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px]">
          {m.pinned && <span className="font-medium text-foreground">Pinned · </span>}“{m.quote || m.hook}”
        </div>
        <div className="mt-0.5 truncate text-[11.5px] text-text-3">{line}</div>
      </div>
      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={busy} onClick={onPin} title={m.pinned ? "Unpin" : "Pin to the top of the feed"}>
        {m.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        <span className="hidden sm:inline">{m.pinned ? "Unpin" : "Pin"}</span>
      </Button>
      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={busy} onClick={onHide} title={m.hidden ? "Show to clippers" : "Hide from clippers"}>
        {m.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
        <span className="hidden sm:inline">{m.hidden ? "Show" : "Hide"}</span>
      </Button>
    </div>
  )
}

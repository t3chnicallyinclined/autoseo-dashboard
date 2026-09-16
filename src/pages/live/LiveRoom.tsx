import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Check, ChevronDown, Scissors } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AgentSignals, DraftThumb, Eyebrow, Kbd, LiveDot, Segmented, StatusPill, TwitchPlayer, YouTubePlayer } from "@/components/live/controls"
import { PageIntro } from "@/components/live/page-intro"
import { CREW_ENABLED, PAYOUTS_ENABLED } from "@/lib/beta"
import { liveKeys, useLiveStatus, useMoments, useMyPosts } from "@/hooks/use-live"
import { useHotkey, useNow } from "@/hooks/use-hotkey"
import { liveApi, type Moment } from "@/lib/live"
import { ago, agentSignals, countdown, money, momentChip, streamClock } from "@/lib/live-format"
import { cn } from "@/lib/utils"
import { ClipEditor } from "./ClipEditor"

/**
 * The clipper's live room: the stream, a Twitch-style instant clip button,
 * the moment feed, and their own clips in progress. Claiming a moment or
 * editing an instant clip opens the editor in place.
 */

const LENGTH_KEY = "autoseo.clipLength"
const JUST_TAKEN_MS = 8000
/** How many moments the feed shows before it asks, when it sits on another page. */
const EMBEDDED_FEED = 4

function readLength(): "30" | "60" {
  try {
    return localStorage.getItem(LENGTH_KEY) === "60" ? "60" : "30"
  } catch {
    return "30"
  }
}

/** Moments another clipper took a moment ago, so the card says so instead of vanishing. */
function useJustTaken(moments: Moment[] | undefined, now: number): Set<string> {
  const previous = useRef(new Map<string, number>())
  const [marks, setMarks] = useState(() => new Map<string, number>())
  useEffect(() => {
    if (!moments) return
    const newlyTaken: string[] = []
    const next = new Map<string, number>()
    for (const m of moments) {
      const before = previous.current.get(m.id)
      if (before !== undefined && before > 0 && m.openSlots === 0 && !m.myClaimId) newlyTaken.push(m.id)
      next.set(m.id, m.openSlots)
    }
    previous.current = next
    if (newlyTaken.length > 0) {
      const until = Date.now() + JUST_TAKEN_MS
      setMarks(cur => {
        const c = new Map(cur)
        for (const id of newlyTaken) c.set(id, until)
        return c
      })
    }
  }, [moments])
  return useMemo(() => new Set([...marks].filter(([, until]) => until > now).map(([id]) => id)), [marks, now])
}

/**
 * The live half of Clips: the stream, the instant clip button, and what the
 * agent has found so far.
 *
 * `embedded` drops the full-height framing so this can sit above the clip
 * library on one screen. A live stream is not a different product from a
 * podcast — it is a source that keeps producing — so it should not be a
 * different place to go.
 */
export default function LiveRoom({ embedded = false, onEditing }: {
  embedded?: boolean
  /** Told when the editor opens, so the page underneath can stand down. */
  onEditing?: (open: boolean) => void
} = {}) {
  const qc = useQueryClient()
  const status = useLiveStatus()
  const feed = useMoments()
  // Only the earnings figure used this, and that is behind the flag.
  const myPosts = useMyPosts(PAYOUTS_ENABLED)
  const now = useNow(1000)
  const nowSecs = Math.floor(now / 1000)
  const [length, setLength] = useState<"30" | "60">(readLength)
  const [editing, setEditing] = useState<{ claimId: string; instant: boolean } | null>(null)
  const [tray, setTray] = useState<{ claimId: string; secs: number } | null>(null)
  const [showTaken, setShowTaken] = useState(false)
  const [showAllMoments, setShowAllMoments] = useState(false)
  const justTaken = useJustTaken(feed.data?.moments, now)

  // The clip library below binds J/K/Space/1/2/3 on the window and the editor
  // binds Space/I/O. Whoever hosts this has to stand its own shortcuts down
  // while the editor is open, or one keypress does two things.
  useEffect(() => { onEditing?.(!!editing) }, [editing, onEditing])

  useEffect(() => {
    try { localStorage.setItem(LENGTH_KEY, length) } catch { /* private mode */ }
  }, [length])

  const running = status.data?.running ?? null
  const source = status.data?.source
  const youtube = source?.platform === "youtube"
  // Twitch: the connected channel. YouTube: the channel link from Setup.
  const channel = youtube
    ? (source?.youtubeChannel ? { login: source.youtubeChannel.replace(/^https?:\/\/(www\.)?/, ""), url: source.youtubeChannel, displayName: running?.channel ?? "YouTube" } : null)
    : status.data?.connected ? { ...status.data.connected, url: `https://www.twitch.tv/${status.data.connected.login}` } : null
  const signals = agentSignals(youtube ? "youtube" : "twitch", !!status.data?.youtubeChatEnabled)
  const [signalsOpen, setSignalsOpen] = useState(false)
  const refreshFeed = () => void qc.invalidateQueries({ queryKey: liveKeys.moments })

  const clipNow = useMutation({
    mutationFn: (secs: number) => liveApi.clipNow(secs),
    onSuccess: (r, secs) => {
      refreshFeed()
      if (r.claim) setTray({ claimId: r.claim.id, secs })
    },
    onError: e => toast.error(e.message),
  })
  const claim = useMutation({
    mutationFn: (momentId: string) => liveApi.claim(momentId),
    onSuccess: r => {
      refreshFeed()
      setEditing({ claimId: r.claim.id, instant: false })
    },
    onError: e => {
      toast.error(e.message)
      refreshFeed()
    },
  })
  const discard = useMutation({
    mutationFn: (claimId: string) => liveApi.release(claimId),
    onSuccess: () => {
      setTray(null)
      refreshFeed()
    },
    onError: e => toast.error(e.message),
  })

  const clip = () => {
    if (running && !clipNow.isPending) clipNow.mutate(Number(length))
  }
  const editTray = () => {
    if (!tray) return
    setEditing({ claimId: tray.claimId, instant: true })
    setTray(null)
  }
  useHotkey("c", clip, !editing)
  useHotkey("enter", editTray, !editing && !!tray)

  if (editing) {
    const editor = (
      <ClipEditor
        claimId={editing.claimId}
        instant={editing.instant}
        onClose={() => {
          setEditing(null)
          refreshFeed()
        }}
      />
    )
    // Editing is one job with its own header, its own shortcuts and its own
    // way back. Left in the flow it would be a band with a clip library
    // underneath it, so on a hosted page it takes the screen instead.
    return embedded ? <div className="fixed inset-0 z-50 overflow-y-auto bg-background">{editor}</div> : editor
  }

  const moments = feed.data?.moments ?? []
  const inProgress = moments.filter(m => m.myClaimId)
  const feedMoments = moments.filter(m => !m.private && (m.myClaimId || m.openSlots > 0 || justTaken.has(m.id)))
  const takenMoments = moments.filter(m => !m.private && !m.myClaimId && m.openSlots === 0 && !justTaken.has(m.id))
  const clockSecs = running ? running.recordedSecs + Math.max(0, (now - status.dataUpdatedAt) / 1000) : 0
  // Hosted above a clip library, an uncapped feed pushes the library off the
  // bottom of the screen. Four, then ask.
  const shownMoments = embedded && !showAllMoments ? feedMoments.slice(0, EMBEDDED_FEED) : feedMoments
  const hiddenMoments = feedMoments.length - shownMoments.length

  const listening = running
    ? "The agent is listening. Moments land about a minute after they happen."
    : channel
      ? `Moments appear here while ${channel.displayName} is live.`
      : youtube
        ? "Add the YouTube channel on Sources to start."
        : status.data?.configured === false
          ? "Live clipping isn't set up on this server yet."
          : "Connect the Twitch channel on Sources to start."

  return (
    <div className={cn("flex flex-col", embedded ? "gap-4" : "min-h-full lg:h-[calc(100svh-3.5rem)]")}>
      <header className={cn(
        "flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-border",
        embedded ? "pb-3" : "px-4 py-3 md:px-6",
      )}>
        {running ? (
          <div className="flex items-center gap-2">
            <LiveDot />
            <span className="text-xs font-semibold text-red-500">LIVE</span>
            <span className="text-sm tabular-nums text-muted-foreground">{streamClock(clockSecs * 1000)}</span>
          </div>
        ) : (
          <span className="rounded-full bg-surface-3 px-2.5 py-0.5 text-[11px] font-semibold text-off">OFFLINE</span>
        )}
        {channel && (
          <a href={channel.url} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:text-foreground">
            {youtube ? channel.login : `twitch.tv/${channel.login}`}
          </a>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Segmented
            label="Clip length"
            options={[{ value: "30", label: "30s" }, { value: "60", label: "60s" }]}
            value={length}
            onChange={setLength}
          />
          <div>
            <Button
              onClick={clip}
              disabled={!running || clipNow.isPending}
              className="h-9 gap-2 disabled:opacity-45"
              title={running ? `Save the last ${length} seconds` : "You can clip while the stream is live"}
            >
              <Scissors className="size-4" /> {clipNow.isPending ? "Saving…" : `Clip last ${length}s`} <Kbd on>C</Kbd>
            </Button>
            {/* A greyed-out control always says why, in a few words. */}
            {!running && <p className="mt-1 text-[11px] text-text-3">You can clip while the stream is live</p>}
          </div>
          {PAYOUTS_ENABLED && (
            <div className="border-l border-border pl-3 text-right">
              <Eyebrow>Estimated earnings</Eyebrow>
              <div className="text-sm font-medium tabular-nums text-emerald-400">{money(myPosts.data?.earnedCents)}</div>
            </div>
          )}
        </div>
      </header>

      <div className={cn("flex min-h-0 flex-1 flex-col lg:flex-row", embedded && "gap-4 lg:items-start")}>
        <div className={cn(
          "flex min-w-0 flex-col gap-4 lg:flex-[1.45]",
          embedded ? "" : "p-4 md:p-6 lg:overflow-y-auto",
        )}>
          {/* Hosted on another page, that page says what it is for. Two intro
              cards on one screen teach nothing twice as loudly. */}
          {!embedded && (
            <PageIntro
              id="live-room"
              title="Live room"
              lead="Turn moments from the stream into clips. The agent watches for you and drops what it finds in the feed."
              steps={[
                {
                  label: "Take a moment from the feed, or press C to save the last 30 seconds yourself",
                  done: inProgress.length > 0,
                },
                {
                  label: "Trim it, write the hook, turn captions on",
                  note: "It is yours while you work on it. Nobody else can take it.",
                },
                {
                  label: "Post it on your own accounts and paste the link back",
                  note: "Views are counted against the link you paste.",
                },
              ]}
            />
          )}
          <div className="relative aspect-video shrink-0 overflow-hidden rounded-2xl border border-border bg-raised">
            {youtube && running?.videoId ? (
              <YouTubePlayer videoId={running.videoId} className="absolute inset-0 size-full" />
            ) : !youtube && channel ? (
              <TwitchPlayer channel={channel.login} className="absolute inset-0 size-full" />
            ) : (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground">{listening}</div>
            )}
            {tray && (
              <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-line-strong bg-card p-3 shadow-[0_12px_32px_rgba(0,0,0,.45)] animate-in fade-in slide-in-from-bottom-2 duration-200">
                <Check className="size-4 text-emerald-400" />
                <span className="text-[13px] font-semibold">Saved the last {tray.secs}s</span>
                <span className="text-[11.5px] text-muted-foreground">Only you see this clip</span>
                <div className="ml-auto flex gap-1.5">
                  <Button variant="outline" size="sm" className="h-7 text-xs" disabled={discard.isPending} onClick={() => discard.mutate(tray.claimId)}>
                    Discard
                  </Button>
                  <Button size="sm" className="h-7 gap-1.5 text-xs" onClick={editTray}>
                    Edit <Kbd on>Enter</Kbd>
                  </Button>
                </div>
              </div>
            )}
          </div>

          <section className="rounded-lg border border-border bg-card p-4">
            <div className="mb-2.5 flex flex-wrap items-baseline gap-2">
              <h2 className="text-[13px] font-semibold">My clips in progress</h2>
              <span className="text-xs text-text-3">claimed moments and your own clips</span>
            </div>
            {inProgress.length === 0 ? (
              <p className="py-2 text-[12.5px] text-text-3">
                Nothing yet. Claim a moment from the feed, or press <Kbd>C</Kbd> when something happens.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {inProgress.map(m => {
                  const left = (m.myClaimExpiresAt ?? nowSecs) - nowSecs
                  // Working alone there is no deadline; see ClipEditor.
                  const time = !CREW_ENABLED
                    ? "no rush"
                    : left > 0 ? `${countdown(left)} left to post a link` : "time to post ran out"
                  const detail = m.myClaimPosted
                    ? "Posted · add more links any time"
                    : m.private
                      ? `Your clip · ${Math.round((m.endMs - m.startMs) / 1000)}s · ${time}`
                      : `Claimed · ${time}`
                  return (
                    <div key={m.id} className="flex items-center gap-3 rounded-[10px] border border-border bg-raised px-3 py-2">
                      <DraftThumb momentId={m.id} status={m.draftStatus} className="h-[46px] w-[26px]" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px]">{m.hook || m.quote || "Your clip"}</div>
                        <div className={cn("mt-0.5 text-[11.5px]", CREW_ENABLED && !m.myClaimPosted && left > 0 && left < 300 ? "text-amber-300" : "text-text-3")}>{detail}</div>
                      </div>
                      <StatusPill tone={m.myClaimPosted ? "green" : m.private ? "grey" : "blue"}>
                        {m.myClaimPosted ? "Tracking" : m.private ? "Draft" : "Editing"}
                      </StatusPill>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setEditing({ claimId: m.myClaimId as string, instant: m.private })}
                      >
                        {m.myClaimPosted ? "Open" : "Continue"}
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        <aside className={cn(
          "flex min-w-0 flex-col lg:flex-1",
          embedded ? "" : "border-t border-border lg:border-l lg:border-t-0",
        )}>
          <div className={cn("flex items-baseline gap-2.5", embedded ? "" : "px-4 pt-4 md:px-5")}>
            <h2 className="text-sm font-semibold">Moments</h2>
            <span className="text-xs text-text-3">newest first</span>
          </div>
          <p className={cn("flex items-center gap-1.5 pb-1 pt-1 text-[11.5px] text-text-3", embedded ? "" : "px-4 md:px-5")}>
            <span className={cn("size-1.5 shrink-0 rounded-full", running ? "bg-emerald-500" : "bg-line-strong")} />
            {listening}
          </p>
          <div className={cn("pb-3", embedded ? "" : "px-4 md:px-5")}>
            <button type="button" onClick={() => setSignalsOpen(o => !o)} className="flex items-center gap-1.5 text-[11.5px] text-text-3 hover:text-foreground">
              <ChevronDown className={cn("size-3 transition-transform", signalsOpen && "rotate-180")} />
              What the agent hears on {youtube ? "YouTube" : "Twitch"}
              {youtube && <span className="text-amber-400/80">· fewer hints than Twitch</span>}
            </button>
            {signalsOpen && (
              <div className="mt-2 rounded-lg border border-border bg-card p-3">
                <AgentSignals items={signals} />
              </div>
            )}
          </div>
          <div className={cn(
            "flex flex-col gap-2.5",
            embedded ? "" : "px-4 pb-5 md:px-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto",
          )}>
            {feed.isPending && <p className="text-xs text-text-3">Loading moments…</p>}
            {feed.isError && <p className="text-xs text-red-400">{feed.error.message}</p>}
            {feed.isSuccess && feedMoments.length === 0 && takenMoments.length === 0 && (
              <p className="rounded-lg border border-dashed border-border p-4 text-center text-[12.5px] text-text-3">No moments yet.</p>
            )}
            {shownMoments.map(m => (
              <MomentCard
                key={m.id}
                m={m}
                now={now}
                justTaken={justTaken.has(m.id)}
                busy={claim.isPending && claim.variables === m.id}
                onClaim={() => claim.mutate(m.id)}
                onContinue={() => m.myClaimId && setEditing({ claimId: m.myClaimId, instant: false })}
              />
            ))}
            {hiddenMoments > 0 && (
              <button
                type="button"
                onClick={() => setShowAllMoments(true)}
                className="rounded-lg border border-border py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                Show {hiddenMoments} more
              </button>
            )}
            {takenMoments.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowTaken(s => !s)}
                  className="flex items-center gap-1.5 px-0.5 py-2 text-xs text-text-3 hover:text-foreground"
                >
                  <ChevronDown className={cn("size-3 transition-transform", showTaken && "rotate-180")} />
                  {takenMoments.length} taken by other clippers
                </button>
                {showTaken && takenMoments.map(t => (
                  <div key={t.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 opacity-55">
                    <span className="text-[11px] tabular-nums text-muted-foreground">{streamClock(t.startMs)}</span>
                    <span className="flex-1 truncate text-[12.5px]">“{t.quote || t.hook}”</span>
                    <span className="text-[11px] text-text-3">Taken</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

function MomentCard({ m, now, justTaken, busy, onClaim, onContinue }: {
  m: Moment
  now: number
  justTaken: boolean
  busy: boolean
  onClaim: () => void
  onContinue: () => void
}) {
  const chip = momentChip(m, Math.floor(now / 1000))
  const fresh = now / 1000 - m.createdAt < 20
  const canClaim = !m.myClaimId && m.openSlots > 0 && !justTaken
  return (
    <article className={cn(
      "rounded-lg border bg-card p-3.5",
      m.pinned || fresh ? "border-primary/35" : "border-border",
      fresh && "moment-in",
    )}>
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[11px] tabular-nums text-muted-foreground">{streamClock(m.startMs)}</span>
        <span className="text-[11px] text-text-3">{ago(m.createdAt, now)}</span>
        {m.pinned && <span className="text-[11px] font-medium text-foreground">Pinned</span>}
        <StatusPill tone={justTaken ? "amber" : chip.tone} className="ml-auto">{justTaken ? "Taken" : chip.label}</StatusPill>
      </div>
      <div className="flex gap-3">
        <DraftThumb momentId={m.id} status={m.draftStatus} className="h-[78px] w-11" />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] leading-snug text-foreground">“{m.quote || m.hook}”</p>
          {m.why && <p className="mt-1.5 text-[11.5px] leading-4 text-muted-foreground">{m.why}</p>}
          {m.signals && <p className="mt-1.5 text-[11px] tabular-nums text-text-3">{m.signals}</p>}
        </div>
      </div>
      {canClaim && (
        <div className="mt-2.5 flex justify-end">
          <Button size="sm" className="h-8 text-[12.5px]" disabled={busy} onClick={onClaim}>{busy ? "Claiming…" : "Claim & edit"}</Button>
        </div>
      )}
      {m.myClaimId && !m.myClaimPosted && (
        <div className="mt-2.5 flex justify-end">
          <Button variant="outline" size="sm" className="h-8 text-[12.5px]" onClick={onContinue}>Continue editing</Button>
        </div>
      )}
      {justTaken && <p className="mt-2 text-[11.5px] text-amber-300">Just taken by another clipper.</p>}
    </article>
  )
}

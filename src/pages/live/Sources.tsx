import { useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Check, Copy, Loader2, Play, Square } from "lucide-react"
import { PageIntro } from "@/components/live/page-intro"
import Work from "@/pages/Work"
import { ShareStreamPanel } from "@/components/live/share-stream-panel"
import { NotifyCard } from "@/components/NotifyCard"
import { CREW_ENABLED, LIVE_FOR_EVERYONE, LIVE_YOUTUBE_ENABLED } from "@/lib/beta"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Eyebrow, Hint, LiveDot, Panel, Segmented, Stepper } from "@/components/live/controls"
import { liveKeys, useInvites, useLiveStatus, useSettingsDraft } from "@/hooks/use-live"
import { liveApi, TWITCH_CONNECT_URL } from "@/lib/live"
import { ago, streamClock } from "@/lib/live-format"
import { useNow } from "@/hooks/use-hotkey"
import { cn } from "@/lib/utils"

/**
 * Where Crewcut is pointed, and what it is doing with it right now.
 *
 * The channel picker on its own was a screen with one field on it. The half
 * that makes it a screen is the rest of the same question: is it on air, what
 * has it found tonight, when did it last run, and the one button that starts
 * and stops it. That button lived on the campaign page, which this release
 * does not ship — without it here, a source whose agent does not start by
 * itself could not be started at all.
 */

const OUTCOMES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Twitch is connected." },
  cancelled: { ok: false, text: "Connecting Twitch was cancelled." },
  expired: { ok: false, text: "That connect attempt expired. Press Connect Twitch again." },
  failed: { ok: false, text: "Twitch didn't accept the connection. Try again." },
  missing_permissions: { ok: false, text: "Twitch didn't grant every permission Crewcut needs. Connect again and approve all of them." },
}

export default function Sources({ twitchOutcome, onNavigate, platformAdmin = false }: { twitchOutcome?: string | null; onNavigate: (page: string, jobId?: string) => void; platformAdmin?: boolean }) {
  // Live clipping is the operator's until its first real stream; see
  // LIVE_FOR_EVERYONE. Everyone else gets files and links, and a greyed panel.
  const liveOn = LIVE_FOR_EVERYONE || platformAdmin
  const qc = useQueryClient()
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current || !twitchOutcome) return
    shown.current = true
    const o = OUTCOMES[twitchOutcome]
    if (!o) return
    if (o.ok) toast.success(o.text)
    else toast.error(o.text)
    void qc.invalidateQueries({ queryKey: liveKeys.status })
  }, [twitchOutcome, qc])

  const status = useLiveStatus()
  const draft = useSettingsDraft()
  const { campaign, settings, update, dirty, save, saving } = draft
  const now = useNow(1000)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const disconnect = useMutation({
    mutationFn: liveApi.disconnectTwitch,
    onSuccess: () => {
      toast("Twitch disconnected.")
      void qc.invalidateQueries({ queryKey: liveKeys.status })
    },
    onError: e => toast.error(e.message),
  })
  const start = useMutation({
    mutationFn: liveApi.start,
    onSuccess: () => {
      toast.success("Listening. Clips will start landing in your list.")
      void qc.invalidateQueries({ queryKey: liveKeys.status })
    },
    onError: e => toast.error(e.message),
  })
  const stop = useMutation({
    mutationFn: liveApi.stop,
    onSuccess: () => void qc.invalidateQueries({ queryKey: liveKeys.status }),
    onError: e => toast.error(e.message),
  })

  if (campaign.isPending) return <div className="grid min-h-64 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
  if (campaign.isError) return <p className="text-sm text-red-400">{campaign.error.message}</p>
  if (!settings || !campaign.data) return null

  const s = status.data
  const source = settings.source
  const setSource = (patch: Partial<typeof source>) => update(x => ({ ...x, source: { ...x.source, ...patch } }))
  const setTuning = (patch: Partial<typeof settings.tuning>) => update(x => ({ ...x, tuning: { ...x.tuning, ...patch } }))

  // The saved channel, never the one being typed: the panel above must not
  // appear and disappear under the cursor.
  const youtube = s?.source?.platform === "youtube"
  const savedYouTube = s?.source?.youtubeChannel?.trim()
  const channelName = youtube
    ? (savedYouTube ? savedYouTube.replace(/^https?:\/\/(www\.)?/, "") : null)
    : s?.connected
      ? `twitch.tv/${s.connected.login}`
      : null
  const running = s?.running ?? null
  const clockSecs = running ? running.recordedSecs + Math.max(0, (now - status.dataUpdatedAt) / 1000) : 0

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-4 pb-10">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Sources</h1>
        </div>
        {/* Saves the live channel settings, so it goes where they go. */}
        {liveOn && <Button onClick={() => save()} disabled={!dirty || saving}>{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</Button>}
      </div>

      <PageIntro
        id="sources"
        lead={liveOn
          ? "What Crewcut cuts clips from. Add an episode, or connect a Twitch channel and it clips every stream on its own."
          : "What Crewcut cuts clips from. Add an episode as a video file or a Google Drive link."}
        steps={[
          {
            label: "Add a video file or a Google Drive link",
            note: "From a phone, a Drive link is quickest: share the file as \u201cAnyone with the link\u201d and paste it.",
          },
          {
            label: "Clips show up when it finishes",
            action: { label: "Clips", onClick: () => onNavigate("clips") },
          },
          ...(liveOn ? [{
            label: "Stream on Twitch? Connect it once",
            done: !!channelName,
            note: "It starts recording by itself within a minute of the channel going live.",
          }] : []),
        ]}
      />

      {liveOn && channelName && (
        <Panel title="Right now" note={channelName}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            {running ? (
              <div className="flex items-center gap-2">
                <LiveDot />
                <span className="text-xs font-semibold text-red-500">LIVE</span>
                <span className="text-[15px] tabular-nums">{streamClock(clockSecs * 1000)}</span>
              </div>
            ) : (
              <span className="rounded-full bg-surface-3 px-2.5 py-0.5 text-[11px] font-semibold text-off">OFFLINE</span>
            )}
            {running?.title && <span className="max-w-[32ch] truncate text-[13px] text-muted-foreground">{running.title}</span>}
            <div className="ml-auto">
              {running ? (
                <Button variant="outline" className="gap-1.5" disabled={stop.isPending} onClick={() => stop.mutate()}>
                  <Square className="size-3.5" /> {stop.isPending ? "Stopping…" : "Stop listening"}
                </Button>
              ) : (
                <Button className="gap-1.5" disabled={start.isPending} onClick={() => start.mutate()}>
                  <Play className="size-3.5" /> {start.isPending ? "Starting…" : "Start listening"}
                </Button>
              )}
            </div>
          </div>

          <p className="mt-2.5 text-[12.5px] text-muted-foreground">
            {running ? (
              <>{running.moments} clip{running.moments === 1 ? "" : "s"} found so far, out of {running.triggers} moment{running.triggers === 1 ? "" : "s"} it looked at.</>
            ) : s?.latest?.status === "failed" ? (
              <span className="text-red-400">The last run stopped: {s.latest.error ?? "the stream ended unexpectedly"}. Press Start listening to try again.</span>
            ) : s?.latest ? (
              <>Last ran {ago(s.latest.startedAt, now)}{s.latest.title ? ` · ${s.latest.title}` : ""}.</>
            ) : (
              <>It hasn&apos;t run yet. {settings.tuning.autoStart ? "It starts by itself when the channel goes live." : "Press Start listening when the stream begins."}</>
            )}
          </p>

          <div className="mt-3.5 flex items-center gap-3.5 border-t border-border pt-3">
            <div className="min-w-0 flex-1">
              <div className="text-[13px]">Start by itself when the channel goes live</div>
              <div className="text-[11.5px] text-text-3">
                {settings.tuning.autoStart
                  ? "Recording starts within a minute of them going live."
                  : "Nothing is recorded until you press Start listening."}
              </div>
            </div>
            <Switch
              checked={settings.tuning.autoStart}
              onCheckedChange={on => setTuning({ autoStart: on })}
              aria-label="Start by itself when the channel goes live"
            />
          </div>
          {dirty && <Hint>Press Save changes at the top to keep this.</Hint>}

          {!running && <ShareStreamPanel title={channelName ? `${channelName} (shared)` : "Shared stream"} />}
        </Panel>
      )}

      {/* The other kind of source. A podcast and a live stream are the same
          job to the agent — an episode that happens to be finished — so they
          belong on one screen rather than two. First, because it is the one
          every tester can use. */}
      <Panel title="Files and links" note="a video file, or a Google Drive link">
        <div className="mb-3"><NotifyCard /></div>
        <Work embedded onNavigate={(page, jobId) => onNavigate(page, jobId)} />
      </Panel>

      {!liveOn && (
        <Panel title="Live streams" note="coming soon">
          <p className="text-[12.5px] text-muted-foreground" aria-disabled="true">
            Clipping a Twitch stream while it&apos;s live is being tested. For now, add a recording of the
            stream as a file or a Drive link and it&apos;s clipped the same way.
          </p>
        </Panel>
      )}

      {liveOn && (
      <Panel title="Live channel" note="Twitch: the channel owner signs in once">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented
            label="Platform"
            options={[{ value: "twitch", label: "Twitch" }]}
            value="twitch"
            onChange={() => {}}
          />
          {/* Greyed with its reason rather than hidden: people will look for it. */}
          <span className="inline-flex items-center gap-2 text-xs text-text-3" aria-disabled="true">
            <span className="rounded-md border border-border px-2.5 py-1 opacity-50">YouTube</span>
            Coming soon: YouTube blocks recording from our servers. Use a file or a Drive link for now.
          </span>
        </div>
        {LIVE_YOUTUBE_ENABLED && source.platform === "youtube" ? (
          <div>
            <div className="mb-1.5 text-xs font-medium">YouTube channel</div>
            <Input value={source.youtubeChannel} onChange={e => setSource({ youtubeChannel: e.target.value })} placeholder="youtube.com/@creator" className="h-8 max-w-md text-[13px]" />
            <Hint>
              Paste the channel and save — nobody has to sign in. The public stream is recorded and
              its chat read as it happens.
              {s?.youtubeChatEnabled ? " Chat, Super Chats and memberships feed the agent." : " The server has no YouTube API key, so the agent listens to the audio and the Brief only."}
            </Hint>
            <Hint>
              YouTube has no raids and no readable viewer clips, so the agent works off the talking
              and the chat. Twitch gives it more to go on, if the creator streams there too.
            </Hint>
          </div>
        ) : !s ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : !s.configured ? (
          <p className="text-[12.5px] text-amber-300">Live clipping isn&apos;t switched on for this server yet. The server needs its Twitch app keys before a channel can be connected.</p>
        ) : s.connected ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid size-10 place-items-center rounded-full bg-[#9146FF]/20 text-sm font-semibold text-foreground">
              {s.connected.displayName.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="text-[13.5px] font-semibold">twitch.tv/{s.connected.login}</div>
              <div className="text-xs text-muted-foreground">
                {s.running
                  ? "Live · recording now"
                  : settings.tuning.autoStart
                    ? "Offline · listening starts by itself when the channel goes live"
                    : "Offline · press Start listening above when the stream begins"}
              </div>
            </div>
            <Button
              variant="outline"
              className="ml-auto"
              disabled={disconnect.isPending}
              onClick={() => {
                if (confirmDisconnect) {
                  disconnect.mutate()
                  setConfirmDisconnect(false)
                } else {
                  setConfirmDisconnect(true)
                  window.setTimeout(() => setConfirmDisconnect(false), 4000)
                }
              }}
            >
              {confirmDisconnect ? "Press again to disconnect" : "Disconnect"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3.5">
            <Button className="h-10 bg-[#9146FF] font-semibold text-white hover:bg-[#9146FF]/85" disabled={dirty} onClick={() => window.location.assign(TWITCH_CONNECT_URL)}>
              Connect Twitch
            </Button>
            <p className="max-w-xl text-[12.5px] text-muted-foreground">
              {dirty
                ? "Save your changes first; connecting leaves this page."
                : "Sign in as the channel owner. Crewcut records the stream to cut clips and reads chat to spot big moments. Nothing is posted to the channel."}
            </p>
          </div>
        )}
      </Panel>
      )}

      {CREW_ENABLED && (
        <Panel title="Invite clippers" note="one link per person">
          <Invites />
        </Panel>
      )}
    </div>
  )
}

/** One single-use link per person, for the release that brings the crew back. */
function Invites() {
  const qc = useQueryClient()
  const invites = useInvites()
  const [count, setCount] = useState(5)
  const [made, setMade] = useState<{ id: string; link: string }[]>([])
  const [copied, setCopied] = useState<string | null>(null)
  const now = Date.now()

  const create = useMutation({
    mutationFn: async (n: number) => {
      const out: { id: string; link: string }[] = []
      for (let i = 0; i < n; i++) {
        const r = await liveApi.createInvite()
        out.push({ id: r.invite.id, link: r.link })
      }
      return out
    },
    onSuccess: out => {
      setMade(m => [...out, ...m])
      void qc.invalidateQueries({ queryKey: liveKeys.invites })
    },
    onError: e => toast.error(e.message),
  })
  const revoke = useMutation({
    mutationFn: (id: string) => liveApi.revokeInvite(id),
    onSuccess: (_r, id) => {
      setMade(m => m.filter(x => x.id !== id))
      void qc.invalidateQueries({ queryKey: liveKeys.invites })
    },
    onError: e => toast.error(e.message),
  })
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      window.setTimeout(() => setCopied(c => (c === key ? null : c)), 2000)
    } catch {
      toast.error("Couldn't copy. Select the link and copy it instead.")
    }
  }

  const madeIds = new Set(made.map(m => m.id))
  const older = (invites.data?.invites ?? []).filter(i => !madeIds.has(i.id))

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[13px] text-foreground">Make</span>
        <Stepper value={count} min={1} max={50} onChange={setCount} />
        <span className="text-[13px] text-foreground">single-use links</span>
        <Button className="ml-1" disabled={create.isPending} onClick={() => create.mutate(count)}>
          {create.isPending ? "Making links…" : "Create links"}
        </Button>
        {made.length > 0 && (
          <Button variant="outline" className="ml-auto gap-1.5" onClick={() => void copy("all", made.map(m => m.link).join("\n"))}>
            {copied === "all" ? <><Check className="size-4" /> Copied {made.length} links</> : <><Copy className="size-4" /> Copy all</>}
          </Button>
        )}
      </div>

      {made.length > 0 && (
        <div className="mt-3 flex max-h-72 flex-col gap-1.5 overflow-y-auto">
          {made.map(m => (
            <div key={m.id} className="flex items-center gap-2.5 rounded-lg border border-border bg-raised px-3 py-2">
              <span className="min-w-0 flex-1 truncate tabular-nums text-xs text-foreground">{m.link}</span>
              <span className="hidden text-[11.5px] text-text-3 sm:inline">works once · 7 days</span>
              <Button variant="outline" size="sm" className={cn("h-7 text-xs", copied === m.id && "text-emerald-400")} onClick={() => void copy(m.id, m.link)}>
                {copied === m.id ? "Copied" : "Copy"}
              </Button>
              <Button variant="outline" size="sm" className="h-7 text-xs" disabled={revoke.isPending} onClick={() => revoke.mutate(m.id)}>Revoke</Button>
            </div>
          ))}
        </div>
      )}

      {older.length > 0 && (
        <div className="mt-4">
          <Eyebrow className="mb-1.5">Links not used yet</Eyebrow>
          <div className="flex flex-col gap-1.5">
            {older.map(i => (
              <div key={i.id} className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-xs">
                <span className="flex-1 text-muted-foreground">
                  Made {ago(i.createdAt, now)} · {i.expiresAt * 1000 > now ? `expires ${new Date(i.expiresAt * 1000).toLocaleDateString()}` : "expired"}
                  {i.email ? ` · for ${i.email}` : ""}
                </span>
                <Button variant="outline" size="sm" className="h-7 text-xs" disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>Revoke</Button>
              </div>
            ))}
          </div>
          <Hint>A link is only shown when it&apos;s made. Revoke one you&apos;ve lost and make a new one.</Hint>
        </div>
      )}

      <Hint className="mt-3">Send each link to one person, in Discord or wherever your team talks. They sign in with their email address, and the link stops working once it is used.</Hint>
    </div>
  )
}

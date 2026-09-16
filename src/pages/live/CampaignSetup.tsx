import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Check, Copy, Loader2 } from "lucide-react"
import { PageIntro } from "@/components/live/page-intro"
import { PAYOUTS_ENABLED } from "@/lib/beta"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Chip, Eyebrow, Hint, Panel, Segmented, Stepper, TagInput } from "@/components/live/controls"
import { liveKeys, useInvites, useLiveStatus, useSettingsDraft } from "@/hooks/use-live"
import { liveApi, TWITCH_CONNECT_URL } from "@/lib/live"
import { ago, centsToDollars, dollarsToCents } from "@/lib/live-format"
import { cn } from "@/lib/utils"

/** Three steps: connect Twitch, write the Brief and rules, invite clippers. */

const OUTCOMES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Twitch is connected." },
  cancelled: { ok: false, text: "Connecting Twitch was cancelled." },
  expired: { ok: false, text: "That connect attempt expired. Press Connect Twitch again." },
  failed: { ok: false, text: "Twitch didn't accept the connection. Try again." },
  missing_permissions: { ok: false, text: "Twitch didn't grant every permission Crewcut needs. Connect again and approve all of them." },
}

export default function CampaignSetup({ twitchOutcome, onNavigate }: { twitchOutcome?: string | null; onNavigate: (page: string) => void }) {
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
  const { campaign, settings, update, dirty, save, saving } = useSettingsDraft()
  const [rate, setRate] = useState<string | null>(null)
  const [budget, setBudget] = useState<string | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const disconnect = useMutation({
    mutationFn: liveApi.disconnectTwitch,
    onSuccess: () => {
      toast("Twitch disconnected.")
      void qc.invalidateQueries({ queryKey: liveKeys.status })
    },
    onError: e => toast.error(e.message),
  })

  if (campaign.isPending) return <div className="grid min-h-64 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
  if (campaign.isError) return <p className="text-sm text-red-400">{campaign.error.message}</p>
  if (!settings || !campaign.data) return null

  const rateText = rate ?? centsToDollars(settings.rules.ratePer1kCents)
  const budgetText = budget ?? centsToDollars(settings.rules.payoutBudgetCents)
  const rules = settings.rules
  const s = status.data
  const source = settings.source
  const setSource = (patch: Partial<typeof source>) => update(x => ({ ...x, source: { ...x.source, ...patch } }))

  const onSave = () => {
    const r = dollarsToCents(rateText)
    const b = dollarsToCents(budgetText)
    if (r === undefined) { toast.error("Pay per 1,000 views needs to be an amount, like 3.00."); return }
    if (b === undefined) { toast.error("The payout budget needs to be an amount, like 5000."); return }
    save({ ...settings, rules: { ...rules, ratePer1kCents: r, payoutBudgetCents: b } })
    setRate(null)
    setBudget(null)
  }

  const setRules = (patch: Partial<typeof rules>) => update(x => ({ ...x, rules: { ...x.rules, ...patch } }))
  const setBrief = (patch: Partial<typeof settings.brief>) => update(x => ({ ...x, brief: { ...x.brief, ...patch } }))

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-4 pb-10">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Set up the campaign</h1>
        </div>
        <Button onClick={onSave} disabled={!dirty || saving}>{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</Button>
      </div>

      <PageIntro
        id="campaign-setup"
        lead="Three things: where the creator streams, what you want clipped, and what it pays. You can change any of it later — clippers get the change the moment you save."
        steps={[
          {
            label: "Paste the creator's YouTube channel",
            done: source.platform === "youtube" ? !!source.youtubeChannel.trim() : !!s?.connected,
            note: "That is the whole connection — no sign-in. On Twitch instead? Switch the platform below and the creator signs in.",
          },
          {
            label: "Say what a good clip looks like",
            note: "The brief and the rules below are what the agent reads while it listens.",
          },
          {
            label: "Invite your clippers",
            note: "One single-use link each. They sign in with their email and land in the live room.",
          },
          {
            label: "Watch it work",
            action: { label: "Campaign home", onClick: () => onNavigate("campaign") },
          },
        ]}
      />

      <Panel step={1} title="Where does the creator stream?" note="YouTube needs only a link; Twitch needs the creator to sign in">
        <div className="mb-4">
          <Segmented
            label="Platform"
            options={[{ value: "youtube", label: "YouTube" }, { value: "twitch", label: "Twitch" }]}
            value={source.platform}
            onChange={v => setSource({ platform: v })}
          />
        </div>
        {source.platform === "youtube" ? (
          <div>
            <div className="mb-1.5 text-xs font-medium">YouTube channel</div>
            <Input value={source.youtubeChannel} onChange={e => setSource({ youtubeChannel: e.target.value })} placeholder="youtube.com/@creator" className="h-8 max-w-md text-[13px]" />
            <Hint>
              Paste the channel and save — nobody has to sign in. The public stream is recorded and
              its chat read as it happens.
              {s?.youtubeChatEnabled ? " Chat, Super Chats and memberships feed the agent." : " The server has no YouTube API key, so the agent listens to the audio and the Brief only."}
              {" "}Listening starts by itself when the channel goes live.
            </Hint>
            <Hint>
              YouTube has no raids and no readable viewer clips, so the agent works off the talking
              and the chat. Twitch gives it more to go on, if the creator streams there too.
            </Hint>
          </div>
        ) : !s ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : !s.configured ? (
          <p className="text-[12.5px] text-amber-300">Live clipping isn't switched on for this server yet. The server needs its Twitch app keys before a channel can be connected.</p>
        ) : s.connected ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid size-10 place-items-center rounded-full bg-[#9146FF]/20 text-sm font-semibold text-[#bf94ff]">
              {s.connected.displayName.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="text-[13.5px] font-semibold">twitch.tv/{s.connected.login}</div>
              <div className="text-xs text-muted-foreground">
                {s.running
                  ? "Live · recording now"
                  : settings.tuning.autoStart
                    ? "Offline · listening starts by itself when the channel goes live"
                    : "Offline · press Start listening on the Campaign page when the stream begins"}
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
            <Button className="h-10 bg-[#9146FF] font-semibold text-white hover:bg-[#a970ff]" disabled={dirty} onClick={() => window.location.assign(TWITCH_CONNECT_URL)}>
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

      <Panel step={2} title="Brief and rules" note="what the agent looks for, and what every post must follow">
        <div className="flex flex-col gap-4">
          <Field label="The angle">
            <Textarea
              value={settings.brief.angle}
              onChange={e => setBrief({ angle: e.target.value })}
              placeholder="What this channel's best moments are, in your words: the bits, the reactions, the running jokes that travel."
              className="min-h-20 text-[13px]"
            />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Lean into" hint="Scores moments up.">
              <TagInput tone="blue" values={settings.brief.lean_into} onChange={v => setBrief({ lean_into: v })} placeholder="big reactions, challenges" />
            </Field>
            <Field label="Keep out" hint="Scores moments down; they can still show.">
              <TagInput tone="red" values={settings.brief.keep_out} onChange={v => setBrief({ keep_out: v })} placeholder="sponsor segments" />
            </Field>
          </div>
          <div className="h-px bg-border" />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Required in every caption" hint="Locked into the captions clippers get. They can't remove it.">
              <TagInput tone="violet" locked max={10} values={rules.requiredMentions} onChange={v => setRules({ requiredMentions: v })} placeholder="@creator, #ad" />
            </Field>
            <Field label="Banned topics" hint="A hard rule: moments about these never reach the feed.">
              <TagInput tone="red" values={rules.bannedTopics} onChange={v => setRules({ bannedTopics: v })} placeholder="gambling" />
            </Field>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <Field label="Clip length (seconds)">
              <div className="flex items-center gap-2">
                <NumberInput value={rules.minSecs} min={5} max={180} onChange={v => setRules({ minSecs: v })} label="Shortest" />
                <span className="text-text-3">–</span>
                <NumberInput value={rules.maxSecs} min={5} max={180} onChange={v => setRules({ maxSecs: v })} label="Longest" />
              </div>
            </Field>
            <Field label="Platforms clippers post to" className="min-w-0 flex-1">
              <div className="flex flex-wrap gap-1.5">
                {campaign.data.platforms.map(p => (
                  <Chip
                    key={p.id}
                    on={rules.platforms.includes(p.id)}
                    onClick={() => setRules({ platforms: rules.platforms.includes(p.id) ? rules.platforms.filter(i => i !== p.id) : [...rules.platforms, p.id] })}
                  >
                    {p.label}
                  </Chip>
                ))}
              </div>
            </Field>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <Field
              label="Clippers per moment"
              hint={rules.clippersPerMoment === 1 ? "No two people post the same moment." : `${rules.clippersPerMoment} clippers can take the same moment, each with their own version.`}
            >
              <Stepper value={rules.clippersPerMoment} min={1} max={10} onChange={v => setRules({ clippersPerMoment: v })} />
            </Field>
            <Field label="Time to post (minutes)" hint="How long a claim lasts before a link must be pasted.">
              <NumberInput value={rules.claimMinutes} min={5} max={240} onChange={v => setRules({ claimMinutes: v })} label="Minutes" />
            </Field>
            {PAYOUTS_ENABLED ? (
              <>
                <Field label="Pay per 1,000 views ($)">
                  <Input className="h-8 w-28 tabular-nums text-[13px]" inputMode="decimal" value={rateText} placeholder="3.00" onChange={e => { setRate(e.target.value); update(x => x) }} />
                </Field>
                <Field label="Payout budget ($)" hint="Optional.">
                  <Input className="h-8 w-32 tabular-nums text-[13px]" inputMode="decimal" value={budgetText} placeholder="5000" onChange={e => { setBudget(e.target.value); update(x => x) }} />
                </Field>
              </>
            ) : (
              <Field label="Pay per 1,000 views ($)" hint="Paying on views comes in a later release.">
                <Input className="h-8 w-28 tabular-nums text-[13px]" value="" placeholder="3.00" disabled />
              </Field>
            )}
          </div>
        </div>
      </Panel>

      <Panel step={3} title="Invite clippers" note="one link per person">
        <Invites />
      </Panel>
    </div>
  )
}

function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-1.5 text-xs font-medium">{label}</div>
      {children}
      {hint && <Hint>{hint}</Hint>}
    </div>
  )
}

/** A whole number that is committed when the field loses focus. */
function NumberInput({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      value={text ?? String(value)}
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        const n = Math.round(Number(text))
        if (text !== null && text.trim() !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
        setText(null)
      }}
      className="h-8 w-16 text-center tabular-nums text-[13px]"
    />
  )
}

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
          <Hint>A link is only shown when it's made. Revoke one you've lost and make a new one.</Hint>
        </div>
      )}

      <Hint className="mt-3">Send each link to one person, in Discord or wherever your team talks. They sign in with their email address, and the link stops working once it is used.</Hint>
    </div>
  )
}

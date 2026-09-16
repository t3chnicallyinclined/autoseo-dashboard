import { useState } from "react"
import { Loader2, X } from "lucide-react"
import { PageIntro } from "@/components/live/page-intro"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Eyebrow, Hint, Panel, Segmented, StatusPill, Stepper, TagInput } from "@/components/live/controls"
import { useSettingsDraft } from "@/hooks/use-live"
import type { CampaignSettings, SignalLevel, SignalWeights, TypeLevel } from "@/lib/live"
import { expectedPerHour, minScoreFor } from "@/lib/live-format"

/** How the agent decides what counts as a moment. */

const TYPE_LEVELS: { value: TypeLevel; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "normal", label: "Normal" },
  { value: "boost", label: "Boost" },
]

const SIGNAL_LEVELS: { value: SignalLevel; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
]

const SIGNALS: { key: keyof SignalWeights; label: string; detail: string }[] = [
  { key: "chatSpeed", label: "Chat speed", detail: "a spike compared with this stream's normal pace" },
  { key: "clipRequests", label: "Chat asks for a clip", detail: "\"clip it\", \"clip that\", laughing" },
  { key: "viewerClips", label: "Viewers clipping on Twitch", detail: "people clip the same minute" },
  { key: "raidsHype", label: "Raids and hype trains", detail: "sudden arrivals and hype" },
  { key: "bitsSubs", label: "Bits and gift subs", detail: "big cheers and sub bombs" },
  { key: "loudness", label: "Loud moments and laughter", detail: "from the stream's audio" },
  { key: "briefMatch", label: "Matches the Brief", detail: "lean-into topics and always-catch phrases are said" },
]

const SENSITIVITY_HINT = [
  "",
  "Catch anything that might work. Expect to skip more.",
  "Lean towards more moments.",
  "Balanced.",
  "Only moments with strong signals.",
  "Only the standout moments of the stream.",
]

type Tuning = CampaignSettings["tuning"]

export default function LiveTuning({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { campaign, settings, update, dirty, save, saving } = useSettingsDraft()
  const [exampleUrl, setExampleUrl] = useState("")
  const [exampleNote, setExampleNote] = useState("")

  if (campaign.isPending) return <div className="grid min-h-64 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
  if (campaign.isError) return <p className="text-sm text-red-400">{campaign.error.message}</p>
  if (!settings || !campaign.data) return null

  const t = settings.tuning
  const setTuning = (patch: Partial<Tuning>) => update(x => ({ ...x, tuning: { ...x.tuning, ...patch } }))
  const addExample = () => {
    const url = exampleUrl.trim()
    if (!url) return
    setTuning({ examples: [...t.examples, { url, note: exampleNote.trim() }].slice(0, 10) })
    setExampleUrl("")
    setExampleNote("")
  }

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4 pb-10">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Live tuning</h1>
        </div>
        <div className="text-right">
          <Eyebrow>Rough guess</Eyebrow>
          <div className="mt-0.5 tabular-nums text-[15px]">about {expectedPerHour(t)} moments / hour</div>
        </div>
        <Button onClick={() => save()} disabled={!dirty || saving}>{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</Button>
      </div>

      <PageIntro
        id="live-tuning"
        lead="How picky the agent is, and what it counts as a moment. Changes apply to the next moment it finds — nothing already in the feed moves."
        steps={[
          {
            label: "Slide toward more moments, or only the best",
            note: "The guess on the right moves with it. Too many is easier to fix than too few.",
          },
          {
            label: "Turn off the kinds of moment you don't want",
            note: "Ban a topic here and the agent stops offering it.",
          },
          {
            label: "Paste a clip you liked as an example",
            note: "One good example teaches it more than a paragraph of instructions.",
          },
        ]}
      />

      <Panel title="What to look for" note="written into the agent's instructions">
        <div className="grid gap-x-6 md:grid-cols-2">
          {campaign.data.momentTypes.map(type => (
            <div key={type.id} className="flex items-center gap-3 border-b border-border py-2">
              <div className="min-w-0 flex-1">
                <div className="text-[13px]">{type.label}</div>
                <div className="text-[11.5px] text-text-3">{type.example}</div>
              </div>
              <Segmented
                label={type.label}
                options={TYPE_LEVELS}
                value={t.momentTypes[type.id] ?? "normal"}
                onChange={v => setTuning({ momentTypes: { ...t.momentTypes, [type.id]: v } })}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <div className="mb-1.5 text-[12.5px] font-medium">Always catch</div>
            <TagInput values={t.alwaysCatch} onChange={v => setTuning({ alwaysCatch: v })} placeholder="a catchphrase, a guest's name, a running joke" />
            <Hint>When these are said on stream, the agent always takes a closer look.</Hint>
          </div>
          <div>
            <div className="mb-1.5 text-[12.5px] font-medium">Never clip</div>
            {settings.rules.bannedTopics.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {settings.rules.bannedTopics.map(b => <StatusPill key={b} tone="red">{b}</StatusPill>)}
              </div>
            ) : (
              <p className="text-[12.5px] text-text-3">Nothing banned.</p>
            )}
            <Hint>
              From the campaign's banned topics in{" "}
              <button type="button" className="text-foreground underline underline-offset-2 hover:text-white" onClick={() => onNavigate("campaign-setup")}>Setup &amp; rules</button>.
              Moments about these never reach clippers.
            </Hint>
          </div>
        </div>
      </Panel>

      <Panel title="Clips that worked" note="the best way to show the agent this channel's style">
        <Hint className="mb-3 mt-0">Add 3 to 5 clips that did well, and say in a few words why each worked. The agent reads your notes; it doesn't watch the links.</Hint>
        {t.examples.length > 0 && (
          <div className="mb-3 flex flex-col gap-1.5">
            {t.examples.map((e, i) => (
              <div key={`${e.url}-${i}`} className="flex items-center gap-3 rounded-lg border border-border bg-raised px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-xs text-foreground">{e.url}</span>
                <span className="min-w-0 max-w-[45%] truncate text-xs text-muted-foreground">{e.note || "no note"}</span>
                <button type="button" aria-label="Remove example" onClick={() => setTuning({ examples: t.examples.filter((_, j) => j !== i) })} className="text-text-3 hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); addExample() }}>
          <Input value={exampleUrl} onChange={e => setExampleUrl(e.target.value)} placeholder="Paste a TikTok, YouTube or Twitch clip link" className="h-8 text-[13px]" />
          <Input value={exampleNote} onChange={e => setExampleNote(e.target.value)} placeholder="Why it worked" maxLength={200} className="h-8 text-[13px]" />
          <Button type="submit" variant="outline" size="sm" className="h-8" disabled={!exampleUrl.trim() || t.examples.length >= 10}>Add</Button>
        </form>
      </Panel>

      <Panel title="Signals" note="what makes the agent look closer, straight from Twitch and the stream">
        <div className="mb-4 flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="min-w-[240px] flex-1">
            <div className="mb-1.5 flex justify-between text-xs text-muted-foreground"><span>More moments</span><span>Only the best</span></div>
            <Slider min={1} max={5} step={1} value={[t.sensitivity]} onValueChange={v => setTuning({ sensitivity: v[0] })} aria-label="Sensitivity" />
            <Hint>{SENSITIVITY_HINT[t.sensitivity]} Moments need a score of {minScoreFor(t.sensitivity)} or more from the agent.</Hint>
          </div>
          <div>
            <div className="mb-1.5 text-[12.5px] font-medium">At most per hour</div>
            <Stepper value={t.capPerHour} min={1} max={60} onChange={v => setTuning({ capPerHour: v })} label="At most per hour" />
          </div>
        </div>
        <div className="grid gap-x-6 md:grid-cols-2">
          {SIGNALS.map(sig => (
            <div key={sig.key} className="flex items-center gap-3 border-b border-border py-2">
              <div className="min-w-0 flex-1">
                <div className="text-[13px]">{sig.label}</div>
                <div className="text-[11.5px] text-text-3">{sig.detail}</div>
              </div>
              <Segmented
                label={sig.label}
                options={SIGNAL_LEVELS}
                value={t.signals[sig.key]}
                onChange={v => setTuning({ signals: { ...t.signals, [sig.key]: v } })}
              />
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Trends" note="extra context for the agent">
        <div className="flex flex-col">
          <ToggleRow
            label="Top clips in this stream's category on Twitch"
            detail="what's working in the same game or category today"
            badge={<StatusPill tone="green">Official</StatusPill>}
            checked={t.trends.twitchCategory}
            onChange={on => setTuning({ trends: { ...t.trends, twitchCategory: on } })}
          />
          <ToggleRow
            label="Reddit and news topics"
            detail="filtered to this campaign's Brief"
            badge={<StatusPill tone="grey">Not in beta</StatusPill>}
            checked={false}
            disabled
            onChange={() => undefined}
          />
        </div>
      </Panel>

      <Panel title="Listening">
        <ToggleRow
          label="Start listening by itself when the channel goes live"
          detail={t.autoStart ? "Recording starts within a minute of going live." : "An admin presses Start listening on the Campaign page."}
          checked={t.autoStart}
          onChange={on => setTuning({ autoStart: on })}
        />
      </Panel>
    </div>
  )
}

function ToggleRow({ label, detail, badge, checked, disabled, onChange }: {
  label: string
  detail: string
  badge?: React.ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className={`flex items-center gap-3.5 border-b border-border py-2.5 last:border-0 ${disabled ? "opacity-50" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="text-[13px]">{label}</div>
        <div className="text-[11.5px] text-text-3">{detail}</div>
      </div>
      {badge}
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

import { useState, type ReactNode } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Chip, Hint, Panel, Segmented, StatusPill, Stepper, TagInput } from "@/components/live/controls"
import { CREW_ENABLED } from "@/lib/beta"
import type { SettingsDraft } from "@/hooks/use-live"
import type { CampaignSettings, SignalLevel, SignalWeights, TypeLevel } from "@/lib/live"
import { expectedPerHour, minScoreFor } from "@/lib/live-format"

/**
 * The panels of the Rules page.
 *
 * These were three screens — Setup & rules, Live tuning and the Brief — which
 * read as three subjects but are one: what the agent should look for. They are
 * one file for the same reason they are one page.
 *
 * Every panel takes the draft rather than calling `useSettingsDraft` itself.
 * Two components each holding their own copy of the same settings would let
 * one silently overwrite the other's unsaved edits on save.
 */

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
  { key: "briefMatch", label: "Matches the angle", detail: "lean-into topics and always-catch phrases are said" },
]

const SENSITIVITY_HINT = [
  "",
  "Catch anything that might work. Expect to skip more.",
  "Lean towards more clips.",
  "Balanced.",
  "Only moments with strong signals.",
  "Only the standout moments of the stream.",
]

type Tuning = CampaignSettings["tuning"]

/** In your own words: what this show's best moments sound like. */
export function AnglePanel({ draft }: { draft: SettingsDraft }) {
  const { settings, update } = draft
  if (!settings) return null
  const setBrief = (patch: Partial<CampaignSettings["brief"]>) =>
    update(x => ({ ...x, brief: { ...x.brief, ...patch } }))
  const setRules = (patch: Partial<CampaignSettings["rules"]>) =>
    update(x => ({ ...x, rules: { ...x.rules, ...patch } }))

  return (
    <Panel title="The angle" note="a paragraph here does more than any setting below">
      <div className="flex flex-col gap-4">
        <Textarea
          value={settings.brief.angle}
          onChange={e => setBrief({ angle: e.target.value })}
          placeholder="What this channel's best moments are, in your words: the bits, the reactions, the running jokes that travel."
          className="min-h-20 text-[13px]"
        />
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Lean into" hint="Scored up.">
            <TagInput tone="blue" values={settings.brief.lean_into} onChange={v => setBrief({ lean_into: v })} placeholder="big reactions, challenges" />
          </Field>
          <Field label="Keep out" hint="Scored down, but can still show up.">
            <TagInput values={settings.brief.keep_out} onChange={v => setBrief({ keep_out: v })} placeholder="sponsor segments" />
          </Field>
          <Field label="Never clip" hint="A hard rule: nothing about these reaches your list.">
            <TagInput tone="red" values={settings.rules.bannedTopics} onChange={v => setRules({ bannedTopics: v })} placeholder="gambling" />
          </Field>
        </div>
      </div>
    </Panel>
  )
}

/** Which kinds of moment count, and the words that always earn a closer look. */
export function WhatToLookForPanel({ draft }: { draft: SettingsDraft }) {
  const { campaign, settings, update } = draft
  if (!settings || !campaign.data) return null
  const t = settings.tuning
  const setTuning = (patch: Partial<Tuning>) => update(x => ({ ...x, tuning: { ...x.tuning, ...patch } }))

  return (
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
      <div className="mt-4 max-w-xl">
        <div className="mb-1.5 text-[12.5px] font-medium">Always catch</div>
        <TagInput values={t.alwaysCatch} onChange={v => setTuning({ alwaysCatch: v })} placeholder="a catchphrase, a guest's name, a running joke" />
        <Hint>When these are said on stream, the agent always takes a closer look.</Hint>
      </div>
    </Panel>
  )
}

/** Examples beat instructions: three to five clips that already worked. */
export function ExamplesPanel({ draft }: { draft: SettingsDraft }) {
  const { settings, update } = draft
  const [exampleUrl, setExampleUrl] = useState("")
  const [exampleNote, setExampleNote] = useState("")
  if (!settings) return null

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
    <Panel title="Clips that worked" note="the best way to show the agent this channel's style">
      <Hint className="mb-3 mt-0">Add 3 to 5 clips that did well, and say in a few words why each worked. The agent reads your notes; it doesn&apos;t watch the links.</Hint>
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
  )
}

/**
 * How many clips to expect, and what makes the agent look closer.
 *
 * The rough guess sits in this panel's title rather than the page header: it
 * is the number the slider under it moves, and a number that far from its
 * control reads as a fact about the campaign instead of a preview of an edit.
 */
export function PickinessPanel({ draft }: { draft: SettingsDraft }) {
  const { settings, update } = draft
  if (!settings) return null
  const t = settings.tuning
  const setTuning = (patch: Partial<Tuning>) => update(x => ({ ...x, tuning: { ...x.tuning, ...patch } }))

  return (
    <Panel title="How picky to be" note={`a rough guess: about ${expectedPerHour(t)} clips an hour`}>
      <div className="mb-4 flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="min-w-60 flex-1">
          <div className="mb-1.5 flex justify-between text-xs text-muted-foreground"><span>More clips</span><span>Only the best</span></div>
          <Slider min={1} max={5} step={1} value={[t.sensitivity]} onValueChange={v => setTuning({ sensitivity: v[0] })} aria-label="How picky to be" />
          <Hint>{SENSITIVITY_HINT[t.sensitivity]} A moment needs a score of {minScoreFor(t.sensitivity)} or more from the agent. Too many is easier to fix than too few.</Hint>
        </div>
        <div>
          <div className="mb-1.5 text-[12.5px] font-medium">At most per hour</div>
          <Stepper value={t.capPerHour} min={1} max={60} onChange={v => setTuning({ capPerHour: v })} label="At most per hour" />
        </div>
      </div>
      <div className="mb-1.5 text-[12.5px] font-medium">What makes it look closer</div>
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
      <Hint>Straight from Twitch and the stream itself. On YouTube the agent has fewer of these to go on.</Hint>
    </Panel>
  )
}

/** What else the agent gets to read before it decides. */
export function TrendsPanel({ draft }: { draft: SettingsDraft }) {
  const { settings, update } = draft
  if (!settings) return null
  const t = settings.tuning
  const setTuning = (patch: Partial<Tuning>) => update(x => ({ ...x, tuning: { ...x.tuning, ...patch } }))

  return (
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
          detail="filtered to the angle above"
          badge={<StatusPill tone="grey">Not in beta</StatusPill>}
          checked={false}
          disabled
          onChange={() => undefined}
        />
      </div>
    </Panel>
  )
}

/** The hard rules: things every clip that comes out has to satisfy. */
export function EveryClipPanel({ draft, showPlatforms = true }: { draft: SettingsDraft; showPlatforms?: boolean }) {
  const { campaign, settings, update } = draft
  if (!settings || !campaign.data) return null
  const rules = settings.rules
  const setRules = (patch: Partial<CampaignSettings["rules"]>) =>
    update(x => ({ ...x, rules: { ...x.rules, ...patch } }))

  return (
    <Panel title="What every clip must follow" note="applied to every clip, however it was found">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <Field label="Clip length (seconds)">
            <div className="flex items-center gap-2">
              <NumberInput value={rules.minSecs} min={5} max={180} onChange={v => setRules({ minSecs: v })} label="Shortest" />
              <span className="text-text-3">–</span>
              <NumberInput value={rules.maxSecs} min={5} max={180} onChange={v => setRules({ maxSecs: v })} label="Longest" />
            </div>
          </Field>
          {/* Which platforms a live clip's copy is written for; a file gets
              copy for every platform, so it only shows with live. */}
          {showPlatforms && <Field label="Platforms you post to" className="min-w-0 flex-1">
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
          </Field>}
        </div>
        <Field label="Required in every caption" hint="Locked into every clip's captions." className="max-w-xl">
          <TagInput tone="violet" locked max={10} values={rules.requiredMentions} onChange={v => setRules({ requiredMentions: v })} placeholder="@creator, #ad" />
        </Field>
        {/* How many people may take the same moment and how long they have:
            both mean nothing until there is a crew to divide the work
            between. Kept, not deleted. */}
        {CREW_ENABLED && (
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
          </div>
        )}
      </div>
    </Panel>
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

function ToggleRow({ label, detail, badge, checked, disabled, onChange }: {
  label: string
  detail: string
  badge?: ReactNode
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

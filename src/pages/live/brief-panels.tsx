import { useState, type ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Chip, Hint, Panel, Stepper, TagInput } from "@/components/live/controls"
import { CREW_ENABLED } from "@/lib/beta"
import type { SettingsDraft } from "@/hooks/use-live"
import type { CampaignSettings } from "@/lib/live"

/**
 * What the agent looks for and what every clip must follow.
 *
 * Takes the draft rather than calling the hook, so Rules can show it beside
 * the tuning panels and save both as one edit.
 */
export function BriefPanels({ draft }: { draft: SettingsDraft }) {
  const { campaign, settings, update } = draft
  if (!settings || !campaign.data) return null
  const rules = settings.rules
  const setBrief = (patch: Partial<CampaignSettings["brief"]>) =>
    update(x => ({ ...x, brief: { ...x.brief, ...patch } }))
  const setRules = (patch: Partial<CampaignSettings["rules"]>) =>
    update(x => ({ ...x, rules: { ...x.rules, ...patch } }))
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Brief and rules" note="what the agent looks for, and what every post must follow">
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
            <Field label="Required in every caption" hint="Locked into every clip's captions.">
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
            <Field label="Platforms you post to" className="min-w-0 flex-1">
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
          {/* How many people may take the same moment, how long they have,
              and what it pays: all of it means nothing until there is a crew
              to divide the work between. Kept, not deleted. */}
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

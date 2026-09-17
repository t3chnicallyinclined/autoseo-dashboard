import type { ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Eyebrow } from "@/components/live/controls"
import { PageIntro } from "@/components/live/page-intro"
import { useSettingsDraft } from "@/hooks/use-live"
import { LIVE_FOR_EVERYONE } from "@/lib/beta"
import {
  AnglePanel, EveryClipPanel, ExamplesPanel, PickinessPanel, TrendsPanel, WhatToLookForPanel,
} from "./rules-panels"

/**
 * What makes a good clip.
 *
 * This used to be three screens — Setup & rules, Live tuning and the Brief —
 * which read as three subjects but are one: what the agent should look for.
 * Splitting them meant deciding which of three places a thought belonged to
 * before you could write it down.
 *
 * One draft, one Save. Every panel takes the draft from here rather than
 * calling the hook itself, because two copies of the same settings mean the
 * second save quietly undoes the first.
 *
 * Six panels is a long scroll, so it is a scroll with a spine: three headings,
 * in the order a person thinks — what to clip, how picky to be, what every
 * clip has to satisfy — and a Save that stays on screen the whole way down,
 * because a save button you have to scroll back up to find is one you forget.
 */
export default function Rules({ platformAdmin = false }: { platformAdmin?: boolean }) {
  // How picky to be and Trends only act on a live stream; they hide with it.
  const liveOn = LIVE_FOR_EVERYONE || platformAdmin
  const draft = useSettingsDraft()
  const { campaign, settings, dirty, save, saving } = draft

  if (campaign.isPending) {
    return <div className="grid min-h-64 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
  }
  if (campaign.isError) return <p className="text-sm text-red-400">{campaign.error.message}</p>
  if (!settings || !campaign.data) return null

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4 pb-10">
      <div className="sticky top-0 z-20 -mt-4 flex items-center gap-4 bg-background pb-3 pt-4 md:-mt-6 md:pt-6">
        <h1 className="flex-1 font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Rules</h1>
        <Button className="shrink-0" onClick={() => save()} disabled={!dirty || saving}>
          {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
        </Button>
      </div>

      <PageIntro
        id="rules"
        lead={liveOn
          ? "What the agent looks for, in your videos and live streams. Everything here applies to the next video you add — clips already in your list stay as they are."
          : "What the agent looks for in your videos. Everything here applies to the next video you add — clips already in your list stay as they are."}
        steps={[
          {
            label: "Describe the angle in your own words",
            done: settings.brief.angle.trim().length > 0,
            note: "A paragraph about what this show's best moments sound like does more than any setting below.",
          },
          {
            label: "Say what to lean into, what to keep out, and what to never clip",
            done: settings.brief.lean_into.length > 0 || settings.brief.keep_out.length > 0 || settings.rules.bannedTopics.length > 0,
          },
          {
            label: "Paste a clip that worked as an example",
            done: settings.tuning.examples.length > 0,
            note: "One good example teaches it more than a paragraph of instructions.",
          },
          ...(liveOn ? [{
            label: "Slide toward more clips, or only the best",
            note: "Too many is easier to fix than too few.",
          }] : []),
        ]}
      />

      <Section title="What to clip">
        <AnglePanel draft={draft} />
        <WhatToLookForPanel draft={draft} />
        <ExamplesPanel draft={draft} />
      </Section>

      {liveOn && (
        <Section title="How picky to be">
          <PickinessPanel draft={draft} />
          <TrendsPanel draft={draft} />
        </Section>
      )}

      <Section title="What every clip must follow">
        <EveryClipPanel draft={draft} showPlatforms={liveOn} />
      </Section>
    </div>
  )
}

/** A heading over a run of panels, so a long page has a shape you can scan. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <Eyebrow className="mt-2">{title}</Eyebrow>
      {children}
    </section>
  )
}

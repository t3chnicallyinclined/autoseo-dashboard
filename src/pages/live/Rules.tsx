import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Eyebrow } from "@/components/live/controls"
import { PageIntro } from "@/components/live/page-intro"
import { useSettingsDraft } from "@/hooks/use-live"
import { expectedPerHour } from "@/lib/live-format"
import { BriefPanels } from "./brief-panels"
import { TuningPanels } from "./LiveTuning"

/**
 * What makes a good clip.
 *
 * This used to be three screens — Setup & rules, Live tuning and the Brief —
 * which read as three subjects but are one: what the agent should look for.
 * Splitting them meant deciding which of three places a thought belonged to
 * before you could write it down.
 *
 * One draft, one Save. Both sets of panels take the draft from here rather
 * than calling the hook themselves, because two copies of the same settings
 * mean the second save quietly undoes the first.
 */
export default function Rules() {
  const draft = useSettingsDraft()
  const { campaign, settings, dirty, save, saving } = draft

  if (campaign.isPending) {
    return <div className="grid min-h-64 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
  }
  if (campaign.isError) return <p className="text-sm text-red-400">{campaign.error.message}</p>
  if (!settings || !campaign.data) return null

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4 pb-10">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Rules</h1>
        </div>
        <div className="text-right">
          <Eyebrow>Rough guess</Eyebrow>
          <div className="mt-0.5 text-[15px] tabular-nums">about {expectedPerHour(settings.tuning)} clips / hour</div>
        </div>
        <Button onClick={() => save()} disabled={!dirty || saving}>
          {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
        </Button>
      </div>

      <PageIntro
        id="rules"
        lead="What the agent looks for, and how picky it is. Everything here applies to the next clip it finds — nothing already in your list moves."
        steps={[
          {
            label: "Describe the angle in your own words",
            note: "A paragraph about what this show's best moments sound like does more than any setting below.",
          },
          {
            label: "Say what to lean into and what to keep out",
            done: settings.brief.lean_into.length > 0 || settings.brief.keep_out.length > 0,
          },
          {
            label: "Slide toward more clips, or only the best",
            note: "The guess above moves with it. Too many is easier to fix than too few.",
          },
          {
            label: "Paste a clip you liked as an example",
            done: settings.tuning.examples.length > 0,
            note: "One good example teaches it more than a paragraph of instructions.",
          },
        ]}
      />

      <BriefPanels draft={draft} />
      <TuningPanels draft={draft} />
    </div>
  )
}

import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  ChevronDown, Loader2, Check, CircleAlert, Circle, Plus, ArrowRight,
} from "lucide-react"
import { useJobs, useClips, useCostData } from "@/api/hooks"
import { useRetryJob } from "@/api/mutations"
import { MultiQueryBoundary } from "@/components/QueryBoundary"
import { NewJobDialog } from "@/components/NewJobDialog"
import type { Job, Clip } from "@/api/types"

/**
 * The queue, and anything that needs a person.
 *
 * Replaces three pages. Dashboard's two largest sections were a copy of the
 * Pipeline stage list and a copy of the Jobs list; Pipeline could only ever
 * show one job, because `/api/pipeline/status` is
 * `ORDER BY updated_at DESC LIMIT 1` — useless to anyone running more than one
 * show. Stages belong on the job they describe, so they live in the row.
 */

/**
 * A job's real position, from `status`.
 *
 * The old Jobs row derived stage dots from `job.progress > (i / 7) * 100`,
 * inventing seven stages out of one percentage — and that percentage jumps to
 * 40 the moment a job is claimed, before transcription starts. `status` is the
 * thing the worker actually sets, so it is the thing to read.
 */
const STAGES = [
  { key: "queued", label: "Queued", after: [] as string[] },
  { key: "transcribe", label: "Transcribing", after: ["transcribed", "ranked", "rendered", "posted", "done"] },
  { key: "rank", label: "Ranking and writing copy", after: ["ranked", "rendered", "posted", "done"] },
  { key: "render", label: "Rendering clips", after: ["rendered", "posted", "done"] },
  { key: "finish", label: "Finished", after: ["done"] },
]

type StageState = "done" | "active" | "waiting" | "stopped"

function stageStates(job: Job): { label: string; state: StageState }[] {
  const status = (job.status ?? "").toLowerCase()
  const stopped = status === "failed" || status === "cancelled"

  // The first stage whose completion set does not yet include this status is
  // where the job currently sits.
  let cursor = STAGES.findIndex(s => s.after.length > 0 && !s.after.includes(status))
  if (status === "done") cursor = STAGES.length
  if (cursor < 0) cursor = STAGES.length

  return STAGES.map((s, i) => {
    if (i < cursor) return { label: s.label, state: "done" as StageState }
    if (i === cursor) return { label: s.label, state: (stopped ? "stopped" : "active") as StageState }
    return { label: s.label, state: "waiting" as StageState }
  })
}

const STAGE_COLOR: Record<StageState, string> = {
  done: "#22c55e", active: "#3b82f6", stopped: "#ef4444", waiting: "#334155",
}

function StatusIcon({ status }: { status: string }) {
  const s = status.toLowerCase()
  if (s === "failed" || s === "cancelled") return <CircleAlert className="size-4 text-red-400" />
  if (s === "done") return <Check className="size-4 text-emerald-400" />
  if (s === "pending") return <Circle className="size-4 text-muted-foreground/50" />
  return <Loader2 className="size-4 text-blue-400 animate-spin" />
}

/** Only rendered when it has something to say. */
function AttentionStrip({ jobs, clips }: { jobs: Job[]; clips: Clip[] }) {
  const failed = jobs.filter(j => (j.status ?? "").toLowerCase() === "failed")
  // A clip nobody has taken copy from yet — the actual backlog for a manager.
  const untouched = clips.filter(c => Object.keys(c.platforms ?? {}).length === 0)

  const items: { title: string; detail: string; tint: string }[] = []
  if (failed.length > 0) {
    items.push({
      title: `${failed.length} job${failed.length === 1 ? "" : "s"} stopped`,
      detail: failed[0].error ? failed[0].error.slice(0, 90) : "Open the job for detail",
      tint: "#ef4444",
    })
  }
  if (untouched.length > 0) {
    items.push({
      title: `${untouched.length} clip${untouched.length === 1 ? "" : "s"} with no copy taken`,
      detail: "Nothing has been marked posted on these yet",
      tint: "#3b82f6",
    })
  }
  if (items.length === 0) return null

  return (
    <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
      {items.map(it => (
        <div key={it.title} className="flex-1 flex items-start gap-3 px-3.5 py-3 rounded-xl border"
             style={{ background: `${it.tint}0f`, borderColor: `${it.tint}38` }}>
          <CircleAlert className="size-4 shrink-0 mt-0.5" style={{ color: it.tint }} />
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold">{it.title}</div>
            <div className="text-[11.5px] text-muted-foreground mt-0.5 sm:truncate">{it.detail}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

function JobRow({ job, onRetry, busy, onViewClips }: {
  job: Job
  onRetry: () => void
  busy: boolean
  onViewClips: () => void
}) {
  const [open, setOpen] = useState(false)
  const stages = stageStates(job)
  const status = (job.status ?? "").toLowerCase()
  const failed = status === "failed"
  // The point of finishing a job is the clips, so a finished row leads there.
  // Gated on there actually being clips: a job can reach `done` having
  // rendered nothing, and a button that lands on an empty page is worse than
  // no button.
  const hasClips = job.clipsGenerated > 0

  return (
    <Card className="bg-card border-border overflow-hidden gap-0 py-0">
      <button onClick={() => setOpen(o => !o)}
              className="w-full text-left px-4 py-3 min-h-11 flex items-center gap-3 hover:bg-accent/30 transition-colors">
        <StatusIcon status={status} />
        {/* On a phone the counters move under the name: in one row they took
            the width and left the name two letters long. */}
        <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3">
          <span className="text-[13px] truncate sm:flex-1 min-w-0">{job.media}</span>
          <span className="flex items-center gap-3 shrink-0">
            <span className="text-[11px] font-mono text-muted-foreground capitalize">
              {job.stage || status}
            </span>
            <span className="text-[11px] font-mono text-muted-foreground/70 sm:w-20 sm:text-right">
              {job.clipsGenerated > 0 ? `${job.clipsGenerated} clips` : "—"}
            </span>
          </span>
        </span>
        {/* What this job has spent so far. Recorded after transcription and
            again at the end, and kept for jobs that fail — a failed run still
            paid for what it got through. */}
        <span className="hidden sm:inline text-[11px] font-mono text-muted-foreground/70 shrink-0 w-14 text-right"
              title="AI spend for this job">
          {job.cost > 0 ? `$${job.cost.toFixed(2)}` : "—"}
        </span>
        <ChevronDown className={`size-4 text-muted-foreground/60 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <CardContent className="pt-0 pb-3.5 px-4 border-t border-border">
          <div className="pt-2.5 pl-1 space-y-1.5">
            {stages.map(s => (
              <div key={s.label} className="flex items-center gap-3">
                <span className="size-1.5 rounded-full shrink-0"
                      style={{ background: STAGE_COLOR[s.state] }} />
                <span className="text-[12.5px]"
                      style={{ color: s.state === "waiting" ? "#475569" : "#f8fafc" }}>
                  {s.label}
                </span>
              </div>
            ))}
          </div>

          {hasClips && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11.5px] mt-3 gap-1.5"
              onClick={(e) => { e.stopPropagation(); onViewClips() }}
            >
              View {job.clipsGenerated} clip{job.clipsGenerated === 1 ? "" : "s"}
              <ArrowRight className="size-3.5" />
            </Button>
          )}

          {failed && job.error && (
            <div className="mt-3 rounded-lg p-3 border"
                 style={{ background: "rgba(239,68,68,0.06)", borderColor: "rgba(239,68,68,0.22)" }}>
              <div className="text-[12.5px] font-semibold">This job stopped</div>
              <p className="text-[11.5px] text-muted-foreground font-mono mt-1.5 leading-relaxed break-words">
                {job.error}
              </p>
              {/* Verified against storage::retry_job: it only sets status back to
                  `pending`, and the worker re-runs the clipper from the top. The
                  downloaded file is reused via `local_path`; transcription,
                  ranking and copy are all redone — and charged again. Saying
                  otherwise would be a comfortable lie about someone's budget. */}
              <p className="text-[12px] text-muted-foreground mt-2">
                Retrying runs the whole job again. The downloaded video is reused;
                transcription and copy are regenerated, so this spends tokens again.
              </p>
              <Button size="sm" variant="outline" className="h-7 text-[11.5px] mt-2.5"
                      disabled={busy} onClick={onRetry}>
                Try again
              </Button>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}

/** This month's AI spend, and a plain warning when the budget has stopped new jobs. */
function SpendStrip() {
  const { data } = useCostData()
  if (!data || typeof data.total !== "number") return null
  const budget = data.budget ?? null
  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
        <span>This month <span className="font-mono text-foreground">${data.total.toFixed(2)}</span>
          {budget !== null && <> of <span className="font-mono">${budget.toFixed(2)}</span></>}
        </span>
        {typeof data.today === "number" && (
          <span>Today <span className="font-mono text-foreground">${data.today.toFixed(2)}</span></span>
        )}
        {typeof data.jobsThisMonth === "number" && data.jobsThisMonth > 0 && (
          <span>{data.jobsThisMonth} job{data.jobsThisMonth === 1 ? "" : "s"} this month</span>
        )}
      </div>
      {data.budgetReached && (
        <div className="rounded-lg p-3 border text-[12.5px]"
             style={{ background: "rgba(239,68,68,0.06)", borderColor: "rgba(239,68,68,0.22)" }}>
          This month's AI budget is used up, so new jobs won't start. They can run again on the 1st,
          or sooner if the budget is raised.
        </div>
      )}
    </div>
  )
}

/**
 * Files and links: what has been submitted, and what it is doing.
 *
 * `embedded` drops the page frame so this can sit on Sources as one kind of
 * source among two. A podcast and a live stream are the same job to the
 * agent; they should not be two places to go.
 */
export default function Work({ onNavigate, embedded = false }: {
  onNavigate?: (page: string, jobId?: string) => void
  embedded?: boolean
}) {
  const jobsQuery = useJobs()
  const clipsQuery = useClips()
  const retry = useRetryJob()
  const [newJobOpen, setNewJobOpen] = useState(false)

  return (
    <MultiQueryBoundary queries={[jobsQuery, clipsQuery]}>
      {() => {
        const jobs = (jobsQuery.data ?? []) as Job[]
        const clips = (clipsQuery.data ?? []) as Clip[]

        // Anything not finished sits at the top: that is the queue.
        const isOpen = (j: Job) =>
          !["done", "failed", "cancelled"].includes((j.status ?? "").toLowerCase())
        const active = jobs.filter(isOpen)
        const rest = jobs.filter(j => !isOpen(j))

        return (
          <div className={embedded ? "" : "p-6 lg:p-8 max-w-[1280px]"}>
            <div className="mb-4 flex items-center justify-between">
              {embedded ? <span /> : <h1 className="font-display text-[22px] font-bold leading-7 tracking-[-0.015em]">Work</h1>}
              <Button size="sm" className="h-11 md:h-8 gap-1.5 px-4 md:px-2.5 text-[13px] md:text-[12.5px]" onClick={() => setNewJobOpen(true)}>
                <Plus className="size-3.5" /> Add a file or link
              </Button>
            </div>

            {/* Spend is a settings question, not a source one. */}
            {!embedded && <SpendStrip />}

            <AttentionStrip jobs={jobs} clips={clips} />

            {jobs.length === 0 ? (
              <div className="border border-dashed border-border rounded-xl p-12 text-center">
                <p className="text-sm text-muted-foreground">No files or links yet.</p>
                <p className="mt-1.5 text-xs text-muted-foreground/70">
                  Upload a file, or paste a Google Drive link, and the agent cuts it into clips.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {active.map(j => (
                  <JobRow key={j.id} job={j} busy={retry.isPending}
                          onRetry={() => retry.mutate(j.id)}
                          onViewClips={() => onNavigate?.("clips", j.id)} />
                ))}

                {rest.length > 0 && active.length > 0 && (
                  <div className="text-[10px] font-semibold tracking-[0.09em] text-muted-foreground uppercase pt-4 pb-1">
                    Finished
                  </div>
                )}
                {rest.map(j => (
                  <JobRow key={j.id} job={j} busy={retry.isPending}
                          onRetry={() => retry.mutate(j.id)}
                          onViewClips={() => onNavigate?.("clips", j.id)} />
                ))}
              </div>
            )}

            <NewJobDialog open={newJobOpen} onOpenChange={setNewJobOpen} onCreated={() => {}} />
          </div>
        )
      }}
    </MultiQueryBoundary>
  )
}

import { useEffect, useState } from "react"
import { CircleCheck as CheckCircle2, Loader as Loader2, Clock, CircleAlert as AlertCircle, RefreshCw } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useJobs, useShows, usePipelineStatus } from "@/api/hooks"
import { MultiQueryBoundary } from "@/components/QueryBoundary"
import { NewJobDialog } from "@/components/NewJobDialog"
import { JobDetailsDialog } from "@/components/JobDetailsDialog"
import { JobRowActions } from "@/components/JobRowActions"
import { useLiveJobs, useWS } from "@/contexts/WebSocketContext"
import type { Job, PipelineStage } from "@/api/types"
import { useQueryClient } from "@tanstack/react-query"

const statusConfig = {
  done: { color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30", icon: CheckCircle2, label: "Done" },
  active: { color: "bg-primary/20 text-primary border-primary/50", icon: Loader2, label: "Active" },
  idle: { color: "bg-muted/50 text-muted-foreground border-border", icon: Clock, label: "Idle" },
  failed: { color: "bg-red-500/20 text-red-400 border-red-500/30", icon: AlertCircle, label: "Failed" },
}

const jobStatusColors: Record<string, string> = {
  done: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  transcribing: "bg-primary/20 text-primary border-primary/50",
  rendering: "bg-purple-500/20 text-purple-400 border-purple-500/30",
  ranked: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  failed: "bg-red-500/20 text-red-400 border-red-500/30",
}

function PipelineSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-48 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  )
}

/** Sub-stage chips for the Feature-Extract step. Each chip lights up from
 *  the WS `pipeline_stage` event stream the clipper publishes during
 *  feature extraction (vad / prosody / scene / embed / ling). */
const SUB_STAGES: { id: string; label: string }[] = [
  { id: "vad", label: "VAD" },
  { id: "prosody", label: "Prosody" },
  { id: "scene", label: "Scene" },
  { id: "embed", label: "Embed" },
  { id: "ling", label: "Ling" },
]

/** One sub-stage chip. The chip's background fills from left to right
 *  based on the live state:
 *
 *    idle     →  empty (border only)
 *    active   →  fills to `progress%` if the event carried one, else an
 *                indeterminate "working" pulse animation
 *    done     →  100% fill, emerald
 *    failed   →  100% fill, red
 *
 *  Today only the main `transcribe` / `render` stages emit `progress`;
 *  the 5 feature-extract sub-stages still emit status-only events, so
 *  they show the indeterminate fill during active. The progress branch
 *  is forward-compatible — if any sub-stage starts emitting a 0-100 %
 *  later, the chip starts filling proportionally with no UI change. */
function SubStageChipInline({ id, label }: { id: string; label: string }) {
  const { live } = useWS()
  const detail = live.pipelineStages[id]
  const status = detail?.status as "done" | "active" | "idle" | "failed" | undefined
  const pct = typeof detail?.progress === "number"
    ? Math.max(0, Math.min(100, detail.progress))
    : null

  // Text-color + outer border per state.
  const outer =
    status === "done"   ? "border-emerald-500/40 text-emerald-300" :
    status === "active" ? "border-primary/50 text-primary" :
    status === "failed" ? "border-red-500/40 text-red-300" :
                          "border-border text-muted-foreground"

  // Fill background per state. `clip-path` keeps the rounded corners
  // tidy as the inner fill grows.
  let fillWidth: string
  let fillBg: string
  let fillExtra = ""
  if (status === "done") {
    fillWidth = "100%"; fillBg = "rgba(16, 185, 129, 0.30)"  // emerald-500/30
  } else if (status === "failed") {
    fillWidth = "100%"; fillBg = "rgba(239, 68, 68, 0.30)"   // red-500/30
  } else if (status === "active" && pct != null) {
    fillWidth = `${pct}%`; fillBg = "rgba(59, 130, 246, 0.30)"
  } else if (status === "active") {
    fillWidth = "100%"; fillBg = "rgba(59, 130, 246, 0.30)"
    fillExtra = " animate-pulse"
  } else {
    fillWidth = "0%"; fillBg = "transparent"
  }

  return (
    <span
      className={`relative inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border overflow-hidden ${outer}`}
    >
      <span
        className={`absolute inset-y-0 left-0 transition-all duration-300 ease-out${fillExtra}`}
        style={{ width: fillWidth, background: fillBg }}
        aria-hidden
      />
      <span className="relative z-10">{label}</span>
    </span>
  )
}

/** Inline chip rail rendered *inside* the Feature Extract main card.
 *  Replaces the old floating absolute-positioned section that hung below
 *  the diagram with a brittle `ml-[calc(4*130px+4*32px)]` alignment. */
function FeatureExtractChipRail() {
  return (
    <div className="flex flex-wrap gap-1 pt-1.5 border-t border-current/20">
      {SUB_STAGES.map(s => (
        <SubStageChipInline key={s.id} id={s.id} label={s.label} />
      ))}
    </div>
  )
}

/** One main-stage card. Pulls inline detail (message + progress) from
 *  the WS `pipeline_stage` event stream so the user sees what the pipeline
 *  is doing *inside* this stage, not just whether the stage is running. */
function PipelineStageCard({
  stage,
  isLast,
}: { stage: PipelineStage; isLast: boolean }) {
  const { live } = useWS()
  const detail = live.pipelineStages[stage.id]
  // Prefer the live status (more granular — `active` flips immediately when
  // the stage's first detail message fires). Fall back to the polled
  // `/api/pipeline/status` snapshot otherwise.
  const status = (detail?.status as "done" | "active" | "idle" | "failed" | undefined)
    ?? (stage.status as "done" | "active" | "idle" | "failed")
  const cfg = statusConfig[status] || statusConfig.idle
  const Icon = cfg.icon
  // The Feature Extract main card is wider than the others to fit the
  // 5-chip rail. min-w gives the chip rail room to lay out in 1-2 rows
  // without compressing the chips into illegible widths.
  const isFeatures = stage.id === "features"
  const widthClass = isFeatures ? "min-w-[230px] max-w-[280px]" : "min-w-[150px] max-w-[220px]"
  return (
    <div className="flex items-center">
      <div
        className={`flex flex-col gap-1.5 p-3 rounded-xl border ${widthClass} ${cfg.color} ${
          status === "active" ? "pipeline-active" : ""
        }`}
      >
        <div className="flex items-center gap-2">
          <Icon className={`size-4 shrink-0 ${status === "active" ? "animate-spin" : ""}`} />
          <span className="text-xs font-semibold">{stage.label}</span>
        </div>
        <span className="text-[10px] opacity-70">{stage.sublabel}</span>
        {detail?.message && (
          <span
            className="text-[10px] font-medium leading-snug break-words border-t border-current/20 pt-1.5"
            title={detail.message}
          >
            {detail.message}
          </span>
        )}
        {typeof detail?.progress === "number" && (
          <div className="h-1 bg-current/20 rounded-full overflow-hidden mt-0.5">
            <div
              className="h-full bg-current/80 transition-all"
              style={{ width: `${Math.max(0, Math.min(100, detail.progress))}%` }}
            />
          </div>
        )}
        {isFeatures && <FeatureExtractChipRail />}
      </div>
      {!isLast && <div className="w-6 h-px bg-gradient-to-r from-border to-border/50 mx-1 shrink-0" />}
    </div>
  )
}

/** Chronological feed of stage events that carried a message. Replaces the
 *  "what's happening behind the scenes" question that the chips alone can't
 *  answer (chips only show status; this shows free-text detail). Newest
 *  first, capped at 50 entries by the reducer. */
/** Inline activity-log section — designed to sit inside the Pipeline
 *  Architecture card below the diagram, sharing the same surface so the
 *  user reads "what stage is active" and "what just happened" side by
 *  side without a separate card boundary. */
function ActivityLogSection() {
  const { live } = useWS()
  // Reducer appends in chronological order (oldest first). Reverse for
  // newest-first display so the latest action is at the top.
  const entries = [...live.activityLog].reverse()
  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="flex items-center justify-between px-1 mb-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Activity Log
        </h3>
        <span className="text-[10px] text-muted-foreground">
          {entries.length === 0 ? "no events yet" : `${entries.length} events`}
        </span>
      </div>
      {entries.length === 0 ? (
        <div className="px-2 py-6 text-xs text-muted-foreground text-center">
          Pipeline detail will stream here as the worker runs.
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto divide-y divide-border/40 -mx-2">
          {entries.map((e, i) => (
            <div key={`${e.ts}-${i}`} className="flex items-start gap-3 px-2 py-1.5 text-xs">
              <span className="font-mono text-muted-foreground/70 shrink-0 w-16">
                {new Date(e.ts).toLocaleTimeString([], { hour12: false })}
              </span>
              <span className={`font-mono uppercase text-[10px] shrink-0 w-20 ${
                e.status === "done" ? "text-emerald-400" :
                e.status === "active" ? "text-primary" :
                e.status === "failed" ? "text-red-400" :
                "text-muted-foreground"
              }`}>{e.stageId}</span>
              <span className="text-foreground/90 break-words">{e.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Pipeline() {
  const jobsQuery = useJobs()
  const showsQuery = useShows()
  const pipelineQuery = usePipelineStatus()
  const queryClient = useQueryClient()
  const [newJobOpen, setNewJobOpen] = useState(false)
  const [viewJob, setViewJob] = useState<Job | null>(null)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["jobs"] })
    queryClient.invalidateQueries({ queryKey: ["pipeline-status"] })
  }

  // WS pushes status transitions sub-second; this 5s poll is the fallback
  // for missed messages or a dropped socket.
  useEffect(() => {
    const anyInFlight = (jobsQuery.data ?? []).some(
      j => j.status !== "done" && j.status !== "failed",
    )
    if (!anyInFlight) return
    const t = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ["jobs"] })
    }, 5000)
    return () => clearInterval(t)
  }, [jobsQuery.data, queryClient])

  const liveJobs = useLiveJobs(jobsQuery.data)

  return (
    <MultiQueryBoundary queries={[jobsQuery, showsQuery, pipelineQuery]} skeleton={<PipelineSkeleton />}>
      {() => {
        const jobs = liveJobs
        const shows = showsQuery.data!
        const pipelineStages = pipelineQuery.data!

        // "Active" = any job not in a terminal state. Backend collapses the
        // internal FSM into the small JobStatus vocabulary, so anything other
        // than done/failed/cancelled is in-flight.
        const activeCount = jobs.filter(
          (j) => j.status !== "done" && j.status !== "failed" && (j.status as string) !== "cancelled",
        ).length

        return (
          <div className="space-y-6">
            {/* Pipeline Diagram */}
            <Card className="bg-card border-border card-top-border overflow-hidden">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold">Pipeline Architecture</CardTitle>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        className={
                          activeCount > 0
                            ? "size-2 rounded-full bg-emerald-500 status-pulse"
                            : "size-2 rounded-full bg-muted-foreground/40"
                        }
                      />
                      <span>
                        {activeCount} {activeCount === 1 ? "job" : "jobs"} active
                      </span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs border-border"
                      onClick={refresh}
                      disabled={jobsQuery.isFetching || pipelineQuery.isFetching}
                    >
                      <RefreshCw className={`size-3 mr-1 ${jobsQuery.isFetching || pipelineQuery.isFetching ? "animate-spin" : ""}`} /> Refresh
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <div className="flex items-stretch gap-0 min-w-max">
                    {pipelineStages.map((stage, i) => (
                      <PipelineStageCard
                        key={stage.id}
                        stage={stage}
                        isLast={i === pipelineStages.length - 1}
                      />
                    ))}
                  </div>
                </div>
                {/* Activity Log — chronological detail from PipelineStage
                    events that carried a message. Most recent at top. */}
                <ActivityLogSection />
              </CardContent>
            </Card>


            {/* Active Jobs Table */}
            <Card className="bg-card border-border card-top-border">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold">Active & Recent Jobs</CardTitle>
                  <Button
                    size="sm"
                    className="h-7 text-xs bg-primary hover:bg-primary/90"
                    onClick={() => setNewJobOpen(true)}
                  >
                    + New Job
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border hover:bg-transparent">
                      <TableHead className="text-muted-foreground text-xs pl-4">Job</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Show</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Status</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Stage</TableHead>
                      <TableHead className="text-muted-foreground text-xs w-32">Progress</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Clips</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Cost</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Duration</TableHead>
                      <TableHead className="text-muted-foreground text-xs pr-4">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {jobs.map(job => {
                      const show = shows.find(s => s.id === job.showId)
                      const statusClass = jobStatusColors[job.status] || "bg-muted/50 text-muted-foreground border-border"
                      return (
                        <TableRow key={job.id} className="border-border hover:bg-accent/20">
                          <TableCell className="pl-4">
                            <div>
                              <p className="text-xs font-medium text-foreground truncate max-w-[180px]">{job.media}</p>
                              <p className="text-xs text-muted-foreground font-mono">{job.id}</p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <span className="size-2 rounded-full" style={{ background: show?.color ?? "#64748b" }} />
                              <span className="text-xs text-foreground">{show?.slug.toUpperCase() ?? "—"}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge className={`text-xs border ${statusClass} capitalize`}>{job.status}</Badge>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs text-muted-foreground capitalize">{job.stage}</span>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Progress value={job.progress} className="h-1 flex-1" />
                              <span className="text-xs font-mono text-muted-foreground w-8 text-right">{job.progress}%</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs font-mono text-foreground">{job.clipsGenerated}</span>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs font-mono text-foreground">${job.cost.toFixed(2)}</span>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs font-mono text-muted-foreground">{job.duration}</span>
                          </TableCell>
                          <TableCell className="pr-4">
                            <JobRowActions job={job} onView={() => setViewJob(job)} />
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <NewJobDialog
              open={newJobOpen}
              onOpenChange={setNewJobOpen}
              onCreated={() => {
                // Force-refresh the jobs list so the new pending row appears
                // (the worker will then transition it through stages).
                queryClient.invalidateQueries({ queryKey: ["jobs"] })
              }}
            />

            <JobDetailsDialog
              job={viewJob}
              open={!!viewJob}
              onOpenChange={(o) => { if (!o) setViewJob(null) }}
            />
          </div>
        )
      }}
    </MultiQueryBoundary>
  )
}

import { createContext, useContext, useCallback, useMemo, useReducer, type ReactNode } from "react"
import { useWebSocket, type ConnectionStatus } from "@/hooks/useWebSocket"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import type { Job } from "@/api/types"
import { withAuthQuery } from "@/lib/auth"

// --- Message types from the backend ---

export interface PipelineStageUpdate {
  type: "pipeline_stage"
  jobId: string
  stageId: string
  status: "done" | "active" | "idle" | "failed"
  progress?: number
  message?: string
}

/** A single entry in the chronological Activity Log (last N events from
 *  any stage, oldest first or newest first — view layer decides). */
export interface ActivityEntry {
  ts: number      // epoch ms when received (client-side)
  stageId: string
  status: string
  message: string
}

export interface JobUpdate {
  type: "job_update"
  jobId: string
  status: string
  stage: string
  progress: number
  clipsGenerated?: number
  media?: string
}

/** A job's clips changed: one was chosen, got its copy, or got its video. */
export interface ClipsChanged {
  type: "clips_changed"
  jobId: string
}

export interface JobComplete {
  type: "job_complete"
  jobId: string
  media: string
  clipsGenerated: number
}

export interface JobFailed {
  type: "job_failed"
  jobId: string
  media: string
  error: string
}

export interface PostComplete {
  type: "post_complete"
  clipId: string
  clipHook: string
  platform: string
  status: "posted" | "failed"
}

export interface StatUpdate {
  type: "stat_update"
  activeJobs?: number
  clipsThisWeek?: number
  postsPublished?: number
  totalViews?: number
  avgCtr?: number
}

export interface CostUpdate {
  type: "cost_update"
  total: number
  dailyBurn: number
  breakdown?: { stt: number; chat: number; embeddings: number; vlm: number }
}

export interface AgentStatusUpdate {
  type: "agent_status"
  agentId: string
  status: "working" | "idle" | "error"
  currentTask?: string | null
  elapsed?: string | null
}

/** A moment reached the campaign's feed or changed (claimed, draft ready, pinned, hidden). */
export interface MomentChanged {
  type: "moment_changed"
  workspaceId: string
  momentId: string
}

/** The campaign's stream started or stopped being recorded. */
export interface LiveStatusChanged {
  type: "live_status"
  workspaceId: string
  live: boolean
  sessionId?: string
  detail: string
}

/** A clipper's own version finished rendering. Only that clipper receives it. */
export interface VersionRendered {
  type: "version_rendered"
  workspaceId: string
  userId: string
  claimId: string
  ok: boolean
}

export type WSMessage =
  | PipelineStageUpdate
  | ClipsChanged
  | JobUpdate
  | JobComplete
  | JobFailed
  | PostComplete
  | StatUpdate
  | CostUpdate
  | AgentStatusUpdate
  | MomentChanged
  | LiveStatusChanged
  | VersionRendered

// --- Live state ---

export interface LiveState {
  pipelineStages: Record<string, { status: string; progress?: number; message?: string }>
  jobs: Record<string, { status: string; stage: string; progress: number; clipsGenerated?: number }>
  stats: {
    activeJobs?: number
    clipsThisWeek?: number
    postsPublished?: number
    totalViews?: number
    avgCtr?: number
  }
  cost: { total: number; dailyBurn: number } | null
  agents: Record<string, { status: string; currentTask?: string | null; elapsed?: string | null }>
  clipPlatforms: Record<string, Record<string, string>>
  /** Chronological log of pipeline_stage events that carried a message.
   *  Capped to ACTIVITY_LOG_MAX entries; oldest evicted FIFO. Newest last. */
  activityLog: ActivityEntry[]
}

const ACTIVITY_LOG_MAX = 50

type Action =
  | { type: "PIPELINE_STAGE"; stageId: string; status: string; progress?: number; message?: string }
  | { type: "JOB_UPDATE"; jobId: string; data: { status: string; stage: string; progress: number; clipsGenerated?: number } }
  | { type: "STAT_UPDATE"; stats: Partial<LiveState["stats"]> }
  | { type: "COST_UPDATE"; cost: { total: number; dailyBurn: number } }
  | { type: "AGENT_STATUS"; agentId: string; data: { status: string; currentTask?: string | null; elapsed?: string | null } }
  | { type: "CLIP_PLATFORM"; clipId: string; platform: string; status: string }

const STAGE_LABELS: Record<string, string> = {
  audio: "Audio extract",
  transcribe: "Transcribe",
  vad: "Voice activity",
  prosody: "Prosody analysis",
  scene: "Scene change detection",
  ling: "Linguistic markers",
  embed: "Embedding",
  features: "Feature extraction",
  rank: "Ranking",
  render: "Render",
  post: "Posting",
  ingest: "Ingest",
}

const STATUS_LABELS: Record<string, string> = {
  active: "started",
  done: "complete",
  failed: "failed",
}

/** Build a default activity-log entry when the backend emitted a status
 *  flip without text. Mirrors `stage_label` / `status_label` in
 *  `clipper.rs` so backend-derived and frontend-synthesized entries look
 *  identical. */
function synthesizeStageMessage(stageId: string, status: string): string | null {
  if (status === "active" || status === "done" || status === "failed") {
    const stage = STAGE_LABELS[stageId] ?? stageId
    return `${stage}: ${STATUS_LABELS[status]}`
  }
  return null
}

function reducer(state: LiveState, action: Action): LiveState {
  switch (action.type) {
    case "PIPELINE_STAGE": {
      // Merge: don't clobber an existing message when a status-only event
      // arrives. (e.g., emit_substage marks "done" but a follow-up text
      // arrives or vice-versa.) The reducer keeps last-non-empty message.
      const existing = state.pipelineStages[action.stageId]
      const next = {
        status: action.status,
        progress: action.progress ?? existing?.progress,
        message: action.message ?? existing?.message,
      }
      // Activity log: every status flip is interesting in chronological view.
      // Use the explicit message when the backend supplied one, otherwise
      // synthesize a default like "Voice activity: complete" so silent
      // stage transitions (vad/prosody/scene/ling/embed pre-fix) still get
      // logged. Skip duplicate consecutive entries for the same
      // stage+status to avoid the snapshot replay double-firing on
      // reconnect.
      const synthesized = action.message ?? synthesizeStageMessage(action.stageId, action.status)
      const lastEntry = state.activityLog[state.activityLog.length - 1]
      const isDuplicate =
        lastEntry &&
        lastEntry.stageId === action.stageId &&
        lastEntry.status === action.status &&
        lastEntry.message === synthesized
      const log =
        synthesized && !isDuplicate
          ? [
              ...state.activityLog.slice(-(ACTIVITY_LOG_MAX - 1)),
              {
                ts: Date.now(),
                stageId: action.stageId,
                status: action.status,
                message: synthesized,
              },
            ]
          : state.activityLog
      return {
        ...state,
        pipelineStages: { ...state.pipelineStages, [action.stageId]: next },
        activityLog: log,
      }
    }
    case "JOB_UPDATE":
      return {
        ...state,
        jobs: { ...state.jobs, [action.jobId]: action.data },
      }
    case "STAT_UPDATE":
      return {
        ...state,
        stats: { ...state.stats, ...action.stats },
      }
    case "COST_UPDATE":
      return {
        ...state,
        cost: action.cost,
      }
    case "AGENT_STATUS":
      return {
        ...state,
        agents: { ...state.agents, [action.agentId]: action.data },
      }
    case "CLIP_PLATFORM": {
      const prev = state.clipPlatforms[action.clipId] ?? {}
      return {
        ...state,
        clipPlatforms: {
          ...state.clipPlatforms,
          [action.clipId]: { ...prev, [action.platform]: action.status },
        },
      }
    }
    default:
      return state
  }
}

const initialState: LiveState = {
  pipelineStages: {},
  jobs: {},
  stats: {},
  cost: null,
  agents: {},
  clipPlatforms: {},
  activityLog: [],
}

interface WSContextValue {
  connectionStatus: ConnectionStatus
  live: LiveState
  send: (data: string | ArrayBufferLike | Blob) => void
}

const WSContext = createContext<WSContextValue | null>(null)

// Default to same-origin /ws so the connection works whether the SPA is
// served from the autoseo backend directly, via a reverse proxy, or
// through a VSCode / ngrok forwarded port.
const WS_URL = (typeof window !== "undefined" && (window as unknown as Record<string, unknown>).__AUTOSEO_WS_URL as string)
  || import.meta.env.VITE_WS_URL
  || (typeof window !== "undefined"
       ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws`
       : "")

export function WebSocketProvider({ children }: { children: ReactNode }) {
  const [live, dispatch] = useReducer(reducer, initialState)
  const queryClient = useQueryClient()

  const handleMessage = useCallback((event: MessageEvent) => {
    let msg: WSMessage
    try {
      msg = JSON.parse(event.data)
    } catch {
      return
    }

    switch (msg.type) {
      case "pipeline_stage":
        dispatch({
          type: "PIPELINE_STAGE",
          stageId: msg.stageId,
          status: msg.status,
          progress: msg.progress,
          message: msg.message,
        })
        break
      case "job_update":
        dispatch({
          type: "JOB_UPDATE",
          jobId: msg.jobId,
          data: { status: msg.status, stage: msg.stage, progress: msg.progress, clipsGenerated: msg.clipsGenerated },
        })
        break
      case "clips_changed":
        // Clips appear on the page as the job finds them, not at the end.
        queryClient.invalidateQueries({ queryKey: ["clips"] })
        break
      case "job_complete":
        toast.success(`${msg.media} — ${msg.clipsGenerated} clips ready`)
        // Refetch jobs + clips so the dashboard converges to the canonical
        // DB state without waiting for the next 5s poll.
        queryClient.invalidateQueries({ queryKey: ["jobs"] })
        queryClient.invalidateQueries({ queryKey: ["clips"] })
        queryClient.invalidateQueries({ queryKey: ["pipeline-status"] })
        break
      case "job_failed":
        toast.error(`${msg.media} — failed: ${msg.error}`)
        queryClient.invalidateQueries({ queryKey: ["jobs"] })
        queryClient.invalidateQueries({ queryKey: ["pipeline-status"] })
        break
      case "post_complete":
        if (msg.status === "posted") {
          toast.success(`${msg.clipHook} posted to ${msg.platform}`)
        } else {
          toast.error(`${msg.clipHook} failed on ${msg.platform}`)
        }
        dispatch({ type: "CLIP_PLATFORM", clipId: msg.clipId, platform: msg.platform, status: msg.status })
        queryClient.invalidateQueries({ queryKey: ["clips"] })
        break
      case "stat_update":
        dispatch({ type: "STAT_UPDATE", stats: msg })
        break
      case "cost_update":
        dispatch({ type: "COST_UPDATE", cost: { total: msg.total, dailyBurn: msg.dailyBurn } })
        break
      case "agent_status":
        dispatch({
          type: "AGENT_STATUS",
          agentId: msg.agentId,
          data: { status: msg.status, currentTask: msg.currentTask, elapsed: msg.elapsed },
        })
        break
      // The server only sends these to members of the campaign they belong to.
      case "moment_changed":
        queryClient.invalidateQueries({ queryKey: ["live", "moments"] })
        break
      case "live_status":
        queryClient.invalidateQueries({ queryKey: ["live", "status"] })
        if (msg.live) toast.success(msg.detail)
        else toast(msg.detail)
        break
      case "version_rendered":
        queryClient.invalidateQueries({ queryKey: ["live", "claim", msg.claimId] })
        if (msg.ok) toast.success("Your version is ready to download.")
        else toast.error("Your version didn't render. Try again.")
        break
    }
  }, [queryClient])

  // Appends `?token=...` when the user has a stored bearer token; otherwise
  // returns WS_URL unchanged. Signed-in sessions ride on the cookie.
  const wsUrl = useMemo(() => withAuthQuery(WS_URL), [])
  const { status, send } = useWebSocket({
    url: wsUrl,
    onMessage: handleMessage,
  })

  return (
    <WSContext.Provider value={{ connectionStatus: status, live, send }}>
      {children}
    </WSContext.Provider>
  )
}

export function useWS(): WSContextValue {
  const ctx = useContext(WSContext)
  if (!ctx) throw new Error("useWS must be used within WebSocketProvider")
  return ctx
}

/** Overlay live `job_update` WS data on the polled jobs list. Status / stage
 *  / progress / clipsGenerated come from WS when present; everything else
 *  stays from the polled row. WS is sub-second; polling at 5s converges any
 *  drift. */
export function useLiveJobs(jobs: Job[] | undefined): Job[] {
  const { live } = useWS()
  return useMemo(() => {
    if (!jobs) return []
    return jobs.map(j => {
      const ws = live.jobs[j.id]
      if (!ws) return j
      return {
        ...j,
        status: ws.status as Job["status"],
        stage: ws.stage || j.stage,
        progress: ws.progress ?? j.progress,
        clipsGenerated: ws.clipsGenerated ?? j.clipsGenerated,
      }
    })
  }, [jobs, live.jobs])
}

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "./client"
import { toast } from "sonner"
import type { Clip, Job } from "./types"

export function useCreateJob() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { media: string; showId: string; driveUrl?: string }) =>
      api.post<Job>("/api/jobs", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] })
      toast.success("Job created")
    },
    onError: (err) => toast.error(`Failed to create job: ${err.message}`),
  })
}

export function useRetryJob() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (jobId: string) => api.post<Job>(`/api/jobs/${jobId}/retry`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] })
      toast.success("Job retrying")
    },
    onError: (err) => toast.error(`Failed to retry job: ${err.message}`),
  })
}

export function useCancelJob() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (jobId: string) => api.post<Job>(`/api/jobs/${jobId}/cancel`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] })
      toast.success("Job cancelled")
    },
    onError: (err) => toast.error(`Failed to cancel job: ${err.message}`),
  })
}

export function useRerunJob() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (jobId: string) => api.post<Job>(`/api/jobs/${jobId}/rerun`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] })
      toast.success("Rerun queued")
    },
    onError: (err) => toast.error(`Failed to rerun job: ${err.message}`),
  })
}

export function useDeleteJob() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ jobId, purge }: { jobId: string; purge?: boolean }) =>
      api.delete(`/api/jobs/${jobId}${purge ? "?purge=true" : ""}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] })
      toast.success("Job deleted")
    },
    onError: (err) => toast.error(`Failed to delete job: ${err.message}`),
  })
}

/** Put clips in the clippers' feed as moments. */
export function useSendToClippers() {
  return useMutation({
    mutationFn: (clipIds: string[]) =>
      api.post<{ created: string[]; skipped: { clipId: string; reason: string }[] }>("/api/live/moments/from-clips", { clipIds }),
    onSuccess: r => {
      if (r.created.length > 0) toast.success(r.created.length === 1 ? "In the clippers' feed." : `${r.created.length} clips in the clippers' feed.`)
      for (const s of r.skipped) toast(s.reason)
    },
    onError: err => toast.error(err.message),
  })
}

export function useApproveClip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (clipId: string) => api.post<{ clip?: Clip; ok?: boolean }>(`/api/clips/${clipId}/approve`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
      toast.success("Clip approved")
    },
    onError: (err) => toast.error(`Failed to approve clip: ${err.message}`),
  })
}

export function useVetoClip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (clipId: string) => api.post<{ clip?: Clip; ok?: boolean }>(`/api/clips/${clipId}/veto`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
      toast.success("Clip vetoed")
    },
    onError: (err) => toast.error(`Failed to veto clip: ${err.message}`),
  })
}

export function useUpdateClip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: Partial<Clip> & { id: string }) =>
      api.patch<Clip>(`/api/clips/${id}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
      toast.success("Clip updated")
    },
    onError: (err) => toast.error(`Failed to update clip: ${err.message}`),
  })
}

export function usePostClip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ clipId, platforms }: { clipId: string; platforms: string[] }) =>
      api.post(`/api/clips/${clipId}/post`, { platforms }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
      toast.success("Clip posted")
    },
    onError: (err) => toast.error(`Failed to post clip: ${err.message}`),
  })
}

/** Per-aspect caption-style overrides (matches Rust `PerAspectOverride`). */
export interface PerAspectCaptionOverride {
  font_size_pt?: number | null
  outline_px?: number | null
  margin_v_px?: number | null
  overlay_font_size_pt?: number | null
}

/** Caption overrides POSTed alongside a recut. Matches Rust `CaptionOverrides`. */
export interface CaptionOverridesPayload {
  font_name?: string | null
  primary_bgr?: string | null
  highlight_bgr?: string | null
  outline_bgr?: string | null
  disable_karaoke?: boolean | null
  vertical?: PerAspectCaptionOverride | null
  square?: PerAspectCaptionOverride | null
  landscape?: PerAspectCaptionOverride | null
}

/** Trim/recut: applies new time bounds + optional caption restyle to a clip
 *  and re-renders **every** variant (9x16 / 1x1 / 16x9) in parallel so they
 *  stay in sync. Captions are regenerated from the per-clip word
 *  timestamps in `manifest.json` (SCHEMA_VERSION 4); when the manifest
 *  lacks words OR `burnCaptions: false` is passed, the recut renders
 *  without subtitles. */
export function useRecutClip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ clipId, startSecs, endSecs, burnCaptions, captionOverrides }: {
      clipId: string
      startSecs: number
      endSecs: number
      burnCaptions?: boolean
      captionOverrides?: CaptionOverridesPayload
    }) =>
      api.post<Clip>(`/api/clips/${clipId}/recut`, {
        start_secs: startSecs,
        end_secs: endSecs,
        burn_captions: burnCaptions,
        caption_overrides: captionOverrides,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
      toast.success("All variants re-rendered")
    },
    onError: (err) => toast.error(`Recut failed: ${err.message}`),
  })
}

/**
 * Make a clip's video. A job renders its first few clips; the rest are made
 * when someone opens or saves them. Answers once the video exists.
 */
export function useRenderClip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (clipId: string) => api.post<Clip>(`/api/clips/${clipId}/render`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
    },
  })
}

export function useUpdateConfig() {
  return useMutation({
    mutationFn: (config: Record<string, unknown>) =>
      api.put("/api/config", config),
    onSuccess: () => toast.success("Settings saved"),
    onError: (err) => toast.error(`Failed to save settings: ${err.message}`),
  })
}

/**
 * Record that a human posted this clip's copy to one platform by hand.
 *
 * Deliberately not `usePostClip`: that endpoint queues a clip for a posting
 * worker and flips the whole clip to "posted". This is a per-platform
 * checkbox, and the same clip is normally ticked on different days.
 */
export function useMarkPlatform() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ clipId, platform, posted, url }: {
      clipId: string
      platform: string
      posted: boolean
      /** Link to the published post. Optional, and what lets the ranker
       *  eventually learn from how this clip actually performed. */
      url?: string
    }) => api.post(`/api/clips/${clipId}/mark`, { platform, posted, url }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clips"] })
    },
    onError: (err: Error) => toast.error(`Couldn't save that: ${err.message}`),
  })
}

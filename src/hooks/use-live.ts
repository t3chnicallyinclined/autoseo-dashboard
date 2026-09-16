import { useCallback, useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { liveApi, type CampaignResponse, type CampaignSettings } from "@/lib/live"

/** Query keys. The WebSocket provider invalidates these when the server says something changed. */
export const liveKeys = {
  account: ["account"] as const,
  status: ["live", "status"] as const,
  moments: ["live", "moments"] as const,
  claim: (id: string) => ["live", "claim", id] as const,
  myPosts: ["live", "my-posts"] as const,
  handles: ["live", "handles"] as const,
  campaign: ["live", "campaign"] as const,
  clippers: ["live", "clippers"] as const,
  posts: ["live", "posts"] as const,
  invites: ["live", "invites"] as const,
}

export function useAccount() {
  return useQuery({ queryKey: liveKeys.account, queryFn: liveApi.account, staleTime: 60_000, retry: 1 })
}

export function useLiveStatus() {
  return useQuery({ queryKey: liveKeys.status, queryFn: liveApi.status, refetchInterval: 15_000 })
}

/** The feed. Pushed over the WebSocket; the poll only covers a dropped connection. */
export function useMoments() {
  return useQuery({ queryKey: liveKeys.moments, queryFn: liveApi.moments, refetchInterval: 30_000 })
}

/** One claim; `poll` while a render is running in case its event is missed. */
export function useClaim(claimId: string | null, poll = false) {
  return useQuery({
    queryKey: liveKeys.claim(claimId ?? ""),
    queryFn: () => liveApi.getClaim(claimId as string),
    enabled: !!claimId,
    refetchInterval: poll ? 3000 : false,
    retry: false,
  })
}

/** `enabled: false` stops the poll where the only thing reading it is hidden. */
export function useMyPosts(enabled = true) {
  return useQuery({ queryKey: liveKeys.myPosts, queryFn: liveApi.myPosts, refetchInterval: 120_000, enabled })
}

export function useHandles() {
  return useQuery({ queryKey: liveKeys.handles, queryFn: liveApi.handles })
}

export function useCampaign() {
  return useQuery({ queryKey: liveKeys.campaign, queryFn: liveApi.campaign })
}

export function useClippers() {
  return useQuery({ queryKey: liveKeys.clippers, queryFn: liveApi.clippers, refetchInterval: 60_000 })
}

export function useCampaignPosts() {
  return useQuery({ queryKey: liveKeys.posts, queryFn: liveApi.campaignPosts, refetchInterval: 60_000 })
}

export function useInvites() {
  return useQuery({ queryKey: liveKeys.invites, queryFn: liveApi.invites })
}

/**
 * The campaign settings as an editable draft, for the pages that change them.
 * Setup & rules and Live tuning edit different parts of the same document and
 * both save the whole of it.
 */
export function useSettingsDraft() {
  const qc = useQueryClient()
  const campaign = useCampaign()
  const [settings, setSettings] = useState<CampaignSettings | null>(null)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (campaign.data && !dirty) setSettings(campaign.data.settings)
  }, [campaign.data, dirty])

  const update = useCallback((fn: (s: CampaignSettings) => CampaignSettings) => {
    setSettings(s => (s ? fn(s) : s))
    setDirty(true)
  }, [])

  const mutation = useMutation({
    mutationFn: (s: CampaignSettings) => liveApi.saveCampaign(s),
    onSuccess: r => {
      qc.setQueryData<CampaignResponse>(liveKeys.campaign, old => (old ? { ...old, settings: r.settings, minScore: r.minScore } : old))
      setSettings(r.settings)
      setDirty(false)
      // The status endpoint carries the saved source, and Sources reads its
      // on-air panel off that: without this the panel lags a poll behind the
      // channel you just typed in.
      void qc.invalidateQueries({ queryKey: liveKeys.status })
      toast.success("Saved. The agent uses it from the next clip on.")
    },
    onError: e => toast.error(e.message),
  })

  const save = useCallback((override?: CampaignSettings) => {
    const s = override ?? settings
    if (s) mutation.mutate(s)
  }, [settings, mutation])

  return { campaign, settings, update, dirty, save, saving: mutation.isPending }
}

/**
 * One editable copy of the campaign's settings.
 *
 * Passed down rather than taken again, so that a screen showing panels from
 * more than one place edits and saves a single draft. Two hooks would each
 * hold their own copy and the second save would undo the first.
 */
export type SettingsDraft = ReturnType<typeof useSettingsDraft>

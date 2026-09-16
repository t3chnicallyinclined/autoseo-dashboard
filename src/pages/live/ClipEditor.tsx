import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ArrowLeft, Check, Clock, Copy, Download, Loader2, Lock, RefreshCw, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Chip, Hint, Kbd, Panel } from "@/components/live/controls"
import { liveKeys, useClaim, useMyPosts } from "@/hooks/use-live"
import { useHotkey, useNow } from "@/hooks/use-hotkey"
import { draftUrl, liveApi, versionUrl, type ClaimDetail, type PlatformCopy, type VersionEdit } from "@/lib/live"
import { countdown, lengthCheck, platformLabel, platformLimit, streamClock } from "@/lib/live-format"
import { cn } from "@/lib/utils"
import { CREW_ENABLED } from "@/lib/beta"

/**
 * Two steps for one claim: make your version (trim, hook, captions, layout),
 * then copy & post (download the render, copy each platform's caption, paste
 * the links back).
 */

const STYLE_KEY = "autoseo.captionStyle"
const HOOK_MAX = 60
const MARGIN_MS = 30_000
const LAYOUTS = [
  { value: "follow", label: "Follow speaker" },
  { value: "center", label: "Center crop" },
]

function readStyle(): string | null {
  try { return localStorage.getItem(STYLE_KEY) } catch { return null }
}
function writeStyle(style: string) {
  try { localStorage.setItem(STYLE_KEY, style) } catch { /* private mode */ }
}
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const isRendering = (s: string | undefined) => s === "queued" || s === "rendering"

export function ClipEditor({ claimId, instant, onClose }: { claimId: string; instant: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const now = useNow(1000)
  const [poll, setPoll] = useState(false)
  const claim = useClaim(claimId, poll)
  const detail = claim.data
  const renderStatus = detail?.version.renderStatus
  useEffect(() => { setPoll(isRendering(renderStatus)) }, [renderStatus])

  const [step, setStep] = useState<"edit" | "post">("edit")
  const [draft, setDraft] = useState<VersionEdit | null>(null)
  useEffect(() => {
    if (!detail || draft) return
    const v = detail.version
    let captionStyle = v.captionStyle
    const saved = readStyle()
    if (v.renderStatus === "none" && saved && detail.captionStyles.includes(saved)) captionStyle = saved
    setDraft({ startMs: v.startMs, endMs: v.endMs, hook: v.hook, captionsOn: v.captionsOn, captionStyle, layout: v.layout })
    // Coming back to a clip that is already rendered goes straight to posting.
    if (v.videoReady || isRendering(v.renderStatus)) setStep("post")
  }, [detail, draft])

  const refreshClaim = () => void qc.invalidateQueries({ queryKey: liveKeys.claim(claimId) })
  const render = useMutation({
    mutationFn: async (d: VersionEdit) => {
      await liveApi.saveVersion(claimId, d)
      return liveApi.render(claimId)
    },
    onSuccess: () => {
      setPoll(true)
      refreshClaim()
      setStep("post")
    },
    onError: e => toast.error(e.message),
  })
  const rerender = useMutation({
    mutationFn: () => liveApi.render(claimId),
    onSuccess: () => {
      setPoll(true)
      refreshClaim()
    },
    onError: e => toast.error(e.message),
  })
  const release = useMutation({
    mutationFn: () => liveApi.release(claimId),
    onSuccess: () => {
      toast(instant ? "Clip discarded." : "Moment put back in the list.")
      onClose()
    },
    onError: e => toast.error(e.message),
  })

  useHotkey("escape", onClose)
  useHotkey("ctrl+enter", () => { if (draft && !render.isPending) render.mutate(draft) }, step === "edit" && !!draft)

  if (claim.isError) {
    return (
      <div className="grid min-h-[60svh] place-items-center p-6">
        <div className="max-w-sm space-y-3 text-center">
          <TriangleAlert className="mx-auto size-6 text-amber-400" />
          <p className="text-sm">
            {claim.error.message === "Not found."
              ? CREW_ENABLED
                ? "This clip isn't yours any more. The time to post ran out, or it was given back."
                : "This clip isn't available any more. It may have been removed."
              : claim.error.message}
          </p>
          <Button variant="outline" onClick={onClose}>Back to your clips</Button>
        </div>
      </div>
    )
  }
  if (!detail || !draft) {
    return <div className="grid min-h-64 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
  }

  const left = detail.claim.expiresAt - Math.floor(now / 1000)
  // A countdown only means something when someone else is waiting for the
  // moment. Working alone the server gives the claim no deadline at all, so a
  // timer here would be a threat with nothing behind it.
  const ownership = detail.claim.posted
    ? "Posted · this clip stays yours"
    : !CREW_ENABLED
      ? "Your clip · take as long as you need"
      : left > 0
        ? `Yours for ${countdown(left)} · paste a link to keep it`
        : "Your time to post ran out"

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        {step === "edit" ? (
          <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={onClose}>
            <ArrowLeft className="size-3.5" /> Back <Kbd>Esc</Kbd>
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => setStep("edit")}>
            <ArrowLeft className="size-3.5" /> Edit
          </Button>
        )}
        <nav className="flex items-center gap-2 text-[13px]" aria-label="Steps">
          <span className={step === "edit" ? "font-semibold" : "text-text-3"}>1 Make your version</span>
          <span className="text-line-strong">—</span>
          <span className={step === "post" ? "font-semibold" : "text-text-3"}>2 Copy &amp; post</span>
        </nav>
        <div className={cn("ml-auto flex items-center gap-1.5 text-xs", !detail.claim.posted && left < 300 ? "text-amber-300" : "text-muted-foreground")}>
          <Clock className="size-3.5" /> {ownership}
        </div>
        {step === "post" && (
          <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={onClose}>Back to your clips <Kbd>Esc</Kbd></Button>
        )}
      </header>

      {step === "edit" ? (
        <EditStep
          detail={detail}
          draft={draft}
          onChange={setDraft}
          instant={instant}
          rendering={render.isPending}
          onRender={() => render.mutate(draft)}
          onRelease={() => release.mutate()}
          releasing={release.isPending}
        />
      ) : (
        <PostStep claimId={claimId} detail={detail} rerendering={rerender.isPending} onRerender={() => rerender.mutate()} />
      )}
    </div>
  )
}

function EditStep({ detail, draft, onChange, instant, rendering, onRender, onRelease, releasing }: {
  detail: ClaimDetail
  draft: VersionEdit
  onChange: (d: VersionEdit) => void
  instant: boolean
  rendering: boolean
  onRender: () => void
  onRelease: () => void
  releasing: boolean
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const { moment, version, rules } = detail
  // Stable bounds: the moment with room either side, never past what is recorded.
  const lo = Math.max(0, Math.min(moment.startMs, version.startMs) - MARGIN_MS)
  const hi = Math.max(version.endMs, Math.min(moment.endMs + MARGIN_MS, detail.recordedUntilMs ?? Number.POSITIVE_INFINITY))
  const len = lengthCheck(draft.endMs - draft.startMs, rules.minSecs, rules.maxSecs)
  const patch = (p: Partial<VersionEdit>) => onChange({ ...draft, ...p })
  // The draft video starts at the moment's start.
  const videoAt = () => Math.round(moment.startMs + (videoRef.current?.currentTime ?? 0) * 1000)

  useHotkey(" ", () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) void v.play().catch(() => undefined)
    else v.pause()
  })
  useHotkey("i", () => {
    const t = Math.max(lo, videoAt())
    if (t < draft.endMs - 5000) patch({ startMs: t })
  })
  useHotkey("o", () => {
    const t = Math.min(hi, videoAt())
    if (t > draft.startMs + 5000) patch({ endMs: t })
  })

  const checks = [
    {
      ok: len.ok,
      text: len.ok
        ? `Length ${len.secs}s fits your rules (${rules.minSecs}–${rules.maxSecs}s)`
        : `Length ${len.secs}s is outside your ${rules.minSecs}–${rules.maxSecs}s rule`,
    },
    ...(rules.requiredMentions.length > 0
      ? [{ ok: true, text: `${rules.requiredMentions.join(", ")} will be in every caption` }]
      : []),
    {
      ok: draft.hook.trim().length > 0,
      text: draft.hook.trim() ? "Your hook is set" : "Add a hook so your post doesn't match someone else's",
    },
  ]

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:flex-row md:p-6">
      <div className="flex w-full shrink-0 flex-col gap-2.5 md:w-[300px]">
        <div className="relative aspect-[9/16] w-full overflow-hidden rounded-2xl border border-border bg-raised">
          {moment.draftReady ? (
            <video ref={videoRef} src={draftUrl(detail.claim.momentId)} controls playsInline className="size-full object-cover" />
          ) : (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-xs leading-relaxed text-muted-foreground">
              <div>
                <Loader2 className="mx-auto mb-2 size-4 animate-spin" />
                The draft is still being made. Set up your version meanwhile.
              </div>
            </div>
          )}
        </div>
        <Hint className="mt-0">This is the agent's draft. Your trim, hook and captions are applied when you render.</Hint>
        {moment.draftReady && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <Kbd>Space</Kbd> play <Kbd>I</Kbd><Kbd>O</Kbd> set start / end at the video
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3.5">
        <Panel title="Trim" note={<span className={len.ok ? "text-emerald-400" : "text-amber-300"}>{len.secs}s · {len.note}</span>}>
          <Slider
            min={lo}
            max={hi}
            step={100}
            minStepsBetweenThumbs={50}
            value={[draft.startMs, draft.endMs]}
            onValueChange={v => patch({ startMs: v[0], endMs: v[1] })}
            className="my-3"
            aria-label="Clip start and end"
          />
          <div className="flex justify-between text-[11px] tabular-nums text-text-3">
            <span>{streamClock(lo)}</span>
            <span className="text-foreground">{streamClock(draft.startMs)} → {streamClock(draft.endMs)}</span>
            <span>{streamClock(hi)}</span>
          </div>
          <Hint>
            {instant
              ? "Your clip, with 30 seconds either side to work with."
              : "The agent's cut is a starting point. You have 30 seconds either side of the moment."}
          </Hint>
        </Panel>

        <div className="grid gap-3.5 lg:grid-cols-2">
          <Panel title="Hook headline" note="first seconds on screen">
            <Input value={draft.hook} maxLength={HOOK_MAX} onChange={e => patch({ hook: e.target.value })} placeholder="What makes someone stop scrolling" />
            <Hint>{draft.hook.length} / {HOOK_MAX} · change the agent's draft so your post doesn't match someone else's</Hint>
          </Panel>
          <Panel title="Captions" action={<Switch checked={draft.captionsOn} onCheckedChange={on => patch({ captionsOn: on })} aria-label="Captions" />}>
            <div className="flex flex-wrap gap-1.5">
              {detail.captionStyles.map(s => (
                <Chip key={s} on={draft.captionStyle === s} disabled={!draft.captionsOn} onClick={() => { writeStyle(s); patch({ captionStyle: s }) }}>
                  {titleCase(s)}
                </Chip>
              ))}
            </div>
            <Hint>{draft.captionsOn ? "Words come from the live transcript. Your last style is remembered." : "Turn captions on to pick a style."}</Hint>
          </Panel>
          <Panel title="Layout">
            <div className="flex flex-wrap gap-1.5">
              {LAYOUTS.map(l => (
                <Chip key={l.value} on={draft.layout === l.value} onClick={() => patch({ layout: l.value })}>{l.label}</Chip>
              ))}
            </div>
            <Hint>{draft.layout === "follow" ? "Keeps whoever is talking in frame." : "A fixed crop from the middle of the stream."}</Hint>
          </Panel>
          <Panel title="Before you post">
            <ul className="flex flex-col gap-1.5">
              {checks.map(c => (
                <li key={c.text} className="flex items-center gap-2 text-[12.5px] text-foreground">
                  <span className={cn("grid size-4 shrink-0 place-items-center rounded-full", c.ok ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-300")}>
                    {c.ok ? <Check className="size-2.5" /> : <span className="text-[10px] font-bold">!</span>}
                  </span>
                  {c.text}
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-1">
          {!detail.claim.posted && (
            <>
              <Button variant="outline" onClick={onRelease} disabled={releasing}>{instant ? "Discard clip" : "Release claim"}</Button>
              <span className="text-xs text-text-3">{instant ? "Removes this clip" : "Puts the moment back in the list"}</span>
            </>
          )}
          <div className="ml-auto flex items-center gap-2.5">
            {!len.ok && <span className="text-[11px] text-amber-300">Trim it to {rules.minSecs}–{rules.maxSecs}s</span>}
            <Button onClick={onRender} disabled={rendering || !len.ok} className="h-10 gap-2 px-5 text-[13.5px] disabled:opacity-45">
              {rendering && <Loader2 className="size-4 animate-spin" />}
              {rendering ? "Rendering…" : "Render my version"} <Kbd on>Ctrl Enter</Kbd>
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function PostStep({ claimId, detail, rerendering, onRerender }: {
  claimId: string
  detail: ClaimDetail
  rerendering: boolean
  onRerender: () => void
}) {
  const qc = useQueryClient()
  const v = detail.version
  const busy = isRendering(v.renderStatus)
  const ready = v.videoReady && !busy
  // A new render reuses the file name; a fresh query string makes the player load it.
  const bust = useMemo(() => Date.now(), [v.renderStatus, v.videoReady])
  const myPosts = useMyPosts()
  const posted = new Map((myPosts.data?.posts ?? []).filter(p => p.claimId === claimId).map(p => [p.platform, p] as const))

  const [copy, setCopy] = useState<PlatformCopy[] | null>(null)
  const write = useMutation({
    mutationFn: () => liveApi.copy(claimId),
    onSuccess: r => setCopy(r.posts),
    onError: e => toast.error(e.message),
  })
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    write.mutate()
  }, [write])

  const [links, setLinks] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState<string | null>(null)
  const addPost = useMutation({
    mutationFn: (p: { platform: string; url: string }) => liveApi.addPost(claimId, p.platform, p.url),
    onSuccess: (_r, p) => {
      setErrors(e => ({ ...e, [p.platform]: "" }))
      toast.success(`${platformLabel(p.platform)} link saved. Views count from now.`)
      for (const key of [liveKeys.myPosts, liveKeys.claim(claimId), liveKeys.moments]) void qc.invalidateQueries({ queryKey: key })
    },
    onError: (e, p) => setErrors(s => ({ ...s, [p.platform]: e.message })),
  })

  const copyText = async (platform: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(platform)
      window.setTimeout(() => setCopied(c => (c === platform ? null : c)), 2000)
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.")
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:flex-row md:p-6">
      <div className="flex w-full shrink-0 flex-col gap-2.5 md:w-[300px]">
        <div className="relative aspect-[9/16] w-full overflow-hidden rounded-2xl border border-border bg-raised">
          {ready && <video key={bust} src={versionUrl(claimId, { bust })} controls playsInline className="size-full object-cover" />}
          {busy && (
            <div className="absolute inset-0 grid place-items-center bg-background/70 p-6 text-center">
              <div className="space-y-2">
                <Loader2 className="mx-auto size-5 animate-spin text-primary" />
                <p className="text-[13px] text-foreground">Rendering your version</p>
                <p className="text-[11.5px] text-text-3">Copy your captions meanwhile.</p>
              </div>
            </div>
          )}
          {v.renderStatus === "failed" && !busy && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <div className="space-y-2.5">
                <TriangleAlert className="mx-auto size-5 text-amber-400" />
                <p className="text-[13px]">Your version didn't render.</p>
                <Button size="sm" variant="outline" className="gap-1.5" disabled={rerendering} onClick={onRerender}>
                  <RefreshCw className="size-3.5" /> Try again
                </Button>
              </div>
            </div>
          )}
          {v.renderStatus === "none" && !busy && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-xs text-muted-foreground">
              Go back to Edit and render your version.
            </div>
          )}
        </div>
        {ready ? (
          <Button asChild className="h-10 gap-2">
            <a href={versionUrl(claimId, { download: true, bust })} download>
              <Download className="size-4" /> Download 9:16 MP4
            </a>
          </Button>
        ) : (
          <Button disabled className="h-10 gap-2">
            <Download className="size-4" /> {busy ? "Rendering…" : "Download 9:16 MP4"}
          </Button>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[12.5px] text-muted-foreground">
            Post from your own accounts, then paste the link. Pasting it is what counts the post and starts tracking views.
          </p>
          <Button variant="outline" size="sm" className="ml-auto h-7 gap-1.5 text-xs" disabled={write.isPending} onClick={() => write.mutate()}>
            <RefreshCw className={cn("size-3.5", write.isPending && "animate-spin")} /> New captions
          </Button>
        </div>

        {detail.rules.platforms.map(p => {
          const c = copy?.find(x => x.platform === p)
          const existing = posted.get(p)
          const text = c?.text ?? ""
          const limit = platformLimit(p)
          const link = links[p] ?? ""
          return (
            <section key={p} className="rounded-lg border border-border bg-card p-3.5">
              <div className="mb-2 flex items-center gap-2.5">
                <h3 className="text-[13.5px] font-semibold">{platformLabel(p)}</h3>
                {text && (
                  <span className={cn("text-[11px] tabular-nums", text.length > limit ? "text-red-400" : "text-text-3")}>{text.length} / {limit}</span>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className={cn("ml-auto h-7 gap-1.5 text-xs", copied === p && "border-emerald-500/40 text-emerald-400")}
                  disabled={!text}
                  onClick={() => void copyText(p, text)}
                >
                  {copied === p ? <><Check className="size-3.5" /> Copied</> : <><Copy className="size-3.5" /> Copy</>}
                </Button>
              </div>
              {write.isPending && !c ? (
                <p className="text-[12.5px] text-text-3">Writing captions…</p>
              ) : text ? (
                <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-foreground">{text}</p>
              ) : (
                <p className="text-[12.5px] text-text-3">No caption yet. Press New captions.</p>
              )}
              {c && c.required.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.required.map(r => (
                    <span key={r} className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] text-violet-300">
                      <Lock className="size-2.5" /> {r} required
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2.5">
                {existing ? (
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <a href={existing.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-foreground underline underline-offset-2 hover:text-white">{existing.url}</a>
                    <span className="whitespace-nowrap text-emerald-400">Tracking views</span>
                  </div>
                ) : (
                  <form
                    className="flex items-center gap-2"
                    onSubmit={e => {
                      e.preventDefault()
                      if (link.trim()) addPost.mutate({ platform: p, url: link.trim() })
                    }}
                  >
                    <Input
                      value={link}
                      onChange={e => setLinks(s => ({ ...s, [p]: e.target.value }))}
                      placeholder={`Paste your ${platformLabel(p)} link`}
                      className="h-8 text-[12.5px]"
                    />
                    <Button type="submit" size="sm" className="h-8" disabled={!link.trim() || (addPost.isPending && addPost.variables?.platform === p)}>
                      Add link
                    </Button>
                  </form>
                )}
                {errors[p] && <p className="mt-1.5 text-xs text-red-400">{errors[p]}</p>}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

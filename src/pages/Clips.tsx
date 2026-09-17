import { useState, useMemo, useRef, useEffect, forwardRef, useImperativeHandle } from "react"
import { Search, Copy, Check, Star, ThumbsUp, ThumbsDown, Send, ChevronDown, Download, Image as ImageIcon, Scissors, Loader as Loader2, X, Type as TypeIcon } from "lucide-react"
import { CaptionStudio } from "@/components/CaptionStudio"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Switch } from "@/components/ui/switch"
import { useWS } from "@/contexts/WebSocketContext"
import LiveRoom from "@/pages/live/LiveRoom"
import { PageIntro } from "@/components/live/page-intro"
import { Eyebrow } from "@/components/live/controls"
import { useLiveStatus, useMoments } from "@/hooks/use-live"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"
import { useClips, useEpisodes } from "@/api/hooks"
import { useApproveClip, useVetoClip, usePostClip, useRecutClip, useRenderClip, useSendToClippers, type CaptionOverridesPayload } from "@/api/mutations"
import { MultiQueryBoundary } from "@/components/QueryBoundary"
import type { Clip, ClipSocial, ClipSocialEntry, ClipVariant } from "@/api/types"
import { EpisodeTabs, episodeTabs, resolveActiveEpisode } from "@/components/EpisodeTabs"
import { BETA_POSTING_ENABLED, CREW_ENABLED } from "@/lib/beta"
import { SaveVideoButton } from "@/components/SaveVideoButton"

/** Platforms the operator can target from the Post button. Order = display order
 *  in the dropdown. Must match the platform IDs the Rust posting layer accepts. */
const POSTABLE_PLATFORMS: { id: string; label: string }[] = [
  { id: "youtube", label: "YouTube Shorts" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram Reels" },
  { id: "threads", label: "Threads" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "x", label: "X / Twitter" },
  { id: "bluesky", label: "Bluesky" },
]

/** Format an episode-time millisecond pair as `M:SS → M:SS` (or `H:MM:SS`
 *  when the clip is past the 1-hour mark of the source). Used by the source
 *  -range badge on each clip card so producers can see *where* in the full
 *  episode each clip came from. */
function formatSourceRange(startMs: number, endMs: number): string {
  return `${mmss(startMs)} → ${mmss(endMs)}`
}
function mmss(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const ss = String(sec).padStart(2, "0")
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${ss}`
  return `${m}:${ss}`
}

/** Format-tab order, matches tools/serve_clips.py. */
const FORMAT_ORDER = ["9x16", "1x1", "16x9"]
function formatLabel(v: string): string {
  if (v === "9x16") return "9:16"
  if (v === "1x1") return "1:1"
  if (v === "16x9") return "16:9"
  return v
}

/** Per-platform field definitions — mirrors PLATFORM_DEFS in serve_clips.py.
 *  Each entry: which keyof ClipSocial, display label, and the list of fields
 *  to render with copy buttons. */
interface PlatformField {
  fid: string
  label: string
  fkey: keyof ClipSocialEntry
}
const PLATFORM_DEFS: { key: keyof ClipSocial; label: string; fields: PlatformField[] }[] = [
  { key: "youtube_shorts", label: "YouTube Shorts", fields: [
    { fid: "title", label: "Title", fkey: "title" },
    { fid: "description", label: "Description", fkey: "description" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
    { fid: "pinned_comment", label: "Pinned Comment", fkey: "pinned_comment" },
  ]},
  { key: "tiktok", label: "TikTok", fields: [
    { fid: "caption", label: "Caption", fkey: "caption" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
  ]},
  { key: "instagram_reels", label: "Instagram Reels", fields: [
    { fid: "caption", label: "Caption", fkey: "caption" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
  ]},
  { key: "threads", label: "Threads", fields: [
    { fid: "text", label: "Text", fkey: "text" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
  ]},
  { key: "linkedin", label: "LinkedIn", fields: [
    { fid: "post_text", label: "Post", fkey: "post_text" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
  ]},
  { key: "x", label: "X / Twitter", fields: [
    { fid: "text", label: "Text", fkey: "text" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
  ]},
  { key: "bluesky", label: "Bluesky", fields: [
    { fid: "text", label: "Text", fkey: "text" },
    { fid: "hashtags", label: "Hashtags", fkey: "hashtags" },
  ]},
]

/** Render one labeled field with a copy button. */
function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  const onCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }).catch(() => { /* swallow */ })
    }
  }
  return (
    <div className="mb-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
      <div className="flex items-start gap-2">
        <pre className="flex-1 px-3 py-2 bg-accent/50 rounded text-[13px] whitespace-pre-wrap break-words text-foreground/90 font-sans">
          {value}
        </pre>
        <button
          onClick={onCopy}
          className={`px-3 py-2 min-h-11 md:min-h-0 text-xs rounded transition-colors h-fit whitespace-nowrap ${
            copied ? "bg-emerald-600 text-white" : "bg-accent hover:bg-accent/70 text-foreground"
          }`}
        >
          {copied ? <span className="inline-flex items-center gap-1"><Check className="size-3" /> Copied</span> : <span className="inline-flex items-center gap-1"><Copy className="size-3" /> Copy</span>}
        </button>
      </div>
    </div>
  )
}

function PlatformPanel({ entry, fields }: { entry: ClipSocialEntry | undefined; fields: PlatformField[] }) {
  if (!entry) {
    return <p className="text-sm text-muted-foreground italic px-4 py-3">No copy generated for this platform.</p>
  }
  const filled = fields
    .map(f => {
      const raw = entry[f.fkey]
      const value = Array.isArray(raw) ? raw.join(" ") : (raw ?? "")
      return { label: f.label, value: String(value) }
    })
    .filter(f => f.value !== "")
  if (filled.length === 0) {
    return <p className="text-sm text-muted-foreground italic px-4 py-3">No copy generated for this platform.</p>
  }
  return (
    <div className="px-3 py-3 md:px-4">
      {filled.map(f => <CopyField key={f.label} label={f.label} value={f.value} />)}
    </div>
  )
}

/** One score-lane pill. `null` means the lane was skipped — show a dimmed
 *  placeholder so the producer can distinguish "scored 0" from "didn't run". */
function ScorePill({
  label,
  value,
  tone,
}: { label: string; value: number | null | undefined; tone: "indigo" | "purple" | "amber" }) {
  const skipped = value == null
  const toneClass = skipped
    ? "bg-muted/30 text-muted-foreground/50 border-border"
    : tone === "indigo"
      ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/30"
      : tone === "purple"
        ? "bg-purple-500/20 text-purple-300 border-purple-500/30"
        : "bg-amber-500/20 text-amber-300 border-amber-500/30"
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border ${toneClass}`}
      title={skipped ? `${label} lane skipped for this clip` : `${label} score`}
    >
      <span className="opacity-70">{label}</span>
      <span className="font-semibold">{skipped ? "—" : Math.round(value as number)}</span>
    </span>
  )
}

/** Build a stable filename stem for download anchors. Uses the clip's
 *  rank + first words of the hook so a producer saving multiple variants
 *  of the same clip gets matching prefixes ("ep_clip_01_wait-for-it"). */
function clipFileStem(clip: Clip): string {
  const rank = String(clip.rank ?? 0).padStart(2, "0")
  const slug = (clip.hook || "clip")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "clip"
  return `clip_${rank}_${slug}`
}

/** `download=` attribute value for a variant. Browser uses this to name
 *  the saved file (some browsers ignore it for cross-origin URLs but
 *  most won't here since `/media/clipper` is same-origin). */
function downloadFilename(clip: Clip, variant: ClipVariant): string {
  return `${clipFileStem(clip)}_${variant.variant}.mp4`
}

/** Map from ranker hook_type tag to a short display label + tooltip
 *  description. Kept in sync with `ranker_system.txt`'s vocabulary. */
const HOOK_TYPE_META: Record<string, { label: string; description: string; tone: string }> = {
  contrarian:       { label: "Contrarian",      description: "Everyone's wrong about X — challenges consensus.", tone: "bg-rose-500/20 text-rose-300 border-rose-500/30" },
  open_loop:        { label: "Open loop",       description: "Wait until you hear what happens — defers payoff.", tone: "bg-sky-500/20 text-sky-300 border-sky-500/30" },
  specific_number:  { label: "Specific #",      description: "Concrete metric in the hook (e.g. \"I made $40k\").", tone: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" },
  pov:              { label: "POV",             description: "POV: [setup] — second-person framing.", tone: "bg-pink-500/20 text-pink-300 border-pink-500/30" },
  confession:       { label: "Confession",      description: "I'll admit / I used to think — first-person reveal.", tone: "bg-violet-500/20 text-violet-300 border-violet-500/30" },
  pattern_interrupt:{ label: "Pattern break",   description: "Pattern interrupt — \"don't tell my [person] but…\".", tone: "bg-orange-500/20 text-orange-300 border-orange-500/30" },
  list_teaser:      { label: "List",            description: "[Number] reasons / things / ways… teaser.", tone: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30" },
  question:         { label: "Question",        description: "Opens with a question that demands an answer.", tone: "bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30" },
  literal_reaction: { label: "Reaction",        description: "Visual reaction face / laughter / surprise carries the hook.", tone: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30" },
  story:            { label: "Story",           description: "Narrative arc with a setup and payoff inside the window.", tone: "bg-teal-500/20 text-teal-300 border-teal-500/30" },
  other:            { label: "Other",           description: "Doesn't fit the canonical hook formulas.", tone: "bg-muted/40 text-muted-foreground border-border" },
}

function HookTypeChip({ hookType }: { hookType?: string | null }) {
  if (!hookType) return null
  const meta = HOOK_TYPE_META[hookType] ?? {
    label: hookType,
    description: "Unrecognized hook_type from the ranker LLM.",
    tone: "bg-muted/40 text-muted-foreground border-border",
  }
  return (
    <span
      className={`px-2 py-0.5 rounded text-[11px] border ${meta.tone}`}
      title={`Hook formula: ${meta.label}\n${meta.description}`}
    >
      {meta.label}
    </span>
  )
}

/** Imperative API the Clips-page keyboard handler drives. */
interface ClipPanelHandle {
  togglePlay: () => void
  setVariant: (variant: string) => void
  scrollIntoView: () => void
}

interface ClipPanelProps {
  clip: Clip
  isFocused: boolean
  onFocus: () => void
}

/** Full-width clip card matching the layout of tools/serve_clips.py. */
const ClipPanel = forwardRef<ClipPanelHandle, ClipPanelProps>(({ clip, isFocused, onFocus }, fwdRef) => {
  // Ordered variants for the format-tab strip
  const variants: ClipVariant[] = useMemo(() => {
    const v = clip.variants ?? []
    return [...v].sort(
      (a, b) => FORMAT_ORDER.indexOf(a.variant) - FORMAT_ORDER.indexOf(b.variant),
    )
  }, [clip])

  const [variantKey, setVariantKey] = useState<string | null>(null)
  const active = variants.find(v => v.variant === variantKey) ?? variants[0]
  const containerRef = useRef<HTMLDivElement>(null)

  // A clip without a video is either still coming from its job, or waiting to
  // be made because nobody has looked at it yet. The second is made the first
  // time the card comes on screen, so scrolling is all it takes.
  // Rendered at all (a video on disk), not merely playable from here.
  const hasVideo = variants.length > 0
  const jobStatus = (clip.sourceStatus ?? "").toLowerCase()
  const jobStillRunning = jobStatus !== "" && !["done", "failed", "cancelled", "complete", "completed"].includes(jobStatus)
  const renderMutation = useRenderClip()
  const renderAsked = useRef(false)
  useEffect(() => {
    if (hasVideo || jobStillRunning || renderAsked.current) return
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting) && !renderAsked.current) {
        renderAsked.current = true
        renderMutation.mutate(clip.id)
        io.disconnect()
      }
    }, { rootMargin: "200px" })
    io.observe(el)
    return () => io.disconnect()
  }, [hasVideo, jobStillRunning, clip.id, renderMutation])

  // Platform copy is long; on a phone it waits behind one tap so a list of
  // clips is a list of clips.
  const [copyOpen, setCopyOpen] = useState(false)

  useImperativeHandle(fwdRef, () => ({
    togglePlay: () => {
      const v = videoRef.current
      if (!v) return
      if (v.paused || v.ended) v.play().catch(() => { /* user-gesture required */ })
      else v.pause()
    },
    setVariant: (variant: string) => {
      if (variants.some(v => v.variant === variant)) setVariantKey(variant)
    },
    scrollIntoView: () => {
      containerRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })
    },
  }), [variants])

  // Scroll the focused card into view when focus lands on it. `behavior: auto`
  // for the initial pass so J/K stepping doesn't queue smooth scrolls.
  useEffect(() => {
    if (!isFocused) return
    containerRef.current?.scrollIntoView({ block: "nearest", behavior: "auto" })
  }, [isFocused])

  // Imperatively swap <video> src on variant change so we preserve playhead
  // position and play state (same trick serve_clips.py's setFormat() does).
  // Using React's `key=` would force a full remount and reset to the poster.
  const videoRef = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = videoRef.current
    if (!v || !active?.url) return
    if (v.src === active.url || v.currentSrc === active.url) return

    const wasPlaying = !v.paused && !v.ended
    const t = v.currentTime
    v.src = active.url
    v.load()

    // Seek as soon as metadata is known, then wait for the first frame to
    // actually decode (`loadeddata`) before the browser paints it. Without
    // this two-step, a paused swap leaves the OLD decoded frame on screen
    // until the user presses play.
    const onMeta = () => {
      try {
        if (t > 0) v.currentTime = Math.min(t, v.duration || t)
      } catch { /* seek-before-load can throw */ }
    }
    const onData = () => {
      if (wasPlaying) {
        v.play().catch(() => { /* needs user gesture */ })
      } else {
        // Force a single-frame decode-and-paint so the new variant becomes
        // visible immediately while paused. play().pause() is the cheapest
        // cross-browser way to nudge the renderer.
        v.play()
          .then(() => v.pause())
          .catch(() => { /* browsers that block this leave the new src ready
                            to display on first interaction */ })
      }
    }
    v.addEventListener("loadedmetadata", onMeta, { once: true })
    v.addEventListener("loadeddata", onData, { once: true })
    return () => {
      v.removeEventListener("loadedmetadata", onMeta)
      v.removeEventListener("loadeddata", onData)
    }
  }, [active?.url])

  const [platformKey, setPlatformKey] = useState<string>(PLATFORM_DEFS[0].key)
  const activePlatform = PLATFORM_DEFS.find(p => p.key === platformKey) ?? PLATFORM_DEFS[0]
  const social = clip.social ?? undefined
  const activeEntry = social
    ? (social[activePlatform.key as keyof ClipSocial] as ClipSocialEntry | undefined)
    : undefined

  // Reasoning may be "<llm reasoning> | vlm: <vlm reasoning>" per the clipper.
  const reasoningRaw = clip.reasoning ?? ""
  let llmWhy = reasoningRaw
  let vlmWhy = ""
  if (reasoningRaw.includes(" | vlm: ")) {
    const idx = reasoningRaw.indexOf(" | vlm: ")
    llmWhy = reasoningRaw.slice(0, idx)
    vlmWhy = reasoningRaw.slice(idx + " | vlm: ".length)
  }

  const rankStr = String(clip.rank ?? 0).padStart(2, "0")

  const approveMutation = useApproveClip()
  const vetoMutation = useVetoClip()
  const postMutation = usePostClip()
  const recutMutation = useRecutClip()
  const sendMutation = useSendToClippers()

  // Trim editor state. `null` = panel collapsed; expanded fields are
  // initialized from the clip's current source bounds in seconds.
  const [trimOpen, setTrimOpen] = useState(false)
  const [trimStart, setTrimStart] = useState<string>("")
  const [trimEnd, setTrimEnd] = useState<string>("")

  // Caption restyle state. Reset whenever the trim panel opens so the
  // producer always sees the global defaults as the baseline.
  const [captionsExpanded, setCaptionsExpanded] = useState(false)
  const [burnCaptions, setBurnCaptions] = useState(true)
  const [fontName, setFontName] = useState<string>("")
  const [primaryBgr, setPrimaryBgr] = useState<string>("")
  const [highlightBgr, setHighlightBgr] = useState<string>("")
  const [outlineBgr, setOutlineBgr] = useState<string>("")

  const openTrimEditor = () => {
    const startSecs = (clip.sourceStartMs ?? 0) / 1000
    const endSecs = (clip.sourceEndMs ?? startSecs + 20) / 1000
    setTrimStart(startSecs.toFixed(2))
    setTrimEnd(endSecs.toFixed(2))
    setTrimOpen(true)
  }
  const nudge = (which: "start" | "end", delta: number) => {
    if (which === "start") {
      const next = (parseFloat(trimStart) || 0) + delta
      setTrimStart(Math.max(0, next).toFixed(2))
    } else {
      const next = (parseFloat(trimEnd) || 0) + delta
      setTrimEnd(Math.max(0, next).toFixed(2))
    }
  }
  const trimDuration = (() => {
    const s = parseFloat(trimStart)
    const e = parseFloat(trimEnd)
    if (!Number.isFinite(s) || !Number.isFinite(e)) return 0
    return Math.max(0, e - s)
  })()
  const trimValid = trimDuration >= 3 && trimDuration <= 300
  // Subscribe to WS activity for THIS clip's job so we can show recut
  // progress inline. Pulled fresh on every render; the reducer keeps the
  // events ordered by arrival.
  const ws = useWS()
  const recutEvents = useMemo(() => {
    // Only show progress while a recut is in-flight OR has just finished.
    // Without these gates, opening any clip would replay every recut
    // event from this session.
    if (!recutMutation.isPending && !recutMutation.isSuccess && !recutMutation.isError) {
      return []
    }
    return ws.live.activityLog
      .filter(e => e.stageId === "recut")
      .slice(-6)
      .reverse()
  }, [ws.live.activityLog, recutMutation.isPending, recutMutation.isSuccess, recutMutation.isError])

  const canBurnCaptions = clip.hasCaptionableWords ?? false

  const submitTrim = () => {
    // Build caption overrides payload only when the producer actually
    // changed something. Empty fields → send no override key for that
    // dimension so the env-default wins, matching the global Settings
    // experience.
    let captionOverrides: CaptionOverridesPayload | undefined
    if (captionsExpanded && burnCaptions && canBurnCaptions) {
      const o: CaptionOverridesPayload = {}
      if (fontName.trim()) o.font_name = fontName.trim()
      if (primaryBgr.trim()) o.primary_bgr = primaryBgr.trim()
      if (highlightBgr.trim()) o.highlight_bgr = highlightBgr.trim()
      if (outlineBgr.trim()) o.outline_bgr = outlineBgr.trim()
      if (Object.keys(o).length > 0) captionOverrides = o
    }
    recutMutation.mutate({
      clipId: clip.id,
      startSecs: parseFloat(trimStart),
      endSecs: parseFloat(trimEnd),
      burnCaptions: captionsExpanded ? (burnCaptions && canBurnCaptions) : undefined,
      captionOverrides,
    }, {
      // Use response payload from the backend to give honest feedback —
      // distinguishing "captions actually applied" from "skipped because
      // no words in manifest". The default mutation toast fires too
      // generically.
      onSuccess: (resp) => {
        const r = resp as Clip & {
          captions_applied?: boolean
          captions_requested?: boolean
          variants_failed?: number
        }
        if (r.variants_failed && r.variants_failed > 0) {
          toast.warning(`Recut: ${r.variants_failed} variant(s) failed; see Activity Log`)
        } else if (r.captions_requested && !r.captions_applied) {
          toast.warning(
            "Recut succeeded but captions skipped — this clip predates the captions feature. Re-run the full pipeline to enable.",
            { duration: 7000 },
          )
        } else if (r.captions_applied) {
          toast.success("Recut complete — new captions applied to all variants")
        } else {
          toast.success("Recut complete — captions off")
        }
        setTrimOpen(false)
      },
    })
  }
  // Default the platform picker to platforms not yet posted to. Producer can
  // change selection before pressing the inner "Post selected" button.
  const [pickedPlatforms, setPickedPlatforms] = useState<string[]>(() => [])
  // Re-seed defaults the first time we open the menu for this clip, so the
  // checkboxes reflect what is unposted right now.
  const seedDefaults = () => {
    setPickedPlatforms(POSTABLE_PLATFORMS
      .filter(p => clip.platforms[p.id] !== "posted")
      .map(p => p.id))
  }
  const togglePlatform = (id: string, checked: boolean) =>
    setPickedPlatforms(prev => checked ? [...prev, id] : prev.filter(x => x !== id))
  const submitPost = () => {
    if (pickedPlatforms.length === 0) return
    postMutation.mutate({ clipId: clip.id, platforms: pickedPlatforms })
  }
  const busy = approveMutation.isPending || vetoMutation.isPending || postMutation.isPending || recutMutation.isPending

  return (
    <div
      ref={containerRef}
      id={`clip-${clip.rank}`}
      onClick={onFocus}
      className={`grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-4 md:gap-6 p-4 md:p-6 bg-card border rounded-xl transition-colors ${
        isFocused ? "border-primary ring-2 ring-primary/30" : "border-border"
      }`}
    >
      {/* Video column */}
      <div className="flex flex-col items-center gap-3 min-w-0 w-full max-w-[480px] mx-auto xl:max-w-none">
        {active?.url ? (
          <video
            ref={videoRef}
            src={active.url}
            poster={clip.thumbnail || undefined}
            controls
            preload="metadata"
            playsInline
            className="w-full max-h-[70vh] rounded-lg bg-black"
          />
        ) : (
          <div className="w-full aspect-[9/16] max-h-[60vh] rounded-lg bg-black flex flex-col items-center justify-center gap-3 px-6 text-center text-muted-foreground text-sm">
            {hasVideo ? (
              <span>This video isn&apos;t available any more.</span>
            ) : renderMutation.isError ? (
              <>
                <span className="text-red-300">{renderMutation.error.message}</span>
                <Button size="sm" variant="outline" className="h-10 md:h-8" onClick={() => renderMutation.mutate(clip.id)}>
                  Try again
                </Button>
              </>
            ) : (
              <>
                <Loader2 className="size-5 animate-spin" />
                <span>{jobStillRunning ? "Video on its way…" : "Making the video…"}</span>
              </>
            )}
          </div>
        )}

        {/* Format-switcher tabs — label switches variant, adjacent icon
            downloads it. Split-button pattern so a producer can pull a
            variant straight to disk for manual posting. */}
        <div className="flex gap-1.5 w-full overflow-x-auto justify-start md:flex-wrap md:justify-center md:overflow-visible">
          {variants.map(v => {
            const isActive = active?.variant === v.variant
            const mb = v.bytes ? ` · ${(v.bytes / 1_048_576).toFixed(1)}MB` : ""
            return (
              <div
                key={v.variant}
                className={`inline-flex shrink-0 items-stretch rounded-md overflow-hidden border transition-colors ${
                  isActive
                    ? "bg-gradient-to-br from-purple-500 to-purple-700 text-white border-purple-500"
                    : "bg-accent/40 text-muted-foreground border-border hover:bg-accent hover:text-foreground"
                }`}
              >
                <button
                  onClick={() => setVariantKey(v.variant)}
                  className="px-3 py-1 min-h-10 md:min-h-0 text-[12px] font-mono whitespace-nowrap"
                  title={`Switch to ${formatLabel(v.variant)}`}
                >
                  {formatLabel(v.variant)}{mb}
                </button>
                {v.url && (
                  <a
                    href={v.url}
                    download={downloadFilename(clip, v)}
                    onClick={e => e.stopPropagation()}
                    className={`flex items-center justify-center px-2 min-w-10 md:min-w-0 border-l border-l-black/20 ${
                      isActive ? "hover:bg-purple-600" : "hover:bg-accent"
                    }`}
                    title={`Download ${formatLabel(v.variant)} (${v.bytes ? `${(v.bytes / 1_048_576).toFixed(1)}MB` : "?"})`}
                  >
                    <Download className="size-3" />
                  </a>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Info column */}
      <div className="min-w-0">
        {/* Rank / score lineage / duration row.
            Score lanes: LLM (always present), VLM standard (when re-rank ran),
            VLM premium (when premium re-rank ran). Each pill dims when the
            corresponding lane was skipped, so the producer can tell at a
            glance which lanes contributed to this rank. */}
        <div className="flex items-center flex-wrap gap-1.5 md:gap-2 mb-2">
          <span className="font-mono text-xl md:text-2xl font-semibold text-muted-foreground">#{rankStr}</span>
          <ScorePill label="Score" value={clip.scores?.llm ?? clip.llmScore} tone="indigo" />
          {/* The video re-rank lanes are off on this server. A pill that only
              ever says "—" is noise, so each shows only when its lane ran. */}
          {clip.scores?.vlm != null && <ScorePill label="Video" value={clip.scores.vlm} tone="purple" />}
          {clip.scores?.vlm_premium != null && <ScorePill label="Video⁺" value={clip.scores.vlm_premium} tone="amber" />}
          {clip.scores?.blended != null && (
            <span
              className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[11px] border border-emerald-500/30"
              title="Blended (final) score after lane weighting"
            >
              {Math.round(clip.scores.blended)}
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-accent/50 text-muted-foreground font-mono text-xs">
            {clip.duration}
          </span>
          {clip.sourceStartMs != null && clip.sourceEndMs != null && (
            <span
              className="px-2 py-0.5 rounded bg-accent/50 text-muted-foreground/80 font-mono text-[11px]"
              title="Time range within the source video this clip was cut from"
            >
              {formatSourceRange(clip.sourceStartMs, clip.sourceEndMs)}
            </span>
          )}
          <HookTypeChip hookType={clip.hookType} />
          {(BETA_POSTING_ENABLED || clip.status === "posted") && (
            <Badge variant="secondary" className="text-[10px] uppercase">{clip.status}</Badge>
          )}
        </div>

        {/* Action bar — approve / veto / post. The Post button opens a platform
            picker; defaults to platforms not already posted to. */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {/* Approve and veto gate publishing; with no publish step they
              lead nowhere, so beta hides them with the Post control. */}
          {BETA_POSTING_ENABLED && (
          <>
          <Button
            size="sm"
            variant={clip.status === "approved" ? "default" : "outline"}
            className="h-7 text-xs gap-1.5"
            disabled={busy || clip.status === "approved"}
            onClick={() => approveMutation.mutate(clip.id)}
          >
            <ThumbsUp className="size-3" /> Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1.5 border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300"
            disabled={busy || clip.status === "vetoed"}
            onClick={() => vetoMutation.mutate(clip.id)}
          >
            <ThumbsDown className="size-3" /> Veto
          </Button>
          </>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-10 md:h-7 text-xs gap-1.5"
            disabled={busy}
            onClick={() => (trimOpen ? setTrimOpen(false) : openTrimEditor())}
            title="Adjust the clip's start/end and re-render the current variant"
          >
            <Scissors className="size-3" /> {trimOpen ? "Close" : "Trim"}
          </Button>
          {/* Clippers are the crew release; with nobody to send to, the
              button only ever put clips in a feed no one reads. */}
          {CREW_ENABLED && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1.5"
            disabled={busy || sendMutation.isPending}
            onClick={() => sendMutation.mutate([clip.id])}
            title="Put this clip in the clippers' live feed. They claim it, make their own version and post it."
          >
            <Send className="size-3" /> Send to clippers
          </Button>
          )}
          {/* The shape on screen, saved the way the device can keep it: the
              share sheet on a phone, a download elsewhere. */}
          {active?.url && (
            <SaveVideoButton url={active.url} filename={downloadFilename(clip, active)} />
          )}
          {/* Download dropdown — every variant + the cover image. Each
              item is a real <a download=…> so the browser saves the
              file; no API endpoint, no server-side packaging. Not on a
              phone, where a plain download does not keep the file. */}
          {(variants.some(v => v.url) || clip.thumbnail) && (
            <span className="hidden md:inline-flex">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5"
                >
                  <Download className="size-3" /> Download <ChevronDown className="size-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel className="text-xs">Save to disk</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {variants.map(v => (
                  v.url ? (
                    <a
                      key={v.variant}
                      href={v.url}
                      download={downloadFilename(clip, v)}
                      className="flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-accent rounded-sm"
                    >
                      <Download className="size-3 shrink-0" />
                      <span className="flex-1">{formatLabel(v.variant)}</span>
                      {v.bytes && (
                        <span className="text-[10px] text-muted-foreground">
                          {(v.bytes / 1_048_576).toFixed(1)} MB
                        </span>
                      )}
                    </a>
                  ) : null
                ))}
                {clip.thumbnail && (
                  <>
                    <DropdownMenuSeparator />
                    <a
                      href={clip.thumbnail}
                      download={`${clipFileStem(clip)}_cover.jpg`}
                      className="flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-accent rounded-sm"
                    >
                      <ImageIcon className="size-3 shrink-0" />
                      <span className="flex-1">Cover image</span>
                    </a>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            </span>
          )}
          {/* The backend's post endpoint only ever recorded intent — it
              published nothing — so this control was never what it claimed. */}
          {BETA_POSTING_ENABLED && (
          <DropdownMenu onOpenChange={(open) => { if (open) seedDefaults() }}>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="default"
                className="h-7 text-xs gap-1.5 bg-primary hover:bg-primary/90"
                disabled={busy}
              >
                <Send className="size-3" /> Post <ChevronDown className="size-3 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel className="text-xs">Target platforms</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {POSTABLE_PLATFORMS.map(p => {
                const already = clip.platforms[p.id] === "posted"
                return (
                  <DropdownMenuCheckboxItem
                    key={p.id}
                    checked={pickedPlatforms.includes(p.id)}
                    onCheckedChange={(c) => togglePlatform(p.id, !!c)}
                    onSelect={(e) => e.preventDefault()}
                    className="text-xs"
                  >
                    {p.label}
                    {already && <span className="ml-auto text-[10px] text-emerald-400">posted</span>}
                  </DropdownMenuCheckboxItem>
                )
              })}
              <DropdownMenuSeparator />
              <div className="p-2">
                <Button
                  size="sm"
                  className="h-7 w-full text-xs"
                  disabled={pickedPlatforms.length === 0 || postMutation.isPending}
                  onClick={submitPost}
                >
                  Post to {pickedPlatforms.length} platform{pickedPlatforms.length === 1 ? "" : "s"}
                </Button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          )}
        </div>

        {/* Inline trim editor — collapsed by default. Adjust start/end
            in seconds against the source video; re-renders the currently
            selected variant only. Captions are dropped on recut. */}
        {trimOpen && (
          <div className="mb-3 rounded-lg border border-border bg-accent/30 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Scissors className="size-3" />
                Trim clip
                <span className="text-[10px] font-normal text-muted-foreground">
                  · re-renders all {variants.length} variant{variants.length === 1 ? "" : "s"}
                </span>
              </div>
              <button
                onClick={() => setTrimOpen(false)}
                aria-label="Close trim"
                className="-m-2 grid size-9 place-items-center text-muted-foreground hover:text-foreground md:m-0 md:size-auto"
                disabled={recutMutation.isPending}
              >
                <X className="size-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-2">
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wide text-muted-foreground">Start (s)</label>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" className="h-10 w-10 md:h-7 md:w-7 p-0 text-xs" onClick={() => nudge("start", -1)} disabled={recutMutation.isPending}>−1</Button>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={trimStart}
                    onChange={e => setTrimStart(e.target.value)}
                    className="h-10 md:h-7 min-w-0 flex-1 px-2 text-xs bg-background border border-border rounded font-mono"
                    disabled={recutMutation.isPending}
                  />
                  <Button size="sm" variant="outline" className="h-10 w-10 md:h-7 md:w-7 p-0 text-xs" onClick={() => nudge("start", 1)} disabled={recutMutation.isPending}>+1</Button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wide text-muted-foreground">End (s)</label>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" className="h-10 w-10 md:h-7 md:w-7 p-0 text-xs" onClick={() => nudge("end", -1)} disabled={recutMutation.isPending}>−1</Button>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={trimEnd}
                    onChange={e => setTrimEnd(e.target.value)}
                    className="h-10 md:h-7 min-w-0 flex-1 px-2 text-xs bg-background border border-border rounded font-mono"
                    disabled={recutMutation.isPending}
                  />
                  <Button size="sm" variant="outline" className="h-10 w-10 md:h-7 md:w-7 p-0 text-xs" onClick={() => nudge("end", 1)} disabled={recutMutation.isPending}>+1</Button>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
              <span className={`font-mono ${trimValid ? "text-muted-foreground" : "text-amber-400"}`}>
                Duration: {trimDuration.toFixed(2)}s
                {!trimValid && " (must be 3–300s)"}
              </span>
              <span className="text-[10px] text-muted-foreground/70">
                {captionsExpanded
                  ? burnCaptions
                    ? "Captions will be regenerated"
                    : "Captions OFF for this recut"
                  : "Captions: global defaults"}
              </span>
            </div>

            {/* Captions sub-section — disabled when this clip predates
                the captions feature (manifest has no per-word transcript).
                Opening it on a clip WITH words lets the producer pick
                font / color / size; picks layer on top of global env
                defaults so empty fields fall through. */}
            {canBurnCaptions ? (
              <Collapsible open={captionsExpanded} onOpenChange={setCaptionsExpanded}>
                <CollapsibleTrigger asChild>
                  <button
                    className="flex min-h-9 md:min-h-0 items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground py-1"
                    type="button"
                  >
                    <TypeIcon className="size-3" />
                    <span>Captions</span>
                    <ChevronDown
                      className={`size-3 transition-transform ${captionsExpanded ? "rotate-0" : "-rotate-90"}`}
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-2 space-y-3 pl-4 border-l border-border">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs">Burn captions into re-render</div>
                      <p className="text-[10px] text-muted-foreground">
                        Off skips the subtitle filter entirely (clean variants for platforms that auto-caption).
                      </p>
                    </div>
                    <Switch
                      checked={burnCaptions}
                      onCheckedChange={setBurnCaptions}
                    />
                  </div>
                  {burnCaptions && (
                    <CaptionStudio
                      fontName={fontName}
                      onFontChange={setFontName}
                      primaryBgr={primaryBgr}
                      highlightBgr={highlightBgr}
                      outlineBgr={outlineBgr}
                      onPrimaryChange={setPrimaryBgr}
                      onHighlightChange={setHighlightBgr}
                      onOutlineChange={setOutlineBgr}
                    />
                  )}
                </CollapsibleContent>
              </Collapsible>
            ) : (
              <div className="flex items-start gap-2 text-[11px] p-2 rounded border border-amber-500/30 bg-amber-500/5 text-amber-200">
                <TypeIcon className="size-3 mt-0.5 shrink-0" />
                <div>
                  <div>Caption editing unavailable for this clip</div>
                  <p className="text-[10px] text-amber-300/70 mt-0.5">
                    This clip predates the captions feature — its <code>manifest.json</code> doesn't carry the word-level transcript needed to regenerate caption files. Re-run the full pipeline on the source to enable caption editing.
                  </p>
                </div>
              </div>
            )}

            {/* Live progress strip — driven by WebSocket pipeline_stage
                events tagged `recut`. Shows up after Save is pressed and
                streams the per-variant completion lines so the producer
                sees the work happening instead of staring at a spinner. */}
            {(recutMutation.isPending || recutEvents.length > 0) && (
              <div className="mt-2 p-2 rounded bg-background/60 border border-border space-y-1">
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    {recutMutation.isPending ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Check className="size-3 text-emerald-400" />
                    )}
                    Recut progress
                  </span>
                  <span>{recutEvents.length} event{recutEvents.length === 1 ? "" : "s"}</span>
                </div>
                <div className="space-y-0.5 max-h-32 overflow-y-auto">
                  {recutEvents.map((e, i) => (
                    <div
                      key={`${e.ts}-${i}`}
                      className="flex items-start gap-2 text-[10px] font-mono leading-tight"
                    >
                      <span className="text-muted-foreground/70 shrink-0 w-12">
                        {new Date(e.ts).toLocaleTimeString([], { hour12: false })}
                      </span>
                      <span
                        className={
                          e.status === "done" ? "text-emerald-300" :
                          e.status === "failed" ? "text-red-300" :
                          "text-foreground/80"
                        }
                      >
                        {e.message}
                      </span>
                    </div>
                  ))}
                  {recutEvents.length === 0 && recutMutation.isPending && (
                    <div className="text-[10px] text-muted-foreground italic">
                      Waiting for first event…
                    </div>
                  )}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                className="h-10 md:h-7 text-xs"
                onClick={() => setTrimOpen(false)}
                disabled={recutMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="h-10 md:h-7 flex-1 md:flex-none text-xs gap-1.5 min-w-[140px]"
                disabled={!trimValid || recutMutation.isPending}
                onClick={submitTrim}
              >
                {recutMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Scissors className="size-3" />}
                {recutMutation.isPending ? "Re-rendering…" : "Save & re-render"}
              </Button>
            </div>
          </div>
        )}

        {/* Hook */}
        <p className="text-base font-medium text-foreground mb-2 leading-snug">{clip.hook}</p>

        {/* Overlay hook callout */}
        {clip.overlayHook && (
          <div className="mb-3 px-3 py-2 rounded-md bg-orange-400/10 border-l-2 border-orange-400 text-sm">
            <span className="font-semibold">Overlay:</span> &ldquo;{clip.overlayHook}&rdquo;
            {clip.hookSource && (
              <span className="text-[10px] ml-2 px-1.5 py-0.5 rounded bg-orange-400/20 text-orange-300 uppercase font-mono">
                {clip.hookSource}
              </span>
            )}
          </div>
        )}

        {/* Reasoning */}
        {(llmWhy || vlmWhy) && (
          <div className="text-sm text-muted-foreground mb-4 space-y-1">
            {llmWhy && (
              <div>
                <span className="font-bold text-blue-300">Why:</span> {llmWhy}
              </div>
            )}
            {vlmWhy && (
              <div>
                <span className="font-bold text-orange-300">VLM:</span> {vlmWhy}
              </div>
            )}
          </div>
        )}

        {/* Posts strip */}
        {Object.entries(clip.platforms).length > 0 && (
          <div className="mb-4 px-3 py-2 rounded bg-background/50 border border-border">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Posts</div>
            <div className="space-y-1">
              {Object.entries(clip.platforms).map(([p, status]) => {
                const cls =
                  status === "posted" ? "bg-emerald-900/40 text-emerald-300 border-emerald-700/40" :
                  status === "failed" ? "bg-red-900/40 text-red-300 border-red-700/40" :
                  status === "skipped" ? "bg-muted/40 text-muted-foreground border-border" :
                  "bg-purple-900/40 text-purple-300 border-purple-700/40"
                return (
                  <div key={p} className="flex items-center gap-2 text-xs">
                    <span className={`min-w-[64px] text-center px-1.5 py-0.5 rounded font-mono text-[10px] uppercase border ${cls}`}>
                      {status}
                    </span>
                    <span className="min-w-[80px] text-foreground/90">{p}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setCopyOpen(o => !o)}
          className="md:hidden mt-2 flex h-11 w-full items-center justify-between rounded-md border border-border px-3 text-xs text-muted-foreground"
          aria-expanded={copyOpen}
        >
          {clip.social ? "Captions for each platform" : "Writing captions…"}
          <ChevronDown className={`size-4 transition-transform ${copyOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={copyOpen ? "block" : "hidden md:block"}>
        {/* Platform tabs */}
        <div className="flex gap-0.5 border-b border-border mt-2 overflow-x-auto md:flex-wrap md:overflow-visible">
          {PLATFORM_DEFS.map(p => {
            const isActive = platformKey === p.key
            return (
              <button
                key={p.key}
                onClick={() => setPlatformKey(p.key)}
                className={`shrink-0 whitespace-nowrap px-3 py-1.5 min-h-10 md:min-h-0 text-xs rounded-t-md border border-b-0 transition-colors ${
                  isActive
                    ? "bg-background text-foreground border-border"
                    : "bg-transparent text-muted-foreground border-transparent hover:text-foreground hover:bg-accent/40"
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>
        <div className="border border-t-0 border-border rounded-b-md rounded-tr-md bg-background/30">
          <PlatformPanel entry={activeEntry} fields={activePlatform.fields} />
        </div>
        </div>
      </div>
    </div>
  )
})
ClipPanel.displayName = "ClipPanel"

function ClipsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Skeleton className="h-8 w-48 rounded-lg" />
        <div className="flex gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-16 rounded-full" />
          ))}
        </div>
      </div>
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-80 rounded-xl" />
      ))}
    </div>
  )
}

/** One episode's worth of clips. */
interface ClipGroup {
  jobId: string
  name: string
  status: string | null
  clips: Clip[]
}

/**
 * Split a flat clip list into per-job groups, preserving the incoming order.
 *
 * The API has always returned each clip's job; the page rendered one
 * undifferentiated stack anyway, so with more than one episode processed
 * there was no way to tell which run a clip came from except by recognising
 * the footage. Grouping is presentation-only — the filter, the search and the
 * keyboard navigation all still operate on the same flat `filtered` array, so
 * J/K continue to walk every clip on the page in visual order.
 *
 * Insertion order is kept rather than sorted: `filtered` arrives newest-first
 * from the API, and re-sorting here would silently disagree with the order the
 * keyboard controller steps through.
 */
function groupByJob(clips: Clip[]): ClipGroup[] {
  const byJob = new Map<string, ClipGroup>()
  for (const clip of clips) {
    const jobId = clip.episodeId
    let group = byJob.get(jobId)
    if (!group) {
      group = {
        jobId,
        name: clip.sourceName || jobId,
        status: clip.sourceStatus ?? null,
        clips: [],
      }
      byJob.set(jobId, group)
    }
    group.clips.push(clip)
  }
  return [...byJob.values()]
}

/** Sticky title bar for one episode's clips. */
function JobGroupHeader({ group }: { group: ClipGroup }) {
  const failed = (group.status ?? "").toLowerCase() === "failed"
  return (
    <div className="sticky top-0 z-10 -mx-2 px-2 py-2 bg-background/95 backdrop-blur
                    border-b border-border flex items-baseline gap-3 flex-wrap">
      <h2 className="text-sm font-semibold tracking-tight truncate min-w-0 max-w-full sm:max-w-[46ch]"
          title={group.name}>
        {group.name}
      </h2>
      <span className="text-[11px] font-mono text-muted-foreground">
        {group.clips.length} clip{group.clips.length === 1 ? "" : "s"}
      </span>
      {failed && (
        <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5
                         rounded text-red-400 bg-red-500/10">
          job failed
        </span>
      )}
      <span className="hidden sm:inline text-[10px] font-mono text-muted-foreground/50 ml-auto truncate">
        {group.jobId}
      </span>
    </div>
  )
}

export default function Clips({ focusJobId, onNavigate }: {
  focusJobId?: string | null
  onNavigate?: (page: string) => void
} = {}) {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [focusedId, setFocusedId] = useState<string | null>(null)
  // Which episode's clips to show. `null` means all of them.
  //
  // Defaults to the newest episode rather than everything: once several jobs
  // have run, the combined list is a wall of clips from unrelated shows and
  // the one you almost always want is the run that just finished.
  const [episodeFilter, setEpisodeFilter] = useState<string | null>(focusJobId ?? null)
  const [episodeTouched, setEpisodeTouched] = useState(!!focusJobId)
  const clipsQuery = useClips()
  const episodesQuery = useEpisodes()
  const liveStatus = useLiveStatus()
  const live = !!liveStatus.data?.running
  // Shares LiveRoom's cache (same query key), so this is not a second fetch.
  const liveMoments = useMoments()
  const hasLiveCuts = (liveMoments.data?.moments?.length ?? 0) > 0
  // The live section opens the clip editor over the whole screen. While it is
  // up, this page's own J/K/Space shortcuts have to stop listening, or one
  // keypress trims a clip and plays a different one.
  const [liveEditing, setLiveEditing] = useState(false)

  // Page-level mutations for keyboard shortcuts. Each ClipPanel also has its
  // own copies for its mouse-driven buttons; the shared queryClient keeps
  // both views consistent.
  const kbApprove = useApproveClip()
  const kbVeto = useVetoClip()

  // Refs map keyed by clip id; ClipPanel imperatively exposes togglePlay /
  // setVariant / scrollIntoView. We don't hold these in state — refs don't
  // need to trigger a re-render when populated.
  const handlesRef = useRef<Map<string, ClipPanelHandle | null>>(new Map())

  // Navigating in from a finished job on the Work page pins that job,
  // overriding both the default and any earlier manual choice.
  useEffect(() => {
    if (focusJobId) {
      setEpisodeFilter(focusJobId)
      setEpisodeTouched(true)
    }
  }, [focusJobId])

  return (
    <MultiQueryBoundary queries={[clipsQuery, episodesQuery]} skeleton={<ClipsSkeleton />}>
      {() => {
        const clips = clipsQuery.data!
        const episodes = episodeTabs(clips)

        // Until the user picks a tab, show the newest episode. `clips` arrives
        // newest-first from the API, so that is the first tab.
        const activeEpisode = resolveActiveEpisode(episodes, episodeFilter, episodeTouched)

        const filtered = clips
          .filter(c => {
            if (activeEpisode && c.episodeId !== activeEpisode) return false
            if (search && !c.hook.toLowerCase().includes(search.toLowerCase())) return false
            if (statusFilter !== "all" && c.status !== statusFilter) return false
            return true
          })
          .sort((a, b) => (a.rank || 0) - (b.rank || 0))

        return (
          <div className="space-y-4">
            <PageIntro
              id="clips"
              lead="Every clip Crewcut has cut, newest first. Watch them, trim if you need to, download the one you want."
              steps={[
                {
                  label: "Add a video file or a Google Drive link",
                  note: "A long episode takes a few minutes. You can close the app; the clips will be here.",
                  ...(onNavigate ? { action: { label: "Sources", onClick: () => onNavigate("sources") } } : {}),
                },
                {
                  label: "Watch, trim and download",
                  note: "Nothing is posted for you. On a keyboard: J and K move, Space plays.",
                },
                {
                  label: "Copy the caption for each platform",
                  ...(onNavigate ? { action: { label: "Copy & post", onClick: () => onNavigate("copy-desk") } } : {}),
                },
              ]}
            />

            {/* A live stream is a source that keeps producing, not a separate
                product, so what it finds lands on this screen rather than in
                a room of its own. Gone entirely when nothing is on air —
                except while the editor is open, because unmounting it would
                take an unsaved trim and hook with it. */}
            {/* Kept while there are cuts to show, not only while a stream is
                on. It used to vanish the moment the stream ended, and nothing
                else lists these — so every cut from the stream, including one
                half-edited, became unreachable. */}
            {(live || liveEditing || hasLiveCuts) && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <Eyebrow>{live ? "On air now" : "From your last stream"}</Eyebrow>
                  <span className="text-[11.5px] text-text-3">
                    {live ? "clips from the stream, as it finds them" : "still here after the stream ends"}
                  </span>
                </div>
                <LiveRoom embedded onEditing={setLiveEditing} />
              </section>
            )}

            <EpisodeTabs
              episodes={episodes}
              active={activeEpisode}
              onSelect={(id) => { setEpisodeFilter(id); setEpisodeTouched(true) }}
            />

            {/* Header / controls */}
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Star className="size-4 text-yellow-500" fill="#eab308" />
                <span className="text-foreground font-medium">{filtered.length}</span>
                <span>clip{filtered.length === 1 ? "" : "s"}</span>
              </div>
              <div className="relative order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search hooks..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="pl-8 h-10 sm:h-8 text-xs bg-accent/50 border-border"
                />
              </div>
              <div className="flex gap-1">
                {(BETA_POSTING_ENABLED ? ["all", "posted", "approved", "generated", "vetoed"] : ["all", "posted"]).map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`px-2.5 py-1 min-h-9 sm:min-h-0 rounded-full text-xs font-medium border capitalize transition-colors ${
                      statusFilter === s
                        ? "bg-primary text-primary-foreground border-primary"
                        : "border-border text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Keyboard shortcuts hint — visible when no clip is focused yet
                so first-time visitors know to press J. */}
            {focusedId == null && filtered.length > 0 && (
              <div className="text-xs text-muted-foreground italic [@media(pointer:coarse)]:hidden">
                Tip: <kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">J</kbd>/<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">K</kbd> next/prev,
                {BETA_POSTING_ENABLED && (<>
                {" "}<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">A</kbd> approve,
                {" "}<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">V</kbd> veto,
                </>)}
                {" "}<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">Space</kbd> play/pause,
                {" "}<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">1</kbd>/<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">2</kbd>/<kbd className="px-1 py-0.5 rounded bg-accent/40 border border-border font-mono text-[10px]">3</kbd> aspect ratio.
              </div>
            )}

            {/* Stacked clip cards */}
            {clips.length === 0 ? (
              // First visit: say what to do, and put the way to do it here.
              <div className="rounded-xl border border-dashed border-border py-14 px-6 text-center">
                <p className="text-sm">No clips yet.</p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Add a video file or a Google Drive link and the clips land here when it finishes.
                </p>
                {onNavigate && (
                  <Button size="sm" className="mt-4" onClick={() => onNavigate("sources")}>
                    Add a file or link
                  </Button>
                )}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center text-sm text-muted-foreground py-16">
                No clips match the current filter.
              </div>
            ) : (
              <div className="space-y-10">
                {groupByJob(filtered).map(group => (
                  <section key={group.jobId} className="space-y-4">
                    {/* Earns its space only when more than one episode is on
                        screen; with a tab selected the tab already says which. */}
                    {activeEpisode == null && <JobGroupHeader group={group} />}
                    <div className="space-y-6">
                      {group.clips.map(clip => (
                        <ClipPanel
                          key={clip.id}
                          clip={clip}
                          isFocused={focusedId === clip.id}
                          onFocus={() => setFocusedId(clip.id)}
                          ref={(h) => { handlesRef.current.set(clip.id, h) }}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            <ClipsKeyboardController
              enabled={!liveEditing}
              filteredIds={filtered.map(c => c.id)}
              focusedId={focusedId}
              setFocusedId={setFocusedId}
              handlesRef={handlesRef}
              approve={(id) => kbApprove.mutate(id)}
              veto={(id) => kbVeto.mutate(id)}
            />
          </div>
        )
      }}
    </MultiQueryBoundary>
  )
}

/** Page-level keyboard handler. Lives as a child so its useEffect deps see
 *  the latest `filteredIds` after every filter/search change, without
 *  re-binding from inside the render-prop closure. */
function ClipsKeyboardController({
  enabled,
  filteredIds,
  focusedId,
  setFocusedId,
  handlesRef,
  approve,
  veto,
}: {
  /** Off while the clip editor is over this page: it owns Space, I and O. */
  enabled: boolean
  filteredIds: string[]
  focusedId: string | null
  setFocusedId: (id: string | null) => void
  handlesRef: { current: Map<string, ClipPanelHandle | null> }
  approve: (id: string) => void
  veto: (id: string) => void
}) {
  useEffect(() => {
    if (!enabled) return
    const handler = (e: KeyboardEvent) => {
      // Don't hijack keystrokes when the user is typing in an input/textarea
      // or any contenteditable element.
      const t = e.target as HTMLElement | null
      if (t) {
        const tag = t.tagName
        if (tag === "INPUT" || tag === "TEXTAREA" || t.isContentEditable) return
      }
      if (filteredIds.length === 0) return
      const currentIdx = focusedId ? filteredIds.indexOf(focusedId) : -1

      const focusByIdx = (idx: number) => {
        const clamped = Math.max(0, Math.min(filteredIds.length - 1, idx))
        setFocusedId(filteredIds[clamped])
      }

      switch (e.key) {
        case "j":
        case "J":
        case "ArrowDown":
          e.preventDefault()
          focusByIdx(currentIdx < 0 ? 0 : currentIdx + 1)
          return
        case "k":
        case "K":
        case "ArrowUp":
          e.preventDefault()
          focusByIdx(currentIdx < 0 ? 0 : currentIdx - 1)
          return
      }
      if (!focusedId) return
      switch (e.key) {
        case "a":
        case "A":
          if (!BETA_POSTING_ENABLED) return
          e.preventDefault()
          approve(focusedId)
          return
        case "v":
        case "V":
          if (!BETA_POSTING_ENABLED) return
          e.preventDefault()
          veto(focusedId)
          return
        case " ":
          e.preventDefault()
          handlesRef.current.get(focusedId)?.togglePlay()
          return
        case "1":
          e.preventDefault()
          handlesRef.current.get(focusedId)?.setVariant("9x16")
          return
        case "2":
          e.preventDefault()
          handlesRef.current.get(focusedId)?.setVariant("1x1")
          return
        case "3":
          e.preventDefault()
          handlesRef.current.get(focusedId)?.setVariant("16x9")
          return
      }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [enabled, filteredIds, focusedId, setFocusedId, handlesRef, approve, veto])

  return null
}

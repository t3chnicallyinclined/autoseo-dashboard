import { useState, useEffect, useMemo } from "react"
import {
  Upload,
  Link as LinkIcon,
  Loader as Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  RotateCcw,
  History,
  Sparkles,
  Film,
  Send,
  Folder,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

// ── Types ────────────────────────────────────────────────────────────────

type Source = "file" | "url"

type QualityPreset = "master" | "balanced" | "preview"

interface WizardState {
  // Source
  source: Source
  url: string
  mediaName: string
  showSlug: string

  // Detection
  topK: string
  vlmRerank: boolean
  asdEnabled: boolean
  enhanceAudio: boolean
  // Clip duration (10-30s short-form by default)
  clipMinSecs: string
  clipMaxSecs: string
  clipTargetSecs: string
  hallucinationGuard: "lax" | "default" | "strict"
  audienceMode: "broad" | "core" | "growth"

  // Rendering
  qualityPreset: QualityPreset
  videoCrf: string
  videoPreset: string
  audioKbps: string
  formats: string[] // subset of ["9x16", "1x1", "16x9"] — derived from `outputPlatforms`
  /** Where these clips are going, which decides the ratios rendered.
   *  Deliberately NOT the Posting section's `platforms`: rendering a 9:16 for
   *  TikTok and auto-posting to TikTok are different decisions. */
  outputPlatforms: string[]
  burnCaptions: boolean
  hookOverlay: boolean
  captionFontName: string
  captionFontSizeVertical: string
  captionFontSizeSquare: string
  captionFontSizeLandscape: string

  // Posting
  autoPost: boolean
  platforms: string[]
  postDryRun: boolean
}

const QUALITY_PRESETS: Record<
  QualityPreset,
  { crf: number; preset: string; audioKbps: number; label: string; sub: string }
> = {
  master: { crf: 18, preset: "slow", audioKbps: 192, label: "Master", sub: "visually lossless · slow" },
  balanced: { crf: 23, preset: "medium", audioKbps: 128, label: "Balanced", sub: "default · medium" },
  preview: { crf: 26, preset: "veryfast", audioKbps: 96, label: "Preview", sub: "fast draft · veryfast" },
}

const DEFAULT_STATE: WizardState = {
  source: "file",
  url: "",
  mediaName: "",
  showSlug: "",
  topK: "10",
  vlmRerank: true,
  asdEnabled: true,
  enhanceAudio: false,
  clipMinSecs: "10",
  clipMaxSecs: "30",
  clipTargetSecs: "20",
  hallucinationGuard: "default",
  audienceMode: "broad",
  // Balanced, and vertical only, by default. Measured on the server: a 30s clip
  // at master (x264 slow, CRF 18) is 7.7 core-seconds and 16 MB; balanced is
  // 4.9 s and 10 MB. And three shapes weigh 2.56x a single 9:16 by pixels.
  // Together that was roughly 4x the render time and 4x the storage for a
  // square and a landscape most people never post. Master and the other shapes
  // are one tick away below — chosen, not paid for by default.
  qualityPreset: "balanced",
  videoCrf: "23",
  videoPreset: "medium",
  audioKbps: "128",
  formats: ["9x16"],
  outputPlatforms: ["youtube_shorts", "tiktok", "instagram_reels", "threads"],
  burnCaptions: true,
  hookOverlay: true,
  captionFontName: "",
  captionFontSizeVertical: "0",
  captionFontSizeSquare: "0",
  captionFontSizeLandscape: "0",
  autoPost: false,
  platforms: [],
  postDryRun: true,
}

const LAST_PRESET_KEY = "autoseo:newJob:lastPreset"
const ALL_PLATFORMS = ["youtube", "bluesky", "instagram", "ayrshare"]
const ALL_FORMATS = ["9x16", "1x1", "16x9"] as const

/**
 * Which shape each platform actually wants.
 *
 * A manager picks where they are posting; the renderer needs aspect ratios.
 * Asking for ratios directly makes the operator do that translation on every
 * job, and gets it wrong in the expensive direction -- the default rendered
 * all three, so a show that never posts to X still paid for ten 16:9 files an
 * episode.
 *
 * Render time is `clips x ratios` and is completely independent of episode
 * length, so dropping one ratio is a flat saving on every job forever.
 */
const PLATFORM_OUTPUTS: { key: string; label: string; ratio: typeof ALL_FORMATS[number]; note: string }[] = [
  { key: "youtube_shorts",  label: "YouTube Shorts",  ratio: "9x16", note: "vertical" },
  { key: "tiktok",          label: "TikTok",          ratio: "9x16", note: "vertical" },
  { key: "instagram_reels", label: "Instagram Reels", ratio: "9x16", note: "vertical" },
  { key: "threads",         label: "Threads",         ratio: "9x16", note: "vertical" },
  { key: "linkedin",        label: "LinkedIn",        ratio: "1x1",  note: "square reads best in feed" },
  { key: "x",               label: "X",               ratio: "16x9", note: "landscape" },
  { key: "bluesky",         label: "Bluesky",         ratio: "16x9", note: "landscape" },
]

/** The distinct ratios a set of platforms needs, in render order. */
function ratiosFor(platforms: string[]): string[] {
  const wanted = new Set(
    PLATFORM_OUTPUTS.filter(p => platforms.includes(p.key)).map(p => p.ratio),
  )
  return ALL_FORMATS.filter(r => wanted.has(r))
}

// ── Component ────────────────────────────────────────────────────────────

interface NewJobDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (id: string) => void
}

/**
 * Wizard steps withheld from beta.
 *
 * A user sees this dialog on *every* submission, so a step configuring a
 * capability that does not ship is friction paid repeatedly. The `PostingStep`
 * component and its state stay; the step is just unreachable, and
 * `buildConfigJson` pins the posting fields to "off" below.
 */
const BETA_HIDDEN_JOB_STEPS: readonly string[] = ["Posting"]

const ALL_STEPS = [
  { id: 1, label: "Source", icon: Folder },
  { id: 2, label: "Detection", icon: Sparkles },
  { id: 3, label: "Rendering", icon: Film },
  { id: 4, label: "Posting", icon: Send },
] as const

const STEPS = ALL_STEPS.filter(s => !BETA_HIDDEN_JOB_STEPS.includes(s.label))

export function NewJobDialog({ open, onOpenChange, onCreated }: NewJobDialogProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [state, setState] = useState<WizardState>(() => loadLastPreset() ?? DEFAULT_STATE)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [hasLastPreset, setHasLastPreset] = useState(false)

  useEffect(() => {
    if (open) {
      setHasLastPreset(!!loadLastPreset())
      setError(null)
    }
  }, [open])

  const set = <K extends keyof WizardState>(k: K, v: WizardState[K]) =>
    setState(prev => ({ ...prev, [k]: v }))

  const resetAll = () => {
    setState(DEFAULT_STATE)
    setFile(null)
    setStep(1)
    setProgress(0)
    setError(null)
    setBusy(false)
  }

  const handleClose = () => {
    if (!busy) {
      resetAll()
      onOpenChange(false)
    }
  }

  const loadLastSettings = () => {
    const last = loadLastPreset()
    if (last) setState(last)
  }

  const canAdvance = useMemo(() => {
    if (step === 1) return state.source === "file" ? !!file : state.url.trim().length > 0
    if (step === 3) return state.formats.length > 0
    return true
  }, [step, state, file])

  const submit = async () => {
    setError(null)
    setBusy(true)
    setProgress(0)
    try {
      const configJson = buildConfigJson(state)
      saveLastPreset(state)

      if (state.source === "url") {
        const body = {
          video_url: state.url.trim(),
          media_name: state.mediaName.trim() || undefined,
          show_slug: state.showSlug.trim() || undefined,
          config: JSON.parse(configJson),
        }
        const resp = await fetch("/api/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
        if (!resp.ok) {
          const t = await resp.text().catch(() => `${resp.status} ${resp.statusText}`)
          throw new Error(t || `${resp.status}`)
        }
        const data = await resp.json()
        onCreated?.(data.id)
        resetAll()
        onOpenChange(false)
        return
      }

      const xhr = new XMLHttpRequest()
      const fd = new FormData()
      fd.append("file", file as File)
      if (state.mediaName.trim()) fd.append("media_name", state.mediaName.trim())
      if (state.showSlug.trim()) fd.append("show_slug", state.showSlug.trim())
      fd.append("config_json", configJson)

      await new Promise<void>((resolve, reject) => {
        xhr.upload.onprogress = e => {
          if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100))
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const data = JSON.parse(xhr.responseText)
              onCreated?.(data.id)
              resolve()
            } catch {
              reject(new Error("invalid server response"))
            }
          } else {
            reject(new Error(xhr.responseText || `HTTP ${xhr.status}`))
          }
        }
        xhr.onerror = () => reject(new Error("network error"))
        xhr.open("POST", "/api/jobs")
        xhr.send(fd)
      })
      resetAll()
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-xl bg-card border-border max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New clipper job</DialogTitle>
          <DialogDescription>
            Walk through detection, rendering, and posting. We'll remember your choices for next time.
          </DialogDescription>
        </DialogHeader>

        {/* Step indicator */}
        <div className="flex items-center justify-between px-1">
          {STEPS.map((s, idx) => {
            const Icon = s.icon
            const active = step === s.id
            const done = step > s.id
            return (
              <div key={s.id} className="flex items-center flex-1">
                <div className="flex flex-col items-center gap-1 flex-1">
                  <div
                    className={`size-7 rounded-full flex items-center justify-center text-[11px] font-medium border transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : done
                          ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50"
                          : "bg-accent/40 text-muted-foreground border-border"
                    }`}
                  >
                    {done ? <Check className="size-3.5" /> : <Icon className="size-3.5" />}
                  </div>
                  <span
                    className={`text-[10px] ${active ? "text-foreground font-medium" : "text-muted-foreground"}`}
                  >
                    {s.label}
                  </span>
                </div>
                {idx < STEPS.length - 1 && (
                  <div className={`h-px flex-1 mx-1 -mt-4 ${done ? "bg-emerald-500/50" : "bg-border"}`} />
                )}
              </div>
            )
          })}
        </div>

        <Separator className="bg-border" />

        {/* Step body */}
        <div className="space-y-4 min-h-[260px]">
          {step === 1 && (
            <SourceStep state={state} set={set} file={file} setFile={setFile} busy={busy} />
          )}
          {step === 2 && <DetectionStep state={state} set={set} />}
          {step === 3 && <RenderingStep state={state} set={set} />}
          {step === 4 && <PostingStep state={state} set={set} />}
        </div>

        {/* Upload progress + error */}
        {busy && state.source === "file" && (
          <div className="space-y-1">
            <div className="h-1.5 bg-accent/40 rounded-full overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
            </div>
            <div className="text-[10px] text-muted-foreground text-right">{progress}%</div>
          </div>
        )}
        {error && (
          <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded px-3 py-2 break-words">
            {error}
          </div>
        )}

        {/* Footer */}
        <DialogFooter className="flex items-center justify-between sm:justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {step === 1 && hasLastPreset && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px] gap-1"
                onClick={loadLastSettings}
                disabled={busy}
                title="Reload the settings from your last submission"
              >
                <History className="size-3" />
                Use last settings
              </Button>
            )}
            {step === 1 && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px] gap-1 text-muted-foreground"
                onClick={() => setState(DEFAULT_STATE)}
                disabled={busy}
                title="Reset all wizard fields to defaults"
              >
                <RotateCcw className="size-3" />
                Reset
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handleClose} disabled={busy}>
              Cancel
            </Button>
            {step > 1 && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => setStep(s => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                disabled={busy}
              >
                <ChevronLeft className="size-3.5" />
                Back
              </Button>
            )}
            {step < STEPS.length ? (
              <Button
                size="sm"
                className="gap-1 min-w-[90px]"
                onClick={() =>
                  setStep(s => (s < STEPS.length ? ((s + 1) as 1 | 2 | 3 | 4) : s))
                }
                disabled={!canAdvance || busy}
              >
                Next
                <ChevronRight className="size-3.5" />
              </Button>
            ) : (
              <Button size="sm" onClick={submit} disabled={busy} className="gap-1.5 min-w-[110px]">
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {busy ? "Uploading…" : "Start job"}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Steps ────────────────────────────────────────────────────────────────

function SourceStep({
  state,
  set,
  file,
  setFile,
  busy,
}: {
  state: WizardState
  set: <K extends keyof WizardState>(k: K, v: WizardState[K]) => void
  file: File | null
  setFile: (f: File | null) => void
  busy: boolean
}) {
  return (
    <div className="space-y-3">
      <div className="flex gap-2 rounded-lg p-1 bg-accent/30 border border-border">
        {(["file", "url"] as const).map(s => (
          <button
            key={s}
            onClick={() => !busy && set("source", s)}
            className={`flex-1 py-1.5 text-xs rounded transition-colors flex items-center justify-center gap-1.5 ${
              state.source === s
                ? "bg-background text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {s === "file" ? <Upload className="size-3.5" /> : <LinkIcon className="size-3.5" />}
            {s === "file" ? "Upload file" : "From URL"}
          </button>
        ))}
      </div>

      {state.source === "file" ? (
        <div>
          <Label className="text-xs text-muted-foreground">Video file</Label>
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault()
              const f = e.dataTransfer.files?.[0]
              if (f && !busy) {
                setFile(f)
                if (!state.mediaName) set("mediaName", f.name)
              }
            }}
            className="mt-1 border-2 border-dashed border-border rounded-lg p-4 text-center text-sm text-muted-foreground"
          >
            {file ? (
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-foreground">
                  {file.name}{" "}
                  <span className="text-muted-foreground">· {(file.size / 1_048_576).toFixed(1)} MB</span>
                </span>
                {!busy && (
                  <button
                    onClick={() => setFile(null)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <p className="mb-2">Drop video here or</p>
                <input
                  type="file"
                  accept="video/*"
                  onChange={e => {
                    const f = e.target.files?.[0] ?? null
                    setFile(f)
                    if (f && !state.mediaName) set("mediaName", f.name)
                  }}
                  className="text-xs text-foreground/70"
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div>
          <Label className="text-xs text-muted-foreground">Video URL</Label>
          <Input
            value={state.url}
            onChange={e => set("url", e.target.value)}
            placeholder="https://drive.google.com/… or a direct mp4 link"
            className="h-8 text-xs bg-accent/50 border-border font-mono"
            disabled={busy}
          />
          {/* The server downloads Drive files signed out, as a stranger would,
              so only files shared as "Anyone with the link" can be fetched.
              Said up front, not only in the error after a failed job. */}
          <p className={`text-[11px] mt-1.5 leading-relaxed ${
            state.url.toLowerCase().includes("drive.google.com") ? "text-amber-400" : "text-muted-foreground"
          }`}>
            Google Drive: in Drive, click <span className="font-medium">Share</span> and set General access to{" "}
            <span className="font-medium">Anyone with the link</span> first. Private files can't be downloaded.
          </p>
          {/* Measured on this server: Drive downloads fine, YouTube is refused
              ("confirm you're not a bot"). Better said here than discovered
              after a job has sat in the queue and failed. */}
          {/youtu/i.test(state.url) && (
            <p className="mt-1.5 text-[11px] leading-relaxed text-amber-400">
              YouTube refuses downloads from this server. Save the video to Google Drive and paste that link
              instead, or upload the file.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-xs text-muted-foreground">Episode name (optional)</Label>
          <Input
            value={state.mediaName}
            onChange={e => set("mediaName", e.target.value)}
            placeholder="auto"
            className="h-8 text-xs bg-accent/50 border-border"
            disabled={busy}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Show slug (optional)</Label>
          <Input
            value={state.showSlug}
            onChange={e => set("showSlug", e.target.value)}
            placeholder="tfatk"
            className="h-8 text-xs bg-accent/50 border-border font-mono"
            disabled={busy}
          />
          <p className="text-[10px] text-muted-foreground mt-0.5">
            Pins per-show prompts, LUFS, and caption overrides.
          </p>
        </div>
      </div>
    </div>
  )
}

function DetectionStep({
  state,
  set,
}: {
  state: WizardState
  set: <K extends keyof WizardState>(k: K, v: WizardState[K]) => void
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-2">
        <div>
          <Label className="text-xs text-muted-foreground">Clips</Label>
          <Input
            type="number"
            min={1}
            max={50}
            value={state.topK}
            onChange={e => set("topK", e.target.value)}
            className="h-8 text-xs bg-accent/50 border-border font-mono"
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Min (s)</Label>
          <Input
            type="number"
            min={5}
            max={120}
            value={state.clipMinSecs}
            onChange={e => set("clipMinSecs", e.target.value)}
            className="h-8 text-xs bg-accent/50 border-border font-mono"
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Target (s)</Label>
          <Input
            type="number"
            min={5}
            max={120}
            value={state.clipTargetSecs}
            onChange={e => set("clipTargetSecs", e.target.value)}
            className="h-8 text-xs bg-accent/50 border-border font-mono"
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Max (s)</Label>
          <Input
            type="number"
            min={5}
            max={300}
            value={state.clipMaxSecs}
            onChange={e => set("clipMaxSecs", e.target.value)}
            className="h-8 text-xs bg-accent/50 border-border font-mono"
          />
        </div>
      </div>
      <p className="text-[10px] text-muted-foreground -mt-2">
        Short-form sweet spot 10–30s. Setting min ≥ 25 reverts to long-form ranker strategy.
      </p>

      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">Audience target</Label>
        <div className="grid grid-cols-3 gap-2">
          {(["broad", "core", "growth"] as const).map(mode => {
            const active = state.audienceMode === mode
            const sub = mode === "broad"
              ? "New viewers"
              : mode === "core"
                ? "Existing fans"
                : "Balanced"
            const detail = mode === "broad"
              ? "Penalize inside-baseball; reward universally accessible hooks."
              : mode === "core"
                ? "Inside jokes + deep cuts score higher. Stranger-test relaxed."
                : "Hook broadly accessible, payoff can reward the niche."
            return (
              <button
                key={mode}
                onClick={() => set("audienceMode", mode)}
                className={`text-left p-2 rounded border transition-colors ${
                  active
                    ? "border-primary bg-primary/10"
                    : "border-border bg-accent/30 hover:bg-accent/50"
                }`}
              >
                <div className="text-xs font-medium capitalize">{mode}</div>
                <div className="text-[10px] text-muted-foreground">{sub}</div>
                <div className="text-[9px] text-muted-foreground/80 mt-0.5 leading-tight">{detail}</div>
              </button>
            )
          })}
        </div>
      </div>

      <ToggleRow
        label="VLM re-rank"
        sub="Vision-language model scores each candidate against frames."
        checked={state.vlmRerank}
        onChange={v => set("vlmRerank", v)}
      />
      <ToggleRow
        label="Active speaker tracking (ASD)"
        sub="9:16 crop pans to whoever's speaking (YuNet face detector)."
        checked={state.asdEnabled}
        onChange={v => set("asdEnabled", v)}
      />

      <AdvancedDisclosure>
        <ToggleRow
          label="Audio enhancement (DeepFilterNet)"
          sub="Denoise + de-reverb before STT and final render. Slower; best for noisy field recordings."
          checked={state.enhanceAudio}
          onChange={v => set("enhanceAudio", v)}
        />
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Whisper hallucination guard</Label>
          <Select
            value={state.hallucinationGuard}
            onValueChange={v => set("hallucinationGuard", v as WizardState["hallucinationGuard"])}
          >
            <SelectTrigger className="h-8 text-xs bg-accent/50 border-border font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="lax">Lax</SelectItem>
              <SelectItem value="default">Default (recommended)</SelectItem>
              <SelectItem value="strict">Strict (noisy audio)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[10px] text-muted-foreground">
            How aggressively to drop hallucinated transcript chunks (music/silence stretches).
          </p>
        </div>
      </AdvancedDisclosure>
    </div>
  )
}

function RenderingStep({
  state,
  set,
}: {
  state: WizardState
  set: <K extends keyof WizardState>(k: K, v: WizardState[K]) => void
}) {
  const applyPreset = (preset: QualityPreset) => {
    const p = QUALITY_PRESETS[preset]
    set("qualityPreset", preset)
    set("videoCrf", String(p.crf))
    set("videoPreset", p.preset)
    set("audioKbps", String(p.audioKbps))
  }

  // Platforms are what the operator picks; ratios are derived, because the
  // renderer needs shapes and a manager thinks in destinations. Keeping
  // `formats` as the stored value means the backend contract
  // (`clip_render_formats`) is unchanged.
  const togglePlatform = (key: string) => {
    const next = state.outputPlatforms.includes(key)
      ? state.outputPlatforms.filter(p => p !== key)
      : [...state.outputPlatforms, key]
    set("outputPlatforms", next)
    set("formats", ratiosFor(next))
  }

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs text-muted-foreground">Quality preset</Label>
        <div className="grid grid-cols-3 gap-2 mt-1">
          {(Object.keys(QUALITY_PRESETS) as QualityPreset[]).map(key => {
            const p = QUALITY_PRESETS[key]
            const active = state.qualityPreset === key
            return (
              <button
                key={key}
                onClick={() => applyPreset(key)}
                className={`text-left p-2 rounded border transition-colors ${
                  active
                    ? "border-primary bg-primary/10"
                    : "border-border bg-accent/30 hover:bg-accent/50"
                }`}
              >
                <div className="text-xs font-medium">{p.label}</div>
                <div className="text-[10px] text-muted-foreground">{p.sub}</div>
                <div className="text-[9px] font-mono text-muted-foreground mt-0.5">
                  CRF {p.crf} · {p.audioKbps}k AAC
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <Label className="text-xs text-muted-foreground">Posting to</Label>
          <span className="text-[10px] text-muted-foreground">
            {state.formats.length === 0
              ? "nothing to render"
              : `renders ${state.formats.join(" + ")} — ${state.topK} clip${
                  Number(state.topK) === 1 ? "" : "s"
                } × ${state.formats.length} = ${Number(state.topK) * state.formats.length} files`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mt-1.5">
          {PLATFORM_OUTPUTS.map(pf => {
            const active = state.outputPlatforms.includes(pf.key)
            return (
              <button
                key={pf.key}
                onClick={() => togglePlatform(pf.key)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-left transition-colors ${
                  active
                    ? "border-primary bg-primary/10"
                    : "border-border bg-accent/20 hover:bg-accent/40"
                }`}
              >
                <span className={`text-xs flex-1 truncate ${active ? "" : "text-muted-foreground"}`}>
                  {pf.label}
                </span>
                <span className={`text-[9.5px] font-mono shrink-0 ${
                  active ? "text-primary" : "text-muted-foreground/60"
                }`}>
                  {pf.ratio}
                </span>
              </button>
            )
          })}
        </div>

        {state.outputPlatforms.length === 0 && (
          <p className="text-[10px] text-red-400 mt-1.5">
            Pick at least one platform — otherwise there is nothing to render.
          </p>
        )}

        {/* Render time is clips x ratios and does not grow with episode
            length, so dropping a ratio is a flat saving on every job. Say so
            at the moment it is decided rather than leaving it to be noticed. */}
        {state.formats.length < ALL_FORMATS.length && state.formats.length > 0 && (
          <p className="text-[10px] text-muted-foreground mt-1.5">
            Skipping {ALL_FORMATS.filter(f => !state.formats.includes(f)).join(" and ")} saves{" "}
            {Number(state.topK) * (ALL_FORMATS.length - state.formats.length)} renders a job.
          </p>
        )}
      </div>

      <ToggleRow
        label="Burn karaoke captions"
        sub="Word-by-word highlighted captions burned into the clip."
        checked={state.burnCaptions}
        onChange={v => set("burnCaptions", v)}
      />
      <ToggleRow
        label="Hook overlay"
        sub="Top-of-frame headline pulled from the social-copy LLM."
        checked={state.hookOverlay}
        onChange={v => set("hookOverlay", v)}
      />

      <AdvancedDisclosure>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs text-muted-foreground">CRF (0–51, lower = better)</Label>
            <Input
              type="number"
              min={0}
              max={51}
              value={state.videoCrf}
              onChange={e => {
                set("videoCrf", e.target.value)
                set("qualityPreset", "master")
              }}
              className="h-8 text-xs bg-accent/50 border-border font-mono"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">x264 preset</Label>
            <Select
              value={state.videoPreset}
              onValueChange={v => {
                set("videoPreset", v)
                set("qualityPreset", "master")
              }}
            >
              <SelectTrigger className="h-8 text-xs bg-accent/50 border-border font-mono">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="veryslow">veryslow</SelectItem>
                <SelectItem value="slower">slower</SelectItem>
                <SelectItem value="slow">slow</SelectItem>
                <SelectItem value="medium">medium</SelectItem>
                <SelectItem value="fast">fast</SelectItem>
                <SelectItem value="veryfast">veryfast</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label className="text-xs text-muted-foreground">Audio bitrate (kbps)</Label>
            <Input
              type="number"
              min={64}
              max={320}
              value={state.audioKbps}
              onChange={e => {
                set("audioKbps", e.target.value)
                set("qualityPreset", "master")
              }}
              className="h-8 text-xs bg-accent/50 border-border font-mono"
            />
          </div>
          <div className="col-span-2">
            <Label className="text-xs text-muted-foreground">
              Caption font (leave empty for global default)
            </Label>
            <Input
              value={state.captionFontName}
              onChange={e => set("captionFontName", e.target.value)}
              placeholder="Inter, Montserrat, …"
              className="h-8 text-xs bg-accent/50 border-border font-mono"
            />
          </div>
          <div className="col-span-2">
            <Label className="text-xs text-muted-foreground">
              Caption size (pt) per aspect — 0 = default
            </Label>
            <div className="grid grid-cols-3 gap-2 mt-1">
              <div>
                <Label className="text-[10px] text-muted-foreground">9×16</Label>
                <Input
                  type="number"
                  min={0}
                  max={200}
                  value={state.captionFontSizeVertical}
                  onChange={e => set("captionFontSizeVertical", e.target.value)}
                  className="h-8 text-xs bg-accent/50 border-border font-mono"
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">1×1</Label>
                <Input
                  type="number"
                  min={0}
                  max={200}
                  value={state.captionFontSizeSquare}
                  onChange={e => set("captionFontSizeSquare", e.target.value)}
                  className="h-8 text-xs bg-accent/50 border-border font-mono"
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">16×9</Label>
                <Input
                  type="number"
                  min={0}
                  max={200}
                  value={state.captionFontSizeLandscape}
                  onChange={e => set("captionFontSizeLandscape", e.target.value)}
                  className="h-8 text-xs bg-accent/50 border-border font-mono"
                />
              </div>
            </div>
          </div>
        </div>
      </AdvancedDisclosure>
    </div>
  )
}

function PostingStep({
  state,
  set,
}: {
  state: WizardState
  set: <K extends keyof WizardState>(k: K, v: WizardState[K]) => void
}) {
  const togglePlatform = (p: string) => {
    const next = state.platforms.includes(p)
      ? state.platforms.filter(x => x !== p)
      : [...state.platforms, p]
    set("platforms", next)
  }

  return (
    <div className="space-y-3">
      <ToggleRow
        label="Auto-post when done"
        sub="Push rendered clips to the platforms below. Off keeps everything in the dashboard for review."
        checked={state.autoPost}
        onChange={v => set("autoPost", v)}
      />

      {state.autoPost && (
        <>
          <div>
            <Label className="text-xs text-muted-foreground">Platforms</Label>
            <div className="flex flex-wrap gap-2 mt-1">
              {ALL_PLATFORMS.map(p => {
                const active = state.platforms.includes(p)
                return (
                  <button
                    key={p}
                    onClick={() => togglePlatform(p)}
                    className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-accent/30 text-muted-foreground hover:bg-accent/50"
                    }`}
                  >
                    {p}
                  </button>
                )
              })}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">
              Credentials for each platform come from Settings → Credentials.
            </p>
          </div>

          <ToggleRow
            label={
              <span>
                Dry-run mode
                <Badge variant="outline" className="ml-2 h-4 px-1 text-[9px] border-amber-500/50 text-amber-400">
                  safety
                </Badge>
              </span>
            }
            sub="Construct posters and resolve credentials but never actually POST. Recommended for the first run."
            checked={state.postDryRun}
            onChange={v => set("postDryRun", v)}
          />
        </>
      )}

      {!state.autoPost && (
        <p className="text-xs text-muted-foreground italic">
          You can still post manually from the Clips page after the job finishes.
        </p>
      )}
    </div>
  )
}

// ── Shared bits ──────────────────────────────────────────────────────────

function ToggleRow({
  label,
  sub,
  checked,
  onChange,
}: {
  label: React.ReactNode
  sub?: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex-1">
        <div className="text-xs">{label}</div>
        {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

function AdvancedDisclosure({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
          <ChevronDown
            className={`size-3 transition-transform ${open ? "rotate-0" : "-rotate-90"}`}
          />
          Advanced
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 space-y-3 pl-4 border-l border-border">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

// ── Persistence + payload ────────────────────────────────────────────────

function loadLastPreset(): WizardState | null {
  try {
    const raw = localStorage.getItem(LAST_PRESET_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // Lightweight migration: drop file/url-specific session data so we
    // don't pre-fill a stale URL into a new job.
    return { ...DEFAULT_STATE, ...parsed, url: "", mediaName: "" }
  } catch {
    return null
  }
}

function saveLastPreset(state: WizardState) {
  try {
    const { url: _u, mediaName: _m, ...rest } = state
    localStorage.setItem(LAST_PRESET_KEY, JSON.stringify(rest))
  } catch {
    // localStorage may be unavailable (private mode, quota); ignore.
  }
}

function buildConfigJson(state: WizardState): string {
  const minSecs = clampNum(state.clipMinSecs, 5, 120, 10)
  const maxSecs = clampNum(state.clipMaxSecs, minSecs + 1, 300, 30)
  const targetSecs = clampNum(state.clipTargetSecs, minSecs, maxSecs, 20)
  const cfg: Record<string, unknown> = {
    // Detection
    clip_top_k: parseInt(state.topK || "10", 10) || 10,
    vlm_rerank_enabled: state.vlmRerank,
    asd_enabled: state.asdEnabled,
    enhance_audio: state.enhanceAudio,
    clip_min_secs: minSecs,
    clip_max_secs: maxSecs,
    clip_target_secs: targetSecs,
    stt_hallucination_guard: state.hallucinationGuard,
    clip_audience_mode: state.audienceMode,

    // Rendering
    clip_render_formats: state.formats.join(","),
    clip_video_crf: clampInt(state.videoCrf, 0, 51, 18),
    clip_video_preset: state.videoPreset || "slow",
    clip_audio_bitrate_kbps: clampInt(state.audioKbps, 32, 512, 192),
    caption_burn_enabled: state.burnCaptions,
    caption_hook_overlay_enabled: state.hookOverlay,
  }
  if (state.captionFontName.trim()) {
    cfg.caption_font_name = state.captionFontName.trim()
  }
  const sizeV = clampInt(state.captionFontSizeVertical, 0, 200, 0)
  const sizeS = clampInt(state.captionFontSizeSquare, 0, 200, 0)
  const sizeL = clampInt(state.captionFontSizeLandscape, 0, 200, 0)
  if (sizeV > 0) cfg.caption_font_size_vertical = sizeV
  if (sizeS > 0) cfg.caption_font_size_square = sizeS
  if (sizeL > 0) cfg.caption_font_size_landscape = sizeL

  // With the Posting step hidden there is no way to opt in, so the job is
  // pinned to "publish nothing" rather than trusting leftover default state.
  if (!BETA_HIDDEN_JOB_STEPS.includes("Posting") && state.autoPost) {
    cfg.post_enabled_platforms = state.platforms.join(",")
    cfg.post_dry_run = state.postDryRun
  } else {
    cfg.post_enabled_platforms = ""
    cfg.post_dry_run = true
  }
  return JSON.stringify(cfg)
}

function clampInt(raw: string, lo: number, hi: number, fallback: number): number {
  const n = parseInt(raw, 10)
  if (Number.isNaN(n)) return fallback
  return Math.min(hi, Math.max(lo, n))
}

function clampNum(raw: string, lo: number, hi: number, fallback: number): number {
  const n = parseFloat(raw)
  if (Number.isNaN(n)) return fallback
  return Math.min(hi, Math.max(lo, n))
}

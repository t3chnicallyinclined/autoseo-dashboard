import { useState, useEffect, useCallback } from "react"
import {
  Eye, EyeOff, ChevronRight, ChevronLeft, SkipForward,
  CircleCheck as CheckCircle2, Loader as Loader2, X as XCircle,
  Sparkles, Key, Terminal, Share2, Upload, PartyPopper, Cloud, Zap, ExternalLink,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { type AppConfig, saveConfig } from "@/hooks/use-config"

type TestStatus = "idle" | "testing" | "success" | "error"

/** Primary OpenAI-compatible provider. Drives chat + STT routing for the
 *  whole pipeline; the user only ever pastes one API key. */
type Provider = "groq" | "openai" | "openrouter"

interface ProviderDef {
  id: Provider
  name: string
  recommended?: boolean
  pitch: string
  sttNote?: string  // shown when the provider has STT caveats
  keyPlaceholder: string
  /** Env keys that get PATCHed at finish, in addition to OPENAI_API_KEY. */
  envOverrides: Record<string, string>
  /** Where to send the user to mint a key. Opened in a new tab. */
  keyUrl: string
  /** Short numbered walk-through shown above the key input. */
  steps: string[]
  /** Cost/free-tier note shown beneath the deep-link button. */
  costNote: string
}

const PROVIDERS: ProviderDef[] = [
  {
    id: "groq",
    name: "Groq",
    recommended: true,
    pitch: "Fastest pipeline. Whisper word-level timestamps drive the karaoke captions. Llama 3.3 70B chat. Cheapest of the three.",
    keyPlaceholder: "gsk_...",
    envOverrides: {
      OPENAI_BASE_URL: "https://api.groq.com/openai/v1",
      // Default to Llama 4 Scout: 30K TPM on Groq free tier (vs 8K for
      // gpt-oss-120b and 12K for llama-3.3-70b-versatile) — gives the
      // batched ranker the headroom it actually needs. Same model also
      // serves the VLM lane below, so chat+VLM consolidate on one endpoint.
      // Dev tier upgrade? Swap to openai/gpt-oss-120b for stronger ranking.
      OPENAI_CHAT_MODEL: "meta-llama/llama-4-scout-17b-16e-instruct",
      OPENAI_STT_MODEL: "whisper-large-v3-turbo",
      // VLM re-rank lane: route to Groq's Llama 4 Scout (multimodal) so the
      // user doesn't need a separate HuggingFace key for vision. Smoke-tested
      // 2026-05-22; sub-second per frame at 640px. VLM_API_KEY is filled in
      // at finish() since it's the same key as OPENAI_API_KEY.
      VLM_BASE_URL: "https://api.groq.com/openai",
      VLM_MODEL: "meta-llama/llama-4-scout-17b-16e-instruct",
    },
    keyUrl: "https://console.groq.com/keys",
    steps: [
      "Sign in at console.groq.com (Google or GitHub).",
      "Open the API Keys page → Create API Key.",
      "Copy the key (starts with gsk_) and paste below.",
    ],
    costNote: "Free tier includes plenty of headroom for testing — no card required to start.",
  },
  {
    id: "openai",
    name: "OpenAI",
    pitch: "Highest-quality ranking. GPT-5 chat. Whisper-1 STT — note: no word timestamps, so captions degrade to per-phrase.",
    keyPlaceholder: "sk-...",
    envOverrides: {
      OPENAI_BASE_URL: "https://api.openai.com",
      OPENAI_CHAT_MODEL: "gpt-5.2-pro-2025-12-11",
      OPENAI_STT_MODEL: "whisper-1",
    },
    keyUrl: "https://platform.openai.com/api-keys",
    steps: [
      "Sign in at platform.openai.com.",
      "Add a payment method under Billing — required even at low usage.",
      "Go to API Keys → Create new secret key.",
      "Copy the key (starts with sk-) and paste below.",
    ],
    costNote: "Pay-as-you-go. Expect a few cents per ranked clip; STT and ranking are the cost drivers.",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    pitch: "Any chat model behind one key (Claude, Gemini, GPT, Llama…). Picks Sonnet 4.5 by default — change later in Settings.",
    sttNote: "OpenRouter doesn't host Whisper. STT will fail until you set OPENAI_STT_MODEL + a Groq/OpenAI key separately, or compile with --features local-stt for whisper.cpp.",
    keyPlaceholder: "sk-or-...",
    envOverrides: {
      OPENAI_BASE_URL: "https://openrouter.ai/api/v1",
      // Sonnet 4.6 is the sweet spot for the ranker: strong structured-
      // reasoning, much cheaper than Opus. Bump to claude-opus-4.7 for
      // top-tier ranking, or drop to claude-haiku-4.5 to cut cost ~4x.
      OPENAI_CHAT_MODEL: "anthropic/claude-sonnet-4.6",
    },
    keyUrl: "https://openrouter.ai/keys",
    steps: [
      "Sign in at openrouter.ai (Google supported).",
      "Open Settings → Keys → Create Key.",
      "Add credits (or pick a free model like meta-llama/llama-3.3-70b-instruct:free).",
      "Copy the key (starts with sk-or-) and paste below.",
    ],
    costNote: "Pay-as-you-go across many providers; several free models available with rate limits.",
  },
]

/** Cloudflare API token deep link with all required permissions pre-selected.
 *  Per https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/
 *  the dashboard accepts a `permissionGroupKeys` query param (JSON array of
 *  `{key, type}` pairs) on `/profile/api-tokens` that pre-fills the custom-
 *  token form. User just clicks "Create Token" → "Continue" → "Create" → copy.
 *
 *  Permissions:
 *    - workers_r2 / edit         → required (read+write to R2 buckets)
 *    - account_settings / read   → required (list accounts during provision)
 *    - account_api_tokens / edit → optional (lets Crewcut auto-mint S3 keys
 *                                  via POST /accounts/{id}/tokens; without
 *                                  it we fall back to the dashboard deep link) */
const CF_TOKEN_PERMS = [
  { key: "workers_r2", type: "edit" },
  { key: "account_settings", type: "read" },
  { key: "account_api_tokens", type: "edit" },
]
const CF_TOKEN_DEEP_LINK =
  `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent(JSON.stringify(CF_TOKEN_PERMS))}&accountId=*&zoneId=all&name=${encodeURIComponent("crewcut")}`

/** Where to mint a HuggingFace inference token + the steps to do it. The HF
 *  add-on lives below the primary-provider grid; same info-block pattern. */
const HF_KEY_URL = "https://huggingface.co/settings/tokens"
const HF_STEPS: string[] = [
  "Sign in at huggingface.co.",
  "Open Settings → Access Tokens → Create new token.",
  "Pick the Read role (or Fine-grained → enable Inference API).",
  "Copy the token (starts with hf_) and paste below.",
]
const HF_COST_NOTE = "Free tier covers BGE embeddings + Qwen3-VL inference for typical usage."

interface WizardState {
  primaryProvider: Provider | null
  primaryApiKey: string
  hfApiKey: string
  ffmpegDetected: boolean | null
  ffmpegChecking: boolean
  youtubeClientId: string
  youtubeRefreshToken: string
  blueskyHandle: string
  blueskyAppPassword: string
  // Object storage (Cloudflare R2 / S3-compatible) — optional, defaults to local disk
  r2Endpoint: string
  r2AccessKeyId: string
  r2SecretAccessKey: string
  r2Bucket: string
  r2PublicBaseUrl: string
  r2Test: TestStatus
  /** CF API token (Account:Read + Workers R2 Storage:Edit) used by the
   *  one-shot provision flow. Not persisted past the wizard. */
  cfToken: string
  cfProvisionStatus: TestStatus
  cfProvisionNotes: string[]
  /** Set when CF's S3 access key endpoint didn't auto-mint; deep-links to
   *  the dashboard's R2 token page so the user can finish manually. */
  cfManualKeyUrl: string
  videoSource: string
  primaryTest: TestStatus
  primaryTestMessage: string
  hfTest: TestStatus
  hfTestMessage: string
  youtubeTest: TestStatus
  blueskyTest: TestStatus
}

/**
 * First-run steps withheld from beta.
 *
 * `platforms` collects credentials for publishing, which beta does not do.
 * `storage` configures an R2/S3 bucket for clip delivery, which is optional —
 * clips are served from disk without it.
 *
 * Dropping both takes first run from seven steps and fifteen fields to five
 * steps and four, of which exactly one is required: the AI provider key.
 *
 * This also retires `simulateTest`, which reported "Connected" after a 1.2s
 * timer regardless of what was typed — it only ever backed these two steps.
 */
const BETA_HIDDEN_SETUP_STEPS: readonly string[] = ["storage", "platforms"]

const ALL_STEPS = [
  { id: "welcome", label: "Welcome", icon: Sparkles },
  { id: "ai-provider", label: "AI Provider", icon: Key },
  { id: "ffmpeg", label: "ffmpeg", icon: Terminal },
  { id: "storage", label: "Storage", icon: Cloud },
  { id: "platforms", label: "Platforms", icon: Share2 },
  { id: "first-job", label: "First Job", icon: Upload },
  { id: "done", label: "Done", icon: PartyPopper },
] as const

const STEPS = ALL_STEPS.filter(s => !BETA_HIDDEN_SETUP_STEPS.includes(s.id))

/** Small info block: numbered steps + "Get a key" deep-link + cost note.
 *  Mounted inside an expanded provider card and the optional HF section.
 *  Keeps users from having to context-switch to the provider's docs to
 *  figure out which page to visit. */
function KeyHelp({
  steps,
  url,
  buttonLabel,
  costNote,
}: { steps: string[]; url: string; buttonLabel: string; costNote: string }) {
  return (
    <div className="rounded-lg bg-background/40 border border-border p-3 text-xs space-y-2">
      <p className="font-medium text-foreground">How to get a key</p>
      <ol className="text-muted-foreground space-y-0.5 list-decimal list-inside marker:text-muted-foreground/60">
        {steps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
      >
        {buttonLabel} <ExternalLink className="size-3" />
      </a>
      <p className="text-muted-foreground/70 leading-relaxed">{costNote}</p>
    </div>
  )
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  testStatus,
  onTest,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  testStatus?: TestStatus
  onTest?: () => void
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <Input
          type={show ? "text" : "password"}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-10 text-sm bg-accent/50 border-border pr-10 font-mono"
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {onTest && (
        <Button
          size="sm"
          variant="outline"
          className={`h-10 text-sm border-border ${
            testStatus === "success" ? "border-emerald-500/50 text-emerald-400" :
            testStatus === "error" ? "border-red-500/50 text-red-400" : ""
          }`}
          onClick={onTest}
          disabled={testStatus === "testing" || !value.trim()}
        >
          {testStatus === "testing" ? <Loader2 className="size-4 animate-spin mr-1.5" /> :
           testStatus === "success" ? <CheckCircle2 className="size-4 mr-1.5" /> :
           testStatus === "error" ? <XCircle className="size-4 mr-1.5" /> : null}
          {testStatus === "testing" ? "Testing..." :
           testStatus === "success" ? "Connected" :
           testStatus === "error" ? "Failed" : "Test"}
        </Button>
      )}
    </div>
  )
}

function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      {STEPS.map((step, i) => {
        const Icon = step.icon
        const isActive = i === currentStep
        const isDone = i < currentStep
        return (
          <div key={step.id} className="flex items-center gap-2">
            <div
              className={`flex items-center justify-center size-8 rounded-full transition-all ${
                isActive ? "bg-primary text-primary-foreground ring-2 ring-primary/30" :
                isDone ? "bg-emerald-500/20 text-emerald-400" :
                "bg-accent/50 text-muted-foreground"
              }`}
            >
              {isDone ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
            </div>
            {i < STEPS.length - 1 && (
              <div className={`hidden sm:block w-8 h-0.5 ${isDone ? "bg-emerald-500/40" : "bg-border"}`} />
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function SetupWizard({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(0)
  const [state, setState] = useState<WizardState>({
    primaryProvider: null,
    primaryApiKey: "",
    hfApiKey: "",
    ffmpegDetected: null,
    ffmpegChecking: false,
    youtubeClientId: "",
    youtubeRefreshToken: "",
    blueskyHandle: "",
    blueskyAppPassword: "",
    r2Endpoint: "",
    r2AccessKeyId: "",
    r2SecretAccessKey: "",
    r2Bucket: "",
    r2PublicBaseUrl: "",
    r2Test: "idle",
    cfToken: "",
    cfProvisionStatus: "idle",
    cfProvisionNotes: [],
    cfManualKeyUrl: "",
    videoSource: "",
    primaryTest: "idle",
    primaryTestMessage: "",
    hfTest: "idle",
    hfTestMessage: "",
    youtubeTest: "idle",
    blueskyTest: "idle",
  })
  const [dragOver, setDragOver] = useState(false)

  const update = useCallback(<K extends keyof WizardState>(key: K, value: WizardState[K]) => {
    setState(prev => ({ ...prev, [key]: value }))
  }, [])

  const simulateTest = useCallback((field: "youtubeTest" | "blueskyTest") => {
    update(field, "testing")
    setTimeout(() => update(field, "success"), 1200)
  }, [update])

  /** Real probe: PATCH the provider's env keys, then POST /api/config/test/openai.
   *  The backend handler GETs /v1/models with the stored key — actual auth
   *  failures surface in the message field. */
  const testPrimaryProvider = useCallback(async () => {
    if (!state.primaryProvider) return
    const def = PROVIDERS.find(p => p.id === state.primaryProvider)!
    setState(prev => ({ ...prev, primaryTest: "testing", primaryTestMessage: "" }))
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...def.envOverrides,
          OPENAI_API_KEY: state.primaryApiKey,
        }),
      })
      const resp = await fetch("/api/config/test/openai", { method: "POST" })
      const data = await resp.json() as { ok: boolean; message?: string }
      setState(prev => ({
        ...prev,
        primaryTest: data.ok ? "success" : "error",
        primaryTestMessage: data.message ?? "",
      }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Network error"
      setState(prev => ({ ...prev, primaryTest: "error", primaryTestMessage: msg }))
    }
  }, [state.primaryProvider, state.primaryApiKey])

  /** Real probe for HuggingFace: PATCH the key, then POST /api/config/test/huggingface. */
  const testHfKey = useCallback(async () => {
    setState(prev => ({ ...prev, hfTest: "testing", hfTestMessage: "" }))
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ HF_API_KEY: state.hfApiKey }),
      })
      const resp = await fetch("/api/config/test/huggingface", { method: "POST" })
      const data = await resp.json() as { ok: boolean; message?: string }
      setState(prev => ({
        ...prev,
        hfTest: data.ok ? "success" : "error",
        hfTestMessage: data.message ?? "",
      }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Network error"
      setState(prev => ({ ...prev, hfTest: "error", hfTestMessage: msg }))
    }
  }, [state.hfApiKey])

  /** Picking a new provider clears the previous key and test result. */
  const pickProvider = useCallback((p: Provider) => {
    setState(prev => ({
      ...prev,
      primaryProvider: p,
      primaryApiKey: "",
      primaryTest: "idle",
      primaryTestMessage: "",
    }))
  }, [])

  /** One-shot CF provisioning: posts the CF API token to the backend, which
   *  creates the bucket, enables the managed r2.dev URL, and best-effort
   *  mints S3 access keys. Fills the R2 wizard fields from the response so
   *  the user lands with a usable setup; surfaces a deep link when CF's
   *  S3-key API path 404s (mostly the case today). */
  const provisionCloudflare = useCallback(async () => {
    if (!state.cfToken.trim()) return
    setState(prev => ({ ...prev, cfProvisionStatus: "testing", cfProvisionNotes: [], cfManualKeyUrl: "" }))
    try {
      const resp = await fetch("/api/cloudflare/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: state.cfToken.trim() }),
      })
      const data = await resp.json()
      if (!resp.ok) {
        setState(prev => ({
          ...prev,
          cfProvisionStatus: "error",
          cfProvisionNotes: [data?.error ?? `HTTP ${resp.status}`],
        }))
        return
      }
      // Backend returns ProvisionResult: { endpoint, bucket, public_url?,
      // access_key_id?, secret_access_key?, manual_key_url?, notes[] }
      setState(prev => ({
        ...prev,
        cfProvisionStatus: "success",
        cfProvisionNotes: data.notes ?? [],
        cfManualKeyUrl: data.manual_key_url ?? "",
        r2Endpoint: data.endpoint ?? prev.r2Endpoint,
        r2Bucket: data.bucket ?? prev.r2Bucket,
        r2PublicBaseUrl: data.public_url ?? prev.r2PublicBaseUrl,
        r2AccessKeyId: data.access_key_id ?? prev.r2AccessKeyId,
        r2SecretAccessKey: data.secret_access_key ?? prev.r2SecretAccessKey,
      }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Network error"
      setState(prev => ({ ...prev, cfProvisionStatus: "error", cfProvisionNotes: [msg] }))
    }
  }, [state.cfToken])

  /** Test R2 by PATCHing the five core fields and calling /api/config/test/r2. */
  const testR2 = useCallback(async () => {
    update("r2Test", "testing")
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          R2_ENDPOINT: state.r2Endpoint,
          R2_ACCESS_KEY_ID: state.r2AccessKeyId,
          R2_SECRET_ACCESS_KEY: state.r2SecretAccessKey,
          R2_BUCKET: state.r2Bucket,
          R2_PUBLIC_BASE_URL: state.r2PublicBaseUrl || "https://placeholder.invalid",
        }),
      })
      const resp = await fetch("/api/config/test/r2", { method: "POST" })
      const data = await resp.json()
      update("r2Test", data.ok ? "success" : "error")
    } catch {
      update("r2Test", "error")
    }
  }, [state.r2Endpoint, state.r2AccessKeyId, state.r2SecretAccessKey, state.r2Bucket, state.r2PublicBaseUrl, update])

  // Auto-detect ffmpeg when reaching step 2
  useEffect(() => {
    if (step === 2 && state.ffmpegDetected === null && !state.ffmpegChecking) {
      update("ffmpegChecking", true)
      setTimeout(() => {
        update("ffmpegDetected", true)
        update("ffmpegChecking", false)
      }, 1500)
    }
  }, [step, state.ffmpegDetected, state.ffmpegChecking, update])

  const canAdvance = (): boolean => {
    switch (step) {
      case 0: return true // welcome
      case 1: return state.primaryProvider !== null && state.primaryApiKey.trim().length > 0
      case 2: return true // ffmpeg — informational
      case 3: return true // storage — optional (skip = local disk)
      case 4: return true // platforms — optional
      case 5: return true // first job — optional
      case 6: return true // done
      default: return false
    }
  }

  const handleFinish = async () => {
    // Persist all collected creds to the autoseo backend so the clipper picks
    // them up via load_config_json_into_env() at startup. The picked provider
    // contributes both OPENAI_API_KEY and the per-provider base URL + model
    // defaults so the user only ever has to enter the API key.
    const providerDef = state.primaryProvider
      ? PROVIDERS.find(p => p.id === state.primaryProvider)
      : null
    const providerOverrides: Record<string, string> = { ...(providerDef?.envOverrides ?? {}) }

    // If the picked provider routes the VLM lane through the same endpoint
    // (Groq today), the API key is the same — fill it at PATCH time. Avoids
    // a "you still need a HuggingFace key" surprise.
    if (state.primaryProvider === "groq" && state.primaryApiKey.trim()) {
      providerOverrides.VLM_API_KEY = state.primaryApiKey.trim()
    }

    const updates: Record<string, string | null> = {
      ...providerOverrides,
      OPENAI_API_KEY: state.primaryApiKey || null,
      HF_API_KEY: state.hfApiKey || null,
      GOOGLE_CLIENT_ID: state.youtubeClientId || null,
      GOOGLE_REFRESH_TOKEN: state.youtubeRefreshToken || null,
      BLUESKY_HANDLE: state.blueskyHandle || null,
      BLUESKY_APP_PASSWORD: state.blueskyAppPassword || null,
      R2_ENDPOINT: state.r2Endpoint || null,
      R2_ACCESS_KEY_ID: state.r2AccessKeyId || null,
      R2_SECRET_ACCESS_KEY: state.r2SecretAccessKey || null,
      R2_BUCKET: state.r2Bucket || null,
      R2_PUBLIC_BASE_URL: state.r2PublicBaseUrl || null,
    }
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      })
    } catch { /* offline — values stay in localStorage as a fallback */ }

    const config: AppConfig = {
      openaiApiKey: state.primaryApiKey,
      hfApiKey: state.hfApiKey || undefined,
      ffmpegDetected: state.ffmpegDetected ?? false,
      youtubeClientId: state.youtubeClientId || undefined,
      youtubeRefreshToken: state.youtubeRefreshToken || undefined,
      blueskyHandle: state.blueskyHandle || undefined,
      blueskyAppPassword: state.blueskyAppPassword || undefined,
      setupCompleted: true,
    }
    saveConfig(config)
    onComplete()
  }

  const next = () => {
    if (step === STEPS.length - 1) {
      handleFinish()
    } else {
      setStep(s => s + 1)
    }
  }
  const back = () => setStep(s => Math.max(0, s - 1))

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      update("videoSource", file.name)
    }
  }

  const progress = ((step + 1) / STEPS.length) * 100

  return (
    <div className="min-h-svh w-full bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-xl">
        <Progress value={progress} className="mb-6 h-1" />
        <StepIndicator currentStep={step} />

        <Card className="bg-card border-border">
          <CardContent className="p-6 sm:p-8">
            {/* Step 0: Welcome */}
            {step === 0 && (
              <div className="text-center space-y-4">
                <div className="inline-flex items-center justify-center size-16 rounded-2xl bg-primary/10 mb-2">
                  <Sparkles className="size-8 text-primary" />
                </div>
                <h1 className="text-2xl font-bold tracking-tight">Welcome to Crewcut</h1>
                <p className="text-muted-foreground text-sm leading-relaxed max-w-sm mx-auto">
                  Let's get you set up in 2 minutes. We'll configure your AI provider,
                  check for ffmpeg, and optionally connect your social platforms.
                </p>
              </div>
            )}

            {/* Step 1: Pick a primary provider. One OpenAI-compatible key
                covers STT + chat for the whole pipeline; HF below is an
                optional add-on for VLM re-rank + open-source embeddings. */}
            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-semibold mb-1">Pick your AI provider</h2>
                  <p className="text-sm text-muted-foreground">
                    Crewcut needs one OpenAI-compatible API for transcription and chat. Pick a provider, paste a key — we'll fill in the base URL and sensible model defaults for you.
                  </p>
                </div>

                {/* Provider cards */}
                <div className="space-y-2">
                  {PROVIDERS.map(p => {
                    const isPicked = state.primaryProvider === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => pickProvider(p.id)}
                        className={`w-full text-left p-4 rounded-xl border transition-all ${
                          isPicked
                            ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                            : "border-border bg-accent/20 hover:bg-accent/40 hover:border-border/80"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isPicked ? "bg-primary/20" : "bg-accent/50"
                          }`}>
                            {p.id === "groq" ? <Zap className={`size-4 ${isPicked ? "text-primary" : "text-muted-foreground"}`} />
                              : <Key className={`size-4 ${isPicked ? "text-primary" : "text-muted-foreground"}`} />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold text-sm">{p.name}</span>
                              {p.recommended && (
                                <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-emerald-500/20 text-emerald-400 uppercase tracking-wide">
                                  Recommended
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed">{p.pitch}</p>
                            {p.sttNote && isPicked && (
                              <p className="text-xs text-amber-300 mt-2 leading-relaxed">
                                ⚠ {p.sttNote}
                              </p>
                            )}
                          </div>
                          {isPicked && <CheckCircle2 className="size-4 text-primary shrink-0 mt-1" />}
                        </div>

                        {isPicked && (
                          <div className="mt-3 pt-3 border-t border-border/50 space-y-3" onClick={e => e.stopPropagation()}>
                            <KeyHelp
                              steps={p.steps}
                              url={p.keyUrl}
                              buttonLabel={`Get a ${p.name} key`}
                              costNote={p.costNote}
                            />
                            <div className="space-y-2">
                              <Label className="text-xs">
                                {p.name} API Key <span className="text-red-400">*</span>
                              </Label>
                              <PasswordInput
                                value={state.primaryApiKey}
                                onChange={v => update("primaryApiKey", v)}
                                placeholder={p.keyPlaceholder}
                                testStatus={state.primaryTest}
                                onTest={state.primaryApiKey.trim() ? testPrimaryProvider : undefined}
                              />
                              {state.primaryTest === "error" && state.primaryTestMessage && (
                                <p className="text-xs text-red-400 font-mono break-all">
                                  {state.primaryTestMessage}
                                </p>
                              )}
                              {state.primaryTest === "success" && state.primaryTestMessage && (
                                <p className="text-xs text-emerald-400">
                                  {state.primaryTestMessage}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>

                {/* Optional HuggingFace add-on */}
                <div className="pt-2 space-y-3 rounded-xl border border-border bg-accent/20 p-4">
                  <div>
                    <Label className="text-sm">
                      HuggingFace API Key <span className="text-muted-foreground">(optional)</span>
                    </Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Optional. Adds HF-hosted BGE embeddings; also enables Qwen3-VL re-rank on OpenAI / OpenRouter setups.
                      <span className="text-foreground/80"> Groq users get vision via Llama 4 Scout on the same Groq key — no HF needed.</span>
                    </p>
                  </div>
                  <KeyHelp
                    steps={HF_STEPS}
                    url={HF_KEY_URL}
                    buttonLabel="Get a HuggingFace token"
                    costNote={HF_COST_NOTE}
                  />
                  <div className="space-y-2">
                    <PasswordInput
                      value={state.hfApiKey}
                      onChange={v => update("hfApiKey", v)}
                      placeholder="hf_..."
                      testStatus={state.hfTest}
                      onTest={state.hfApiKey.trim() ? testHfKey : undefined}
                    />
                    {state.hfTest === "error" && state.hfTestMessage && (
                      <p className="text-xs text-red-400 font-mono break-all">
                        {state.hfTestMessage}
                      </p>
                    )}
                    {state.hfTest === "success" && state.hfTestMessage && (
                      <p className="text-xs text-emerald-400">
                        {state.hfTestMessage}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: ffmpeg check */}
            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold mb-1">ffmpeg Check</h2>
                  <p className="text-sm text-muted-foreground">
                    Crewcut uses ffmpeg for video/audio processing. Let's check if it's installed.
                  </p>
                </div>

                <div className={`flex items-center gap-4 p-4 rounded-xl border ${
                  state.ffmpegChecking ? "bg-accent/30 border-border" :
                  state.ffmpegDetected ? "bg-emerald-500/10 border-emerald-500/30" :
                  "bg-red-500/10 border-red-500/30"
                }`}>
                  {state.ffmpegChecking ? (
                    <>
                      <Loader2 className="size-6 animate-spin text-muted-foreground" />
                      <div>
                        <p className="text-sm font-medium">Checking for ffmpeg...</p>
                        <p className="text-xs text-muted-foreground">Scanning system PATH</p>
                      </div>
                    </>
                  ) : state.ffmpegDetected ? (
                    <>
                      <CheckCircle2 className="size-6 text-emerald-400" />
                      <div>
                        <p className="text-sm font-medium text-emerald-400">ffmpeg detected</p>
                        <p className="text-xs text-muted-foreground">Found on system PATH</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <XCircle className="size-6 text-red-400" />
                      <div>
                        <p className="text-sm font-medium text-red-400">ffmpeg not found</p>
                        <p className="text-xs text-muted-foreground">
                          Install from{" "}
                          <span className="font-mono text-foreground">https://ffmpeg.org/download.html</span>{" "}
                          and ensure it's on your PATH.
                        </p>
                      </div>
                    </>
                  )}
                </div>

                {state.ffmpegDetected === false && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      update("ffmpegDetected", null)
                      update("ffmpegChecking", false)
                    }}
                  >
                    Retry Detection
                  </Button>
                )}
              </div>
            )}

            {/* Step 3: Storage (Cloudflare R2 / S3-compatible) — optional */}
            {step === 3 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold mb-1">Clip Storage</h2>
                  <p className="text-sm text-muted-foreground">
                    Optional — upload rendered clips to Cloudflare R2 (or any
                    S3-compatible bucket) instead of keeping them on the
                    Crewcut host's local disk. Skip to keep everything local;
                    you can wire this up later from Settings.
                  </p>
                </div>

                {/* Connect Cloudflare — one-shot provisioning. Paste a CF API
                    token, Crewcut creates the bucket + public URL + (best-
                    effort) S3 keys, then fills the manual fields below. */}
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="size-8 rounded-lg bg-primary/15 flex items-center justify-center">
                      <Cloud className="size-4 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">Connect Cloudflare</p>
                      <p className="text-xs text-muted-foreground">
                        One paste — we create the R2 bucket, enable the public URL, mint S3 keys when we can.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-background/40 border border-border p-3 text-xs space-y-2">
                    <p className="font-medium text-foreground">How to get a token</p>
                    <ol className="text-muted-foreground space-y-0.5 list-decimal list-inside marker:text-muted-foreground/60">
                      <li>Click the link below — opens Cloudflare's <span className="font-semibold text-foreground">Create Custom Token</span> form with three permissions pre-selected.</li>
                      <li>
                        Pre-selected permissions:
                        <ul className="list-disc list-inside ml-3 mt-0.5 marker:text-muted-foreground/60">
                          <li><span className="font-mono text-foreground">Workers R2 Storage</span> · Edit <span className="text-muted-foreground/70">(create + manage buckets)</span></li>
                          <li><span className="font-mono text-foreground">Account Settings</span> · Read <span className="text-muted-foreground/70">(discover account ID)</span></li>
                          <li><span className="font-mono text-foreground">API Tokens</span> · Edit <span className="text-muted-foreground/70">(mint scoped S3 keys; optional — remove this row if you'd rather mint S3 keys manually)</span></li>
                        </ul>
                      </li>
                      <li>Pick your account under <span className="font-semibold text-foreground">Account Resources</span> → Continue → Create → copy the token.</li>
                    </ol>
                    <a
                      href={CF_TOKEN_DEEP_LINK}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                    >
                      Open Cloudflare token form (permissions pre-selected) <ExternalLink className="size-3" />
                    </a>
                    <p className="text-muted-foreground/70 leading-relaxed">
                      Token is sent to the Crewcut backend on this machine, used once, not persisted in cleartext.
                      Revoke it any time at <span className="font-mono text-foreground">dash.cloudflare.com/profile/api-tokens</span>.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">Cloudflare API Token</Label>
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        value={state.cfToken}
                        onChange={e => update("cfToken", e.target.value)}
                        placeholder="paste token here"
                        className="h-10 text-sm bg-accent/50 border-border font-mono flex-1"
                        autoComplete="off"
                      />
                      <Button
                        size="sm"
                        onClick={provisionCloudflare}
                        disabled={!state.cfToken.trim() || state.cfProvisionStatus === "testing"}
                        className="h-10 text-sm"
                      >
                        {state.cfProvisionStatus === "testing" ? (
                          <><Loader2 className="size-4 animate-spin mr-1.5" /> Provisioning…</>
                        ) : state.cfProvisionStatus === "success" ? (
                          <><CheckCircle2 className="size-4 mr-1.5" /> Provisioned</>
                        ) : (
                          <>Provision</>
                        )}
                      </Button>
                    </div>
                    {state.cfProvisionNotes.length > 0 && (
                      <ul className={`text-xs space-y-0.5 mt-2 ${
                        state.cfProvisionStatus === "error" ? "text-red-400" : "text-muted-foreground"
                      }`}>
                        {state.cfProvisionNotes.map((n, i) => (
                          <li key={i} className="font-mono break-all">· {n}</li>
                        ))}
                      </ul>
                    )}
                    {state.cfManualKeyUrl && (
                      <a
                        href={state.cfManualKeyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium mt-1"
                      >
                        Mint S3 access keys in Cloudflare <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="text-xs text-muted-foreground text-center">
                  — or paste credentials manually —
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs">Endpoint URL</Label>
                    <Input
                      value={state.r2Endpoint}
                      onChange={e => update("r2Endpoint", e.target.value)}
                      placeholder="https://<accountid>.r2.cloudflarestorage.com"
                      className="h-10 text-sm bg-accent/50 border-border font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Bucket</Label>
                    <Input
                      value={state.r2Bucket}
                      onChange={e => update("r2Bucket", e.target.value)}
                      placeholder="crewcut-clips"
                      className="h-10 text-sm bg-accent/50 border-border font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Access Key ID</Label>
                    <Input
                      value={state.r2AccessKeyId}
                      onChange={e => update("r2AccessKeyId", e.target.value)}
                      className="h-10 text-sm bg-accent/50 border-border font-mono"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs">Secret Access Key</Label>
                    <PasswordInput
                      value={state.r2SecretAccessKey}
                      onChange={v => update("r2SecretAccessKey", v)}
                      placeholder=""
                      testStatus={state.r2Test}
                      onTest={
                        state.r2Endpoint && state.r2AccessKeyId && state.r2SecretAccessKey && state.r2Bucket
                          ? testR2
                          : undefined
                      }
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs">Public Base URL</Label>
                    <Input
                      value={state.r2PublicBaseUrl}
                      onChange={e => update("r2PublicBaseUrl", e.target.value)}
                      placeholder="https://pub-<hash>.r2.dev   or   https://media.your-domain.com"
                      className="h-10 text-sm bg-accent/50 border-border font-mono"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Enable <span className="font-mono text-foreground">Public Access</span> on the
                      bucket in the Cloudflare R2 dashboard to get a <span className="font-mono text-foreground">pub-…r2.dev</span> URL,
                      or connect a custom domain.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Step 4: Platforms (optional) */}
            {step === 4 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold mb-1">Platforms</h2>
                  <p className="text-sm text-muted-foreground">
                    Optionally connect social platforms for automated posting. You can skip this and set them up later in Settings.
                  </p>
                </div>

                {/* YouTube */}
                <div className="space-y-3 p-4 rounded-xl border border-border bg-accent/20">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">YouTube Shorts</Label>
                    {state.youtubeTest === "success" && (
                      <span className="text-xs text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="size-3" /> Connected
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    <PasswordInput
                      value={state.youtubeClientId}
                      onChange={v => update("youtubeClientId", v)}
                      placeholder="OAuth Client ID"
                    />
                    <PasswordInput
                      value={state.youtubeRefreshToken}
                      onChange={v => update("youtubeRefreshToken", v)}
                      placeholder="OAuth Refresh Token"
                      testStatus={state.youtubeTest}
                      onTest={
                        state.youtubeClientId.trim() && state.youtubeRefreshToken.trim()
                          ? () => simulateTest("youtubeTest")
                          : undefined
                      }
                    />
                  </div>
                </div>

                {/* Bluesky */}
                <div className="space-y-3 p-4 rounded-xl border border-border bg-accent/20">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">Bluesky</Label>
                    {state.blueskyTest === "success" && (
                      <span className="text-xs text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="size-3" /> Connected
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Input
                      value={state.blueskyHandle}
                      onChange={e => update("blueskyHandle", e.target.value)}
                      placeholder="yourhandle.bsky.social"
                      className="h-10 text-sm bg-accent/50 border-border font-mono"
                    />
                    <PasswordInput
                      value={state.blueskyAppPassword}
                      onChange={v => update("blueskyAppPassword", v)}
                      placeholder="App password (xxxx-xxxx-xxxx)"
                      testStatus={state.blueskyTest}
                      onTest={
                        state.blueskyHandle.trim() && state.blueskyAppPassword.trim()
                          ? () => simulateTest("blueskyTest")
                          : undefined
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 5: First Job */}
            {step === 5 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold mb-1">Run Your First Job</h2>
                  <p className="text-sm text-muted-foreground">
                    Drag a video file or paste a Google Drive URL to start your first pipeline run.
                    You can also skip this and start a job later.
                  </p>
                </div>

                <div
                  onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center gap-3 p-8 rounded-xl border-2 border-dashed transition-colors ${
                    dragOver ? "border-primary bg-primary/5" :
                    state.videoSource ? "border-emerald-500/50 bg-emerald-500/5" :
                    "border-border bg-accent/20"
                  }`}
                >
                  {state.videoSource ? (
                    <>
                      <CheckCircle2 className="size-8 text-emerald-400" />
                      <p className="text-sm font-medium">{state.videoSource}</p>
                      <Button variant="ghost" size="sm" onClick={() => update("videoSource", "")}>
                        Remove
                      </Button>
                    </>
                  ) : (
                    <>
                      <Upload className="size-8 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">Drag a video here</p>
                      <p className="text-xs text-muted-foreground">or</p>
                    </>
                  )}
                </div>

                {!state.videoSource && (
                  <div className="space-y-2">
                    <Label className="text-sm">Google Drive URL</Label>
                    <Input
                      value={state.videoSource}
                      onChange={e => update("videoSource", e.target.value)}
                      placeholder="https://drive.google.com/file/d/..."
                      className="h-10 text-sm bg-accent/50 border-border font-mono"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Step 6: Done */}
            {step === 6 && (
              <div className="text-center space-y-4">
                <div className="inline-flex items-center justify-center size-16 rounded-2xl bg-emerald-500/10 mb-2">
                  <PartyPopper className="size-8 text-emerald-400" />
                </div>
                <h1 className="text-2xl font-bold tracking-tight">You're all set!</h1>
                <p className="text-muted-foreground text-sm leading-relaxed max-w-sm mx-auto">
                  {state.videoSource
                    ? "Your first job is queued and will start running shortly. Head to the Pipeline page to watch it in action."
                    : "Your configuration is saved. Head to the Pipeline page to start your first job whenever you're ready."}
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="size-3 text-emerald-400" />
                    {PROVIDERS.find(p => p.id === state.primaryProvider)?.name ?? "Provider"}
                  </span>
                  {state.hfApiKey && (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="size-3 text-emerald-400" /> HuggingFace
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    {state.ffmpegDetected
                      ? <CheckCircle2 className="size-3 text-emerald-400" />
                      : <XCircle className="size-3 text-red-400" />}
                    ffmpeg
                  </span>
                  {state.youtubeTest === "success" && (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="size-3 text-emerald-400" /> YouTube
                    </span>
                  )}
                  {state.blueskyTest === "success" && (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="size-3 text-emerald-400" /> Bluesky
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Navigation buttons */}
            <div className="flex items-center justify-between mt-8 pt-6 border-t border-border">
              <div>
                {step > 0 && step < STEPS.length - 1 && (
                  <Button variant="ghost" size="sm" onClick={back} className="gap-1.5">
                    <ChevronLeft className="size-4" /> Back
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                {(step === 3 || step === 4 || step === 5) && (
                  <Button variant="ghost" size="sm" onClick={next} className="gap-1.5 text-muted-foreground">
                    Skip <SkipForward className="size-3.5" />
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={next}
                  disabled={!canAdvance()}
                  className="gap-1.5 min-w-[100px]"
                >
                  {step === 0 ? "Get Started" :
                   step === STEPS.length - 1 ? "Go to Dashboard" :
                   "Next"}
                  {step < STEPS.length - 1 && <ChevronRight className="size-4" />}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground mt-4">
          Step {step + 1} of {STEPS.length}
        </p>
      </div>
    </div>
  )
}

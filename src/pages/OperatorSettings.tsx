import { useEffect, useMemo, useState } from "react"
import { Check, Loader2, Lock, LogOut, Compass } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FontPicker } from "@/components/FontPicker"
import { toast } from "sonner"
import { clearToken, withAuthHeaders } from "@/lib/auth"
import { useCostData } from "@/api/hooks"

/**
 * Settings for someone who runs clips, not servers.
 *
 * The full Settings page is a developer's control panel: API keys, model
 * endpoints, encoder presets, storage credentials. On a hosted install every
 * one of those is fixed by the server, and the fields that looked editable
 * changed nothing. This page keeps only the decisions an editor makes — how
 * many clips, how long, which shapes, how captions look, whether the camera
 * follows the speaker — in their words, and says plainly when something is
 * set by the administrator.
 *
 * Values come from `settings` on /api/config: what the next job will actually
 * use, not only what was once saved. Saving sends only what changed.
 */

interface SettingView { value: string | null; locked: boolean; secret: boolean }
type Settings = Record<string, SettingView>

const RATIOS = [
  { id: "9x16", label: "9:16", hint: "Shorts, Reels, TikTok" },
  { id: "1x1", label: "1:1", hint: "Feed posts" },
  { id: "16x9", label: "16:9", hint: "YouTube, X, LinkedIn" },
]

const PRESETS = [
  { id: "classic", label: "Classic", hint: "The original look." },
  { id: "bold", label: "Bold", hint: "Heavy outline, few words, spoken word lit in yellow." },
  { id: "pop", label: "Pop", hint: "Maximum contrast, two words at a time." },
  { id: "clean", label: "Clean", hint: "No word highlight, longer lines. Reads as serious." },
  { id: "minimal", label: "Minimal", hint: "Small and low. The footage is the point." },
]

const AUDIENCES = [
  { id: "broad", label: "New viewers", hint: "Clips must make sense to someone who has never seen the show." },
  { id: "core", label: "Existing fans", hint: "Inside jokes and running bits are fine." },
  { id: "growth", label: "Both", hint: "An accessible hook with a payoff fans will get." },
]

const SIZE_KEYS = [
  { ratio: "9:16", body: "CAPTION_FONT_SIZE_VERTICAL", hook: "CAPTION_OVERLAY_FONT_SIZE_VERTICAL" },
  { ratio: "1:1", body: "CAPTION_FONT_SIZE_SQUARE", hook: "CAPTION_OVERLAY_FONT_SIZE_SQUARE" },
  { ratio: "16:9", body: "CAPTION_FONT_SIZE_LANDSCAPE", hook: "CAPTION_OVERLAY_FONT_SIZE_LANDSCAPE" },
]

function LockedNote() {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      <Lock className="size-3" /> Set by your administrator
    </span>
  )
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        <div className="text-[13px]">{title}</div>
        {hint && <p className="text-[11.5px] text-muted-foreground mt-0.5 max-w-[60ch]">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Choice<T extends { id: string; label: string; hint: string }>({ options, value, onChange, disabled }: {
  options: T[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
      {options.map(o => {
        const on = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(o.id)}
            className={`text-left rounded-lg border p-2.5 transition-colors disabled:opacity-60 ${
              on ? "border-primary bg-primary/10" : "border-border hover:bg-accent/40"
            }`}
          >
            <div className="text-[12.5px] font-medium flex items-center gap-1.5">
              {on && <Check className="size-3.5 text-primary" />}{o.label}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{o.hint}</div>
          </button>
        )
      })}
    </div>
  )
}

export default function OperatorSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [showSizes, setShowSizes] = useState(false)
  const { data: cost } = useCostData()

  const load = async () => {
    const r = await fetch("/api/config", withAuthHeaders())
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    setSettings(d.settings ?? {})
    setEdits({})
  }

  useEffect(() => {
    load().catch(() => setSettings({}))
  }, [])

  const val = (key: string, fallback = ""): string =>
    edits[key] ?? settings?.[key]?.value ?? fallback
  const bool = (key: string, fallback: boolean): boolean => {
    const v = val(key, String(fallback)).toLowerCase()
    return v === "true" || v === "1" || v === "yes" || v === "on"
  }
  const locked = (key: string) => !!settings?.[key]?.locked
  const set = (key: string, value: string) => setEdits(e => ({ ...e, [key]: value }))

  const changed = useMemo(() => Object.fromEntries(
    Object.entries(edits).filter(([k, v]) => (settings?.[k]?.value ?? "") !== v),
  ), [edits, settings])
  const dirty = Object.keys(changed).length > 0

  const formats = val("CLIP_RENDER_FORMATS", "9x16,1x1,16x9").split(",").map(s => s.trim()).filter(Boolean)
  const toggleRatio = (id: string) => {
    const next = formats.includes(id) ? formats.filter(f => f !== id) : [...formats, id]
    if (next.length === 0) { toast.error("Keep at least one shape."); return }
    // Stable order regardless of click order.
    set("CLIP_RENDER_FORMATS", RATIOS.map(r => r.id).filter(r => next.includes(r)).join(","))
  }

  const save = async () => {
    const min = Number(val("CLIP_MIN_SECS")), target = Number(val("CLIP_TARGET_SECS")), max = Number(val("CLIP_MAX_SECS"))
    if (!(min > 0 && min <= target && target <= max)) {
      toast.error("Clip length: shortest ≤ ideal ≤ longest, all above zero.")
      return
    }
    setSaving(true)
    try {
      const r = await fetch("/api/config", withAuthHeaders({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changed),
      }))
      if (!r.ok) throw new Error((await r.text()) || `HTTP ${r.status}`)
      const d = await r.json()
      setSettings(d.settings ?? {})
      setEdits({})
      toast.success("Saved. The next job uses these settings.")
    } catch (e) {
      toast.error(`Couldn't save: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  const signOut = () => {
    clearToken()
    window.location.reload()
  }

  if (!settings) {
    return (
      <div className="p-6 lg:p-8 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </div>
    )
  }

  const num = (key: string, fallback: string, props: { min: number; max: number; step?: number }) => (
    <Input
      type="number"
      {...props}
      value={val(key, fallback)}
      disabled={locked(key)}
      onChange={e => set(key, e.target.value)}
      className="h-8 w-20 text-[13px] font-mono"
    />
  )

  return (
    <div className="p-6 lg:p-8 max-w-[980px] space-y-4">
      <div className="flex items-start gap-5">
        <div className="flex-1">
          <h1 className="text-xl font-bold tracking-tight">Settings</h1>
          <p className="text-[13px] text-muted-foreground mt-1 max-w-[70ch]">
            How clips come out by default. Changes apply to the next job you start; each job can still
            override clip count and shapes in <span className="font-medium">New job</span>.
          </p>
        </div>
        <Button onClick={save} disabled={!dirty || saving} className="h-8 shrink-0 gap-1.5">
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : dirty ? null : <Check className="size-3.5" />}
          {dirty ? "Save" : "Saved"}
        </Button>
      </div>

      <Card className="bg-card border-border card-top-border">
        <CardHeader className="pb-1"><CardTitle className="text-sm">Clips</CardTitle></CardHeader>
        <CardContent className="divide-y divide-border">
          <Row title="Clips per episode" hint="How many of the best moments get cut and captioned.">
            {locked("CLIP_TOP_K") ? <LockedNote /> : num("CLIP_TOP_K", "10", { min: 1, max: 30 })}
          </Row>
          <Row title="Clip length (seconds)" hint="Shortest, ideal and longest. Short-form works best around 15–45 seconds.">
            <div className="flex items-center gap-1.5">
              {num("CLIP_MIN_SECS", "10", { min: 3, max: 180 })}
              <span className="text-muted-foreground text-xs">·</span>
              {num("CLIP_TARGET_SECS", "20", { min: 3, max: 180 })}
              <span className="text-muted-foreground text-xs">·</span>
              {num("CLIP_MAX_SECS", "30", { min: 3, max: 300 })}
            </div>
          </Row>
          <div className="py-2.5 space-y-2">
            <div className="text-[13px]">Shapes to make</div>
            <div className="flex flex-wrap gap-2">
              {RATIOS.map(r => {
                const on = formats.includes(r.id)
                return (
                  <button key={r.id} type="button" disabled={locked("CLIP_RENDER_FORMATS")}
                          onClick={() => toggleRatio(r.id)}
                          className={`rounded-lg border px-3 py-1.5 text-left transition-colors ${
                            on ? "border-primary bg-primary/10" : "border-border hover:bg-accent/40"}`}>
                    <div className="text-[12.5px] font-medium flex items-center gap-1.5">
                      {on && <Check className="size-3.5 text-primary" />}{r.label}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{r.hint}</div>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-muted-foreground">Each shape is a separate render, so fewer shapes finish sooner.</p>
          </div>
          <div className="py-2.5 space-y-2">
            <div className="text-[13px]">Who the clips are for</div>
            <Choice options={AUDIENCES} value={val("CLIP_AUDIENCE_MODE", "broad")}
                    onChange={v => set("CLIP_AUDIENCE_MODE", v)} disabled={locked("CLIP_AUDIENCE_MODE")} />
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Compass className="size-3" /> What each show should lean into or keep out lives in the Brief.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card border-border card-top-border">
        <CardHeader className="pb-1"><CardTitle className="text-sm">Captions</CardTitle></CardHeader>
        <CardContent className="divide-y divide-border">
          <Row title="Burn in captions" hint="Words on screen as they're spoken.">
            <Switch checked={bool("CAPTION_BURN_ENABLED", true)} disabled={locked("CAPTION_BURN_ENABLED")}
                    onCheckedChange={v => set("CAPTION_BURN_ENABLED", String(v))} />
          </Row>
          <Row title="Highlight each word as it's spoken">
            <Switch checked={!bool("CAPTION_DISABLE_KARAOKE", false)} disabled={locked("CAPTION_DISABLE_KARAOKE")}
                    onCheckedChange={v => set("CAPTION_DISABLE_KARAOKE", String(!v))} />
          </Row>
          <Row title="Hook headline" hint="A short line across the top for the first seconds of each clip.">
            <Switch checked={bool("CAPTION_HOOK_OVERLAY_ENABLED", true)} disabled={locked("CAPTION_HOOK_OVERLAY_ENABLED")}
                    onCheckedChange={v => set("CAPTION_HOOK_OVERLAY_ENABLED", String(v))} />
          </Row>
          <div className="py-2.5 space-y-2">
            <div className="text-[13px]">Style</div>
            <Choice options={PRESETS} value={val("CAPTION_PRESET", "classic")}
                    onChange={v => set("CAPTION_PRESET", v)} disabled={locked("CAPTION_PRESET")} />
          </div>
          <div className="py-2.5 space-y-2">
            <div className="text-[13px]">Font</div>
            <p className="text-[11px] text-muted-foreground">Leave empty to use the style's own font.</p>
            <FontPicker value={val("CAPTION_FONT_NAME", "")} onChange={f => set("CAPTION_FONT_NAME", f)} />
          </div>
          <div className="py-2.5">
            <button type="button" onClick={() => setShowSizes(s => !s)}
                    className="text-[12.5px] text-muted-foreground hover:text-foreground">
              {showSizes ? "Hide" : "Fine-tune"} text sizes
            </button>
            {showSizes && (
              <div className="mt-2 space-y-1.5">
                <p className="text-[11px] text-muted-foreground">In points. 0 = the style's own size.</p>
                <div className="grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-1.5 items-center max-w-sm">
                  <span />
                  <span className="text-[11px] text-muted-foreground">Captions</span>
                  <span className="text-[11px] text-muted-foreground">Hook headline</span>
                  {SIZE_KEYS.map(s => (
                    <div key={s.ratio} className="contents">
                      <span className="text-[12px] font-mono">{s.ratio}</span>
                      {num(s.body, "0", { min: 0, max: 200 })}
                      {num(s.hook, "0", { min: 0, max: 300 })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card border-border card-top-border">
        <CardHeader className="pb-1"><CardTitle className="text-sm">Camera</CardTitle></CardHeader>
        <CardContent>
          <Row title="Follow whoever is speaking"
               hint="Vertical and square clips pan to the person talking. Off keeps a fixed centre crop.">
            <Switch checked={bool("ASD_ENABLED", true)} disabled={locked("ASD_ENABLED")}
                    onCheckedChange={v => set("ASD_ENABLED", String(v))} />
          </Row>
        </CardContent>
      </Card>

      <Card className="bg-card border-border card-top-border">
        <CardHeader className="pb-1"><CardTitle className="text-sm">Spending</CardTitle></CardHeader>
        <CardContent className="space-y-1.5">
          {cost && typeof cost.total === "number" ? (
            <>
              <div className="text-[13px]">
                This month <span className="font-mono">${cost.total.toFixed(2)}</span>
                {cost.budget != null && <> of <span className="font-mono">${cost.budget.toFixed(2)}</span></>}
                {typeof cost.today === "number" && (
                  <span className="text-muted-foreground"> · today <span className="font-mono">${cost.today.toFixed(2)}</span></span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Every job's cost is on the Work page. The monthly budget is set by your administrator;
                once it's reached, new jobs wait until the 1st.
              </p>
            </>
          ) : (
            <p className="text-[12px] text-muted-foreground">Spending isn't available right now.</p>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border-border">
        <CardContent className="p-4">
          <Row title="Account">
            <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={signOut}>
              <LogOut className="size-3.5" /> Sign out
            </Button>
          </Row>
        </CardContent>
      </Card>
    </div>
  )
}

import { useEffect, useMemo, useState } from "react"
import { Check, Download, Loader as Loader2, AlertTriangle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"

// ── Curated short-form caption fonts ────────────────────────────────────
//
// All loadable from Google Fonts so the dashboard can preview them in
// real time. The backend's /api/fonts/install endpoint can fetch any of
// these into ~/.fonts so libass uses them when rendering the actual
// clip. Picking a font that ISN'T in the system inventory still works —
// libass falls back to DejaVu Sans — but the clip won't match the
// preview, so we surface that mismatch as a status badge.

interface FontDef {
  family: string
  /** Heaviest weight worth loading for the preview chip. Most short-form
   *  captions are bold so 700/900 makes the preview honest. */
  previewWeight: number
  /** Short blurb shown next to the family name; helps the user decide. */
  vibe: string
}

const CAPTION_FONTS: FontDef[] = [
  { family: "Inter", previewWeight: 700, vibe: "Modern sans · neutral" },
  { family: "Montserrat", previewWeight: 700, vibe: "Geometric · clean" },
  { family: "Poppins", previewWeight: 700, vibe: "Friendly geometric" },
  { family: "Oswald", previewWeight: 700, vibe: "Condensed · punchy" },
  { family: "Bebas Neue", previewWeight: 400, vibe: "Tall caps · viral default" },
  { family: "Anton", previewWeight: 400, vibe: "Heavy condensed" },
  { family: "Roboto", previewWeight: 700, vibe: "Workhorse sans" },
  { family: "Open Sans", previewWeight: 700, vibe: "Humanist · readable" },
  { family: "Nunito", previewWeight: 800, vibe: "Rounded sans" },
  { family: "Work Sans", previewWeight: 700, vibe: "Versatile sans" },
  { family: "Lato", previewWeight: 700, vibe: "Warm sans" },
  { family: "Raleway", previewWeight: 700, vibe: "Elegant thin/thick" },
  { family: "Archivo Black", previewWeight: 400, vibe: "Heavy display" },
  { family: "Permanent Marker", previewWeight: 400, vibe: "Sharpie · meme" },
  { family: "Caveat", previewWeight: 700, vibe: "Handwritten · casual" },
  { family: "Russo One", previewWeight: 400, vibe: "Boxy display · sports" },
]

// ── Google Fonts CSS injection (one global <link>) ─────────────────────

const GFONTS_LINK_ID = "autoseo-gfonts-link"

function ensureGoogleFontsLoaded() {
  if (typeof document === "undefined") return
  if (document.getElementById(GFONTS_LINK_ID)) return
  const families = CAPTION_FONTS.map(f => {
    const param = f.family.replace(/ /g, "+")
    return `${param}:wght@400;${f.previewWeight}`
  }).join("&family=")
  const link = document.createElement("link")
  link.id = GFONTS_LINK_ID
  link.rel = "stylesheet"
  link.href = `https://fonts.googleapis.com/css2?family=${families}&display=swap`
  document.head.appendChild(link)
}

// ── Color conversion helpers ───────────────────────────────────────────
//
// ASS subtitle colors are BGR-hex; native <input type="color"> gives RGB
// hex. Convert both ways so the user sees a normal color picker but the
// backend gets what libass expects.

function rgbToBgr(rgb: string): string {
  const hex = rgb.replace("#", "").toUpperCase()
  if (hex.length !== 6) return hex
  return `${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`
}

function bgrToRgb(bgr: string): string {
  const hex = bgr.replace("#", "").toUpperCase()
  if (hex.length !== 6) return `#${hex}`
  return `#${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`
}

// ── Public component ──────────────────────────────────────────────────

interface CaptionStudioProps {
  /** Current value of CAPTION_FONT_NAME. Pass through unchanged when
   *  the user types a custom family not in the curated list. */
  fontName: string
  onFontChange: (v: string) => void
  primaryBgr: string
  highlightBgr: string
  outlineBgr: string
  onPrimaryChange: (bgr: string) => void
  onHighlightChange: (bgr: string) => void
  onOutlineChange: (bgr: string) => void
}

export function CaptionStudio({
  fontName,
  onFontChange,
  primaryBgr,
  highlightBgr,
  outlineBgr,
  onPrimaryChange,
  onHighlightChange,
  onOutlineChange,
}: CaptionStudioProps) {
  const [installed, setInstalled] = useState<Set<string>>(new Set())
  const [installing, setInstalling] = useState<string | null>(null)

  useEffect(() => {
    ensureGoogleFontsLoaded()
  }, [])

  const refreshInstalled = async () => {
    try {
      const r = await fetch("/api/fonts")
      if (!r.ok) return
      const data = await r.json()
      const set = new Set<string>((data.families ?? []).map((s: string) => s.toLowerCase()))
      setInstalled(set)
    } catch {
      // Non-fatal — the picker degrades to "no status info" mode.
    }
  }

  useEffect(() => {
    refreshInstalled()
  }, [])

  const handleInstall = async (family: string) => {
    setInstalling(family)
    try {
      const r = await fetch("/api/fonts/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ family, weights: ["400", "700", "900"] }),
      })
      if (!r.ok) {
        const text = await r.text().catch(() => `HTTP ${r.status}`)
        throw new Error(text)
      }
      toast.success(`Installed ${family}`)
      await refreshInstalled()
    } catch (e) {
      toast.error(`Install failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setInstalling(null)
    }
  }

  const isInstalled = (family: string) => installed.has(family.toLowerCase())

  // Display name = user's current value if non-empty; otherwise fall back
  // to the first curated font so the preview never goes blank.
  const activeName = fontName.trim() || CAPTION_FONTS[0].family
  const activeIsCustom = useMemo(
    () => !!fontName.trim() && !CAPTION_FONTS.some(f => f.family === fontName.trim()),
    [fontName]
  )

  return (
    <div className="space-y-4">
      {/* Font picker — grid of preview chips */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs text-muted-foreground">Caption font</Label>
          <span className="text-[10px] text-muted-foreground">
            {installed.size} families installed system-wide
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
          {CAPTION_FONTS.map(font => {
            const active = activeName === font.family
            const inst = isInstalled(font.family)
            return (
              <button
                key={font.family}
                onClick={() => onFontChange(font.family)}
                className={`text-left p-2 rounded border transition-colors relative ${
                  active
                    ? "border-primary bg-primary/10"
                    : "border-border bg-accent/30 hover:bg-accent/50"
                }`}
              >
                <div
                  style={{ fontFamily: `'${font.family}', sans-serif`, fontWeight: font.previewWeight }}
                  className="text-base leading-tight truncate"
                >
                  {font.family}
                </div>
                <div className="flex items-center justify-between mt-1 gap-1">
                  <span className="text-[9px] text-muted-foreground truncate">{font.vibe}</span>
                  {inst ? (
                    <Badge
                      variant="outline"
                      className="h-3.5 px-1 text-[9px] border-emerald-500/50 text-emerald-400"
                    >
                      <Check className="size-2 mr-0.5" />
                      installed
                    </Badge>
                  ) : (
                    <button
                      onClick={e => {
                        e.stopPropagation()
                        handleInstall(font.family)
                      }}
                      disabled={installing === font.family}
                      className="text-[9px] flex items-center gap-0.5 text-amber-400 hover:text-amber-300 disabled:opacity-50"
                      title={`Download ${font.family} from Google Fonts into ~/.fonts`}
                    >
                      {installing === font.family ? (
                        <Loader2 className="size-2.5 animate-spin" />
                      ) : (
                        <Download className="size-2.5" />
                      )}
                      install
                    </button>
                  )}
                </div>
              </button>
            )
          })}
        </div>
        {/* Custom-family override */}
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Or type a custom family</Label>
          <Input
            value={fontName}
            onChange={e => onFontChange(e.target.value)}
            placeholder="Anything fontconfig knows about"
            className="h-8 text-xs bg-accent/50 border-border font-mono"
          />
          {activeIsCustom && (
            <div className="flex items-center gap-1 text-[10px]">
              {isInstalled(fontName.trim()) ? (
                <span className="text-emerald-400 flex items-center gap-1">
                  <Check className="size-2.5" /> {fontName} is installed
                </span>
              ) : (
                <span className="text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="size-2.5" /> {fontName} is NOT installed — libass will fall back to DejaVu Sans
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <Separator className="bg-border" />

      {/* Color pickers */}
      <div>
        <Label className="text-xs text-muted-foreground">Caption colors</Label>
        <div className="grid grid-cols-3 gap-2 mt-2">
          <ColorRow label="Primary" bgr={primaryBgr} onChange={onPrimaryChange} fallback="FFFFFF" />
          <ColorRow label="Highlight" bgr={highlightBgr} onChange={onHighlightChange} fallback="00FFFF" />
          <ColorRow label="Outline" bgr={outlineBgr} onChange={onOutlineChange} fallback="000000" />
        </div>
        <p className="text-[10px] text-muted-foreground mt-1">
          Primary = base word color · Highlight = the active karaoke word · Outline = stroke around each glyph.
        </p>
      </div>

      <Separator className="bg-border" />

      {/* Live preview */}
      <CaptionPreview
        fontName={activeName}
        primaryBgr={primaryBgr || "FFFFFF"}
        highlightBgr={highlightBgr || "00FFFF"}
        outlineBgr={outlineBgr || "000000"}
      />
    </div>
  )
}

// ── Color row ─────────────────────────────────────────────────────────

function ColorRow({
  label,
  bgr,
  onChange,
  fallback,
}: {
  label: string
  bgr: string
  onChange: (bgr: string) => void
  fallback: string
}) {
  const effective = bgr.trim() || fallback
  const rgbHex = bgrToRgb(effective)

  return (
    <div className="space-y-1">
      <Label className="text-[10px] text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-1">
        <input
          type="color"
          value={rgbHex}
          onChange={e => onChange(rgbToBgr(e.target.value))}
          className="h-8 w-10 rounded border border-border bg-accent/30 cursor-pointer"
          aria-label={`${label} color picker`}
        />
        <Input
          value={bgr}
          onChange={e => onChange(e.target.value.toUpperCase())}
          placeholder={fallback}
          className="h-8 text-xs bg-accent/50 border-border font-mono uppercase flex-1"
          maxLength={6}
        />
      </div>
    </div>
  )
}

// ── Live caption preview ──────────────────────────────────────────────

const SAMPLE_WORDS = ["Wait", "—", "are", "you", "actually", "serious", "right", "now?"]

function CaptionPreview({
  fontName,
  primaryBgr,
  highlightBgr,
  outlineBgr,
}: {
  fontName: string
  primaryBgr: string
  highlightBgr: string
  outlineBgr: string
}) {
  const primary = bgrToRgb(primaryBgr)
  const highlight = bgrToRgb(highlightBgr)
  const outline = bgrToRgb(outlineBgr)

  // CSS text-stroke isn't universally supported — fall back to a
  // multi-shadow approach so the outline shows up everywhere. Mimics the
  // ASS BorderStyle=1 look (4px outline + soft shadow).
  const outlineShadow = useMemo(() => {
    const o = outline
    const shadows = [
      `2px 0 0 ${o}`,
      `-2px 0 0 ${o}`,
      `0 2px 0 ${o}`,
      `0 -2px 0 ${o}`,
      `2px 2px 0 ${o}`,
      `-2px 2px 0 ${o}`,
      `2px -2px 0 ${o}`,
      `-2px -2px 0 ${o}`,
    ]
    return shadows.join(", ")
  }, [outline])

  return (
    <div>
      <Label className="text-xs text-muted-foreground">Live preview</Label>
      <div
        className="mt-1 rounded-lg overflow-hidden border border-border relative"
        // Studio-y dark gradient stand-in for a clip frame.
        style={{
          background:
            "linear-gradient(180deg, #1a1a1f 0%, #0f0f12 100%)",
          minHeight: 160,
        }}
      >
        {/* 9:16 sample frame footprint */}
        <div className="flex items-end justify-center pb-6 pt-8 px-4 min-h-[160px]">
          <div
            className="text-center leading-tight"
            style={{
              fontFamily: `'${fontName}', sans-serif`,
              fontWeight: 800,
              fontSize: "clamp(20px, 4vw, 32px)",
              color: primary,
              textShadow: outlineShadow,
              letterSpacing: "0.02em",
            }}
          >
            {SAMPLE_WORDS.map((w, i) => (
              <span
                key={i}
                style={{
                  // 4th word is the active karaoke word — close enough to
                  // what the actual ASS render emits.
                  color: i === 4 ? highlight : primary,
                  display: "inline-block",
                  marginRight: w === "—" ? "0.2em" : "0.4em",
                }}
              >
                {w}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="text-[10px] text-muted-foreground mt-1">
        Preview approximates karaoke captions — the actual render is rasterized by libass.
      </p>
    </div>
  )
}

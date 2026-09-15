import { useEffect, useState } from "react"
import { Plus, X, Loader2, Check, Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "sonner"
import { withAuthHeaders } from "@/lib/auth"

/**
 * The show's standing direction.
 *
 * Every other tuning surface is a knob — a number, a toggle, a file. This is
 * the thing a person actually holds in their head, and until now there was
 * nowhere to put it: the nearest equivalent was a bare list of topic strings
 * in `shows/<slug>/context_sources.txt` that had no UI at all.
 *
 * What is written here is rendered into three prompts — the one that decides
 * which moments become clips, the one that writes the platform copy, and the
 * one that writes the episode SEO. The rendered text is shown on this page on
 * purpose: an operator tuning direction needs to see what the model receives,
 * not just the form they filled in.
 */

interface BriefData {
  angle: string
  lean_into: string[]
  keep_out: string[]
  audience: string
}

const EMPTY: BriefData = { angle: "", lean_into: [], keep_out: [], audience: "" }

/** A add/remove list of short subjects. */
function ChipList({ items, onChange, tone, placeholder }: {
  items: string[]
  onChange: (next: string[]) => void
  tone: "favour" | "avoid"
  placeholder: string
}) {
  const [draft, setDraft] = useState("")
  const add = () => {
    const v = draft.trim()
    if (!v || items.some(i => i.toLowerCase() === v.toLowerCase())) { setDraft(""); return }
    onChange([...items, v])
    setDraft("")
  }
  const cls = tone === "favour"
    ? "bg-primary/15 text-primary"
    : "bg-red-500/10 text-red-400"

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {items.map(item => (
          <span key={item} className={`inline-flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-full ${cls}`}>
            {item}
            <button onClick={() => onChange(items.filter(i => i !== item))} title={`Remove ${item}`}>
              <X className="size-3 opacity-70 hover:opacity-100" />
            </button>
          </span>
        ))}
        {items.length === 0 && (
          <span className="text-[11.5px] text-muted-foreground">Nothing yet.</span>
        )}
      </div>
      <div className="flex gap-1.5">
        <Input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder={placeholder}
          className="h-7 text-[12px]"
        />
        <Button size="sm" variant="outline" className="h-7 px-2.5 shrink-0" onClick={add} disabled={!draft.trim()}>
          <Plus className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}

export default function Brief() {
  const [show, setShow] = useState<string>("")      // "" = install-wide default
  const [data, setData] = useState<BriefData | null>(null)
  const [promptBlock, setPromptBlock] = useState("")
  const [scope, setScope] = useState<string>("default")
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)

  const url = show.trim() ? `/api/brief/${encodeURIComponent(show.trim())}` : "/api/brief"

  const load = async () => {
    setData(null)
    try {
      const r = await fetch(url, withAuthHeaders())
      if (!r.ok) throw new Error(String(r.status))
      const d = await r.json()
      setData({ ...EMPTY, ...(d.brief ?? {}) })
      setPromptBlock(d.promptBlock ?? "")
      setScope(d.scope ?? "default")
      setDirty(false)
    } catch {
      setData(EMPTY)
      setPromptBlock("")
    }
  }

  useEffect(() => { void load() /* eslint-disable-next-line */ }, [url])

  const patch = (p: Partial<BriefData>) => {
    setData(d => (d ? { ...d, ...p } : d))
    setDirty(true)
  }

  const save = async () => {
    if (!data) return
    setSaving(true)
    try {
      const r = await fetch(url, withAuthHeaders({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }))
      const d = await r.json()
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`)
      setPromptBlock(d.promptBlock ?? "")
      setScope(d.scope ?? scope)
      setDirty(false)
      toast.success(show.trim() ? `Saved for ${show.trim()}` : "Saved as the default")
    } catch (e) {
      toast.error(`Couldn't save: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  if (!data) {
    return (
      <div className="p-6 lg:p-8 max-w-[980px]">
        <h1 className="text-xl font-bold tracking-tight">Brief</h1>
        <div className="mt-6 text-sm text-muted-foreground flex items-center gap-2">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 lg:p-8 max-w-[980px] space-y-4">
      <div className="flex items-start gap-5">
        <div className="flex-1">
          <h1 className="text-xl font-bold tracking-tight">Brief</h1>
          <p className="text-[13px] text-muted-foreground mt-1 max-w-[70ch]">
            What this show is chasing right now, in your words. It goes into the prompts that pick the
            clips, write the platform copy and write the episode SEO — so it aims a run before it starts.
          </p>
        </div>
        <Button onClick={save} disabled={!dirty || saving} className="h-8 shrink-0 gap-1.5">
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : dirty ? null : <Check className="size-3.5" />}
          {dirty ? "Save" : "Saved"}
        </Button>
      </div>

      {/* Scope */}
      <Card className="bg-card border-border card-top-border">
        <CardContent className="p-4 flex items-center gap-3 flex-wrap">
          <span className="text-xs font-medium">Applies to</span>
          <Input
            value={show}
            onChange={e => setShow(e.target.value)}
            placeholder="all shows (leave blank) — or a show slug, e.g. strongman"
            className="h-7 text-[12px] flex-1 min-w-[240px]"
          />
          <span className="text-[11px] text-muted-foreground">
            {scope === "show"
              ? "This show has its own brief."
              : scope === "inherited"
                ? "Using the default — saving creates one for this show."
                : "The default, used by every show without its own."}
          </span>
        </CardContent>
      </Card>

      {/* The angle */}
      <Card className="bg-card border-border card-top-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">This season's angle</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <textarea
            value={data.angle}
            onChange={e => patch({ angle: e.target.value })}
            rows={5}
            placeholder={
              "We're building toward Olympia in October. Favour prep, cutting weight, and injuries that " +
              "nearly ended a career. A failed attempt is more interesting than a clean one."
            }
            className="w-full bg-background border border-border rounded-lg p-3 text-[13px] leading-relaxed
                       outline-none focus:border-primary resize-y font-sans"
          />
          <p className="text-[11px] text-muted-foreground">
            Written into the prompt close to verbatim. Plain sentences work better than keywords —
            &ldquo;a failed attempt is more interesting than a clean one&rdquo; is an instruction no
            slider can express.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="bg-card border-border card-top-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Lean into</CardTitle></CardHeader>
          <CardContent>
            <ChipList
              items={data.lean_into}
              onChange={v => patch({ lean_into: v })}
              tone="favour"
              placeholder="a subject to favour…"
            />
          </CardContent>
        </Card>

        <Card className="bg-card border-border card-top-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Keep out</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <ChipList
              items={data.keep_out}
              onChange={v => patch({ keep_out: v })}
              tone="avoid"
              placeholder="a subject to score down…"
            />
            <p className="text-[11px] text-muted-foreground">
              Scored down, never silently dropped — you still see the clip and why it lost.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card border-border card-top-border">
        <CardHeader className="pb-2"><CardTitle className="text-sm">Audience</CardTitle></CardHeader>
        <CardContent className="space-y-1.5">
          <Input
            value={data.audience}
            onChange={e => patch({ audience: e.target.value })}
            placeholder="Lifters who already train — don't explain a deadlift."
            className="h-8 text-[13px]"
          />
          <p className="text-[11px] text-muted-foreground">
            Changes what counts as self-contained when a moment is scored.
          </p>
        </CardContent>
      </Card>

      {/* What the model actually receives */}
      <Card className="bg-card border-border">
        <CardContent className="p-4">
          <button
            onClick={() => setShowPrompt(v => !v)}
            className="flex items-center gap-2 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            {showPrompt ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            {showPrompt ? "Hide" : "Show"} what the model receives
            {dirty && <span className="text-[11px] text-amber-400">(save to refresh)</span>}
          </button>
          {showPrompt && (
            <pre className="mt-3 p-3 bg-background border border-border rounded-lg text-[11.5px]
                            leading-relaxed whitespace-pre-wrap font-mono text-muted-foreground
                            max-h-72 overflow-y-auto">
{promptBlock || "Nothing — an empty brief adds no text to any prompt."}
            </pre>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

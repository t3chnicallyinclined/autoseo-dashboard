import { useEffect, useMemo, useRef, useState } from "react"
import {
  Save,
  Loader as Loader2,
  Undo2,
  Check,
  FileText,
  AlertTriangle,
  Variable,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { withAuthHeaders } from "@/lib/auth"
import { toast } from "sonner"

interface PromptEntry {
  slug: string
  label: string
  path: string
  group: string
  description: string
  variables: string[]
  content: string
  has_backup: boolean
  is_modified: boolean
}

export default function Prompts() {
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<string>("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reverting, setReverting] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  // ── Fetch ───────────────────────────────────────────────────────────
  const refresh = async () => {
    setLoading(true)
    try {
      const r = await fetch("/api/prompts", withAuthHeaders())
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const data: PromptEntry[] = await r.json()
      setPrompts(data)
      // Preserve selection across refreshes; pick the first prompt on initial load.
      setSelected(prev => prev ?? data[0]?.slug ?? null)
      setDraft(data.find(p => p.slug === (selected ?? data[0]?.slug))?.content ?? "")
    } catch (e) {
      toast.error(`Failed to load prompts: ${e instanceof Error ? e.message : e}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Selection ──────────────────────────────────────────────────────
  const active = useMemo(
    () => prompts.find(p => p.slug === selected) ?? null,
    [prompts, selected],
  )

  useEffect(() => {
    if (active) setDraft(active.content)
  }, [active?.slug, active?.content]) // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = active != null && draft !== active.content

  const switchTo = (slug: string) => {
    if (dirty) {
      const confirm = window.confirm("Unsaved changes will be lost. Continue?")
      if (!confirm) return
    }
    setSelected(slug)
  }

  // ── Save / revert ──────────────────────────────────────────────────
  const handleSave = async () => {
    if (!active) return
    setSaving(true)
    try {
      const r = await fetch(`/api/prompts/${active.slug}`, {
        method: "PUT",
        ...withAuthHeaders(),
        headers: { ...withAuthHeaders().headers, "Content-Type": "application/json" },
        body: JSON.stringify({ content: draft }),
      })
      if (!r.ok) {
        const text = await r.text().catch(() => `HTTP ${r.status}`)
        throw new Error(text)
      }
      const updated: PromptEntry = await r.json()
      setPrompts(p => p.map(x => (x.slug === updated.slug ? updated : x)))
      toast.success(`${active.label} saved`)
    } catch (e) {
      toast.error(`Save failed: ${e instanceof Error ? e.message : e}`)
    } finally {
      setSaving(false)
    }
  }

  const handleRevert = async () => {
    if (!active || !active.has_backup) return
    if (!window.confirm(`Revert ${active.label} to the previous version?`)) return
    setReverting(true)
    try {
      const r = await fetch(`/api/prompts/${active.slug}/revert`, {
        method: "POST",
        ...withAuthHeaders(),
      })
      if (!r.ok) {
        const text = await r.text().catch(() => `HTTP ${r.status}`)
        throw new Error(text)
      }
      const updated: PromptEntry = await r.json()
      setPrompts(p => p.map(x => (x.slug === updated.slug ? updated : x)))
      setDraft(updated.content)
      toast.success(`${active.label} reverted`)
    } catch (e) {
      toast.error(`Revert failed: ${e instanceof Error ? e.message : e}`)
    } finally {
      setReverting(false)
    }
  }

  // ── Variable insertion at cursor ───────────────────────────────────
  const insertVariable = (v: string) => {
    const el = textareaRef.current
    if (!el) {
      setDraft(d => d + v)
      return
    }
    const start = el.selectionStart
    const end = el.selectionEnd
    const next = draft.slice(0, start) + v + draft.slice(end)
    setDraft(next)
    // Restore caret after the inserted text.
    requestAnimationFrame(() => {
      el.focus()
      const caret = start + v.length
      el.setSelectionRange(caret, caret)
    })
  }

  // ── Variable usage check ───────────────────────────────────────────
  const missingVariables = useMemo(() => {
    if (!active) return []
    return active.variables.filter(v => !draft.includes(v))
  }, [active, draft])

  // ── Grouping for sidebar ───────────────────────────────────────────
  const grouped = useMemo(() => {
    const m = new Map<string, PromptEntry[]>()
    for (const p of prompts) {
      if (!m.has(p.group)) m.set(p.group, [])
      m.get(p.group)!.push(p)
    }
    return m
  }, [prompts])

  // ── Layout ─────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Prompts</h1>
          <p className="text-xs text-muted-foreground">
            Edit the system + user templates the LLMs see. Changes apply on the next pipeline run — no restart needed.
          </p>
        </div>
        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
        {/* ── Sidebar list ──────────────────────────────────────── */}
        <Card className="bg-card border-border card-top-border h-fit">
          <CardContent className="p-2">
            {[...grouped.entries()].map(([group, items]) => (
              <div key={group} className="mb-3 last:mb-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 mb-1">
                  {group}
                </div>
                {items.map(p => {
                  const isActive = p.slug === selected
                  return (
                    <button
                      key={p.slug}
                      onClick={() => switchTo(p.slug)}
                      className={`w-full text-left px-2 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? "bg-primary/10 text-primary"
                          : "hover:bg-accent/50 text-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <FileText className="size-3 shrink-0" />
                        <span className="truncate">{p.label.replace(/^[^—]+— /, "")}</span>
                      </span>
                      {p.is_modified && (
                        <span
                          className="size-1.5 rounded-full bg-amber-400 shrink-0"
                          title="Modified from default — backup available"
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </CardContent>
        </Card>

        {/* ── Editor pane ──────────────────────────────────────── */}
        {active ? (
          <Card className="bg-card border-border card-top-border">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    {active.label}
                    {active.is_modified && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1.5 text-[9px] border-amber-500/50 text-amber-400"
                      >
                        modified
                      </Badge>
                    )}
                  </CardTitle>
                  <p className="text-[11px] text-muted-foreground mt-1">{active.description}</p>
                  <p className="text-[10px] text-muted-foreground/70 mt-0.5 font-mono">
                    {active.path}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={handleRevert}
                    disabled={!active.has_backup || reverting || saving || dirty}
                    title={active.has_backup ? "Restore the previous saved version" : "No backup yet"}
                  >
                    {reverting ? <Loader2 className="size-3 animate-spin" /> : <Undo2 className="size-3" />}
                    Revert
                  </Button>
                  <Button
                    size="sm"
                    className="h-7 text-xs gap-1 min-w-[80px]"
                    onClick={handleSave}
                    disabled={!dirty || saving}
                  >
                    {saving ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
                    {saving ? "Saving" : dirty ? "Save" : "Saved"}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {active.variables.length > 0 && (
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Variable className="size-3" />
                    Variables — click to insert at cursor
                  </Label>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {active.variables.map(v => {
                      const present = draft.includes(v)
                      return (
                        <button
                          key={v}
                          onClick={() => insertVariable(v)}
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-colors ${
                            present
                              ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20"
                              : "bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20"
                          }`}
                          title={present ? "Used in this prompt" : "MISSING from this prompt — clicking inserts it at the cursor"}
                        >
                          {v}
                        </button>
                      )
                    })}
                  </div>
                  {missingVariables.length > 0 && (
                    <div className="mt-1 flex items-start gap-1.5 text-[10px] text-amber-400">
                      <AlertTriangle className="size-3 mt-0.5 shrink-0" />
                      <span>
                        Missing: <span className="font-mono">{missingVariables.join(" ")}</span>
                        . The runtime will silently substitute empty strings — fine for optional context, but the prompt may degrade.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <Separator className="bg-border" />

              <textarea
                ref={textareaRef}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                spellCheck={false}
                className="w-full min-h-[500px] bg-accent/30 border border-border rounded p-3 text-xs font-mono leading-relaxed resize-y"
                placeholder="Prompt body…"
              />

              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span>{draft.length.toLocaleString()} chars · {draft.split(/\s+/).filter(Boolean).length.toLocaleString()} tokens (~)</span>
                <span className="flex items-center gap-1">
                  {dirty ? (
                    <>
                      <span className="size-1.5 rounded-full bg-amber-400" />
                      Unsaved changes
                    </>
                  ) : (
                    <>
                      <Check className="size-3 text-emerald-400" />
                      In sync with disk
                    </>
                  )}
                </span>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="bg-card border-border card-top-border">
            <CardContent className="p-8 text-center text-xs text-muted-foreground">
              {loading ? "Loading prompts…" : "Select a prompt from the sidebar."}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

import { useEffect, useMemo, useState } from "react"
import { Search, Upload, Trash2, Check, Loader2, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { withAuthHeaders } from "@/lib/auth"

/**
 * Choosing the typeface captions are burned in with.
 *
 * Three groups reach one control: fonts already on the machine, fonts this
 * install added, and the ~1,950 families Google publishes. Only the middle
 * group is removable — the machine's fonts belong to other software, and
 * Google's are not here until fetched.
 *
 * The names shown are read out of each font file by the backend rather than
 * derived from filenames, because the family name recorded inside the file is
 * the only string libass will match when burning the caption. A file called
 * `BebasNeue-Regular.ttf` is the family `Bebas Neue`, and picking the former
 * renders in a fallback face with no error anywhere.
 */

interface InstalledFont {
  family: string
  subfamily: string
  source: "project" | "system"
  removable: boolean
}

interface CatalogueEntry {
  family: string
  category: string
}

export function FontPicker({ value, onChange }: {
  value: string
  onChange: (family: string) => void
}) {
  const [installed, setInstalled] = useState<InstalledFont[] | null>(null)
  const [catalogue, setCatalogue] = useState<CatalogueEntry[] | null>(null)
  const [catalogueError, setCatalogueError] = useState(false)
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const loadInstalled = async () => {
    try {
      const r = await fetch("/api/fonts", withAuthHeaders())
      if (!r.ok) throw new Error(String(r.status))
      const d = await r.json()
      setInstalled(d.fonts ?? [])
    } catch {
      setInstalled([])
    }
  }

  useEffect(() => { void loadInstalled() }, [])

  // The catalogue needs the network. Being offline is an ordinary state for a
  // local-first tool, so it fails to a message rather than an empty list that
  // would read as "Google has no fonts".
  useEffect(() => {
    let cancelled = false
    fetch("/api/fonts/google", withAuthHeaders())
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(d => { if (!cancelled) setCatalogue(d.families ?? []) })
      .catch(() => { if (!cancelled) setCatalogueError(true) })
    return () => { cancelled = true }
  }, [])

  const installedNames = useMemo(
    () => new Set((installed ?? []).map(f => f.family.toLowerCase())),
    [installed],
  )

  const shownInstalled = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = installed ?? []
    return q ? list.filter(f => f.family.toLowerCase().includes(q)) : list
  }, [installed, query])

  // Only search the catalogue once there is something to search for: 1,950
  // unfiltered rows is a wall, not a choice.
  const shownCatalogue = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2 || !catalogue) return []
    return catalogue
      .filter(e => e.family.toLowerCase().includes(q) && !installedNames.has(e.family.toLowerCase()))
      .slice(0, 12)
  }, [catalogue, query, installedNames])

  const installGoogle = async (family: string) => {
    setBusy(family)
    try {
      const r = await fetch("/api/fonts/google", withAuthHeaders({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ family }),
      }))
      const d = await r.json()
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`)
      await loadInstalled()
      // Select what the FILE says it is, not what was asked for.
      onChange(d.family ?? family)
      toast.success(`${d.family} is ready to use`)
    } catch (e) {
      toast.error(`Couldn't add ${family}: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const upload = async (file: File) => {
    setBusy(file.name)
    try {
      const form = new FormData()
      form.append("file", file)
      const r = await fetch("/api/fonts/upload", withAuthHeaders({
        method: "POST",
        body: form,
      }))
      const d = await r.json()
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`)
      await loadInstalled()
      onChange(d.family)
      toast.success(`Added ${d.family}`)
    } catch (e) {
      toast.error(`That file didn't work: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const remove = async (family: string) => {
    setBusy(family)
    try {
      const r = await fetch(
        `/api/fonts/${encodeURIComponent(family)}`,
        withAuthHeaders({ method: "DELETE" }),
      )
      if (!r.ok) throw new Error(String(r.status))
      await loadInstalled()
      toast.success(`Removed ${family}`)
    } catch (e) {
      toast.error(`Couldn't remove ${family}: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search your fonts, or type to find one on Google Fonts"
            className="pl-8 h-8 text-[12.5px]"
          />
        </div>
        <label className="shrink-0">
          <input
            type="file"
            accept=".ttf,.otf"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) void upload(f)
              e.target.value = ""
            }}
          />
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border
                           text-[12.5px] cursor-pointer hover:bg-accent/50 transition-colors">
            <Upload className="size-3.5" /> Upload
          </span>
        </label>
      </div>

      {/* Installed */}
      <div className="border border-border rounded-lg divide-y divide-border max-h-56 overflow-y-auto">
        {installed === null ? (
          <div className="p-3 text-xs text-muted-foreground flex items-center gap-2">
            <Loader2 className="size-3.5 animate-spin" /> Reading fonts on this machine…
          </div>
        ) : shownInstalled.length === 0 ? (
          <div className="p-3 text-xs text-muted-foreground">No installed font matches that.</div>
        ) : (
          shownInstalled.map(f => (
            <div key={`${f.source}-${f.family}`} className="flex items-center gap-2.5 px-3 py-2">
              <button
                onClick={() => onChange(f.family)}
                className="flex-1 text-left flex items-center gap-2.5 min-w-0"
              >
                {value === f.family
                  ? <Check className="size-3.5 text-primary shrink-0" />
                  : <span className="size-3.5 shrink-0" />}
                <span className="text-[13px] truncate">{f.family}</span>
                {f.source === "project" && (
                  <span className="text-[9.5px] font-mono uppercase tracking-wider px-1.5 py-0.5
                                   rounded text-primary bg-primary/10 shrink-0">added</span>
                )}
              </button>
              {f.removable && (
                <button
                  onClick={() => void remove(f.family)}
                  disabled={busy === f.family}
                  title={`Remove ${f.family}`}
                  className="text-muted-foreground hover:text-red-400 transition-colors shrink-0"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Google Fonts */}
      {query.trim().length >= 2 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            Google Fonts
          </div>
          {catalogueError ? (
            <div className="text-xs text-muted-foreground">
              Couldn't reach Google Fonts. Your installed fonts above still work.
            </div>
          ) : catalogue === null ? (
            <div className="text-xs text-muted-foreground flex items-center gap-2">
              <Loader2 className="size-3.5 animate-spin" /> Loading the catalogue…
            </div>
          ) : shownCatalogue.length === 0 ? (
            <div className="text-xs text-muted-foreground">
              Nothing on Google Fonts matches that name.
            </div>
          ) : (
            <div className="border border-border rounded-lg divide-y divide-border">
              {shownCatalogue.map(e => (
                <div key={e.family} className="flex items-center gap-2.5 px-3 py-2">
                  <span className="flex-1 text-[13px] truncate">{e.family}</span>
                  <span className="text-[11px] text-muted-foreground shrink-0">{e.category}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-[11px] gap-1.5 shrink-0"
                    disabled={busy === e.family}
                    onClick={() => void installGoogle(e.family)}
                  >
                    {busy === e.family
                      ? <Loader2 className="size-3 animate-spin" />
                      : <Download className="size-3" />}
                    Add
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Captions are burned into the video, so the font has to exist on the machine that renders.
        Anything you add here is stored with the project and used automatically.
      </p>
    </div>
  )
}

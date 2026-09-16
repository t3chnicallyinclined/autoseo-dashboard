import { useState, type ReactNode } from "react"
import { Loader2, Lock, Minus, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { draftUrl } from "@/lib/live"
import { TONE_CLASS, type Tone } from "@/lib/live-format"

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-[10.5px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-text-3", className)}>{children}</div>
}

export function Kbd({ children, on = false }: { children: ReactNode; on?: boolean }) {
  return (
    <kbd className={cn(
      "rounded-[5px] border px-1.5 text-[10.5px] font-semibold leading-4 tabular-nums",
      on ? "border-black/35 text-primary-foreground" : "border-line-strong bg-background text-muted-foreground",
    )}>
      {children}
    </kbd>
  )
}

export function Panel({ title, note, action, step, children, className }: {
  title?: ReactNode
  note?: ReactNode
  action?: ReactNode
  step?: number
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn("relative rounded-lg border border-border bg-card p-4 md:p-5", className)}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {step !== undefined && (
            <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-raised text-[11.5px] font-semibold text-muted-foreground">{step}</span>
          )}
          {title && <h2 className="text-[15px] font-semibold leading-5 tracking-[-0.005em]">{title}</h2>}
          {note && <span className="text-[11.5px] text-text-3">{note}</span>}
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mt-1.5 text-[11.5px] leading-4 text-text-3", className)}>{children}</p>
}

export function Segmented<T extends string>({ options, value, onChange, disabled, label }: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
  label?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-lg border border-border bg-background p-0.5">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs transition-colors disabled:opacity-50",
            o.value === value ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Chip({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-full px-2.5 py-1 text-[11.5px] transition-colors disabled:opacity-50",
        on ? "bg-primary font-medium text-primary-foreground" : "border border-border bg-raised text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  )
}

export function StatusPill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium", TONE_CLASS[tone], className)}>
      {children}
    </span>
  )
}

const TAG_TONE: Record<"default" | "red" | "violet" | "blue", string> = {
  default: "bg-surface-3 text-muted-foreground",
  red: "bg-red-500/10 text-red-400",
  violet: "bg-violet-500/15 text-violet-300",
  blue: "bg-blue-500/15 text-blue-300",
}

/** A list of short phrases: type, press Enter (or separate with commas), remove with ×. */
export function TagInput({ values, onChange, placeholder, tone = "default", max = 50, locked = false }: {
  values: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  tone?: keyof typeof TAG_TONE
  max?: number
  locked?: boolean
}) {
  const [draft, setDraft] = useState("")
  const add = () => {
    const parts = draft.split(",").map(s => s.trim()).filter(Boolean)
    if (parts.length === 0) return
    const seen = new Set(values.map(v => v.toLowerCase()))
    const next = [...values]
    for (const p of parts) {
      if (!seen.has(p.toLowerCase()) && next.length < max) {
        next.push(p)
        seen.add(p.toLowerCase())
      }
    }
    onChange(next)
    setDraft("")
  }
  return (
    <div>
      {values.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {values.map((v, i) => (
            <span key={`${v}-${i}`} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px]", TAG_TONE[tone])}>
              {locked && <Lock className="size-3" />}
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((_, j) => j !== i))} className="opacity-60 hover:opacity-100">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        <Input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder={placeholder}
          className="h-8 text-[13px]"
        />
        <Button type="button" variant="outline" size="sm" className="h-8" onClick={add} disabled={!draft.trim()}>Add</Button>
      </div>
    </div>
  )
}

export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label?: string }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={label}>
      <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Fewer" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus className="size-3.5" />
      </Button>
      <div className="grid h-8 w-14 place-items-center rounded-[10px] border border-border bg-raised text-[13px] tabular-nums">{value}</div>
      <Button type="button" variant="outline" size="icon" className="size-8" aria-label="More" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus className="size-3.5" />
      </Button>
    </div>
  )
}

export function LiveDot() {
  return (
    <span className="relative flex size-2">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-60" />
      <span className="relative inline-flex size-2 rounded-full bg-red-500" />
    </span>
  )
}

/** Twitch's own player. Needs the page's hostname as `parent`. */
export function TwitchPlayer({ channel, className }: { channel: string; className?: string }) {
  const parent = typeof window !== "undefined" ? window.location.hostname : "localhost"
  const src = `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parent)}&muted=true&autoplay=true`
  return <iframe title={`twitch.tv/${channel}`} src={src} allowFullScreen className={cn("border-0", className)} />
}

/** YouTube's embedded player for a live broadcast. */
export function YouTubePlayer({ videoId, className }: { videoId: string; className?: string }) {
  const src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&mute=1&rel=0`
  return <iframe title="YouTube live" src={src} allow="autoplay; encrypted-media" allowFullScreen className={cn("border-0", className)} />
}

/** What the agent is listening to on this platform, and what it can't hear. */
export function AgentSignals({ items }: { items: { label: string; on: boolean; note?: string }[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-[12px]">
      {items.map(s => (
        <li key={s.label} className="flex items-start gap-2">
          <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", s.on ? "bg-emerald-500" : "bg-line-strong")} />
          <span className={s.on ? "text-foreground" : "text-muted-foreground"}>
            {s.label}
            {s.note && <span className="text-text-3"> · {s.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** A moment's 9:16 draft as a thumbnail; plays on hover once it is ready. */
export function DraftThumb({ momentId, status, className }: { momentId: string; status: string; className?: string }) {
  if (status === "ready") {
    return (
      <video
        src={`${draftUrl(momentId)}#t=0.5`}
        muted
        playsInline
        loop
        preload="metadata"
        onMouseEnter={e => { void e.currentTarget.play().catch(() => undefined) }}
        onMouseLeave={e => e.currentTarget.pause()}
        className={cn("shrink-0 rounded-lg border border-border bg-black object-cover", className)}
      />
    )
  }
  return (
    <div className={cn("grid shrink-0 place-items-center rounded-lg border border-border bg-gradient-to-br from-border to-card", className)}>
      {(status === "pending" || status === "rendering") && <Loader2 className="size-3.5 animate-spin text-text-3" />}
    </div>
  )
}

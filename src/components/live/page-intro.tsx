import { useState, type ReactNode } from "react"
import { Check, HelpCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * The card at the top of a page that says what the page is for and what to do
 * next.
 *
 * Steps double as the navigation: a step that isn't done yet carries the
 * button that does it, so "what now" and "take me there" are the same click.
 * A step that is done shows a check instead, which turns the card into a
 * progress list for someone setting a campaign up for the first time.
 *
 * It is dismissed per person per page and remembered in this browser, so it
 * teaches once and then gets out of the way — but never disappears for good:
 * dismissing leaves a "What is this page?" line that brings it back.
 */

export interface IntroStep {
  /** What the person does, in a few plain words. */
  label: string
  /** Already true? The step shows a check and drops its button. */
  done?: boolean
  /** A hint under the label, when the label alone isn't enough. */
  note?: ReactNode
  /** The button that does this step, for a step that isn't done. */
  action?: { label: string; onClick: () => void }
}

function key(id: string): string {
  return `crewcut.intro.${id}`
}

function readDismissed(id: string): boolean {
  try {
    return localStorage.getItem(key(id)) === "hidden"
  } catch {
    return false
  }
}

export function PageIntro({ id, title, lead, steps = [], className }: {
  /** Stable per page: what this browser remembers the dismissal against. */
  id: string
  /** Omit on a page that already carries its own heading, so the card
   * doesn't say the page's name twice. */
  title?: string
  /** One sentence: what this page is, and why someone is on it. */
  lead: ReactNode
  steps?: IntroStep[]
  className?: string
}) {
  const [hidden, setHidden] = useState(() => readDismissed(id))

  const set = (next: boolean) => {
    setHidden(next)
    try {
      localStorage.setItem(key(id), next ? "hidden" : "shown")
    } catch {
      /* private mode: it just shows again next time */
    }
  }

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => set(false)}
        className={cn(
          "flex min-h-9 items-center gap-1.5 text-[11.5px] text-text-3 transition-colors hover:text-foreground md:min-h-0",
          className,
        )}
      >
        <HelpCircle className="size-3.5" />
        What is this page?
      </button>
    )
  }

  return (
    <section className={cn("rounded-lg border border-border bg-card p-4", className)}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {title && <h2 className="text-[15px] font-semibold leading-5 tracking-[-0.005em]">{title}</h2>}
          <p className={cn("text-[13.5px] leading-5 text-muted-foreground", title && "mt-1")}>{lead}</p>
        </div>
        <Button variant="ghost" size="sm" className="-mr-1.5 -mt-1 h-9 shrink-0 md:h-7" onClick={() => set(true)}>
          Got it
        </Button>
      </div>

      {steps.length > 0 && (
        <ol className="mt-3.5 flex flex-col gap-2">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-center gap-2.5">
              <span
                className={cn(
                  "grid size-[22px] shrink-0 place-items-center rounded-full text-[11.5px] font-semibold",
                  s.done ? "bg-emerald-500/15 text-emerald-400" : "bg-raised text-muted-foreground",
                )}
                aria-hidden
              >
                {s.done ? <Check className="size-3" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("text-[12.5px]", s.done ? "text-muted-foreground" : "text-foreground")}>
                  {s.label}
                </span>
                {s.note && <span className="block text-[11.5px] leading-4 text-text-3">{s.note}</span>}
              </span>
              {!s.done && s.action && (
                <Button variant="outline" size="sm" className="h-9 shrink-0 md:h-7" onClick={s.action.onClick}>
                  {s.action.label}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

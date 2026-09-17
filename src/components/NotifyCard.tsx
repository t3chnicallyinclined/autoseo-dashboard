import { useEffect, useState } from "react"
import { Bell, BellOff, Loader2, Share } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push"

/**
 * One line that offers to say when clips are ready, and says why when it
 * can't. Hidden only where notifications do not exist at all.
 */
export function NotifyCard() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void pushState().then(s => { if (live) setState(s) })
    return () => { live = false }
  }, [])

  if (state === null || state === "unsupported") return null

  const run = async (fn: () => Promise<PushState>) => {
    setBusy(true)
    try {
      const next = await fn()
      setState(next)
      if (next === "on") toast.success("You'll get a notification when your clips are ready.")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't turn notifications on.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-accent/20 px-3 py-2.5">
      {state === "on" ? <Bell className="size-4 text-emerald-400 shrink-0" /> : <BellOff className="size-4 text-muted-foreground shrink-0" />}
      <p className="min-w-0 flex-1 text-[12.5px] text-muted-foreground">
        {state === "on" && "Notifications are on for this device. You can close the app while a video is being clipped."}
        {state === "off" && "Get a notification when your clips are ready, so you don't have to keep the app open."}
        {state === "denied" && "Notifications are blocked for Crewcut. Allow them in your browser's site settings to be told when clips are ready."}
        {state === "needs-install" && (
          <>
            To be told when clips are ready on iPhone, add Crewcut to your Home Screen first: tap{" "}
            <Share className="inline size-3.5 -mt-0.5" aria-label="Share" /> then <span className="text-foreground">Add to Home Screen</span>, and open it from there.
          </>
        )}
      </p>
      {state === "off" && (
        <Button size="sm" className="h-9 md:h-7 text-xs gap-1.5" disabled={busy} onClick={() => void run(enablePush)}>
          {busy ? <Loader2 className="size-3 animate-spin" /> : <Bell className="size-3" />} Turn on
        </Button>
      )}
      {state === "on" && (
        <Button size="sm" variant="ghost" className="h-9 md:h-7 text-xs" disabled={busy} onClick={() => void run(disablePush)}>
          Turn off
        </Button>
      )}
    </div>
  )
}

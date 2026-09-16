import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { MonitorUp, Square } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Hint } from "@/components/live/controls"
import { liveKeys } from "@/hooks/use-live"
import { shareStream, shareSupport, type ShareHandle } from "@/lib/share-stream"

/**
 * Send a stream to Crewcut from this browser.
 *
 * For the case the server cannot do itself: YouTube refuses its address, and
 * this page cannot fetch the stream for it either, because YouTube's media
 * hosts send no CORS headers. A tab you hand over is captured on your
 * connection and your address, which is the path that is not refused.
 *
 * Everything the copy says here is a real cost, not a caveat: the tab has to
 * stay open, and it is your upload that carries it.
 */
export function ShareStreamPanel({ title }: { title: string }) {
  const qc = useQueryClient()
  const support = shareSupport()
  const [state, setState] = useState<"idle" | "starting" | "live">("idle")
  const [sent, setSent] = useState(0)
  const [transcoding, setTranscoding] = useState(false)
  const handle = useRef<ShareHandle | null>(null)

  // A share that outlives the page is a recording nobody can stop.
  useEffect(() => () => handle.current?.stop(), [])

  const begin = async () => {
    setState("starting")
    setSent(0)
    try {
      handle.current = await shareStream(title, {
        onLive: info => {
          setTranscoding(info.transcoding)
          setState("live")
          void qc.invalidateQueries({ queryKey: liveKeys.status })
          toast.success("Sharing. The agent is listening to this tab.")
        },
        onProgress: setSent,
        onEnd: reason => {
          handle.current = null
          setState("idle")
          void qc.invalidateQueries({ queryKey: liveKeys.status })
          if (reason) toast.error(reason)
          else toast("Stopped sharing.")
        },
      })
    } catch (e) {
      setState("idle")
      // Cancelling the browser's own picker is a decision, not a failure.
      const msg = e instanceof Error ? e.message : "Couldn't share that tab."
      if (!/permission denied|aborted|NotAllowedError/i.test(msg)) toast.error(msg)
    }
  }

  const mb = Math.round(sent / 1_048_576)

  return (
    <div className="mt-3.5 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px]">Share a stream from this browser</div>
          <div className="text-[11.5px] text-text-3">
            {state === "live"
              ? `Sending this tab · ${mb} MB uploaded${transcoding ? " · the server is re-encoding it" : ""}`
              : "For a stream the server can't reach on its own, like YouTube."}
          </div>
        </div>
        {state === "live" ? (
          <Button variant="outline" className="gap-1.5" onClick={() => handle.current?.stop()}>
            <Square className="size-3.5" /> Stop sharing
          </Button>
        ) : (
          <Button
            variant="outline"
            className="gap-1.5 disabled:opacity-45"
            disabled={!support.ok || state === "starting"}
            onClick={() => void begin()}
          >
            <MonitorUp className="size-3.5" /> {state === "starting" ? "Waiting for the tab…" : "Share a tab"}
          </Button>
        )}
      </div>

      {!support.ok ? (
        <Hint>{support.reason}</Hint>
      ) : state === "live" ? (
        <Hint>
          Keep this tab open. Closing it, or pressing the browser&apos;s own stop-sharing bar, ends the recording.
        </Hint>
      ) : (
        <Hint>
          Open the stream in another tab, then pick it here and turn on <em>Also share tab audio</em> — without
          sound the agent has nothing to listen to. It runs on your connection, so it uses your upload for as long
          as you share.
        </Hint>
      )}
    </div>
  )
}

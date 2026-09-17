import { useState } from "react"
import { Loader2, MessageSquare } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { liveApi } from "@/lib/live"

/**
 * The beta's most important button: what a tester thinks, sent from wherever
 * they are, with the page they were on attached so nobody has to say it.
 */
export function FeedbackButton({ page }: { page: string }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)

  const send = async () => {
    setSending(true)
    try {
      await liveApi.sendFeedback(message, page)
      toast.success("Thanks, that's been sent.")
      setMessage("")
      setOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send that. Try again.")
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-9 min-w-9 md:h-8 md:min-w-0 gap-1.5 px-2.5 text-xs text-muted-foreground"
        aria-label="Send feedback"
      >
        <MessageSquare className="size-3.5" />
        <span className="hidden sm:inline">Feedback</span>
      </Button>
      <Dialog open={open} onOpenChange={o => !sending && setOpen(o)}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle>Send feedback</DialogTitle>
            <DialogDescription>
              Something confusing, broken, slow, or a clip that should have been cut differently. Say what you were
              trying to do; the page you're on is sent with it.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="What happened, and what did you expect?"
            className="min-h-32 text-sm"
            maxLength={4000}
            autoFocus
          />
          <DialogFooter className="gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={sending}>Cancel</Button>
            <Button size="sm" onClick={() => void send()} disabled={sending || !message.trim()} className="gap-1.5">
              {sending && <Loader2 className="size-3.5 animate-spin" />} Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

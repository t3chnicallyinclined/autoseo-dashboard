import { useEffect, useRef, useState } from "react"
import { Loader2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Lockup } from "@/components/Brand"
import { signInUrl } from "@/components/SignIn"
import { liveApi, LiveError } from "@/lib/live"
import { clearLinkToken, takeLinkToken } from "@/lib/link-token"

/**
 * Opening the one-time link that hands this install to its owner.
 *
 * The token comes out of the link's `#fragment`, so it is never in a URL the
 * server sees and never in its access log. Signing in happens first when it
 * has to; the token waits in this tab and is posted afterwards.
 */
export default function ClaimOwner() {
  const [state, setState] = useState<"working" | "signin" | "done" | "failed">("working")
  const [message, setMessage] = useState("")
  const sent = useRef(false)

  useEffect(() => {
    // Effects run twice in development; the token is single-use, so claiming
    // must not be attempted twice.
    if (sent.current) return
    sent.current = true
    const token = takeLinkToken("claim")
    if (!token) {
      setState("failed")
      setMessage("This link is missing its code. Open the original link again, whole.")
      return
    }
    liveApi
      .claimOwner(token)
      .then(() => {
        clearLinkToken("claim")
        setState("done")
      })
      .catch((e: unknown) => {
        const status = e instanceof LiveError ? e.status : 0
        if (status === 401) {
          // Not signed in yet. The token stays in this tab for the trip.
          setState("signin")
          return
        }
        clearLinkToken("claim")
        setState("failed")
        setMessage(e instanceof Error ? e.message : "That link did not work.")
      })
  }, [])

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background p-4">
      <div className="w-full max-w-[380px]">
        <Lockup size={19} className="mb-7 justify-center" />
        <div className="space-y-5 rounded-2xl border border-border bg-card p-6 text-center">
          {state === "working" && (
            <>
              <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
              <p className="text-[13.5px] text-muted-foreground">Setting up your campaign…</p>
            </>
          )}
          {state === "signin" && (
            <>
              <h1 className="font-display text-[32px] font-bold leading-9 tracking-[-0.02em]">Sign in first</h1>
              <p className="text-[13.5px] leading-5 text-muted-foreground">
                Sign in with your email, and this campaign becomes yours as soon as you come back.
              </p>
              <Button size="lg" className="w-full" onClick={() => window.location.assign(signInUrl("/claim"))}>
                Continue
              </Button>
            </>
          )}
          {state === "done" && (
            <>
              <h1 className="font-display text-[32px] font-bold leading-9 tracking-[-0.02em]">It's yours</h1>
              <p className="text-[13.5px] leading-5 text-muted-foreground">
                You're the owner of this campaign. Next: add the creator's channel in Setup &amp; rules.
              </p>
              <Button size="lg" className="w-full" onClick={() => window.location.assign("/")}>
                Open Crewcut
              </Button>
            </>
          )}
          {state === "failed" && (
            <>
              <TriangleAlert className="mx-auto size-6 text-amber-400" />
              <p className="text-[13.5px] leading-5">{message}</p>
              <Button variant="outline" size="lg" className="w-full" onClick={() => window.location.assign("/")}>
                Open Crewcut
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

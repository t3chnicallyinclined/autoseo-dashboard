import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { AUTH_EVENT } from "@/lib/auth"
import { signInUrl } from "@/components/SignIn"
import { useAccount } from "@/hooks/use-live"

/**
 * Listens for the 'autoseo:auth-required' window event (fired on any 401)
 * and offers to sign in again, coming back to the same page. Sign-in happens
 * at the identity provider, so there is nothing to type here.
 *
 * An open local install has no sign-in; a 401 there only means a feature
 * needs a signed-in person (claiming, posting), so nothing is offered.
 */
export function AuthGate() {
  const [open, setOpen] = useState(false)
  const account = useAccount()
  const signInExists = account.data?.mode === "required"

  useEffect(() => {
    if (!signInExists) return
    const handler = () => setOpen(true)
    window.addEventListener(AUTH_EVENT, handler)
    return () => window.removeEventListener(AUTH_EVENT, handler)
  }, [signInExists])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Sign in again</DialogTitle>
          <DialogDescription>Your session ended. Sign in to pick up where you left off.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button className="w-full" onClick={() => window.location.assign(signInUrl())}>Sign in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { AUTH_EVENT } from "@/lib/auth"
import { signInUrl } from "@/components/SignIn"

/**
 * Listens for the 'autoseo:auth-required' window event (fired on any 401)
 * and offers to sign in again, coming back to the same page. Sign-in happens
 * at the identity provider, so there is nothing to type here.
 */
export function AuthGate() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const handler = () => setOpen(true)
    window.addEventListener(AUTH_EVENT, handler)
    return () => window.removeEventListener(AUTH_EVENT, handler)
  }, [])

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

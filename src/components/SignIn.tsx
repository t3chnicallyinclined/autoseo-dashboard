import { LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Lockup, Mark } from "@/components/Brand"
import { liveApi } from "@/lib/live"

/** What the server says about sign-in. Kept for Settings, which shows whether sign-in is managed. */
export interface AuthStatus {
  /** People sign in to use this server. */
  required: boolean
  /** Sign-in is handled by the identity provider (Google, Discord, TikTok, email). */
  login: boolean
}

export async function fetchAuthStatus(): Promise<AuthStatus | null> {
  try {
    const a = await liveApi.account()
    const required = a.mode === "required"
    return { required, login: required }
  } catch {
    return null
  }
}

/** Where to send someone to sign in, coming back to `next` afterwards. */
export function signInUrl(next?: string): string {
  const back = next ?? (typeof window !== "undefined" ? window.location.pathname + window.location.search : "/")
  return `/api/auth/login?next=${encodeURIComponent(back)}`
}

export async function signOut(): Promise<void> {
  try {
    const r = await liveApi.logout()
    if (r?.logoutUrl) {
      window.location.assign(r.logoutUrl)
      return
    }
  } catch {
    // Signing out locally still happened or the session was already gone.
  }
  window.location.assign("/")
}

/**
 * The page behind both screens below: ink, the wordmark, one card.
 *
 * The mark is repeated huge and flat behind the card, one surface step up from
 * the page — a shape, not a glow. It bleeds off the bottom left and is hidden
 * on a narrow screen so it never sits under the card.
 */
function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-background p-4">
      <Mark
        size={560}
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -left-40 hidden text-card min-[700px]:block"
      />
      <div className="relative w-full max-w-[380px]">
        <Lockup size={19} className="mb-7 justify-center" />
        <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
          <h1 className="font-display text-[32px] font-bold leading-9 tracking-[-0.02em]">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  )
}

/**
 * What happened, when the server sent someone back here with `?signin=`.
 *
 * Without this they landed on a plain Sign in screen and had no idea why.
 * `expired` matters most: it is what a person sees after verifying their
 * email in a different browser — a phone's mail app, say — which has no
 * record of the sign-in they started. By then the address is already
 * verified. They only need to sign in again where they are.
 */
const SIGNIN_NOTICE: Record<string, { tone: "info" | "warn"; text: string }> = {
  expired: {
    tone: "info",
    text: "If you just verified your email, you're all set — sign in again here to continue. Otherwise that sign-in took too long or was opened somewhere else.",
  },
  cancelled: { tone: "info", text: "Sign-in was cancelled. Continue whenever you're ready." },
  failed: { tone: "warn", text: "Sign-in didn't go through. Try again." },
  disabled: { tone: "warn", text: "This account has been switched off. Contact whoever runs this site." },
}

/** Shown instead of the app until the visitor signs in. */
export function SignInScreen() {
  const outcome = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("signin") : null
  const notice = outcome ? SIGNIN_NOTICE[outcome] : undefined
  return (
    <Shell title="Sign in">
      {notice && (
        <p
          role="status"
          className={
            notice.tone === "warn"
              ? "rounded-[10px] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] leading-5 text-amber-300"
              : "rounded-[10px] border border-border bg-raised px-3 py-2 text-[12.5px] leading-5 text-foreground"
          }
        >
          {notice.text}
        </p>
      )}
      <p className="text-[13.5px] leading-5 text-muted-foreground">
        Point Crewcut at a podcast or a live stream and clips come out.
      </p>
      <Button size="lg" className="w-full" onClick={() => window.location.assign(signInUrl())}>Continue</Button>
      {/* Anyone can sign up. Without this line a newcomer reads "Sign in",
          assumes they need an account they do not have, and leaves. */}
      <p className="text-center text-[12px] leading-5 text-text-3">
        New here? Choose <span className="text-muted-foreground">Create an account</span> on the next screen. We&apos;ll
        email you a link to verify your address.
      </p>
    </Shell>
  )
}

/**
 * Signed in, but with no campaign.
 *
 * With open sign-up a verified newcomer is given one on the way in, so landing
 * here means that did not happen — almost always because the address is not
 * verified yet.
 */
export function NoWorkspaceScreen({ email }: { email?: string | null }) {
  return (
    <Shell title="Almost there">
      <p className="text-[13.5px] leading-5 text-muted-foreground">
        {email ? <>You're signed in as <span className="text-foreground">{email}</span>, but </> : "You're signed in, but "}
        we couldn&apos;t set up your space yet.
      </p>
      <p className="text-[13.5px] leading-5 text-muted-foreground">
        If you haven&apos;t verified your email, check your inbox for the link, then sign out and sign in again.
      </p>
      <Button variant="outline" size="lg" className="w-full gap-2" onClick={() => void signOut()}>
        <LogOut className="size-4" /> Sign out
      </Button>
    </Shell>
  )
}

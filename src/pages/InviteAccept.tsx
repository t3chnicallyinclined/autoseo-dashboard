import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Check, Loader2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Eyebrow } from "@/components/live/controls"
import { signInUrl } from "@/components/SignIn"
import { useAccount } from "@/hooks/use-live"
import { liveApi } from "@/lib/live"
import { clearLinkToken, takeLinkToken } from "@/lib/link-token"

/**
 * Opening an invite link: see which campaign it is, sign in, join, say where
 * you post, and land in the live room.
 */

const HANDLE_FIELDS = [
  { id: "tiktok", label: "TikTok", placeholder: "@yourhandle" },
  { id: "instagram_reels", label: "Instagram", placeholder: "@yourhandle" },
  { id: "youtube_shorts", label: "YouTube", placeholder: "@yourchannel" },
  { id: "x", label: "X", placeholder: "@yourhandle" },
]

export default function InviteAccept() {
  // Out of the link's fragment on first load, out of this tab afterwards, so
  // the token never appears in a URL the server logs.
  const [token] = useState(() => takeLinkToken("invite") ?? "")
  const preview = useQuery({
    queryKey: ["invite", token],
    queryFn: () => liveApi.previewInvite(token),
    enabled: token !== "",
    retry: false,
  })
  const account = useAccount()
  const [step, setStep] = useState<"join" | "handles" | "done">("join")
  const [handles, setHandles] = useState<Record<string, string>>({})

  const accept = useMutation({
    mutationFn: () => liveApi.acceptInvite(token),
    onSuccess: () => {
      clearLinkToken("invite")
      setStep(preview.data?.role === "member" ? "handles" : "done")
    },
  })
  const saveHandles = useMutation({
    mutationFn: () => liveApi.setHandles(handles),
    onSuccess: () => setStep("done"),
  })

  const loading = token !== "" && ((preview.isPending && step === "join") || account.isPending)

  // The code rides in the link's #fragment and is kept for this tab only, so
  // it is lost when the link is opened some other way — most often a
  // verification email that opens in a phone's mail app. That used to leave a
  // card with a "?" and no way forward.
  if (token === "" && step === "join") {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background p-4">
        <div className="w-full max-w-[460px] space-y-4 rounded-2xl border border-border bg-card p-7 text-center">
          <TriangleAlert className="mx-auto size-6 text-amber-400" />
          <p className="text-sm">This link is missing its code.</p>
          <p className="text-[12.5px] leading-5 text-muted-foreground">
            Open your invite link again, whole and in this browser. If you just verified your email, you don&apos;t
            need the invite any more — sign in and your space is ready.
          </p>
          <Button className="w-full" onClick={() => window.location.assign("/")}>Open Crewcut</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-4">
      <div className="relative w-full max-w-[460px] rounded-2xl border border-border bg-card p-7">
        {loading ? (
          <div className="grid h-40 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        ) : preview.isError && step === "join" ? (
          <div className="space-y-3 text-center">
            <TriangleAlert className="mx-auto size-6 text-amber-400" />
            <p className="text-sm">{preview.error.message}</p>
            <p className="text-xs text-text-3">Ask the campaign admin for a new link. If you already joined, open Crewcut.</p>
            <Button variant="outline" onClick={() => window.location.assign("/")}>Open Crewcut</Button>
          </div>
        ) : (
          <>
            <div className="mb-5 flex items-center gap-3">
              <div className="grid size-11 place-items-center rounded-full border border-border bg-raised text-sm font-semibold">
                {(preview.data?.workspaceName ?? "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <Eyebrow>{preview.data?.role === "member" ? "Invite to clip" : "Invite to help run"}</Eyebrow>
                <div className="mt-0.5 truncate text-base font-semibold">{preview.data?.workspaceName}</div>
              </div>
            </div>

            {step === "join" && preview.data && (
              <div>
                <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
                  {preview.data.role === "member"
                    ? "Moments from the stream land in a live feed. Claim one, make your version, post it on your own accounts, and get paid on your views."
                    : "You'll be able to set up the campaign, steer the live feed and see every clipper's numbers."}
                </p>
                {preview.data.email && (
                  <p className="mb-4 rounded-lg border border-border bg-raised px-3 py-2 text-xs text-foreground">
                    This invite is for {preview.data.email}. Sign in with that address.
                  </p>
                )}
                {account.data?.mode === "open" ? (
                  <>
                    <p className="mb-3 text-[13px] text-muted-foreground">This server doesn't use sign-in, so there's nothing to join.</p>
                    <Button className="w-full" onClick={() => window.location.assign("/")}>Open Crewcut</Button>
                  </>
                ) : !account.data?.signedIn ? (
                  <>
                    <Button className="h-10 w-full" onClick={() => window.location.assign(signInUrl("/invite"))}>
                      Continue
                    </Button>
                    <p className="mt-2 text-center text-[11.5px] text-text-3">Sign in with your email address.</p>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-xs text-text-3">Signed in as {account.data.user?.email}</p>
                    <Button className="h-10 w-full" disabled={accept.isPending} onClick={() => accept.mutate()}>
                      {accept.isPending ? "Joining…" : `Join ${preview.data.workspaceName}`}
                    </Button>
                    {accept.isError && <p className="mt-2 text-xs text-red-400">{accept.error.message}</p>}
                  </>
                )}
                <p className="mt-4 text-center text-[11.5px] text-text-3">This link works once and expires in 7 days.</p>
              </div>
            )}

            {step === "handles" && (
              <form onSubmit={e => { e.preventDefault(); saveHandles.mutate() }}>
                <h2 className="mb-1 text-[15px] font-semibold">Where will you post?</h2>
                <p className="mb-4 text-[12.5px] text-muted-foreground">We use these to check a pasted link is really yours. Add the ones you use; you can change them later.</p>
                <div className="mb-4 flex flex-col gap-2.5">
                  {HANDLE_FIELDS.map(f => (
                    <label key={f.id} className="block">
                      <Eyebrow className="mb-1">{f.label}</Eyebrow>
                      <Input value={handles[f.id] ?? ""} onChange={e => setHandles(h => ({ ...h, [f.id]: e.target.value }))} placeholder={f.placeholder} />
                    </label>
                  ))}
                </div>
                <Button type="submit" className="h-10 w-full" disabled={saveHandles.isPending}>{saveHandles.isPending ? "Saving…" : "Continue"}</Button>
                {saveHandles.isError && <p className="mt-2 text-xs text-red-400">{saveHandles.error.message}</p>}
                <button type="button" onClick={() => setStep("done")} className="mt-3 w-full text-center text-xs text-text-3 hover:text-foreground">Skip for now</button>
              </form>
            )}

            {step === "done" && (
              <div>
                <div className="mb-2 flex items-center gap-2.5">
                  <span className="grid size-6 place-items-center rounded-full bg-emerald-500/20">
                    <Check className="size-3.5 text-emerald-400" />
                  </span>
                  <span className="text-[15px] font-semibold">You're in</span>
                </div>
                <p className="mb-5 text-[13px] leading-relaxed text-muted-foreground">
                  {preview.data?.role === "member"
                    ? <>Moments land in the feed about a minute after they happen. Press <b className="text-foreground">C</b> any time to clip something yourself.</>
                    : "Head to the campaign to connect Twitch and set the rules."}
                </p>
                <Button className="h-10 w-full" onClick={() => window.location.assign("/")}>
                  {preview.data?.role === "member" ? "Open the live room" : "Open the campaign"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

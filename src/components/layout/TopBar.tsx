import { Check, LogOut, Search } from "lucide-react"
import { toast } from "sonner"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { signOut } from "@/components/SignIn"
import { liveApi, type AccountStatus } from "@/lib/live"
import { initials } from "@/lib/live-format"
import { FeedbackButton } from "@/components/FeedbackButton"

/**
 * What the bar says on each page.
 *
 * One crumb, not two: there is one section now, and "Crewcut > Clips" spends a
 * line saying the name of the app you are already looking at. Pages behind the
 * crew release keep their names here so the bar can never show a page id.
 */
const pageTitles: Record<string, string> = {
  clips: "Clips",
  "copy-desk": "Copy & post",
  sources: "Sources",
  rules: "Rules",
  settings: "Settings",
  campaign: "Campaign",
  clippers: "Clippers",
  "live-room": "Live room",
  "my-posts": "My posts",
  work: "Work",
  brief: "Brief",
  prompts: "Prompts",
}

/** Last resort, so a page nobody named still reads as words. */
function titleFor(page: string): string {
  const known = pageTitles[page]
  if (known) return known
  const words = page.replace(/-/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const ROLE_LABEL = { member: "Clipper", admin: "Admin", owner: "Owner" } as const

interface TopBarProps {
  currentPage: string
  onOpenSearch: () => void
  account: AccountStatus
}

export function TopBar({ currentPage, onOpenSearch, account }: TopBarProps) {
  const title = titleFor(currentPage)
  const workspaces = account.workspaces ?? []
  const who = account.user?.name || account.user?.email || null

  const switchTo = async (workspaceId: string) => {
    if (workspaceId === account.currentWorkspaceId) return
    try {
      await liveApi.switchWorkspace(workspaceId)
      window.location.assign("/")
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <header className="h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] border-b border-border bg-card/50 backdrop-blur-sm flex items-center px-4 gap-3 shrink-0 sticky top-0 z-20">
      {/* The home-screen app draws under the status bar (viewport-fit=cover,
          black-translucent in index.html), so the bar grows by the top inset
          instead of sitting under the clock. */}
      {/* No sidebar is mounted on a phone (App.tsx), so its toggle would be a
          button that does nothing; the bottom nav is the way around there. */}
      <SidebarTrigger className="-ml-1 hidden text-muted-foreground hover:text-foreground md:inline-flex" />
      <Separator orientation="vertical" className="hidden h-5 md:block" />

      <span className="min-w-0 truncate text-sm font-medium text-foreground">{title}</span>

      <div className="flex-1" />

      <Button
        variant="outline"
        size="sm"
        onClick={onOpenSearch}
        className="hidden md:flex items-center gap-2 h-8 px-3 text-muted-foreground border-border bg-accent/50 hover:bg-accent text-xs"
      >
        <Search className="size-3.5" />
        <span>Go to…</span>
        <kbd className="ml-2 h-4 rounded-[5px] border border-line-strong px-1 text-[10.5px] font-semibold text-muted-foreground">⌘K</kbd>
      </Button>

      <FeedbackButton page={currentPage} />

      {account.mode === "required" && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              aria-label="Account"
              className="flex size-9 md:size-8 items-center justify-center rounded-full border border-border bg-raised text-xs font-semibold text-foreground"
            >
              {initials(who)}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="font-normal">
              <div className="truncate text-sm text-foreground">{who ?? "Signed in"}</div>
              {account.user?.name && <div className="truncate text-xs text-muted-foreground">{account.user.email}</div>}
            </DropdownMenuLabel>
            {workspaces.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">Campaigns</DropdownMenuLabel>
                {workspaces.map(w => (
                  <DropdownMenuItem key={w.workspaceId} onSelect={() => void switchTo(w.workspaceId)} className="gap-2">
                    <Check className={`size-3.5 ${w.workspaceId === account.currentWorkspaceId ? "opacity-100" : "opacity-0"}`} />
                    <span className="flex-1 truncate">{w.workspaceName}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_LABEL[w.role]}</span>
                  </DropdownMenuItem>
                ))}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()} className="gap-2">
              <LogOut className="size-3.5" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </header>
  )
}

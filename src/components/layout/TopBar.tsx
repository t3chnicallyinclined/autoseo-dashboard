import { Check, ChevronRight, LogOut, Search } from "lucide-react"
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

const pageTitles: Record<string, string[]> = {
  campaign: ["Campaign"],
  clippers: ["Campaign", "Clippers"],
  "campaign-setup": ["Campaign", "Setup & rules"],
  "live-tuning": ["Campaign", "Live tuning"],
  "live-room": ["Clip", "Live room"],
  "my-posts": ["Clip", "My posts"],
  work: ["Studio", "Work"],
  brief: ["Studio", "Brief"],
  clips: ["Studio", "Clips"],
  "copy-desk": ["Studio", "Copy Desk"],
  prompts: ["Studio", "Prompts"],
  settings: ["Studio", "Settings"],
}

const ROLE_LABEL = { member: "Clipper", admin: "Admin", owner: "Owner" } as const

interface TopBarProps {
  currentPage: string
  onOpenSearch: () => void
  account: AccountStatus
}

export function TopBar({ currentPage, onOpenSearch, account }: TopBarProps) {
  const breadcrumbs = pageTitles[currentPage] ?? [currentPage]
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
    <header className="h-14 border-b border-border bg-card/50 backdrop-blur-sm flex items-center px-4 gap-3 shrink-0 sticky top-0 z-20">
      <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground" />
      <Separator orientation="vertical" className="h-5" />

      <nav className="flex min-w-0 items-center gap-1 text-sm">
        {breadcrumbs.map((crumb, i) => (
          <span key={crumb} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5 text-muted-foreground/50" />}
            <span className={i === breadcrumbs.length - 1 ? "text-foreground font-medium" : "text-muted-foreground"}>
              {crumb}
            </span>
          </span>
        ))}
      </nav>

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

      {account.mode === "required" && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              aria-label="Account"
              className="flex size-8 items-center justify-center rounded-full border border-border bg-raised text-xs font-semibold text-foreground"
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

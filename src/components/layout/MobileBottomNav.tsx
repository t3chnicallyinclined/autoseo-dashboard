import { useState } from "react"
import { MoreHorizontal, Plus, X } from "lucide-react"
import { navItems } from "@/components/layout/AppSidebar"
import { isBetaVisible } from "@/lib/beta"
import { isAdmin } from "@/lib/roles"
import type { Role } from "@/lib/live"

interface MobileBottomNavProps {
  currentPage: string
  onNavigate: (page: string) => void
  role: Role | null | undefined
  platformAdmin?: boolean
}

/**
 * How many rows fit on the bar before the rest go behind More.
 *
 * Taken off the front of the nav rather than named page by page: a hard-coded
 * list of three pages went empty the day the nav changed, and left a bar with
 * nothing on it but More.
 */
const PRIMARY_COUNT = 4

export function MobileBottomNav({ currentPage, onNavigate, role, platformAdmin = false }: MobileBottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const allItems = navItems(role, platformAdmin)
  const primaryItems = allItems.slice(0, PRIMARY_COUNT)
  const hasMore = allItems.length > primaryItems.length

  const handleNavigate = (page: string) => {
    onNavigate(page)
    setMoreOpen(false)
  }

  const isMoreActive = !primaryItems.some(item => item.page === currentPage)

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col animate-in slide-in-from-bottom duration-200">
          <div className="flex items-center justify-between p-4 pt-[calc(1rem+env(safe-area-inset-top))] border-b border-border">
            <h2 className="text-lg font-semibold">Navigation</h2>
            <button
              onClick={() => setMoreOpen(false)}
              aria-label="Close"
              className="size-10 flex items-center justify-center rounded-full hover:bg-accent transition-colors"
            >
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-3 gap-3">
              {allItems.map(item => (
                <button
                  key={item.page}
                  onClick={() => handleNavigate(item.page)}
                  className={`flex flex-col items-center gap-2 p-4 rounded-xl transition-colors min-h-[80px] ${
                    currentPage === item.page ? "bg-primary/10 text-primary" : "hover:bg-accent text-muted-foreground"
                  }`}
                >
                  <item.icon className="size-6" />
                  <span className="text-xs font-medium text-center">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Start a job, for the people who run them. Hidden with the page it
          opens: a button that lands on a screen the nav does not have is a
          button that looks broken. */}
      {isAdmin(role) && isBetaVisible("work") && (
        <button
          onClick={() => handleNavigate("work")}
          aria-label="New job"
          className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] right-4 z-40 size-14 rounded-full bg-primary text-primary-foreground shadow-[0_12px_32px_rgba(0,0,0,.45)] flex items-center justify-center hover:bg-white active:scale-95 transition-transform md:hidden"
        >
          <Plus className="size-6" />
        </button>
      )}

      <nav className="fixed bottom-0 left-0 right-0 z-40 h-[calc(3.5rem+env(safe-area-inset-bottom))] bg-card border-t border-border flex items-start justify-around px-2 pt-1.5 md:hidden safe-area-bottom">
        {primaryItems.map(item => (
          <button
            key={item.page}
            onClick={() => handleNavigate(item.page)}
            className={`flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] rounded-lg transition-colors ${
              currentPage === item.page ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <item.icon className="size-5" />
            <span className="text-[10.5px] font-medium">{item.label}</span>
          </button>
        ))}
        {hasMore && (
          <button
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] rounded-lg transition-colors ${
              isMoreActive ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <MoreHorizontal className="size-5" />
            <span className="text-[10.5px] font-medium">More</span>
          </button>
        )}
      </nav>
    </>
  )
}

import { describe, expect, it } from "vitest"
import { BETA_PAGES, CREW_ENABLED, CREW_PAGES, isBetaVisible, visibleNavItems } from "./beta"

describe("beta page gating", () => {
  it("exposes exactly the five pages the product is", () => {
    // Point it at something, clips come out. Listed explicitly so widening it
    // is a deliberate edit here rather than something that drifts in from a
    // nav file — which is how it got to twelve.
    expect([...BETA_PAGES]).toEqual([
      "clips",
      "copy-desk",
      "sources",
      "rules",
      "settings",
    ])
  })

  it("keeps the crew's pages out until that release", () => {
    // Deferred, not deleted: every one of these still exists and the server
    // still enforces who may call it. Only the ways in are withheld.
    for (const page of CREW_PAGES) expect(isBetaVisible(page)).toBe(false)
    expect(CREW_ENABLED).toBe(false)
  })

  it("hides the mock and posting pages", () => {
    // Each of these is either hardcoded fixtures, a permanently-empty stub,
    // or a posting surface beta does not ship. Listed explicitly so that
    // re-enabling one is a deliberate edit here, not an accident elsewhere.
    for (const page of [
      // Collapsed into Work: Dashboard duplicated Pipeline and Jobs, and
      // Pipeline could only ever render a single job.
      "dashboard",
      "pipeline",
      "jobs",
      "platforms",
      "social-copy",
      "schedule",
      "analytics",
      "trends",
      "ranker",
      "shows",
      "agents",
      "library",
    ]) {
      expect(isBetaVisible(page)).toBe(false)
    }
  })

  it("filters nav items regardless of their shape", () => {
    const items = [
      { page: "rules", label: "Rules" },
      { page: "schedule", label: "Schedule" },
      { page: "clips", label: "Clips", shortcut: "C" },
    ]
    expect(visibleNavItems(items).map(i => i.page)).toEqual(["rules", "clips"])
  })

  it("drops unknown page ids rather than letting them through", () => {
    expect(isBetaVisible("does-not-exist")).toBe(false)
    expect(visibleNavItems([{ page: "typo" }])).toEqual([])
  })
})

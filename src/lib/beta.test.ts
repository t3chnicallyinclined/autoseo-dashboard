import { describe, expect, it } from "vitest"
import { BETA_PAGES, isBetaVisible, visibleNavItems } from "./beta"

describe("beta page gating", () => {
  it("exposes exactly the pages the beta flow needs", () => {
    // Listed explicitly so widening beta is a deliberate edit here rather than
    // something that drifts in from a nav file.
    expect([...BETA_PAGES]).toEqual([
      "live-room",
      "my-posts",
      "campaign",
      "clippers",
      "campaign-setup",
      "live-tuning",
      "work",
      "brief",
      "clips",
      "copy-desk",
      "prompts",
      "settings",
    ])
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
      { page: "work", label: "Work" },
      { page: "schedule", label: "Schedule" },
      { page: "clips", label: "Clips", shortcut: "C" },
    ]
    expect(visibleNavItems(items).map(i => i.page)).toEqual(["work", "clips"])
  })

  it("drops unknown page ids rather than letting them through", () => {
    expect(isBetaVisible("does-not-exist")).toBe(false)
    expect(visibleNavItems([{ page: "typo" }])).toEqual([])
  })
})

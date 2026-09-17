import { describe, expect, it } from "vitest"
import { canOpen, homePage, isAdmin } from "./roles"
import { BETA_PAGES, isBetaVisible } from "./beta"

describe("roles", () => {
  it("keeps clippers to the live room and their own posts", () => {
    for (const page of ["live-room", "my-posts"]) expect(canOpen(page, "member")).toBe(true)
    for (const page of ["campaign", "clippers", "sources", "rules", "work", "settings"]) {
      expect(canOpen(page, "member")).toBe(false)
    }
  })

  it("lets admins and owners open everything", () => {
    for (const role of ["admin", "owner"] as const) {
      expect(isAdmin(role)).toBe(true)
      expect(canOpen("live-tuning", role)).toBe(true)
      expect(canOpen("live-room", role)).toBe(true)
    }
    expect(isAdmin(null)).toBe(false)
  })

  it("keeps settings to whoever runs the server, not to campaign owners", () => {
    // With open sign-up every newcomer owns a campaign. If owning one opened
    // Settings, every newcomer would be shown a page the server refuses.
    expect(canOpen("settings", "owner", false)).toBe(false)
    expect(canOpen("settings", "admin", false)).toBe(false)
    // The control: the server says this person runs it, so it opens.
    expect(canOpen("settings", "owner", true)).toBe(true)
    // Everything a campaign owner actually uses is unaffected.
    expect(canOpen("sources", "owner", false)).toBe(true)
    expect(canOpen("clips", "admin", false)).toBe(true)
  })

  it("gives every campaign owner Rules, because Rules shape their files", () => {
    expect(canOpen("rules", "owner", false)).toBe(true)
    expect(canOpen("rules", "admin", false)).toBe(true)
    // The control: a clipper still cannot change a campaign's rules.
    expect(canOpen("rules", "member", false)).toBe(false)
  })

  it("never lands an admin or owner on a page the release hides", () => {
    for (const role of ["admin", "owner"] as const) {
      const home = homePage(role)
      expect(isBetaVisible(home), `${role} home "${home}" must be in this release`).toBe(true)
      expect(canOpen(home, role), `${role} must be allowed to open "${home}"`).toBe(true)
    }
  })

  it("records that a clipper has nowhere to go while the crew is off", () => {
    // Not something to paper over here. `canOpen` grants a member only the
    // crew's pages, and this release hides those, so there is no page to send
    // them to — and the server would refuse them the admin routes anyway.
    // Written down rather than worked around: the day the crew returns,
    // live-room re-enters BETA_PAGES and this test fails, which is the
    // reminder to give clippers a landing page again.
    expect(BETA_PAGES.some(p => canOpen(p, "member"))).toBe(false)
    expect(isBetaVisible(homePage("member"))).toBe(false)
  })

  it("sends each role to its own home", () => {
    expect(homePage("member")).toBe("live-room")
    expect(homePage("owner")).toBe("clips")
  })
})

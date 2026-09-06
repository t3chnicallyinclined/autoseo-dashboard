import { describe, expect, it } from "vitest"
import { fixturePolicy } from "./client"

/**
 * These guard a shipping accident, not a subtlety.
 *
 * `.env.example` used to ship `VITE_USE_SAMPLE=true`, and the old
 * implementation checked that flag before it checked the build mode. Anyone
 * who copied the example file and ran a production build served the fixtures
 * in `src/data/sample.ts` as real clips, costs and analytics.
 */
describe("fixturePolicy", () => {
  it("never serves fixtures in a production build, even when asked to", () => {
    expect(fixturePolicy({ useSample: true, dev: false })).toBe("never")
  })

  it("never serves fixtures in a production build when not asked to", () => {
    expect(fixturePolicy({ useSample: false, dev: false })).toBe("never")
  })

  it("serves fixtures unconditionally in dev when explicitly requested", () => {
    expect(fixturePolicy({ useSample: true, dev: true })).toBe("always")
  })

  it("falls back to fixtures only on error in a normal dev build", () => {
    expect(fixturePolicy({ useSample: false, dev: true })).toBe("on-error")
  })

  it("treats the build mode as the deciding input", () => {
    // The whole point of the fix: flipping `dev` must flip the outcome
    // regardless of what `useSample` says.
    for (const useSample of [true, false]) {
      expect(fixturePolicy({ useSample, dev: false })).toBe("never")
      expect(fixturePolicy({ useSample, dev: true })).not.toBe("never")
    }
  })
})

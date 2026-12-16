import { describe, expect, it } from 'vitest'
import { inReleaseWindow, shouldRun } from './releaseWindow'

const rel = [{ name: 'X', date: '2026-12-16' }]
describe('release window', () => {
  it('covers release day to +3 days (UTC)', () => {
    expect(inReleaseWindow(rel, new Date('2026-12-15T23:00:00Z'))).toBe(false)
    expect(inReleaseWindow(rel, new Date('2026-12-16T00:10:00Z'))).toBe(true)
    expect(inReleaseWindow(rel, new Date('2026-12-19T23:15:00Z'))).toBe(true)
    expect(inReleaseWindow(rel, new Date('2026-12-20T00:15:00Z'))).toBe(false)
  })
  it('runs from 5:00 Paris time daily (any fire after), every fire in a window', () => {
    expect(shouldRun([], new Date('2026-12-11T04:15:00Z'))).toBe(true) // winter: UTC+1
    expect(shouldRun([], new Date('2026-07-11T03:15:00Z'))).toBe(true) // summer: UTC+2
    expect(shouldRun([], new Date('2026-12-11T03:15:00Z'))).toBe(false) // 4:15 Paris
    expect(shouldRun([], new Date('2026-12-11T15:36:00Z'))).toBe(true) // delayed fire, same day
    expect(shouldRun([], new Date('2026-12-11T23:15:00Z'))).toBe(false) // 0:15 Paris
    expect(shouldRun(rel, new Date('2026-12-16T01:15:00Z'))).toBe(true)
    expect(shouldRun(rel, new Date('2026-12-17T09:15:00Z'))).toBe(true)
    expect(shouldRun([], new Date('2026-11-04T02:15:00Z'), true)).toBe(true)
  })
})

// Decides whether the update-sets (hourly) workflow must do its job (used by scripts/release-window.mjs).

export interface ReleaseDate { date: string }

/** True when today (UTC) is within [release date, release date + 3 days] of one release. */
export function inReleaseWindow(releases: ReleaseDate[], now: Date): boolean {
  const day = now.toISOString().slice(0, 10)
  return releases.some((r) => {
    if (!/^\d{4}-\d{2}-\d{2}/.test(r?.date ?? '')) return false
    const start = r.date.slice(0, 10)
    const end = new Date(Date.parse(start + 'T00:00:00Z') + 3 * 86400000).toISOString().slice(0, 10)
    return day >= start && day <= end
  })
}

/** Hour (0-23) in Paris time, summer time included. */
export const parisHour = (now: Date): number =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(now))

/** First hour of the daily check, Paris time (Nicolas, 2026-12-11: 5h15). */
export const DAILY_PARIS_HOUR = 5

/**
 * Manual dispatch, release window (every run), or any run from 5:00 Paris time to midnight. GitHub skips most
 * hourly scheduled runs (only 1 or 2 a day fired in Dec. 2026, at random hours), so requiring exactly 5:xx meant
 * the daily check almost never ran. The workflow skips the PR when an open one already has the same data.
 */
export const shouldRun = (releases: ReleaseDate[], now: Date, always = false): boolean =>
  always || parisHour(now) >= DAILY_PARIS_HOUR || inReleaseWindow(releases, now)

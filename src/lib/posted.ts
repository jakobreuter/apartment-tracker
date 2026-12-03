import type { Listing } from './types'

export interface Posted {
  /** Epoch ms. */
  time: number
  /** 'posted' is the ad's own date; 'seen' is when the tracker first found it. */
  kind: 'posted' | 'seen'
  /** False when the date is worked out from text like "23 hours ago". */
  exact: boolean
}

const UNIT_MS: Record<string, number> = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
  month: 2_592_000_000,
}

/** Parses Facebook's "23 hours ago" / "about an hour ago" relative to when it was scraped. */
function parseRelative(text: string, from: number): number | null {
  const match = text.toLowerCase().match(/(\d+|an?)\s+(minute|hour|day|week|month)s?\s+ago/)
  if (!match) return null
  const count = /^\d+$/.test(match[1]) ? Number(match[1]) : 1
  return from - count * UNIT_MS[match[2]]
}

function toTime(iso: string | null | undefined): number | null {
  if (!iso) return null
  const time = Date.parse(iso)
  return Number.isNaN(time) ? null : time
}

export function postedInfo(listing: Listing): Posted | null {
  const posted = toTime(listing.posted_at)
  if (posted != null) return { time: posted, kind: 'posted', exact: true }

  const seen = toTime(listing.first_seen_at)
  if (listing.fb_listed && seen != null) {
    const relative = parseRelative(listing.fb_listed, seen)
    if (relative != null) return { time: relative, kind: 'posted', exact: false }
  }
  // SpareRoom has no posting date, only a "new today" flag.
  if (listing.source === 'spareroom' && listing.is_new && seen != null) return { time: seen, kind: 'posted', exact: false }
  if (seen != null) return { time: seen, kind: 'seen', exact: true }
  return null
}

export function formatAge(time: number, now = Date.now()): string {
  const diff = Math.max(0, now - time)
  const minutes = Math.round(diff / UNIT_MS.minute)
  if (minutes < 60) return minutes <= 1 ? 'just now' : `${minutes} min ago`
  const hours = Math.round(diff / UNIT_MS.hour)
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  const days = Math.round(diff / UNIT_MS.day)
  if (days < 14) return days === 1 ? 'yesterday' : `${days} days ago`
  const weeks = Math.round(diff / UNIT_MS.week)
  if (days < 60) return `${weeks} weeks ago`
  return `${Math.round(diff / UNIT_MS.month)} months ago`
}

export function formatDay(time: number): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(time)
}

/** "Posted 3 days ago" or "First seen 2 hours ago". */
export function postedLabel(listing: Listing): string | null {
  const info = postedInfo(listing)
  if (!info) return null
  const age = formatAge(info.time)
  if (info.kind === 'seen') return `First seen ${age}`
  // SpareRoom's "new today" flag only tells us the day.
  if (listing.source === 'spareroom' && !info.exact) return 'Posted today'
  return `Posted ${info.exact ? '' : '~'}${age}`
}

export function postedTitle(listing: Listing): string | undefined {
  const info = postedInfo(listing)
  if (!info) return undefined
  if (info.kind === 'seen') {
    return `This site doesn't show a posting date. The tracker first found it on ${formatDay(info.time)}.`
  }
  return info.exact ? `Posted ${formatDay(info.time)}` : `Posted around ${formatDay(info.time)}, worked out from the ad's "listed … ago" text`
}

/** Fresh ads go fast; flag anything from the last two days. */
export function isFresh(listing: Listing): boolean {
  const info = postedInfo(listing)
  return !!info && info.kind === 'posted' && Date.now() - info.time < 2 * UNIT_MS.day
}

export function postedSortKey(listing: Listing): number {
  return postedInfo(listing)?.time ?? 0
}

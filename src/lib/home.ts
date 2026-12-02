import type { Listing } from './types'

/**
 * Jakob's home. Coordinates are the OpenStreetMap house node for this address
 * (40.688763, -73.985113), about 20 m from the rough 40.6886, -73.9850 estimate.
 */
export const HOME = {
  address: '225 Schermerhorn Street, Brooklyn, NY 11201',
  lat: 40.688763,
  lng: -73.985113,
} as const

const EARTH_MILES = 3958.7613

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

/** Great-circle distance in miles. */
export function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRadians(lat2 - lat1)
  const dLng = toRadians(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function distanceFromHome(listing: Listing): number | null {
  if (listing.lat == null || listing.lng == null) return null
  const lat = Number(listing.lat)
  const lng = Number(listing.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return haversineMiles(HOME.lat, HOME.lng, lat, lng)
}

export function formatDistance(miles: number | null): string {
  if (miles == null) return 'Distance unknown'
  if (miles < 0.1) return 'under 0.1 mi from home'
  const digits = miles < 10 ? 1 : 0
  return `${miles.toFixed(digits)} mi from home`
}

/** Closest to home first. Listings with no coordinates sort last. */
export function sortByDistance(rows: Listing[]): Listing[] {
  return [...rows].sort((a, b) => {
    const da = distanceFromHome(a)
    const db = distanceFromHome(b)
    if (da == null && db == null) return (a.search_rank ?? 1_000_000_000) - (b.search_rank ?? 1_000_000_000)
    if (da == null) return 1
    if (db == null) return -1
    if (da !== db) return da - db
    return (a.search_rank ?? 1_000_000_000) - (b.search_rank ?? 1_000_000_000)
  })
}

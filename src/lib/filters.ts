import { postedSortKey } from './posted'
import type { Listing } from './types'

export const BUDGET = 2500
export const ANCHOR: [number, number] = [40.6937, -73.989859]
export const RADIUS_METERS = 6437

export const FAVORITE_AREAS = [
  'Fort Greene',
  'Downtown Brooklyn',
  'Brooklyn Heights',
  'DUMBO',
  'Carroll Gardens',
  'Williamsburg',
]
export const NEARBY_AREAS = [
  'Boerum Hill',
  'Cobble Hill',
  'Clinton Hill',
  'Prospect Heights',
  'Park Slope',
  'Gowanus',
  'Red Hook',
  'Greenpoint',
  'Vinegar Hill',
  'Columbia Waterfront',
  'South Slope',
  'East Williamsburg',
]

export type StatusFilter = 'all' | 'undecided' | 'approved' | 'held' | 'rejected'
export type SourceFilter = 'all' | 'spareroom' | 'craigslist' | 'facebook'
export type RoomFilter = 'any' | 'private_room' | 'multi_room' | 'studio' | 'whole'
export type SortKey = 'newest' | 'rent_asc' | 'rent_desc'

export interface Filters {
  status: StatusFilter
  source: SourceFilter
  favoriteAreas: boolean
  maxRent: number
  room: RoomFilter
  hideColiving: boolean
  hideFeatured: boolean
  hideOverBudget: boolean
  query: string
  sort: SortKey
}

export const DEFAULT_FILTERS: Filters = {
  status: 'undecided',
  source: 'all',
  favoriteAreas: true,
  maxRent: BUDGET,
  room: 'any',
  hideColiving: true,
  hideFeatured: false,
  hideOverBudget: true,
  query: '',
  sort: 'newest',
}

const STORAGE_KEY = 'apartment-tracker-filters'

const STATUSES: StatusFilter[] = ['all', 'undecided', 'approved', 'held', 'rejected']
const SOURCES: SourceFilter[] = ['all', 'spareroom', 'craigslist', 'facebook']
const ROOMS: RoomFilter[] = ['any', 'private_room', 'multi_room', 'studio', 'whole']
const SORTS: SortKey[] = ['newest', 'rent_asc', 'rent_desc']

function isStatus(value: string | null): value is StatusFilter {
  return !!value && STATUSES.includes(value as StatusFilter)
}
function isSource(value: string | null): value is SourceFilter {
  return !!value && SOURCES.includes(value as SourceFilter)
}
function isRoom(value: string | null): value is RoomFilter {
  return !!value && ROOMS.includes(value as RoomFilter)
}
function isSort(value: string | null): value is SortKey {
  return !!value && SORTS.includes(value as SortKey)
}

function clampRent(value: number): number {
  if (!Number.isFinite(value)) return BUDGET
  return Math.min(BUDGET, Math.max(700, Math.round(value)))
}

export function matchesStatus(listing: Listing, status: StatusFilter): boolean {
  if (status === 'all') return true
  if (status === 'undecided') return !listing.decision_status
  return listing.decision_status === status
}

export function matchesFilters(listing: Listing, filters: Filters, ignore?: { status?: boolean; coliving?: boolean }): boolean {
  if (!ignore?.status && !matchesStatus(listing, filters.status)) return false
  if (filters.source !== 'all' && listing.source !== filters.source) return false
  if (filters.favoriteAreas && listing.area_tier !== 'favorite' && listing.area_tier !== 'nearby') return false

  const rent = listing.rent_monthly == null ? null : Number(listing.rent_monthly)
  if (rent != null && Number.isFinite(rent)) {
    if (rent > BUDGET) {
      if (filters.hideOverBudget) return false
    } else if (rent > filters.maxRent) {
      return false
    }
  }

  if (!ignore?.coliving && filters.hideColiving && listing.is_coliving) return false
  if (filters.hideFeatured && listing.is_featured) return false

  if (filters.room === 'whole') {
    if (!(listing.room_type === 'whole' || listing.is_whole_place)) return false
  } else if (filters.room !== 'any' && listing.room_type !== filters.room) {
    return false
  }

  const query = filters.query.trim().toLowerCase()
  if (query) {
    const haystack = [
      listing.title,
      listing.area,
      listing.area_raw,
      listing.snippet,
      listing.station,
      listing.zip,
      listing.room_label,
      listing.advertiser,
      listing.advertiser_role,
    ]
      .filter(Boolean)
      .join('\n')
      .toLowerCase()
    if (!haystack.includes(query)) return false
  }

  return true
}

export function sortListings(rows: Listing[], sort: SortKey): Listing[] {
  return [...rows].sort((a, b) => {
    const contacted = Number(!!b.already_contacted) - Number(!!a.already_contacted)
    if (contacted) return contacted

    if (sort === 'rent_asc' || sort === 'rent_desc') {
      const missing = sort === 'rent_asc' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY
      const ar = a.rent_monthly == null ? missing : Number(a.rent_monthly)
      const br = b.rent_monthly == null ? missing : Number(b.rent_monthly)
      if (ar !== br) return sort === 'rent_asc' ? ar - br : br - ar
    }

    if (sort === 'newest') {
      const posted = postedSortKey(b) - postedSortKey(a)
      if (posted) return posted
    }

    const rank = (a.search_rank ?? 1_000_000_000) - (b.search_rank ?? 1_000_000_000)
    if (rank) return rank
    return a.source_id.localeCompare(b.source_id)
  })
}

export interface StatusCounts {
  all: number
  undecided: number
  approved: number
  held: number
  rejected: number
}

export function countStatuses(rows: Listing[]): StatusCounts {
  const counts: StatusCounts = { all: rows.length, undecided: 0, approved: 0, held: 0, rejected: 0 }
  for (const row of rows) {
    if (row.decision_status === 'approved') counts.approved += 1
    else if (row.decision_status === 'held') counts.held += 1
    else if (row.decision_status === 'rejected') counts.rejected += 1
    else counts.undecided += 1
  }
  return counts
}

function fromParams(params: URLSearchParams): Filters {
  const max = Number(params.get('max'))
  return {
    status: isStatus(params.get('status')) ? (params.get('status') as StatusFilter) : DEFAULT_FILTERS.status,
    source: isSource(params.get('source')) ? (params.get('source') as SourceFilter) : DEFAULT_FILTERS.source,
    favoriteAreas: params.get('areas') === 'all' ? false : true,
    maxRent: params.has('max') ? clampRent(max) : DEFAULT_FILTERS.maxRent,
    room: isRoom(params.get('room')) ? (params.get('room') as RoomFilter) : DEFAULT_FILTERS.room,
    hideColiving: params.get('coliving') === 'show' ? false : true,
    hideFeatured: params.get('featured') === 'hide',
    hideOverBudget: params.get('over') === 'show' ? false : true,
    query: params.get('q') ?? '',
    sort: isSort(params.get('sort')) ? (params.get('sort') as SortKey) : DEFAULT_FILTERS.sort,
  }
}

function fromStorage(): Filters | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Filters>
    return {
      ...DEFAULT_FILTERS,
      ...parsed,
      status: isStatus(parsed.status ?? null) ? parsed.status! : DEFAULT_FILTERS.status,
      source: isSource(parsed.source ?? null) ? parsed.source! : DEFAULT_FILTERS.source,
      room: isRoom(parsed.room ?? null) ? parsed.room! : DEFAULT_FILTERS.room,
      sort: isSort(parsed.sort ?? null) ? parsed.sort! : DEFAULT_FILTERS.sort,
      maxRent: clampRent(Number(parsed.maxRent ?? BUDGET)),
      query: typeof parsed.query === 'string' ? parsed.query : '',
    }
  } catch {
    return null
  }
}

export function readFilters(): Filters {
  const params = new URLSearchParams(window.location.search)
  if ([...params.keys()].some((key) => ['status', 'source', 'areas', 'max', 'room', 'coliving', 'featured', 'over', 'q', 'sort'].includes(key))) {
    return fromParams(params)
  }
  return fromStorage() ?? DEFAULT_FILTERS
}

export function writeFilters(filters: Filters): void {
  const params = new URLSearchParams()
  if (filters.status !== DEFAULT_FILTERS.status) params.set('status', filters.status)
  if (filters.source !== DEFAULT_FILTERS.source) params.set('source', filters.source)
  if (!filters.favoriteAreas) params.set('areas', 'all')
  if (filters.maxRent !== DEFAULT_FILTERS.maxRent) params.set('max', String(filters.maxRent))
  if (filters.room !== DEFAULT_FILTERS.room) params.set('room', filters.room)
  if (!filters.hideColiving) params.set('coliving', 'show')
  if (filters.hideFeatured) params.set('featured', 'hide')
  if (!filters.hideOverBudget) params.set('over', 'show')
  if (filters.query.trim()) params.set('q', filters.query.trim())
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set('sort', filters.sort)

  const query = params.toString()
  const next = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
  window.history.replaceState(null, '', next)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters))
  } catch {
    /* private mode */
  }
}

export function sameFilters(a: Filters, b: Filters): boolean {
  return (
    a.status === b.status &&
    a.source === b.source &&
    a.favoriteAreas === b.favoriteAreas &&
    a.maxRent === b.maxRent &&
    a.room === b.room &&
    a.hideColiving === b.hideColiving &&
    a.hideFeatured === b.hideFeatured &&
    a.hideOverBudget === b.hideOverBudget &&
    a.query === b.query &&
    a.sort === b.sort
  )
}

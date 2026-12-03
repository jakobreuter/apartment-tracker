import { useEffect, useMemo, useRef, useState } from 'react'
import { FilterBar } from './components/FilterBar'
import { Lightbox } from './components/Lightbox'
import { ListingCard } from './components/ListingCard'
import { MapPanel, type MapHandle } from './components/MapPanel'
import { SwipeDeck } from './components/SwipeDeck'
import { Dot } from './components/status'
import { sortByDistance } from './lib/home'
import { fetchListings, upsertDecision } from './lib/api'
import {
  DEFAULT_FILTERS,
  countStatuses,
  matchesFilters,
  matchesStatus,
  readFilters,
  sameFilters,
  sortListings,
  writeFilters,
  type Filters,
  type StatusFilter,
} from './lib/filters'
import { formatWhen, listingKey, statusLabel } from './lib/format'
import type { DecisionStatus, Listing } from './lib/types'

const STATUS_CHIPS: { id: StatusFilter; label: string; dot?: 'undecided' | 'approved' | 'held' | 'rejected' }[] = [
  { id: 'undecided', label: 'To review', dot: 'undecided' },
  { id: 'approved', label: 'Approved', dot: 'approved' },
  { id: 'held', label: 'Held', dot: 'held' },
  { id: 'rejected', label: 'Rejected', dot: 'rejected' },
  { id: 'all', label: 'All' },
]

interface ToastState {
  message: string
  undo?: () => void
}

export function App() {
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [filters, setFilters] = useState<Filters>(() => readFilters())
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [gallery, setGallery] = useState<Listing | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [view, setView] = useState<'swipe' | 'grid'>(() => {
    try {
      return localStorage.getItem('apartment-tracker-view') === 'grid' ? 'grid' : 'swipe'
    } catch {
      return 'swipe'
    }
  })
  const [mapOpen, setMapOpen] = useState(() => {
    try {
      return localStorage.getItem('apartment-tracker-map-open') !== '0'
    } catch {
      return true
    }
  })
  const listingsRef = useRef(listings)
  const filtersRef = useRef(filters)
  const inflight = useRef(new Set<string>())
  const tails = useRef(new Map<string, Promise<unknown>>())
  const mapRef = useRef<MapHandle>(null)
  const headerRef = useRef<HTMLElement>(null)
  const mapFocusKey = useRef<string | null>(null)
  listingsRef.current = listings
  filtersRef.current = filters

  useEffect(() => {
    writeFilters(filters)
  }, [filters])

  useEffect(() => {
    try {
      localStorage.setItem('apartment-tracker-map-open', mapOpen ? '1' : '0')
    } catch {
      /* private mode */
    }
  }, [mapOpen])

  useEffect(() => {
    try {
      localStorage.setItem('apartment-tracker-view', view)
    } catch {
      /* private mode */
    }
  }, [view])

  useEffect(() => {
    if (!mapOpen || !mapFocusKey.current) return
    const key = mapFocusKey.current
    const frame = window.requestAnimationFrame(() => {
      mapRef.current?.focus(key)
      mapFocusKey.current = null
      if (window.matchMedia('(min-width: 1280px)').matches) return
      document.getElementById('listing-map')?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [mapOpen, selectedKey])

  useEffect(() => {
    const header = headerRef.current
    if (!header) return
    const apply = () => {
      document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`)
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(header)
    return () => observer.disconnect()
  }, [loading])

  async function load(mode: 'initial' | 'refresh') {
    if (mode === 'refresh') setRefreshing(true)
    else setLoading(true)
    try {
      const rows = await fetchListings()
      setListings((current) => {
        if (inflight.current.size === 0) return rows
        return rows.map((row) => {
          const key = listingKey(row)
          if (!inflight.current.has(key)) return row
          return current.find((item) => listingKey(item) === key) ?? row
        })
      })
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load listings')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load('initial')
    let last = 0
    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - last < 1500) return
      last = now
      void load('refresh')
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), toast.undo ? 6000 : 3200)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const pool = useMemo(() => listings.filter((listing) => matchesFilters(listing, filters, { status: true })), [listings, filters])
  const counts = useMemo(() => countStatuses(pool), [pool])
  const shown = useMemo(
    () => sortListings(pool.filter((listing) => matchesStatus(listing, filters.status)), filters.sort),
    [pool, filters.status, filters.sort],
  )
  const queue = useMemo(
    () => sortByDistance(listings.filter((listing) => matchesFilters(listing, { ...filters, status: 'undecided' }))),
    [listings, filters],
  )
  const hiddenColiving = useMemo(
    () =>
      listings.filter(
        (listing) =>
          listing.is_coliving &&
          matchesFilters(listing, filters, { status: true, coliving: true }) &&
          matchesStatus(listing, filters.status),
      ).length,
    [listings, filters],
  )
  const pulledAt = useMemo(() => {
    let max = ''
    for (const listing of listings) {
      if (listing.last_seen_at && listing.last_seen_at > max) max = listing.last_seen_at
    }
    return max || null
  }, [listings])

  function updateListing(key: string, patch: Partial<Listing>) {
    const next = listingsRef.current.map((listing) => (listingKey(listing) === key ? { ...listing, ...patch } : listing))
    listingsRef.current = next
    setListings(next)
  }

  function commit(
    source: string,
    sourceId: string,
    next: { status: DecisionStatus; note: string | null },
    options?: { quiet?: boolean },
  ) {
    const key = listingKey({ source, source_id: sourceId })
    const current = listingsRef.current.find((listing) => listingKey(listing) === key)
    if (!current) return Promise.resolve()

    const snapshot = {
      decision_status: current.decision_status,
      decision_note: current.decision_note,
      decided_by: current.decided_by,
    }
    const unchanged =
      snapshot.decision_status === next.status &&
      (snapshot.decision_note ?? null) === next.note &&
      (snapshot.decided_by === 'jakob' || (next.status == null && next.note == null && snapshot.decided_by == null))
    if (unchanged) return Promise.resolve()

    updateListing(key, {
      decision_status: next.status,
      decision_note: next.note,
      decided_by: 'jakob',
    })

    const leavesList = !matchesStatus({ ...current, decision_status: next.status }, filtersRef.current.status)
    inflight.current.add(key)

    let settled: Promise<unknown> = Promise.resolve()
    const job = (tails.current.get(key) ?? Promise.resolve()).then(async () => {
      try {
        await upsertDecision({ source, source_id: sourceId, status: next.status, note: next.note })
        if (!options?.quiet && leavesList && snapshot.decision_status !== next.status) {
          setToast({
            message: `${statusLabel(next.status, 'Cleared')}. Off this list.`,
            undo: () => {
              void commit(source, sourceId, { status: snapshot.decision_status, note: snapshot.decision_note })
            },
          })
        }
      } catch (err) {
        updateListing(key, snapshot)
        setToast({ message: err instanceof Error ? err.message : 'Could not save' })
        throw err
      } finally {
        if (tails.current.get(key) === settled) inflight.current.delete(key)
      }
    })
    settled = job.catch(() => {})
    tails.current.set(key, settled)
    return job
  }

  function focusListing(key: string) {
    setSelectedKey(key)
    const listing = listingsRef.current.find((item) => listingKey(item) === key)
    const element = listing ? document.getElementById(`listing-${listing.source}-${listing.source_id}`) : null
    if (!element) return
    element.style.contentVisibility = 'visible'
    element.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center',
    })
  }

  const galleryPhotos = gallery?.photo_urls?.filter(Boolean) ?? []

  const filterBar = (showSort: boolean) => (
    <FilterBar
      filters={filters}
      hiddenColiving={filters.hideColiving ? hiddenColiving : 0}
      canReset={!sameFilters({ ...filters, status: DEFAULT_FILTERS.status }, DEFAULT_FILTERS)}
      onChange={setFilters}
      onReset={() => setFilters({ ...DEFAULT_FILTERS, status: filters.status })}
      showSort={showSort}
    />
  )
  const gridCols = mapOpen
    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3'
    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'

  return (
    <div className="min-h-screen">
      <header ref={headerRef} className="sticky top-0 z-40 bg-sign text-white">
        <div className="mx-auto flex w-full max-w-[1760px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-baseline gap-3">
            <h1 className="font-display text-xl font-bold">Apartment tracker</h1>
            <p className="hidden text-sm text-white/55 lg:block">Brooklyn near 11201, up to $2,500 a month</p>
          </div>

          <nav className="order-last flex w-full gap-1 sm:order-none sm:ml-auto sm:w-auto" aria-label="View">
            <ViewTab active={view === 'swipe'} onClick={() => setView('swipe')} label="Review" count={queue.length} />
            <ViewTab active={view === 'grid'} onClick={() => setView('grid')} label="All listings" count={pool.length} />
          </nav>

          <div className="ml-auto flex items-center gap-3 sm:ml-0">
            <p className="hidden text-xs text-white/50 md:block">Updated {formatWhen(pulledAt)}</p>
            <button
              type="button"
              onClick={() => void load('refresh')}
              disabled={refreshing}
              className="rounded-full border border-white/25 px-3 py-1 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-60"
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>
      </header>

      {error && listings.length === 0 && !loading && (
        <div className="mx-auto max-w-lg px-4 py-16 text-center">
          <p className="font-display text-2xl font-bold">Listings didn’t load</p>
          <p className="mt-2 text-sm text-muted">{error}</p>
          <button type="button" onClick={() => void load('initial')} className="mt-4 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white">
            Try again
          </button>
        </div>
      )}

      {(listings.length > 0 || loading) && view === 'swipe' && (
        <>
          <div className="border-b border-line bg-surface">
            <div className="mx-auto max-w-[1500px] sm:px-2">{filterBar(false)}</div>
          </div>
          {error && listings.length > 0 && <p className="px-4 pt-3 text-center text-sm text-stop-ink">Refresh failed: {error}</p>}
          {loading && listings.length === 0 ? (
            <div className="mx-auto mt-6 h-[32rem] max-w-[1500px] animate-pulse rounded-2xl bg-line/70" />
          ) : (
            <SwipeDeck listings={queue} onCommit={commit} />
          )}
        </>
      )}

      {(listings.length > 0 || loading) && view === 'grid' && (
        <>
          <div className="border-b border-line bg-surface">
            <div className="mx-auto flex max-w-[1760px] items-center gap-2 px-3 pt-3 sm:px-6">
              <div className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 [scrollbar-width:none]" role="group" aria-label="Status">
                {STATUS_CHIPS.map((chip) => {
                  const active = filters.status === chip.id
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilters((current) => ({ ...current, status: chip.id }))}
                      className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                        active ? 'bg-ink text-white' : 'text-muted hover:bg-tile hover:text-ink'
                      }`}
                    >
                      {chip.dot && <Dot status={chip.dot} />}
                      {chip.label}
                      <span className={`tabular-nums ${active ? 'text-white/65' : 'text-muted/70'}`}>{counts[chip.id]}</span>
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                aria-expanded={mapOpen}
                aria-controls="listing-map"
                onClick={() => setMapOpen((open) => !open)}
                className="shrink-0 rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink hover:bg-tile"
              >
                {mapOpen ? 'Hide map' : 'Show map'}
              </button>
            </div>
            <div className="mx-auto max-w-[1760px] sm:px-2">{filterBar(true)}</div>
          </div>
          {error && listings.length > 0 && <p className="px-4 pt-3 text-sm text-stop-ink">Refresh failed: {error}</p>}

          <div
            className={`mx-auto w-full max-w-[1760px] ${
              mapOpen ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(380px,36%)]' : ''
            }`}
          >
            {mapOpen && (
              <section
                id="listing-map"
                className="scroll-mt-[var(--header-h)] px-3 pt-4 sm:px-6 xl:sticky xl:top-[var(--header-h)] xl:order-2 xl:flex xl:h-[calc(100vh-var(--header-h))] xl:flex-col xl:py-5 xl:pl-0"
              >
                <div className="isolate mx-auto aspect-[2/1] w-full max-w-3xl overflow-hidden rounded-2xl border border-line bg-surface xl:aspect-auto xl:max-w-none xl:flex-1">
                  <MapPanel ref={mapRef} listings={shown} selectedKey={selectedKey} onSelect={focusListing} />
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                  <Legend status="undecided">To review</Legend>
                  <Legend status="approved">Approved</Legend>
                  <Legend status="held">Held</Legend>
                  <Legend status="rejected">Rejected</Legend>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-ink/60" /> Location approximate
                  </span>
                </p>
              </section>
            )}

            <div className="min-w-0 px-3 pt-4 pb-10 sm:px-6 xl:order-1 xl:pt-5">
              {loading && listings.length === 0 ? (
                <div className={`grid gap-4 ${gridCols}`}>
                  {Array.from({ length: 8 }, (_, index) => (
                    <div key={index} className="h-80 animate-pulse rounded-2xl bg-line/70" />
                  ))}
                </div>
              ) : shown.length === 0 ? (
                <div className="py-20 text-center">
                  <p className="font-display text-2xl font-bold">No listings in this tab</p>
                  <p className="mt-2 text-sm text-muted">Pick another status above, or loosen the filters.</p>
                </div>
              ) : (
                <div className={`grid gap-4 ${gridCols}`}>
                  {shown.map((listing) => (
                    <ListingCard
                      key={listingKey(listing)}
                      listing={listing}
                      selected={selectedKey === listingKey(listing)}
                      onOpenPhotos={setGallery}
                      onCommit={commit}
                      onShowOnMap={(key) => {
                        mapFocusKey.current = key
                        setSelectedKey(key)
                        setMapOpen(true)
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {gallery && galleryPhotos.length > 0 && (
        <Lightbox
          title={gallery.title || 'Listing'}
          urls={galleryPhotos}
          photoCount={gallery.photo_count}
          onClose={() => setGallery(null)}
        />
      )}

      {toast && (
        <div className={`fixed inset-x-0 z-50 flex justify-center px-4 ${view === 'swipe' ? 'bottom-24' : 'bottom-4'}`} role="status">
          <div className="flex max-w-md items-center gap-3 rounded-full bg-sign px-4 py-2.5 text-sm text-white shadow-lg">
            <span>{toast.message}</span>
            {toast.undo && (
              <button type="button" onClick={() => { toast.undo?.(); setToast(null) }} className="font-semibold text-white underline">
                Undo
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ViewTab({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold sm:flex-none ${
        active ? 'bg-white text-black' : 'text-white/70 hover:bg-white/10 hover:text-white'
      }`}
    >
      {label}
      <span className={`tabular-nums ${active ? 'text-black/50' : 'text-white/45'}`}>{count}</span>
    </button>
  )
}

function Legend({ status, children }: { status: 'undecided' | 'approved' | 'held' | 'rejected'; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Dot status={status} /> {children}
    </span>
  )
}

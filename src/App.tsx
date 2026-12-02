import { useEffect, useMemo, useRef, useState } from 'react'
import { FilterBar } from './components/FilterBar'
import { Lightbox } from './components/Lightbox'
import { ListingCard } from './components/ListingCard'
import { MapPanel, type MapHandle } from './components/MapPanel'
import { SwipeDeck } from './components/SwipeDeck'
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

const STATUS_CHIPS: { id: StatusFilter; label: string }[] = [
  { id: 'undecided', label: 'Undecided' },
  { id: 'approved', label: 'Approved' },
  { id: 'held', label: 'Held' },
  { id: 'rejected', label: 'Rejected' },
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

  return (
    <div className="min-h-screen">
      <header ref={headerRef} className="sticky top-0 z-40 border-b border-line bg-paper/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1760px] flex-wrap items-start justify-between gap-3 px-3 pt-3 pb-2 sm:px-4">
          <div>
            <h1 className="font-serif text-[1.7rem] leading-none font-medium">Apartment tracker</h1>
            <p className="mt-1 text-sm text-ink/65">Brooklyn, near 11201 · up to $2,500</p>
          </div>
          <div className="text-right">
            <div className="flex flex-wrap justify-end gap-2">
              <div className="flex rounded-full border border-line bg-card p-0.5" role="group" aria-label="View">
                <button
                  type="button"
                  aria-pressed={view === 'swipe'}
                  onClick={() => setView('swipe')}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ${view === 'swipe' ? 'bg-ink text-paper' : 'text-ink'}`}
                >
                  Swipe
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'grid'}
                  onClick={() => setView('grid')}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ${view === 'grid' ? 'bg-ink text-paper' : 'text-ink'}`}
                >
                  Grid
                </button>
              </div>
              {view === 'grid' && (
                <button
                  type="button"
                  aria-expanded={mapOpen}
                  aria-controls="listing-map"
                  onClick={() => setMapOpen((open) => !open)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                    mapOpen ? 'border-moss bg-moss-soft text-moss' : 'border-line bg-card text-ink'
                  }`}
                >
                  {mapOpen ? 'Hide map' : 'Show map'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void load('refresh')}
                className="rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold text-moss"
              >
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
            <p className="mt-1 text-xs text-ink/55">Pulled {formatWhen(pulledAt)}</p>
          </div>
        </div>
        {view === 'grid' && (
        <div className="mx-auto flex w-full max-w-[1760px] flex-wrap items-center gap-1.5 px-3 pb-3 sm:px-4">
          {STATUS_CHIPS.map((chip) => {
            const active = filters.status === chip.id
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters((current) => ({ ...current, status: chip.id }))}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold ${
                  active ? 'border-ink bg-ink text-paper' : 'border-line bg-card text-ink'
                }`}
              >
                {chip.label} <span className={active ? 'text-paper/75' : 'text-ink/50'}>{counts[chip.id]}</span>
              </button>
            )
          })}
          <span className="ml-auto shrink-0 pl-2 text-sm font-medium text-ink/60">{shown.length} shown</span>
        </div>
        )}
      </header>

      {error && listings.length === 0 && !loading && (
        <div className="mx-auto max-w-lg px-4 py-16 text-center">
          <p className="font-serif text-2xl">Couldn’t load listings</p>
          <p className="mt-2 text-sm text-ink/70">{error}</p>
          <button type="button" onClick={() => void load('initial')} className="mt-4 rounded-full bg-moss px-4 py-2 text-sm font-semibold text-white">
            Try again
          </button>
        </div>
      )}

      {(listings.length > 0 || loading) && view === 'swipe' && (
        <div className="mx-auto w-full max-w-[1760px]">
          <FilterBar
            filters={filters}
            hiddenColiving={filters.hideColiving ? hiddenColiving : 0}
            canReset={!sameFilters(filters, DEFAULT_FILTERS)}
            onChange={setFilters}
            onReset={() => setFilters(DEFAULT_FILTERS)}
          />
          {error && listings.length > 0 && <p className="px-4 pt-3 text-sm text-no">Refresh failed: {error}</p>}
          {loading && listings.length === 0 ? (
            <div className="mx-auto mt-4 h-[28rem] max-w-lg animate-pulse rounded-3xl bg-line/70" />
          ) : (
            <SwipeDeck listings={queue} onCommit={commit} />
          )}
        </div>
      )}

      {(listings.length > 0 || loading) && view === 'grid' && (
        <div className="mx-auto w-full max-w-[1760px]">
          <section
            id="listing-map"
            className="scroll-mt-[var(--header-h)] border-b border-line px-3 py-3 sm:px-4"
          >
            {mapOpen ? (
              <>
                <div className="mx-auto aspect-[2/1] w-full max-w-3xl overflow-hidden rounded-2xl border border-line shadow-sm">
                  <MapPanel ref={mapRef} listings={shown} selectedKey={selectedKey} onSelect={focusListing} />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink/60">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-sea align-middle" /> exact
                  <span className="ml-3 inline-block h-2.5 w-2.5 rounded-full border border-dashed border-sea align-middle" /> ZIP approximate
                  <span className="ml-3">Green approved · amber hold · red rejected · blue undecided · 4 miles around 11201</span>
                </p>
              </>
            ) : (
              <p className="text-sm text-ink/60">Map hidden. Show it from the header to jump between pins and cards.</p>
            )}
          </section>

          <FilterBar
            filters={filters}
            hiddenColiving={filters.hideColiving ? hiddenColiving : 0}
            canReset={!sameFilters(filters, DEFAULT_FILTERS)}
            onChange={setFilters}
            onReset={() => setFilters(DEFAULT_FILTERS)}
          />
          {error && listings.length > 0 && (
            <p className="px-4 pt-3 text-sm text-no">Refresh failed: {error}</p>
          )}
          {loading && listings.length === 0 ? (
            <div className="grid grid-cols-1 gap-3 px-3 py-3 sm:grid-cols-2 sm:px-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="h-72 animate-pulse rounded-2xl bg-line/70" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <div className="px-4 py-16 text-center">
              <p className="font-serif text-2xl">Nothing in this view</p>
              <p className="mt-2 text-sm text-ink/65">Widen the filters, or switch status above.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 px-3 py-3 sm:grid-cols-2 sm:px-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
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
        <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4" role="status">
          <div className="flex max-w-md items-center gap-3 rounded-full bg-ink px-4 py-2.5 text-sm text-paper shadow-lg">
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

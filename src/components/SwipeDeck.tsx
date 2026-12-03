import { useEffect, useRef, useState } from 'react'
import { BUDGET } from '../lib/filters'
import { formatMoney, formatWhen, isApproximateLocation, listingKey, normNote, roommateLabel, roomLabel, statusLabel } from '../lib/format'
import { SourceBadge } from './SourceBadge'
import { HOME, distanceFromHome, formatDistance } from '../lib/home'
import type { DecisionStatus, Listing } from '../lib/types'
import { ListingMap } from './ListingMap'

type Commit = (
  source: string,
  sourceId: string,
  next: { status: DecisionStatus; note: string | null },
  options?: { quiet?: boolean },
) => Promise<unknown>

interface SwipeDeckProps {
  listings: Listing[]
  onCommit: Commit
}

interface UndoItem {
  source: string
  sourceId: string
  status: DecisionStatus
  note: string | null
}

const SWIPE_THRESHOLD = 110

export function SwipeDeck({ listings, onCommit }: SwipeDeckProps) {
  const [priorityKey, setPriorityKey] = useState<string | null>(null)
  const [undoStack, setUndoStack] = useState<UndoItem[]>([])
  const current = listings.find((listing) => listingKey(listing) === priorityKey) ?? listings[0]

  if (!current) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="font-serif text-2xl">No undecided listings in this queue</p>
        <p className="mt-2 text-sm text-ink/65">
          Closest to {HOME.address} come first. Widen the filters, or switch to the grid to review decisions you already made.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-hidden px-3 pt-3 pb-6 sm:px-4 sm:pb-8">
      <div className="mx-auto mb-3 flex max-w-lg items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink">
          {listings.length} left
          <span className="ml-2 font-normal text-ink/55">closest to home</span>
        </p>
        <button
          type="button"
          disabled={undoStack.length === 0}
          onClick={() => {
            const last = undoStack[undoStack.length - 1]
            if (!last) return
            setUndoStack((stack) => stack.slice(0, -1))
            setPriorityKey(`${last.source}:${last.sourceId}`)
            void onCommit(last.source, last.sourceId, { status: last.status, note: last.note }, { quiet: true })
          }}
          className="rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold text-moss disabled:opacity-40"
        >
          Undo
        </button>
      </div>
      <SwipeCard
        key={listingKey(current)}
        listing={current}
        onCommit={onCommit}
        onDecided={(item) => {
          setPriorityKey(null)
          setUndoStack((stack) => [...stack, item])
        }}
      />
    </div>
  )
}

function SwipeCard({
  listing,
  onCommit,
  onDecided,
}: {
  listing: Listing
  onCommit: Commit
  onDecided: (item: UndoItem) => void
}) {
  const [draft, setDraft] = useState(listing.decision_note ?? '')
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [fly, setFly] = useState<'left' | 'right' | null>(null)
  const draftRef = useRef(draft)
  const dirty = useRef(false)
  const timer = useRef<number | null>(null)
  const busy = useRef(false)
  const pointer = useRef<{ id: number; startX: number } | null>(null)
  const commitRef = useRef(onCommit)
  draftRef.current = draft
  commitRef.current = onCommit

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('textarea, input, select')) return
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        void choose('approved')
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        void choose('rejected')
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        void choose('held')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
      if (dirty.current) {
        dirty.current = false
        void commitRef.current(listing.source, listing.source_id, { status: listing.decision_status, note: normNote(draftRef.current) }, { quiet: true })
      }
    }
  }, [listing.source, listing.source_id, listing.decision_status])

  async function persistNote(note: string | null) {
    setPhase('saving')
    try {
      await onCommit(listing.source, listing.source_id, { status: listing.decision_status, note }, { quiet: true })
      setPhase('saved')
    } catch {
      setPhase('error')
    }
  }

  function onNote(value: string) {
    setDraft(value)
    dirty.current = true
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      dirty.current = false
      void persistNote(normNote(value))
    }, 600)
  }

  async function choose(status: Exclude<DecisionStatus, null>) {
    if (busy.current) return
    busy.current = true
    if (timer.current) window.clearTimeout(timer.current)
    dirty.current = false
    const note = normNote(draftRef.current)
    const undo: UndoItem = {
      source: listing.source,
      sourceId: listing.source_id,
      status: listing.decision_status,
      note: listing.decision_note,
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!reduced && status !== 'held') setFly(status === 'approved' ? 'right' : 'left')
    if (!reduced) await new Promise((resolve) => window.setTimeout(resolve, 200))
    try {
      await onCommit(listing.source, listing.source_id, { status, note }, { quiet: true })
      onDecided(undo)
    } catch {
      setFly(null)
      setPhase('error')
      busy.current = false
    }
  }

  const miles = distanceFromHome(listing)
  const offset = fly === 'right' ? 720 : fly === 'left' ? -720 : dragX
  const rotate = fly ? (fly === 'right' ? 14 : -14) : dragX / 28

  return (
    <article
      className="relative mx-auto max-w-lg touch-pan-y"
      aria-label={`${listing.title || 'Listing'}. Swipe right to approve, left to reject.`}
      onPointerDown={(event) => {
        if (event.button !== 0 || busy.current) return
        const target = event.target
        if (target instanceof Element && target.closest('button, a, textarea, input, select, label, .leaflet-container, [data-photo-strip]')) return
        pointer.current = { id: event.pointerId, startX: event.clientX }
        setDragging(true)
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (!pointer.current || pointer.current.id !== event.pointerId) return
        setDragX(event.clientX - pointer.current.startX)
      }}
      onPointerUp={(event) => {
        if (!pointer.current || pointer.current.id !== event.pointerId) return
        const dx = event.clientX - pointer.current.startX
        pointer.current = null
        setDragging(false)
        if (dx > SWIPE_THRESHOLD) void choose('approved')
        else if (dx < -SWIPE_THRESHOLD) void choose('rejected')
        else setDragX(0)
      }}
      onPointerCancel={() => {
        pointer.current = null
        setDragging(false)
        setDragX(0)
      }}
    >
      <div
        className="overflow-hidden rounded-3xl border border-line bg-card shadow-[0_12px_40px_rgba(28,25,21,0.08)]"
        style={{
          transform: `translateX(${offset}px) rotate(${rotate}deg)`,
          transition: dragging ? 'none' : 'transform 200ms ease',
        }}
      >
        <PhotoStrip listing={listing} />
        <div className="space-y-3 p-4 pb-40 sm:pb-4">
          <div className="flex items-start justify-between gap-3">
            <SourceBadge source={listing.source} />
          </div>
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-serif text-2xl leading-tight font-medium">
              {listing.url ? (
                <a href={listing.url} target="_blank" rel="noopener noreferrer" className="hover:text-moss">
                  {listing.title || 'Untitled listing'}
                </a>
              ) : (
                listing.title || 'Untitled listing'
              )}
            </h2>
          </div>
          <RentLine listing={listing} />
          <p className="text-sm font-semibold text-moss" title={HOME.address}>
            {formatDistance(miles)}
          </p>
          {isApproximateLocation(listing) && <p className="text-xs font-medium text-ink/55">Approx. location</p>}
          <p className="text-sm text-ink/75">
            {[listing.area, listing.zip].filter(Boolean).join(' · ') || 'Area unknown'}
            {roomLabel(listing.room_type, listing.room_label) ? ` · ${roomLabel(listing.room_type, listing.room_label)}` : ''}
          </p>
          {listing.snippet && <p className="text-sm leading-relaxed text-ink/80">{listing.snippet}</p>}
          <DetailList listing={listing} />
          <div className="h-56 overflow-hidden rounded-2xl border border-line">
            <ListingMap listing={listing} />
          </div>
          <p className="text-xs text-ink/50">Home is {HOME.address}. Drag the map to look around, or pinch and scroll to zoom.</p>
          {listing.url && (
            <a
              href={listing.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex rounded-full bg-moss px-4 py-2 text-sm font-semibold text-white"
            >
              View original ad
            </a>
          )}
        </div>
        <div
          className="pointer-events-none absolute top-6 left-5 rounded-lg border-4 border-moss px-2 py-1 text-xl font-bold tracking-wide text-moss uppercase"
          style={{ opacity: Math.max(0, Math.min(1, offset / 120)) }}
        >
          Approve
        </div>
        <div
          className="pointer-events-none absolute top-6 right-5 rounded-lg border-4 border-no px-2 py-1 text-xl font-bold tracking-wide text-no uppercase"
          style={{ opacity: Math.max(0, Math.min(1, -offset / 120)) }}
        >
          Reject
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:z-auto sm:mt-3 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0">
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-2">
          <ActionButton label="Reject" className="border-no text-no" onClick={() => void choose('rejected')} />
          <ActionButton label="Hold" className="border-hold text-hold" onClick={() => void choose('held')} />
          <ActionButton label="Approve" className="border-moss bg-moss text-white" onClick={() => void choose('approved')} />
        </div>
        <label className="mx-auto mt-2 block max-w-lg">
          <span className="sr-only">Note for {listing.title || 'listing'}</span>
          <textarea
            id={`swipe-note-${listing.source}-${listing.source_id}`}
            name="note"
            value={draft}
            rows={2}
            placeholder="Note"
            onChange={(event) => onNote(event.target.value)}
            className="w-full resize-y rounded-xl border border-line bg-card px-3 py-2 text-base outline-none focus:border-moss"
          />
        </label>
        <p className="mx-auto mt-1 max-w-lg text-[11px] text-ink/50" aria-live="polite">
          {phase === 'saving' && 'Saving…'}
          {phase === 'saved' && 'Saved ✓'}
          {phase === 'error' && 'Not saved'}
          {phase === 'idle' && '← reject · ↑ hold · → approve'}
        </p>
      </div>
    </article>
  )
}

function PhotoStrip({ listing }: { listing: Listing }) {
  const photos = listing.photo_urls?.filter(Boolean) ?? []
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const startX = useRef(0)
  const photo = photos[index]

  if (!photo || failed) {
    return (
      <div className="relative flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-[#ebe4d6] text-sm text-ink/60">
        <SourceBadge source={listing.source} />
        <span>No photos</span>
        {isApproximateLocation(listing) && <span className="text-xs font-medium text-ink/55">Approx. location</span>}
        {listing.url && (
          <a href={listing.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-moss">
            View original ad
          </a>
        )}
      </div>
    )
  }

  return (
    <div
      data-photo-strip
      className="relative bg-[#ebe4d6]"
      onPointerDown={(event) => {
        if (event.target instanceof Element && event.target.closest('button')) return
        event.stopPropagation()
        startX.current = event.clientX
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerUp={(event) => {
        event.stopPropagation()
        const dx = event.clientX - startX.current
        if (photos.length < 2) return
        if (dx > 40) setIndex((current) => (current - 1 + photos.length) % photos.length)
        if (dx < -40) setIndex((current) => (current + 1) % photos.length)
      }}
    >
      <img
        src={photo}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className="aspect-[4/3] w-full object-cover"
      />
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1">
        <SourceBadge source={listing.source} />
        {listing.already_contacted && <Badge>Already contacted</Badge>}
        {listing.is_new && <Badge>New</Badge>}
        {listing.is_featured && <Badge>Featured</Badge>}
        {listing.is_coliving && <Badge>Co-living</Badge>}
        {isApproximateLocation(listing) && <Badge>Approx. location</Badge>}
      </div>
      {photos.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous photo"
            className="absolute top-1/2 left-2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-paper/90 text-lg"
            onClick={() => setIndex((current) => (current - 1 + photos.length) % photos.length)}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next photo"
            className="absolute top-1/2 right-2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-paper/90 text-lg"
            onClick={() => setIndex((current) => (current + 1) % photos.length)}
          >
            ›
          </button>
          <p className="absolute right-3 bottom-3 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] font-semibold text-paper">
            {index + 1} / {photos.length}
            {listing.photo_count && listing.photo_count > photos.length ? ` of ${listing.photo_count}` : ''}
          </p>
        </>
      )}
    </div>
  )
}

function RentLine({ listing }: { listing: Listing }) {
  const rent = listing.rent_monthly == null ? null : Number(listing.rent_monthly)
  const over = rent != null && rent > BUDGET
  const weekly = listing.rent_period === 'week'
  const whole = !!(listing.is_whole_place || listing.room_type === 'whole' || listing.rent_scope === 'whole place')
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <p className={`text-lg font-semibold ${over ? 'text-no' : ''}`}>
        {listing.rent_raw || (rent != null ? `${formatMoney(rent)}/mo` : 'Rent unknown')}
      </p>
      {weekly && <span className="rounded-full bg-hold-soft px-2 py-0.5 text-xs font-semibold text-hold">Weekly</span>}
      {weekly && rent != null && <span className="text-sm text-ink/70">≈ {formatMoney(rent)}/mo</span>}
      {whole && <span className="rounded-full bg-sea/10 px-2 py-0.5 text-xs font-semibold text-sea">Whole place</span>}
      {over && <span className="rounded-full bg-no-soft px-2 py-0.5 text-xs font-semibold text-no">Over $2,500</span>}
    </div>
  )
}

function DetailList({ listing }: { listing: Listing }) {
  const roommates = roommateLabel(listing.flatmates)
  const rows: [string, string][] = []
  const add = (label: string, value: string | number | null | undefined) => {
    if (value == null || value === '') return
    rows.push([label, String(value)])
  }
  add('Monthly rent', listing.rent_monthly != null ? formatMoney(Number(listing.rent_monthly)) : null)
  if (listing.rent_max_monthly != null && Number(listing.rent_max_monthly) !== Number(listing.rent_monthly)) {
    add('Rent up to', formatMoney(Number(listing.rent_max_monthly)))
  }
  add('Rent period', listing.rent_period)
  add('Rent scope', listing.rent_scope)
  add('Bills included', listing.bills_included == null ? null : listing.bills_included ? 'Yes' : 'No')
  add('Whole place', listing.is_whole_place == null ? null : listing.is_whole_place ? 'Yes' : 'No')
  add('Room', roomLabel(listing.room_type, listing.room_label))
  add('Room type', listing.room_label ? listing.room_type : null)
  add('Area', listing.area)
  add('Listed area', listing.area_raw && listing.area_raw !== listing.area ? listing.area_raw : null)
  add('Area tier', listing.area_tier)
  add('ZIP', listing.zip)
  add('Available', listing.available_from)
  add('Station', [listing.station, listing.station_distance].filter(Boolean).join(' · ') || null)
  add('Roommates', roommates)
  add('Advertiser', [listing.advertiser, listing.advertiser_role].filter(Boolean).join(' · ') || null)
  add('New', listing.is_new ? 'Yes' : null)
  add('Featured', listing.is_featured ? 'Yes' : null)
  add('Co-living', listing.is_coliving ? 'Yes' : null)
  add('Already contacted', listing.already_contacted ? 'Yes' : null)
  add('Location', listing.lat == null ? 'No coordinates' : isApproximateLocation(listing) ? 'Approx. location' : 'Exact')
  add('First seen', listing.first_seen_at ? formatWhen(listing.first_seen_at) : null)
  add('Last seen', listing.last_seen_at ? formatWhen(listing.last_seen_at) : null)
  add('Search rank', listing.search_rank)
  add('Status', listing.decision_status ? statusLabel(listing.decision_status) : 'Undecided')
  add('Decided by', listing.decided_by)
  add('Decision updated', listing.decision_updated_at ? formatWhen(listing.decision_updated_at) : null)

  return (
    <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink/50">{label}</dt>
          <dd className="text-ink/85">{value}</dd>
        </div>
      ))}
      <div className="contents">
        <dt className="text-ink/50">Source</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <SourceBadge source={listing.source} />
          {listing.url ? (
            <a href={listing.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-moss">
              View original ad
            </a>
          ) : (
            <span className="text-ink/50">No ad link</span>
          )}
        </dd>
      </div>
    </dl>
  )
}

function ActionButton({ label, onClick, className }: { label: string; onClick: () => void; className: string }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-11 rounded-xl border text-sm font-semibold ${className}`}>
      {label}
    </button>
  )
}

function Badge({ children }: { children: string }) {
  return <span className="rounded-full bg-paper/95 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink uppercase">{children}</span>
}

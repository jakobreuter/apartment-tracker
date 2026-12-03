import { useEffect, useRef, useState } from 'react'
import { BUDGET } from '../lib/filters'
import { formatMoney, formatWhen, listingKey, normNote, roommateLabel, roomLabel, statusLabel } from '../lib/format'
import { fetchDescription } from '../lib/api'
import { HOME, distanceFromHome, formatDistance } from '../lib/home'
import { formatDay, isFresh, postedInfo, postedLabel, postedTitle } from '../lib/posted'
import type { DecisionStatus, Listing } from '../lib/types'
import { ListingMap } from './ListingMap'
import { Dot } from './status'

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

type TabId = 'overview' | 'description' | 'map' | 'details'
const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'description', label: 'Description' },
  { id: 'map', label: 'Map' },
  { id: 'details', label: 'All details' },
]

const SOURCE_NAME: Record<string, string> = {
  spareroom: 'SpareRoom',
  craigslist: 'Craigslist',
  facebook: 'Facebook',
}
const PAGE = 'mx-auto w-full max-w-[1500px] px-3 sm:px-6 xl:grid xl:grid-cols-[264px_minmax(0,1fr)] xl:gap-6'

export function SwipeDeck({ listings, onCommit }: SwipeDeckProps) {
  const [priorityKey, setPriorityKey] = useState<string | null>(null)
  const [undoStack, setUndoStack] = useState<UndoItem[]>([])
  const current = listings.find((listing) => listingKey(listing) === priorityKey) ?? listings[0]

  function undo() {
    const last = undoStack[undoStack.length - 1]
    if (!last) return
    setUndoStack((stack) => stack.slice(0, -1))
    setPriorityKey(`${last.source}:${last.sourceId}`)
    void onCommit(last.source, last.sourceId, { status: last.status, note: last.note }, { quiet: true })
  }

  if (!current) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <p className="font-display text-3xl font-bold">All caught up</p>
        <p className="mt-2 text-muted">
          Nothing left to review with these filters. Loosen them, or open All listings to revisit what you decided.
        </p>
        {undoStack.length > 0 && (
          <button
            type="button"
            onClick={undo}
            className="mt-5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white"
          >
            Undo last decision
          </button>
        )}
      </div>
    )
  }

  const currentKey = listingKey(current)

  return (
    <div className={`${PAGE} pt-5 pb-32`}>
      <aside className="hidden xl:block" aria-label="Up next">
        <div className="sticky top-[calc(var(--header-h)+20px)]">
          <p className="px-1 text-sm font-semibold text-ink">
            {listings.length} to review<span className="font-normal text-muted">, closest first</span>
          </p>
          <ol className="mt-3 max-h-[calc(100vh-var(--header-h)-12rem)] space-y-1 overflow-y-auto pr-1 [scrollbar-width:thin]">
            {listings.map((listing) => (
              <li key={listingKey(listing)}>
                <QueueItem
                  listing={listing}
                  current={listingKey(listing) === currentKey}
                  onClick={() => setPriorityKey(listingKey(listing))}
                />
              </li>
            ))}
          </ol>
        </div>
      </aside>

      <div className="min-w-0">
        <p className="mb-3 text-sm text-muted xl:hidden">
          <span className="font-semibold text-ink">{listings.length} to review</span>, closest to home first
        </p>
        <SwipeCard
          key={currentKey}
          listing={current}
          onCommit={onCommit}
          canUndo={undoStack.length > 0}
          onUndo={undo}
          onDecided={(item) => {
            setPriorityKey(null)
            setUndoStack((stack) => [...stack, item])
          }}
        />
      </div>
    </div>
  )
}

function QueueItem({ listing, current, onClick }: { listing: Listing; current: boolean; onClick: () => void }) {
  const photo = listing.photo_urls?.find(Boolean)
  const rent = listing.rent_monthly == null ? null : Number(listing.rent_monthly)
  const posted = postedLabel(listing)
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? 'true' : undefined}
      className={`flex w-full items-center gap-3 rounded-xl p-2 text-left ${
        current ? 'bg-surface shadow-sm ring-2 ring-queue' : 'hover:bg-surface/70'
      }`}
    >
      {photo ? (
        <img src={photo} alt="" loading="lazy" className="h-14 w-16 shrink-0 rounded-lg bg-line object-cover" />
      ) : (
        <span className="h-14 w-16 shrink-0 rounded-lg bg-line" />
      )}
      <span className="min-w-0">
        <span className="block text-sm font-bold tabular-nums">{rent != null ? `${formatMoney(rent)}/mo` : 'Rent unknown'}</span>
        <span className="block truncate text-xs text-muted">
          {[listing.area, formatDistance(distanceFromHome(listing)).replace(' from home', '')].filter(Boolean).join(', ')}
        </span>
        {posted && (
          <span className={`block truncate text-xs ${isFresh(listing) ? 'font-semibold text-go-ink' : 'text-muted'}`}>{posted}</span>
        )}
      </span>
    </button>
  )
}

function SwipeCard({
  listing,
  onCommit,
  canUndo,
  onUndo,
  onDecided,
}: {
  listing: Listing
  onCommit: Commit
  canUndo: boolean
  onUndo: () => void
  onDecided: (item: UndoItem) => void
}) {
  const [draft, setDraft] = useState(listing.decision_note ?? '')
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [fly, setFly] = useState<'left' | 'right' | null>(null)
  const [tab, setTab] = useState<TabId>('overview')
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
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        void choose('approved')
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        void choose('rejected')
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        void choose('held')
      } else if (event.key === 'z' || event.key === 'Z') {
        event.preventDefault()
        onUndo()
      } else if (/^[1-4]$/.test(event.key)) {
        setTab(TABS[Number(event.key) - 1].id)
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
  const rotate = fly ? (fly === 'right' ? 8 : -8) : dragX / 40
  const place = roomLabel(listing.room_type, listing.room_label)

  return (
    <article
      className="relative touch-pan-y"
      aria-label={`${listing.title || 'Listing'}. Swipe right to approve, left to reject.`}
      onPointerDown={(event) => {
        if (event.button !== 0 || busy.current) return
        const target = event.target
        if (target instanceof Element && target.closest('button, a, textarea, input, select, label, summary, details, [role=tabpanel], .leaflet-container, [data-photo-strip]')) return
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
        className="relative overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_28px_rgba(0,0,0,0.06)] ring-1 ring-line lg:grid lg:h-[max(34rem,calc(100vh-var(--header-h)-11.5rem))] lg:grid-cols-[minmax(0,1fr)_440px]"
        style={{
          transform: `translateX(${offset}px) rotate(${rotate}deg)`,
          transition: dragging ? 'none' : 'transform 200ms ease',
        }}
      >
        <PhotoStrip listing={listing} />

        <div className="flex min-h-0 flex-col lg:border-l lg:border-line">
          <div className="px-5 pt-5 lg:px-6">
            <div className="flex items-start justify-between gap-4">
              <RentLine listing={listing} />
              <div className="shrink-0 pt-1 text-right text-sm leading-snug">
                <Posted listing={listing} />
                <p className="font-semibold text-queue" title={HOME.address}>
                  {formatDistance(miles)}
                  {listing.coords_exact === false && miles != null ? ' (approx.)' : ''}
                </p>
                {listing.url && (
                  <a href={listing.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-2 hover:text-queue">
                    Open ad on {SOURCE_NAME[listing.source] ?? listing.source}
                  </a>
                )}
              </div>
            </div>
            <h2 className="font-display mt-2 line-clamp-2 text-2xl leading-tight font-bold">{listing.title || 'Untitled listing'}</h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
              <span>{[listing.area || 'Area unknown', place].filter(Boolean).join(', ')}</span>
              {listing.area_tier === 'favorite' && <Tag tone="go">Favorite area</Tag>}
              {listing.area_tier === 'nearby' && <Tag>Nearby area</Tag>}
              <Tags listing={listing} />
            </p>
          </div>

          <div role="tablist" aria-label="Listing information" className="mt-4 flex gap-1 border-b border-line px-3 lg:px-4">
            {TABS.map((item, number) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`tab-${item.id}`}
                aria-selected={tab === item.id}
                aria-controls="listing-tabpanel"
                title={`${item.label} (${number + 1})`}
                onClick={() => setTab(item.id)}
                className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold ${
                  tab === item.id ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id="listing-tabpanel"
            aria-labelledby={`tab-${tab}`}
            className={`min-h-0 flex-1 ${tab === 'map' ? 'h-72 lg:h-auto' : 'overflow-y-auto px-5 py-4 lg:px-6'}`}
          >
            {tab === 'overview' && (
              <div className="space-y-4">
                <KeyFacts listing={listing} />
                {listing.snippet && (
                  <p className="text-[15px] leading-relaxed text-ink/80">
                    <span className="line-clamp-4">{listing.snippet}</span>
                    <button type="button" onClick={() => setTab('description')} className="mt-1 text-sm font-semibold text-queue hover:underline">
                      Read the description
                    </button>
                  </p>
                )}
              </div>
            )}
            {tab === 'description' && <Description listing={listing} />}
            {tab === 'map' && (
              <div className="isolate h-full">
                <ListingMap listing={listing} />
              </div>
            )}
            {tab === 'details' && <DetailList listing={listing} />}
          </div>

          <label className="block border-t border-line px-5 py-3 lg:px-6">
            <span className="flex items-baseline justify-between text-sm font-semibold">
              Your note
              <span className="text-xs font-normal text-muted" aria-live="polite">
                {phase === 'saving' && 'Saving…'}
                {phase === 'saved' && 'Saved'}
                {phase === 'error' && <span className="text-stop-ink">Not saved</span>}
              </span>
            </span>
            <textarea
              id={`swipe-note-${listing.source}-${listing.source_id}`}
              name="note"
              value={draft}
              rows={2}
              placeholder="Anything to remember about this one"
              onChange={(event) => onNote(event.target.value)}
              className="mt-1.5 w-full resize-none rounded-lg border border-transparent bg-tile px-3 py-2 text-base outline-none placeholder:text-muted focus:border-queue focus:bg-surface sm:text-sm"
            />
          </label>
        </div>

        <Stamp side="left" tone="go" opacity={offset / 120}>
          Approve
        </Stamp>
        <Stamp side="right" tone="stop" opacity={-offset / 120}>
          Reject
        </Stamp>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className={PAGE}>
          <div className="hidden xl:block" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label="Undo last decision"
              className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-ink ring-1 ring-line hover:bg-tile disabled:opacity-35"
            >
              Undo
              <Kbd>Z</Kbd>
            </button>
            <div className="grid flex-1 grid-cols-3 gap-2">
              <ActionButton
                label="Reject"
                hint="←"
                status="rejected"
                className="bg-surface text-ink ring-1 ring-line hover:bg-stop-soft"
                onClick={() => void choose('rejected')}
              />
              <ActionButton
                label="Hold"
                hint="↑"
                status="held"
                className="bg-surface text-ink ring-1 ring-line hover:bg-hold-soft"
                onClick={() => void choose('held')}
              />
              <ActionButton
                label="Approve"
                hint="→"
                className="bg-go text-white hover:bg-go-ink"
                onClick={() => void choose('approved')}
              />
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}

function Posted({ listing }: { listing: Listing }) {
  const label = postedLabel(listing)
  if (!label) return null
  const fresh = isFresh(listing)
  return (
    <p
      title={postedTitle(listing)}
      className={`inline-flex items-center gap-1.5 font-semibold ${fresh ? 'text-go-ink' : 'text-ink'}`}
    >
      {fresh && <span aria-hidden className="h-2 w-2 rounded-full bg-go" />}
      {label}
    </p>
  )
}

function AdLink({ listing }: { listing: Listing }) {
  if (!listing.url) return null
  return (
    <a
      href={listing.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex rounded-full px-4 py-2 text-sm font-semibold text-ink ring-1 ring-line hover:bg-tile"
    >
      Open the full ad on {SOURCE_NAME[listing.source] ?? listing.source}
    </a>
  )
}

function Description({ listing }: { listing: Listing }) {
  const [text, setText] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading')

  useEffect(() => {
    let live = true
    fetchDescription(listing.source, listing.source_id)
      .then((value) => {
        if (!live) return
        setText(value)
        setState('done')
      })
      .catch(() => live && setState('error'))
    return () => {
      live = false
    }
  }, [listing.source, listing.source_id])

  const body = text || listing.snippet
  return (
    <div className="space-y-4">
      {state === 'loading' && !body && <p className="text-muted">Loading…</p>}
      {body && <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink/85">{body}</p>}
      {state !== 'loading' && !text && (
        <p className="text-sm text-muted">
          {state === 'error' ? 'The full text didn’t load. ' : ''}
          {SOURCE_NAME[listing.source] ?? 'This site'} only gives the tracker a preview. Open the ad for the full text.
        </p>
      )}
      <AdLink listing={listing} />
    </div>
  )
}

function PhotoStrip({ listing }: { listing: Listing }) {
  const photos = listing.photo_urls?.filter(Boolean) ?? []
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const startX = useRef(0)
  const photo = photos[index]

  const badges = (
    <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1">
      {listing.already_contacted && <Badge>Already contacted</Badge>}
      {listing.is_new && <Badge>New</Badge>}
      {listing.is_featured && <Badge>Featured</Badge>}
      {listing.is_coliving && <Badge>Co-living</Badge>}
    </div>
  )

  if (!photo || failed) {
    return (
      <div className="relative flex aspect-[4/3] items-center justify-center bg-tile text-sm text-muted lg:aspect-auto lg:h-full">
        No photos on this ad
        {badges}
      </div>
    )
  }

  const step = (delta: number) => setIndex((current) => (current + delta + photos.length) % photos.length)

  return (
    <div data-photo-strip className="flex min-h-0 flex-col bg-surface">
      <div
        className="relative bg-tile lg:min-h-0 lg:flex-1"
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
          if (dx > 40) step(-1)
          if (dx < -40) step(1)
        }}
      >
        <img src={photo} alt="" draggable={false} onError={() => setFailed(true)} className="aspect-[4/3] w-full object-cover lg:absolute lg:inset-0 lg:aspect-auto lg:h-full" />
        {badges}
        {photos.length > 1 && (
          <>
            <PhotoArrow side="left" onClick={() => step(-1)} />
            <PhotoArrow side="right" onClick={() => step(1)} />
            <p className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white tabular-nums">
              {index + 1} of {photos.length}
            </p>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="hidden shrink-0 gap-2 overflow-x-auto p-3 lg:flex">
          {photos.map((url, thumb) => (
            <button
              key={url + thumb}
              type="button"
              aria-label={`Photo ${thumb + 1}`}
              aria-current={thumb === index ? 'true' : undefined}
              onClick={() => setIndex(thumb)}
              className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg ${
                thumb === index ? 'ring-2 ring-ink ring-offset-2' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <img src={url} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {listing.photo_count != null && listing.photo_count > photos.length && (
        <p className="hidden shrink-0 px-3 pb-3 text-xs text-muted lg:block">
          The ad has {listing.photo_count} photos. Open the full ad to see the rest.
        </p>
      )}
    </div>
  )
}

function PhotoArrow({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={side === 'left' ? 'Previous photo' : 'Next photo'}
      onClick={onClick}
      className={`absolute top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-xl text-ink shadow-md hover:bg-white ${
        side === 'left' ? 'left-3' : 'right-3'
      }`}
    >
      {side === 'left' ? '‹' : '›'}
    </button>
  )
}

function RentLine({ listing }: { listing: Listing }) {
  const rent = listing.rent_monthly == null ? null : Number(listing.rent_monthly)
  const over = rent != null && rent > BUDGET
  return (
    <p className={`text-3xl font-bold tracking-tight tabular-nums ${over ? 'text-stop-ink' : ''}`}>
      {rent != null ? formatMoney(rent) : 'Rent unknown'}
      {rent != null && <span className="text-base font-medium text-muted"> /mo</span>}
    </p>
  )
}

function Tags({ listing }: { listing: Listing }) {
  const rent = listing.rent_monthly == null ? null : Number(listing.rent_monthly)
  const tags: [string, 'stop' | undefined][] = []
  if (listing.bills_included) tags.push(['Bills included', undefined])
  if (listing.is_whole_place || listing.room_type === 'whole' || listing.rent_scope === 'whole place') tags.push(['Whole place', undefined])
  if (listing.rent_period === 'week') tags.push(['Listed weekly', undefined])
  if (rent != null && rent > BUDGET) tags.push(['Over $2,500', 'stop'])
  return (
    <>
      {tags.map(([label, tone]) => (
        <Tag key={label} tone={tone}>
          {label}
        </Tag>
      ))}
    </>
  )
}

function KeyFacts({ listing }: { listing: Listing }) {
  const posted = postedInfo(listing)
  const beds = listing.beds ?? listing.fb_beds
  const size = [
    beds != null && beds !== '' ? (beds === '0' ? 'Studio' : `${beds} bed`) : null,
    listing.baths ? `${listing.baths} bath` : null,
    listing.sqft ? `${Number(listing.sqft).toLocaleString('en-US')} sq ft` : null,
  ]
    .filter(Boolean)
    .join(', ')
  const facts: [string, string | null][] = [
    [
      posted?.kind === 'seen' ? 'First seen' : 'Posted',
      posted ? `${formatDay(posted.time)}${posted.exact ? '' : ' (about)'}` : null,
    ],
    ['Available', listing.available_from],
    ['Size', size || null],
    ['Roommates', roommateLabel(listing.flatmates)],
    ['Subway', [listing.station, listing.station_distance].filter(Boolean).join(', ') || null],
    ['Lease', listing.lease],
    ['Listed by', listing.advertiser_role],
    ['Location', listing.location_note],
  ]
  const shown = facts.filter(([, value]) => value)
  if (shown.length === 0) return null
  return (
    <dl className="divide-y divide-line text-[15px]">
      {shown.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2 first:pt-0">
          <dt className="text-muted">{label}</dt>
          <dd className="text-right font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function DetailList({ listing }: { listing: Listing }) {
  const roommates = roommateLabel(listing.flatmates)
  const rows: [string, string][] = []
  const add = (label: string, value: string | number | null | undefined) => {
    if (value == null || value === '') return
    rows.push([label, String(value)])
  }
  add('Rent as listed', listing.rent_raw)
  add('Monthly rent', listing.rent_monthly != null ? formatMoney(Number(listing.rent_monthly)) : null)
  if (listing.rent_max_monthly != null && Number(listing.rent_max_monthly) !== Number(listing.rent_monthly)) {
    add('Rent up to', formatMoney(Number(listing.rent_max_monthly)))
  }
  add('Rent period', listing.rent_period)
  add('Rent scope', listing.rent_scope)
  add('Bills included', listing.bills_included == null ? null : listing.bills_included ? 'Yes' : 'No')
  add('Whole place', listing.is_whole_place == null ? null : listing.is_whole_place ? 'Yes' : 'No')
  add('Room', roomLabel(listing.room_type, listing.room_label))
  add('Area', listing.area)
  add('Listed area', listing.area_raw && listing.area_raw !== listing.area ? listing.area_raw : null)
  add('ZIP', listing.zip)
  add('Available', listing.available_from)
  add('Station', [listing.station, listing.station_distance].filter(Boolean).join(', ') || null)
  add('Roommates', roommates)
  add('Advertiser', [listing.advertiser, listing.advertiser_role].filter(Boolean).join(', ') || null)
  add('Location', listing.lat == null ? 'No coordinates' : listing.coords_exact === false ? 'ZIP centroid, approximate' : 'Exact')
  add('Posted', listing.posted_at ? formatWhen(listing.posted_at) : listing.fb_listed ? `${listing.fb_listed} (when scraped)` : null)
  add('Beds', listing.beds ?? listing.fb_beds)
  add('Baths', listing.baths)
  add('Square feet', listing.sqft)
  add('Lease', listing.lease)
  add('Location note', listing.location_note)
  add('First seen', listing.first_seen_at ? formatWhen(listing.first_seen_at) : null)
  add('Last seen', listing.last_seen_at ? formatWhen(listing.last_seen_at) : null)
  add('Source', `${listing.source} ${listing.source_id}`)
  add('Status', listing.decision_status ? statusLabel(listing.decision_status) : 'Undecided')
  add('Decided by', listing.decided_by)

  return (
    <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ActionButton({
  label,
  hint,
  status,
  onClick,
  className,
}: {
  label: string
  hint: string
  status?: 'rejected' | 'held'
  onClick: () => void
  className: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold transition-colors ${className}`}
    >
      {status && <Dot status={status} />}
      {label}
      <Kbd>{hint}</Kbd>
    </button>
  )
}

function Stamp({ side, tone, opacity, children }: { side: 'left' | 'right'; tone: 'go' | 'stop'; opacity: number; children: string }) {
  return (
    <div
      className={`pointer-events-none absolute top-6 rounded-lg border-4 bg-white/85 px-3 py-1 text-2xl font-extrabold ${
        side === 'left' ? 'left-6' : 'right-6'
      } ${tone === 'go' ? 'border-go text-go-ink' : 'border-stop text-stop-ink'}`}
      style={{ opacity: Math.max(0, Math.min(1, opacity)) }}
    >
      {children}
    </div>
  )
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="hidden min-w-6 rounded-md border border-current/25 px-1.5 py-px text-center font-sans text-xs font-semibold opacity-60 sm:inline-block">
      {children}
    </kbd>
  )
}

function Tag({ children, tone }: { children: string; tone?: 'go' | 'stop' }) {
  const color = tone === 'go' ? 'bg-go-soft text-go-ink' : tone === 'stop' ? 'bg-stop-soft text-stop-ink' : 'bg-tile text-ink/80'
  return <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${color}`}>{children}</span>
}

function Badge({ children }: { children: string }) {
  return <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-semibold text-ink shadow-sm">{children}</span>
}

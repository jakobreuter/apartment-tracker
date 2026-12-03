import { useEffect, useRef, useState } from 'react'
import { BUDGET } from '../lib/filters'
import { formatMoney, isApproximateLocation, listingKey, normNote, roommateLabel, roomLabel, statusLabel } from '../lib/format'
import { distanceFromHome, formatDistance } from '../lib/home'
import { isFresh, postedLabel, postedTitle } from '../lib/posted'
import type { DecisionStatus, Listing } from '../lib/types'
import { SourceBadge } from './SourceBadge'
import { Dot, STATUS_PRESSED } from './status'

interface ListingCardProps {
  listing: Listing
  selected: boolean
  onOpenPhotos: (listing: Listing) => void
  onCommit: (source: string, sourceId: string, next: { status: DecisionStatus; note: string | null }) => Promise<void>
  onShowOnMap: (key: string) => void
}

const ACTIONS: { status: Exclude<DecisionStatus, null>; label: string }[] = [
  { status: 'rejected', label: 'Reject' },
  { status: 'held', label: 'Hold' },
  { status: 'approved', label: 'Approve' },
]

export function ListingCard({ listing, selected, onOpenPhotos, onCommit, onShowOnMap }: ListingCardProps) {
  const photos = listing.photo_urls?.filter(Boolean) ?? []
  const [draft, setDraft] = useState(listing.decision_note ?? '')
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [imageFailed, setImageFailed] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const dirty = useRef(false)
  const draftRef = useRef(draft)
  const timer = useRef<number | null>(null)
  const statusRef = useRef(listing.decision_status)
  const commitRef = useRef(onCommit)
  draftRef.current = draft
  statusRef.current = listing.decision_status
  commitRef.current = onCommit

  useEffect(() => {
    if (!dirty.current) setDraft(listing.decision_note ?? '')
  }, [listing.decision_note])

  useEffect(() => {
    if (phase !== 'saved') return
    const timeout = window.setTimeout(() => setPhase('idle'), 1800)
    return () => window.clearTimeout(timeout)
  }, [phase])

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
      if (dirty.current) {
        dirty.current = false
        void commitRef.current(listing.source, listing.source_id, {
          status: statusRef.current,
          note: normNote(draftRef.current),
        })
      }
    }
  }, [listing.source, listing.source_id])

  const rent = listing.rent_monthly == null ? null : Number(listing.rent_monthly)
  const overBudget = rent != null && rent > BUDGET
  const weekly = listing.rent_period === 'week'
  const whole = !!(listing.is_whole_place || listing.room_type === 'whole' || listing.rent_scope === 'whole place')
  const place = roomLabel(listing.room_type, listing.room_label)
  const roommates = roommateLabel(listing.flatmates)
  const key = listingKey(listing)
  const adUrl = listing.url
  const miles = distanceFromHome(listing)
  const bills = !!listing.bills_included

  async function persist(status: DecisionStatus, note: string | null) {
    setPhase('saving')
    try {
      await onCommit(listing.source, listing.source_id, { status, note })
      setPhase('saved')
    } catch {
      setPhase('error')
    }
  }

  function choose(status: Exclude<DecisionStatus, null>) {
    if (timer.current) window.clearTimeout(timer.current)
    dirty.current = false
    const next = listing.decision_status === status ? null : status
    void persist(next, normNote(draftRef.current))
  }

  function onNote(value: string) {
    setDraft(value)
    dirty.current = true
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      dirty.current = false
      void persist(statusRef.current, normNote(value))
    }, 600)
  }

  const facts = [listing.available_from, roommates, listing.station].filter(Boolean) as string[]
  const showNote = noteOpen || draft.length > 0
  const posted = postedLabel(listing)
  const fresh = isFresh(listing)

  const photo =
    photos.length > 0 && !imageFailed ? (
      <img
        src={photos[0]}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setImageFailed(true)}
        className="aspect-[3/2] w-full object-cover"
      />
    ) : (
      <div className="flex aspect-[3/2] w-full flex-col items-center justify-center gap-1 text-sm text-muted">
        No photos
        {adUrl && <span className="font-semibold text-queue">View original ad</span>}
      </div>
    )

  return (
    <article
      id={`listing-${listing.source}-${listing.source_id}`}
      className={`listing-card flex flex-col overflow-hidden rounded-2xl bg-surface ${
        selected ? 'ring-2 ring-queue' : 'ring-1 ring-line'
      }`}
    >
      <div className="relative bg-tile">
        {adUrl ? (
          <a href={adUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ad: ${listing.title || 'listing'}`} className="block">
            {photo}
          </a>
        ) : (
          photo
        )}
        <div className="pointer-events-none absolute top-2.5 left-2.5 flex max-w-[70%] flex-wrap gap-1">
          <SourceBadge source={listing.source} />
          {listing.already_contacted && <Badge>Already contacted</Badge>}
          {listing.is_new && <Badge>New</Badge>}
          {listing.is_featured && <Badge>Featured</Badge>}
          {listing.is_coliving && <Badge>Co-living</Badge>}
        </div>
        {listing.decision_status && (
          <span className="pointer-events-none absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink shadow-sm">
            <Dot status={listing.decision_status} />
            {statusLabel(listing.decision_status)}
          </span>
        )}
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onOpenPhotos(listing)}
            className="absolute right-2.5 bottom-2.5 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white hover:bg-black"
          >
            {photos.length} photos
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className={`text-xl font-bold tabular-nums ${overBudget ? 'text-stop-ink' : 'text-ink'}`}>
            {rent != null ? formatMoney(rent) : 'Rent unknown'}
            {rent != null && <span className="text-sm font-medium text-muted"> /mo</span>}
          </p>
          {listing.lat != null && listing.lng != null ? (
            <button
              type="button"
              onClick={() => onShowOnMap(key)}
              title="Show on map"
              className="shrink-0 text-sm font-semibold text-queue hover:underline"
            >
              {formatDistance(miles).replace(' from home', '')}
              {isApproximateLocation(listing) ? ' approx.' : ''}
            </button>
          ) : (
            <span className="text-sm text-muted">{formatDistance(miles)}</span>
          )}
        </div>

        <h2 className="font-display mt-1 line-clamp-2 text-[17px] leading-snug font-semibold text-ink">
          {adUrl ? (
            <a href={adUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {listing.title || 'Untitled listing'}
            </a>
          ) : (
            listing.title || 'Untitled listing'
          )}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {[listing.area || 'Area unknown', place].filter(Boolean).join(', ')}
        </p>

        {(bills || weekly || whole || overBudget) && (
          <div className="mt-2 flex flex-wrap gap-1">
            {bills && <Tag>Bills included</Tag>}
            {whole && <Tag>Whole place</Tag>}
            {weekly && <Tag>Listed weekly</Tag>}
            {overBudget && <Tag tone="stop">Over $2,500</Tag>}
          </div>
        )}

        {posted && (
          <p
            title={postedTitle(listing)}
            className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${fresh ? 'text-go-ink' : 'text-ink'}`}
          >
            {fresh && <span aria-hidden className="h-2 w-2 rounded-full bg-go" />}
            {posted}
          </p>
        )}
        {facts.length > 0 && <p className="mt-0.5 line-clamp-1 text-sm text-muted">{facts.join(', ')}</p>}

        {listing.decided_by === 'auto' && listing.decision_status === 'rejected' && (
          <p className="mt-3 rounded-lg bg-stop-soft px-2.5 py-1.5 text-xs text-stop-ink">
            Auto-rejected as co-living. Pick a status to override.
          </p>
        )}

        <div className="mt-auto pt-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-tile p-1">
            {ACTIONS.map((action) => {
              const pressed = listing.decision_status === action.status
              return (
                <button
                  key={action.status}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => choose(action.status)}
                  title={pressed ? 'Click again to clear' : undefined}
                  className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
                    pressed ? STATUS_PRESSED[action.status] : 'text-ink/75 hover:bg-surface hover:text-ink'
                  }`}
                >
                  {!pressed && <Dot status={action.status} className="h-2 w-2" />}
                  {action.label}
                </button>
              )
            })}
          </div>

          {showNote ? (
            <label className="mt-2 block">
              <span className="sr-only">Note for {listing.title || 'listing'}</span>
              <textarea
                id={`note-${listing.source}-${listing.source_id}`}
                name="note"
                value={draft}
                rows={2}
                autoFocus={noteOpen && draft.length === 0}
                placeholder="Write a note"
                onChange={(event) => onNote(event.target.value)}
                onBlur={() => setNoteOpen(false)}
                className="w-full resize-y rounded-lg border border-line bg-surface px-2.5 py-1.5 text-base text-ink outline-none placeholder:text-muted focus:border-queue sm:text-sm"
              />
            </label>
          ) : (
            <button
              type="button"
              onClick={() => setNoteOpen(true)}
              className="mt-2 text-sm font-medium text-muted hover:text-ink"
            >
              + Add a note
            </button>
          )}
          <p className="min-h-4 text-xs text-muted" aria-live="polite">
            {phase === 'saving' && 'Saving…'}
            {phase === 'saved' && 'Saved'}
            {phase === 'error' && <span className="text-stop-ink">Not saved. Try again.</span>}
          </p>
        </div>
      </div>
    </article>
  )
}

function Badge({ children }: { children: string }) {
  return <span className="rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-ink shadow-sm">{children}</span>
}

function Tag({ children, tone }: { children: string; tone?: 'stop' }) {
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${tone === 'stop' ? 'bg-stop-soft text-stop-ink' : 'bg-tile text-ink/80'}`}
    >
      {children}
    </span>
  )
}

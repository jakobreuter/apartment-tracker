import { useEffect, useRef, useState } from 'react'
import { BUDGET } from '../lib/filters'
import { formatMoney, isApproximateLocation, listingKey, normNote, roommateLabel, roomLabel } from '../lib/format'
import { SourceBadge } from './SourceBadge'
import type { DecisionStatus, Listing } from '../lib/types'

interface ListingCardProps {
  listing: Listing
  selected: boolean
  onOpenPhotos: (listing: Listing) => void
  onCommit: (source: string, sourceId: string, next: { status: DecisionStatus; note: string | null }) => Promise<void>
  onShowOnMap: (key: string) => void
}

const ACTIONS: { status: Exclude<DecisionStatus, null>; label: string; active: string }[] = [
  { status: 'approved', label: 'Approve', active: 'bg-moss text-white border-moss' },
  { status: 'held', label: 'Hold', active: 'bg-hold-soft text-hold border-hold' },
  { status: 'rejected', label: 'Reject', active: 'bg-no text-white border-no' },
]

export function ListingCard({ listing, selected, onOpenPhotos, onCommit, onShowOnMap }: ListingCardProps) {
  const photos = listing.photo_urls?.filter(Boolean) ?? []
  const [draft, setDraft] = useState(listing.decision_note ?? '')
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [imageFailed, setImageFailed] = useState(false)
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

  const meta = [
    listing.available_from,
    listing.station ? [listing.station, listing.station_distance].filter(Boolean).join(' · ') : null,
    roommates,
    listing.advertiser_role,
  ].filter(Boolean) as string[]

  return (
    <article
      id={`listing-${listing.source}-${listing.source_id}`}
      className={`listing-card overflow-hidden rounded-2xl border bg-card shadow-[0_1px_0_rgba(28,25,21,0.04)] ${
        selected ? 'border-moss ring-2 ring-moss' : 'border-line'
      } ${listing.already_contacted ? 'ring-1 ring-hold/50' : ''}`}
    >
      {listing.already_contacted && (
        <p className="bg-hold-soft px-2 py-1 text-center text-[10px] font-semibold tracking-wide text-hold uppercase">
          Already contacted
        </p>
      )}
      <div className="relative bg-[#ebe4d6]">
        {photos.length > 0 && !imageFailed ? (
          adUrl ? (
            <a
              href={adUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ad: ${listing.title || 'listing'}`}
              className="block"
            >
              <img
                src={photos[0]}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setImageFailed(true)}
                className="aspect-video w-full object-cover"
              />
            </a>
          ) : (
            <img
              src={photos[0]}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
              className="aspect-video w-full object-cover"
            />
          )
        ) : (
          adUrl ? (
            <a
              href={adUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex aspect-video w-full flex-col items-center justify-center gap-1 text-xs text-ink/60"
            >
              <span>No photos</span>
              <span className="font-semibold text-moss">View original ad</span>
            </a>
          ) : (
            <div className="flex aspect-video w-full items-center justify-center text-xs text-ink/60">No photos</div>
          )
        )}
        <div className="pointer-events-none absolute top-2 left-2 flex max-w-[75%] flex-wrap gap-1">
          <span className="pointer-events-auto">
            <SourceBadge source={listing.source} />
          </span>
          {listing.is_new && <Badge>New</Badge>}
          {listing.is_featured && <Badge>Featured</Badge>}
          {listing.is_coliving && <Badge>Co-living</Badge>}
          {isApproximateLocation(listing) && <Badge>Approx. location</Badge>}
        </div>
        {photos.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenPhotos(listing)}
            className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/80 px-2 py-1 text-[11px] font-semibold text-paper"
          >
            Photos ({photos.length})
          </button>
        )}
      </div>

      <div className="space-y-2 p-2.5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="line-clamp-2 font-serif text-base leading-snug font-medium text-ink">
            {adUrl ? (
              <a href={adUrl} target="_blank" rel="noopener noreferrer" className="hover:text-moss">
                {listing.title || 'Untitled listing'}
              </a>
            ) : (
              listing.title || 'Untitled listing'
            )}
          </h2>
          {listing.lat != null && listing.lng != null && (
            <button
              type="button"
              onClick={() => onShowOnMap(key)}
              className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-moss"
            >
              Map
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className={`text-sm font-semibold ${overBudget ? 'text-no' : 'text-ink'}`}>
            {listing.rent_raw || (rent != null ? `${formatMoney(rent)}/mo` : 'Rent unknown')}
          </p>
          {weekly && (
            <span className="rounded-full bg-hold-soft px-2 py-0.5 text-xs font-semibold text-hold">Weekly</span>
          )}
          {weekly && rent != null && (
            <span className="text-xs text-ink/70">≈ {formatMoney(rent)}/mo</span>
          )}
          {whole && (
            <span className="rounded-full bg-sea/10 px-2 py-0.5 text-xs font-semibold text-sea">Whole place</span>
          )}
          {overBudget && (
            <span className="rounded-full bg-no-soft px-2 py-0.5 text-xs font-semibold text-no">Over $2,500</span>
          )}
          {listing.bills_included && !listing.rent_raw?.toLowerCase().includes('bill') && (
            <span className="text-xs font-medium text-ink/60">Bills included</span>
          )}
        </div>

        <p className="line-clamp-2 text-xs font-medium text-ink/80">
          {[listing.area, listing.zip].filter(Boolean).join(' · ') || 'Area unknown'}
          {place ? ` · ${place}` : ''}
          {listing.area_tier === 'favorite' && <span className="text-moss"> · Favorite area</span>}
          {listing.area_tier === 'nearby' && <span className="text-sea"> · Nearby</span>}
        </p>
        {isApproximateLocation(listing) && <p className="text-xs text-ink/55">Approx. location</p>}

        {meta.length > 0 && (
          <p className="line-clamp-2 text-xs leading-relaxed text-ink/65">{meta.join(' · ')}</p>
        )}

        {listing.snippet && <p className="line-clamp-2 text-xs leading-relaxed text-ink/70">{listing.snippet}</p>}

        {listing.decided_by === 'auto' && listing.decision_status === 'rejected' && (
          <p className="rounded-lg bg-no-soft px-2 py-1.5 text-xs text-no">
            Auto-rejected as co-living. Tap a status to override it.
          </p>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          {ACTIONS.map((action) => {
            const pressed = listing.decision_status === action.status
            return (
              <button
                key={action.status}
                type="button"
                aria-pressed={pressed}
                onClick={() => choose(action.status)}
                className={`min-h-10 rounded-lg border text-xs font-semibold ${
                  pressed ? action.active : 'border-line bg-paper text-ink'
                }`}
              >
                {action.label}
              </button>
            )
          })}
        </div>

        <label className="block">
          <span className="sr-only">Note for {listing.title || 'listing'}</span>
          <textarea
            id={`note-${listing.source}-${listing.source_id}`}
            name="note"
            value={draft}
            rows={2}
            placeholder="Note"
            onChange={(event) => onNote(event.target.value)}
            className="w-full resize-y rounded-lg border border-line bg-paper px-2 py-1.5 text-base text-ink outline-none placeholder:text-ink/40 focus:border-moss"
          />
        </label>
        <p className="min-h-3.5 text-[11px] text-ink/55" aria-live="polite">
          {phase === 'saving' && 'Saving…'}
          {phase === 'saved' && 'Saved ✓'}
          {phase === 'error' && 'Not saved — try again'}
        </p>
      </div>
    </article>
  )
}

function Badge({ children }: { children: string }) {
  return (
    <span className="pointer-events-none rounded-full bg-paper/95 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink uppercase">
      {children}
    </span>
  )
}

import { useState, type ReactNode } from 'react'
import { BUDGET, DEFAULT_FILTERS, FAVORITE_AREAS, NEARBY_AREAS, type Filters, type RoomFilter, type SortKey, type SourceFilter } from '../lib/filters'
import { formatMoney } from '../lib/format'

interface FilterBarProps {
  filters: Filters
  hiddenColiving: number
  onChange: (next: Filters) => void
  onReset: () => void
  canReset: boolean
  showSort?: boolean
}

export function FilterBar({ filters, hiddenColiving, onChange, onReset, canReset, showSort = true }: FilterBarProps) {
  const [open, setOpen] = useState(false)
  const active = [
    filters.source !== DEFAULT_FILTERS.source,
    filters.maxRent !== DEFAULT_FILTERS.maxRent,
    filters.room !== DEFAULT_FILTERS.room,
    showSort && filters.sort !== DEFAULT_FILTERS.sort,
    filters.favoriteAreas !== DEFAULT_FILTERS.favoriteAreas,
    filters.hideColiving !== DEFAULT_FILTERS.hideColiving,
    filters.hideFeatured !== DEFAULT_FILTERS.hideFeatured,
    filters.hideOverBudget !== DEFAULT_FILTERS.hideOverBudget,
  ].filter(Boolean).length

  function patch(partial: Partial<Filters>) {
    onChange({ ...filters, ...partial })
  }

  return (
    <section className="flex flex-wrap items-center gap-2 px-3 py-3 sm:px-4" aria-label="Filters">
      <label className="relative min-w-[12rem] flex-1 basis-56 lg:max-w-sm" htmlFor="listing-search">
        <span className="sr-only">Search listings</span>
        <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="7" cy="7" r="5" />
            <path d="m11 11 3.5 3.5" strokeLinecap="round" />
          </svg>
        </span>
        <input
          id="listing-search"
          name="q"
          type="search"
          value={filters.query}
          onChange={(event) => patch({ query: event.target.value })}
          placeholder="Search listings"
          className="h-10 w-full rounded-lg border border-transparent bg-tile pr-3 pl-9 text-base outline-none placeholder:text-muted focus:border-queue focus:bg-surface sm:text-sm"
        />
      </label>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold sm:hidden ${
          open || active > 0 ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink'
        }`}
      >
        Filters{active > 0 ? ` (${active})` : ''}
      </button>

      <div className={`${open ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 sm:contents`}>
        <label htmlFor="max-rent" className="flex h-10 items-center gap-2.5 rounded-lg bg-tile px-3 text-sm">
          <span className="text-muted">Max rent</span>
          <input
            id="max-rent"
            name="max"
            type="range"
            min={700}
            max={BUDGET}
            step={25}
            value={filters.maxRent}
            onChange={(event) => patch({ maxRent: Number(event.target.value) })}
            className="w-24 accent-ink sm:w-28"
          />
          <span className="w-12 text-right font-semibold tabular-nums">{formatMoney(filters.maxRent)}</span>
        </label>

        <Select
          id="source"
          label="Site"
          value={filters.source}
          onChange={(source) => patch({ source: source as SourceFilter })}
          options={[
            ['all', 'All'],
            ['spareroom', 'SpareRoom'],
            ['craigslist', 'Craigslist'],
            ['facebook', 'Facebook'],
          ]}
        />
        <Select
          id="room"
          label="Room"
          value={filters.room}
          onChange={(room) => patch({ room: room as RoomFilter })}
          options={[
            ['any', 'Any'],
            ['private_room', 'Private room'],
            ['multi_room', 'Multi-room'],
            ['studio', 'Studio'],
            ['whole', 'Whole place'],
          ]}
        />
        {showSort && (
          <Select
            id="sort"
            label="Sort"
            value={filters.sort}
            onChange={(sort) => patch({ sort: sort as SortKey })}
            options={[
              ['newest', 'Newest'],
              ['rent_asc', 'Cheapest first'],
              ['rent_desc', 'Priciest first'],
            ]}
          />
        )}

        <div className="flex flex-wrap items-center gap-0.5 lg:ml-2">
          <Toggle
            pressed={filters.favoriteAreas}
            onClick={() => patch({ favoriteAreas: !filters.favoriteAreas })}
            title={`Favorite: ${FAVORITE_AREAS.join(', ')}. Nearby: ${NEARBY_AREAS.join(', ')}.`}
          >
            My areas only
          </Toggle>
          <Toggle pressed={filters.hideColiving} onClick={() => patch({ hideColiving: !filters.hideColiving })}>
            Hide co-living{hiddenColiving > 0 ? ` (${hiddenColiving})` : ''}
          </Toggle>
          <Toggle pressed={filters.hideFeatured} onClick={() => patch({ hideFeatured: !filters.hideFeatured })}>
            Hide featured
          </Toggle>
          <Toggle pressed={filters.hideOverBudget} onClick={() => patch({ hideOverBudget: !filters.hideOverBudget })}>
            Hide over $2,500
          </Toggle>
          {canReset && (
            <button type="button" onClick={onReset} className="px-2 text-sm font-semibold text-queue underline-offset-2 hover:underline">
              Reset filters
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

function Toggle({
  pressed,
  onClick,
  children,
  title,
}: {
  pressed: boolean
  onClick: () => void
  children: ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      className={`flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-tile ${
        pressed ? 'text-ink' : 'text-muted hover:text-ink'
      }`}
    >
      <span aria-hidden className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${pressed ? 'bg-ink' : 'bg-line'}`}>
        <span
          className={`absolute top-[3px] h-3 w-3 rounded-full bg-white shadow-sm transition-all ${pressed ? 'left-[17px]' : 'left-[3px]'}`}
        />
      </span>
      {children}
    </button>
  )
}

function Select({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: [string, string][]
}) {
  return (
    <label htmlFor={id} className="flex h-10 items-center gap-1.5 rounded-lg bg-tile pr-1 pl-3 text-base sm:text-sm">
      <span className="text-muted">{label}</span>
      <select
        id={id}
        name={id}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 bg-transparent py-2 pr-1 font-semibold outline-none"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  )
}

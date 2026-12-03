import type { ReactNode } from 'react'
import { BUDGET, FAVORITE_AREAS, NEARBY_AREAS, type Filters, type RoomFilter, type SortKey, type SourceFilter } from '../lib/filters'
import { formatMoney } from '../lib/format'

interface FilterBarProps {
  filters: Filters
  hiddenColiving: number
  onChange: (next: Filters) => void
  onReset: () => void
  canReset: boolean
}

export function FilterBar({ filters, hiddenColiving, onChange, onReset, canReset }: FilterBarProps) {
  function patch(partial: Partial<Filters>) {
    onChange({ ...filters, ...partial })
  }

  return (
    <section className="space-y-3 border-b border-line px-4 py-3" aria-label="Filters">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1" htmlFor="listing-search">
          <span className="sr-only">Search listings</span>
          <input
            id="listing-search"
            name="q"
            value={filters.query}
            onChange={(event) => patch({ query: event.target.value })}
            placeholder="Search title, neighborhood, station"
            className="w-full rounded-xl border border-line bg-card px-3 py-2.5 text-base outline-none focus:border-moss"
          />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select
            id="sort"
            label="Sort"
            value={filters.sort}
            onChange={(sort) => patch({ sort: sort as SortKey })}
            options={[
              ['newest', 'Newest'],
              ['rent_asc', 'Rent low–high'],
              ['rent_desc', 'Rent high–low'],
            ]}
          />
          <Select
            id="room"
            label="Room"
            value={filters.room}
            onChange={(room) => patch({ room: room as RoomFilter })}
            options={[
              ['any', 'Any room'],
              ['private_room', 'Private room'],
              ['multi_room', 'Multi-room'],
              ['studio', 'Studio'],
              ['whole', 'Whole place'],
            ]}
          />
        </div>
      </div>

      <label className="block">
        <span className="flex items-center justify-between text-sm font-medium">
          <span>Max rent</span>
          <span>{formatMoney(filters.maxRent)}/mo</span>
        </span>
        <input
          id="max-rent"
          name="max"
          type="range"
          min={700}
          max={BUDGET}
          step={25}
          value={filters.maxRent}
          onChange={(event) => patch({ maxRent: Number(event.target.value) })}
          className="mt-1 w-full accent-moss"
        />
      </label>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Source">
        {(
          [
            ['all', 'All'],
            ['spareroom', 'SpareRoom'],
            ['craigslist', 'Craigslist'],
            ['facebook', 'Facebook'],
          ] as [SourceFilter, string][]
        ).map(([value, label]) => {
          const pressed = filters.source === value
          return (
            <button
              key={value}
              type="button"
              aria-pressed={pressed}
              onClick={() => patch({ source: value })}
              className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${
                pressed ? 'border-ink bg-ink text-paper' : 'border-line bg-card text-ink'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Toggle
          pressed={filters.favoriteAreas}
          onClick={() => patch({ favoriteAreas: !filters.favoriteAreas })}
          title={`Favorite: ${FAVORITE_AREAS.join(', ')}. Nearby: ${NEARBY_AREAS.join(', ')}.`}
        >
          Favorite areas
        </Toggle>
        <Toggle pressed={filters.hideColiving} onClick={() => patch({ hideColiving: !filters.hideColiving })}>
          Hide co-living{hiddenColiving > 0 ? ` · ${hiddenColiving}` : ''}
        </Toggle>
        <Toggle pressed={filters.hideFeatured} onClick={() => patch({ hideFeatured: !filters.hideFeatured })}>
          Hide featured
        </Toggle>
        <Toggle pressed={filters.hideOverBudget} onClick={() => patch({ hideOverBudget: !filters.hideOverBudget })}>
          Hide over $2,500
        </Toggle>
        {canReset && (
          <button type="button" onClick={onReset} className="px-2 text-sm font-semibold text-moss underline-offset-2 hover:underline">
            Reset
          </button>
        )}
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
      className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${
        pressed ? 'border-moss bg-moss-soft text-moss' : 'border-line bg-card text-ink/70'
      }`}
    >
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
    <label htmlFor={id} className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-2.5 text-sm">
      <span className="text-ink/50">{label}</span>
      <select
        id={id}
        name={id}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent py-2 text-base font-medium outline-none"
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

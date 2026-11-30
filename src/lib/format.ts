import type { DecisionStatus } from './types'

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatWhen(iso: string | null): string {
  if (!iso) return 'Unknown'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date)
}

export function roommateLabel(count: number | null): string | null {
  if (count == null) return null
  return count === 1 ? '1 roommate' : `${count} roommates`
}

export function statusLabel(status: DecisionStatus, empty = 'Undecided'): string {
  if (status === 'approved') return 'Approved'
  if (status === 'held') return 'Held'
  if (status === 'rejected') return 'Rejected'
  return empty
}

export function roomLabel(roomType: string | null, roomLabelText: string | null): string | null {
  if (roomLabelText) return roomLabelText
  if (roomType === 'private_room') return 'Private room'
  if (roomType === 'multi_room') return 'Multiple rooms'
  if (roomType === 'studio') return 'Studio'
  if (roomType === 'whole') return 'Whole place'
  return roomType
}

export function listingKey(row: { source: string; source_id: string }): string {
  return `${row.source}:${row.source_id}`
}

export function normNote(note: string | null | undefined): string | null {
  const trimmed = (note ?? '').trim()
  return trimmed ? trimmed : null
}

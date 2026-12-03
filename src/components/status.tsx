import type { DecisionStatus } from '../lib/types'

type Status = Exclude<DecisionStatus, null> | 'undecided'

/** One color per status, used for dots, badges, pins, and pressed buttons. */
export const STATUS_DOT: Record<Status, string> = {
  undecided: 'bg-queue',
  approved: 'bg-go',
  held: 'bg-hold',
  rejected: 'bg-stop',
}

export const STATUS_PRESSED: Record<Exclude<Status, 'undecided'>, string> = {
  approved: 'border-go bg-go text-white',
  held: 'border-hold bg-hold text-black',
  rejected: 'border-stop bg-stop text-white',
}

export function Dot({ status, className = '' }: { status: Status; className?: string }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[status]} ${className}`} />
}

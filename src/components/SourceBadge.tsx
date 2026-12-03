import { sourceLabel } from '../lib/format'

const TONE: Record<string, string> = {
  spareroom: 'bg-moss-soft text-moss',
  craigslist: 'bg-sea/10 text-sea',
  facebook: 'bg-hold-soft text-hold',
}

export function SourceBadge({ source }: { source: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ${TONE[source] ?? 'bg-paper text-ink'}`}>
      {sourceLabel(source)}
    </span>
  )
}

import { sourceLabel } from '../lib/format'

export function SourceBadge({ source }: { source: string }) {
  return (
    <span className="inline-flex rounded-full bg-black/75 px-2.5 py-0.5 text-xs font-semibold text-white">
      {sourceLabel(source)}
    </span>
  )
}

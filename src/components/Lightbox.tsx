import { useEffect, useRef, useState } from 'react'

interface LightboxProps {
  title: string
  urls: string[]
  photoCount: number | null
  onClose: () => void
}

export function Lightbox({ title, urls, photoCount, onClose }: LightboxProps) {
  const [index, setIndex] = useState(0)
  const startX = useRef(0)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowRight') setIndex((current) => (current + 1) % urls.length)
      if (event.key === 'ArrowLeft') setIndex((current) => (current - 1 + urls.length) % urls.length)
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose, urls.length])

  const reported = photoCount && photoCount > urls.length ? ` · ${photoCount} on SpareRoom` : ''

  return (
    <div
      className="fixed inset-0 z-[2000] flex flex-col bg-black/92 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Photos of ${title}`}
      onClick={onClose}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3" onClick={(event) => event.stopPropagation()}>
        <p className="truncate font-display text-lg font-bold">{title}</p>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-white/30 px-3 py-1.5 text-sm font-semibold hover:bg-white/10"
        >
          Close
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-3"
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => {
          startX.current = event.changedTouches[0]?.clientX ?? 0
        }}
        onTouchEnd={(event) => {
          const delta = (event.changedTouches[0]?.clientX ?? 0) - startX.current
          if (delta > 48) setIndex((current) => (current - 1 + urls.length) % urls.length)
          if (delta < -48) setIndex((current) => (current + 1) % urls.length)
        }}
      >
        <img
          src={urls[index]}
          alt={`${title}, photo ${index + 1} of ${urls.length}`}
          className="max-h-full max-w-full object-contain"
        />
        {urls.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-xl text-ink"
              onClick={() => setIndex((current) => (current - 1 + urls.length) % urls.length)}
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next photo"
              className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-xl text-ink"
              onClick={() => setIndex((current) => (current + 1) % urls.length)}
            >
              ›
            </button>
          </>
        )}
      </div>
      <p className="px-4 py-3 text-center text-sm text-white/80">
        {index + 1} / {urls.length}
        {reported}
      </p>
    </div>
  )
}

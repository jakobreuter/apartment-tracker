import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import L from 'leaflet'
import { ANCHOR, RADIUS_METERS } from '../lib/filters'
import { formatMoney, listingKey, statusLabel } from '../lib/format'
import type { Listing } from '../lib/types'

export interface MapHandle {
  focus: (key: string) => void
}

interface MapPanelProps {
  listings: Listing[]
  selectedKey: string | null
  onSelect: (key: string) => void
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return map[char] ?? char
  })
}

function jitter(lat: number, lng: number, id: string, exact: boolean): [number, number] {
  if (exact) return [lat, lng]
  let hash = 2166136261
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const unsigned = hash >>> 0
  const angle = (unsigned % 360) * (Math.PI / 180)
  const meters = 90 + ((unsigned >>> 8) % 150)
  const latDelta = (meters / 111_320) * Math.cos(angle)
  const lngDelta = (meters / (111_320 * Math.cos((lat * Math.PI) / 180))) * Math.sin(angle)
  return [lat + latDelta, lng + lngDelta]
}

function popupHtml(listing: Listing, key: string): string {
  const rent = listing.rent_raw || (listing.rent_monthly != null ? `${formatMoney(Number(listing.rent_monthly))}/mo` : 'Rent unknown')
  const place = [listing.area, listing.zip].filter(Boolean).join(' ')
  const status = statusLabel(listing.decision_status ?? null)
  const approx = listing.coords_exact === false ? ' · approximate' : ''
  const href = listing.url ? escapeHtml(listing.url) : ''
  return `
    <div class="apt-popup">
      <p class="apt-popup-title">${escapeHtml(listing.title || 'Listing')}</p>
      <p class="apt-popup-meta">${escapeHtml(rent)}${place ? ` · ${escapeHtml(place)}` : ''}</p>
      <p class="apt-popup-status">${escapeHtml(status)}${approx}</p>
      <div class="apt-popup-actions">
        ${href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">Open ad</a>` : ''}
        <button type="button" data-show-card="${escapeHtml(key)}">Show card</button>
      </div>
    </div>
  `
}

export const MapPanel = forwardRef<MapHandle, MapPanelProps>(function MapPanel({ listings, selectedKey, onSelect }, ref) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef(new Map<string, L.Marker>())
  const listingsRef = useRef(listings)
  const onSelectRef = useRef(onSelect)
  listingsRef.current = listings
  onSelectRef.current = onSelect
  const markerSignature = listings
    .map((listing) =>
      [
        listingKey(listing),
        listing.decision_status ?? '',
        listing.lat,
        listing.lng,
        listing.coords_exact === false ? '0' : '1',
        listing.title,
        listing.rent_raw,
        listing.area,
      ].join(':'),
    )
    .join('|')

  useImperativeHandle(ref, () => ({
    focus(key: string) {
      const map = mapRef.current
      const marker = markersRef.current.get(key)
      if (!map || !marker) return
      map.panTo(marker.getLatLng(), { animate: true })
      marker.openPopup()
    },
  }))

  useEffect(() => {
    const container = containerRef.current
    if (!container || mapRef.current) return

    const map = L.map(container, {
      scrollWheelZoom: true,
      wheelPxPerZoomLevel: 60,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      touchZoom: true,
      zoomControl: true,
    }).setView(ANCHOR, 12)

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map)

    const circle = L.circle(ANCHOR, {
      radius: RADIUS_METERS,
      color: '#1e4d38',
      weight: 1.5,
      dashArray: '6 7',
      fillColor: '#1e4d38',
      fillOpacity: 0.06,
    }).addTo(map)

    L.marker(ANCHOR, {
      interactive: false,
      keyboard: false,
      zIndexOffset: 1200,
      icon: L.divIcon({
        className: 'apt-anchor-wrap',
        html: '<span class="apt-anchor">11201</span>',
        iconSize: [54, 22],
        iconAnchor: [27, 30],
      }),
    }).addTo(map)

    mapRef.current = map
    let fitted = false
    const fit = () => {
      map.invalidateSize()
      if (!fitted && container.offsetHeight > 40) {
        map.fitBounds(circle.getBounds(), { padding: [28, 28], animate: false })
        fitted = true
      }
    }
    const observer = new ResizeObserver(fit)
    observer.observe(container)

    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const button = target.closest('[data-show-card]')
      const key = button?.getAttribute('data-show-card')
      if (key) onSelectRef.current(key)
    }
    container.addEventListener('click', onClick)

    return () => {
      observer.disconnect()
      container.removeEventListener('click', onClick)
      map.remove()
      mapRef.current = null
      markersRef.current.clear()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current.clear()

    for (const listing of listingsRef.current) {
      if (listing.lat == null || listing.lng == null) continue
      const key = listingKey(listing)
      const exact = listing.coords_exact !== false
      const status = listing.decision_status || 'undecided'
      const [lat, lng] = jitter(Number(listing.lat), Number(listing.lng), listing.source_id, exact)
      const marker = L.marker([lat, lng], {
        title: listing.title || 'Listing',
        keyboard: true,
        icon: L.divIcon({
          className: 'apt-pin-wrap',
          html: `<span class="apt-pin is-${status} ${exact ? 'is-exact' : 'is-approx'}" data-key="${escapeHtml(key)}"></span>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      })
      marker.bindPopup(popupHtml(listing, key), { autoPan: true, maxWidth: 260 })
      marker.on('click', () => onSelectRef.current(key))
      marker.addTo(map)
      markersRef.current.set(key, marker)
    }
  }, [markerSignature])

  useEffect(() => {
    const root = containerRef.current
    if (!root) return
    root.querySelectorAll<HTMLElement>('.apt-pin').forEach((pin) => {
      pin.classList.toggle('is-selected', pin.dataset.key === selectedKey)
    })
  }, [selectedKey, markerSignature])

  return <div ref={containerRef} className="h-full w-full" role="region" aria-label="Map of listings" />
})

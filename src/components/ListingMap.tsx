import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { HOME } from '../lib/home'
import type { Listing } from '../lib/types'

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

interface ListingMapProps {
  listing: Listing
}

export function ListingMap({ listing }: ListingMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = L.map(container, {
      scrollWheelZoom: true,
      wheelPxPerZoomLevel: 60,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      touchZoom: true,
      zoomControl: true,
    })

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)

    const home = L.marker([HOME.lat, HOME.lng], {
      keyboard: false,
      zIndexOffset: 400,
      title: HOME.address,
      icon: L.divIcon({
        className: 'apt-anchor-wrap',
        html: '<span class="apt-anchor">Home</span>',
        iconSize: [52, 22],
        iconAnchor: [26, 11],
      }),
    }).addTo(map)
    home.bindTooltip(HOME.address, { direction: 'top', offset: [0, -8] })

    const bounds: L.LatLngExpression[] = [[HOME.lat, HOME.lng]]
    if (listing.lat != null && listing.lng != null) {
      const exact = listing.coords_exact !== false
      const [lat, lng] = jitter(Number(listing.lat), Number(listing.lng), listing.source_id, exact)
      const status = listing.decision_status || 'undecided'
      L.marker([lat, lng], {
        keyboard: false,
        zIndexOffset: 800,
        title: listing.title || 'Listing',
        icon: L.divIcon({
          className: 'apt-pin-wrap',
          html: `<span class="apt-pin is-${status} ${exact ? 'is-exact' : 'is-approx'}"></span>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      }).addTo(map)
      bounds.push([lat, lng])
    }

    const fit = () => {
      map.invalidateSize()
      if (container.offsetHeight < 40) return
      if (bounds.length > 1) {
        map.fitBounds(L.latLngBounds(bounds), { padding: [32, 32], maxZoom: 15, animate: false })
      } else {
        map.setView(bounds[0], 15, { animate: false })
      }
    }
    const observer = new ResizeObserver(fit)
    observer.observe(container)

    return () => {
      observer.disconnect()
      map.remove()
    }
  }, [listing.source, listing.source_id, listing.lat, listing.lng, listing.coords_exact, listing.decision_status, listing.title])

  return <div ref={containerRef} className="h-full w-full" role="region" aria-label={`Map of ${listing.title || 'listing'} and home`} />
}

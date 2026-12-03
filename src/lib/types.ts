export type DecisionStatus = 'approved' | 'rejected' | 'held' | null

export type RoomType = 'private_room' | 'multi_room' | 'studio' | 'whole' | string

export interface Listing {
  source: string
  source_id: string
  title: string | null
  url: string | null
  rent_monthly: number | null
  rent_max_monthly: number | null
  rent_raw: string | null
  rent_period: string | null
  rent_scope: string | null
  bills_included: boolean | null
  is_whole_place: boolean | null
  room_type: RoomType | null
  room_label: string | null
  area: string | null
  area_raw: string | null
  area_tier: string | null
  zip: string | null
  lat: number | null
  lng: number | null
  coords_exact: boolean | null
  available_from: string | null
  station: string | null
  station_distance: string | null
  flatmates: number | null
  advertiser: string | null
  advertiser_role: string | null
  snippet: string | null
  photo_urls: string[] | null
  photo_count: number | null
  search_rank: number | null
  is_new: boolean | null
  is_featured: boolean | null
  is_coliving: boolean | null
  already_contacted: boolean | null
  first_seen_at: string | null
  last_seen_at: string | null
  active: boolean | null
  decision_status: DecisionStatus
  decision_note: string | null
  decided_by: string | null
  decision_updated_at: string | null
  /** Pulled out of the scraper's raw payload. Not every source has them. */
  posted_at: string | null
  fb_listed: string | null
  beds: string | null
  fb_beds: string | null
  baths: string | null
  sqft: string | null
  lease: string | null
  location_note: string | null
}

export interface DecisionWrite {
  source: string
  source_id: string
  status: DecisionStatus
  note: string | null
}

import { createClient } from '@supabase/supabase-js'
import config from '../../supabase_frontend.json'
import type { DecisionWrite, Listing } from './types'

const PAGE_SIZE = 1000

const COLUMNS = [
  'source',
  'source_id',
  'title',
  'url',
  'rent_monthly',
  'rent_max_monthly',
  'rent_raw',
  'rent_period',
  'rent_scope',
  'bills_included',
  'is_whole_place',
  'room_type',
  'room_label',
  'area',
  'area_raw',
  'area_tier',
  'zip',
  'lat',
  'lng',
  'coords_exact',
  'available_from',
  'station',
  'station_distance',
  'flatmates',
  'advertiser',
  'advertiser_role',
  'snippet',
  'photo_urls',
  'photo_count',
  'search_rank',
  'is_new',
  'is_featured',
  'is_coliving',
  'already_contacted',
  'first_seen_at',
  'last_seen_at',
  'active',
  'decision_status',
  'decision_note',
  'decided_by',
  'decision_updated_at',
].join(',')

export const supabase = createClient(config.supabase_url, config.publishable_key, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
})

export async function fetchListings(): Promise<Listing[]> {
  const rows: Listing[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('listings_with_decisions')
      .select(COLUMNS)
      .eq('active', true)
      .order('source', { ascending: true })
      .order('source_id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw new Error(error.message)
    const batch = (data ?? []) as unknown as Listing[]
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) break
  }
  return rows
}

/** RLS only allows decided_by = 'jakob'. Clearing a status writes null; there is no delete. */
export async function upsertDecision(decision: DecisionWrite): Promise<void> {
  const { error } = await supabase.from('decisions').upsert(
    {
      source: decision.source,
      source_id: decision.source_id,
      status: decision.status,
      note: decision.note,
      decided_by: 'jakob',
    },
    { onConflict: 'source,source_id' },
  )
  if (error) throw new Error(error.message)
}

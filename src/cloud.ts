import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The hosted database (Supabase). These two values are public by design: the key only lets a
 * browser do what the database's row-level security allows, which is reading, and changing a
 * room through the checked push_world() function. Override them with VITE_SUPABASE_URL and
 * VITE_SUPABASE_KEY to point a build at another project.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || 'https://nlztyiwhglfjdtufastb.supabase.co';
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_TPg11bJYzsbuhMcuaLPstA_n0NZo3gz';

let client: Promise<SupabaseClient> | null = null;

/** The client loads only when someone links devices, so the emergency screen never pays for it. */
export function cloud(): Promise<SupabaseClient> {
  client ??= import('./db').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } },
    }),
  );
  return client;
}

/** What the database holds for a room, for the "saved in the database" line. */
export interface RoomRecord {
  journeys: number;
  treated: number;
  activity: number;
}

export async function roomRecord(room: string): Promise<RoomRecord | null> {
  try {
    const db = await cloud();
    const [cases, treated, log] = await Promise.all([
      db.from('cases').select('id', { count: 'exact', head: true }).eq('room_code', room),
      db.from('cases').select('id', { count: 'exact', head: true }).eq('room_code', room).eq('status', 'treated'),
      db.from('activity_log').select('id', { count: 'exact', head: true }).eq('room_code', room),
    ]);
    if (cases.error || treated.error || log.error) return null;
    return { journeys: cases.count ?? 0, treated: treated.count ?? 0, activity: log.count ?? 0 };
  } catch {
    return null;
  }
}

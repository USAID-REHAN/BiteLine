import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { cloud } from './cloud';
import { STATE_VERSION } from './core/constants';
import type { World } from './core/world';
import { useStore } from './store';

/**
 * Live rooms: the same stock, holds and cases on every device that joins, kept in the hosted
 * database (Supabase, see supabase/migrations).
 *
 * Each room is one database row holding the shared state. A device writes through push_world(),
 * which keeps a write only if it is newer than the stored one, and every device in the room is
 * told the moment the row changes. The database also writes each change out into tables a
 * district office can query: stock per facility, every patient journey and the activity record.
 *
 * It is opt-in, and with nobody in a room the app works exactly as before, on one device.
 * Anyone who knows a room code can read and change that room's demo data; a pilot adds facility
 * logins. Nothing personal is ever sent: the state holds no names or numbers.
 */

const ROOM_KEY = 'biteline-room';

export type LinkStatus = 'off' | 'connecting' | 'live' | 'failed';

interface LinkState {
  status: LinkStatus;
  room: string | null;
  /** When this device last saved or received the shared state. */
  lastSyncAt: number | null;
  /** A change made on this device could not be saved (no connection): it is retried. */
  unsent: boolean;
  /** A save is on its way to the database right now. */
  pending: boolean;
  /** Revision of the room's state this device holds. */
  rev: number;
}

export const useLink = create<LinkState>(() => ({ status: 'off', room: null, lastSyncAt: null, unsent: false, pending: false, rev: 0 }));

interface RoomRow {
  rev: number;
  updated_by: string;
  state_version: number;
  world: World;
}

/** Random id for this device: breaks ties between two devices that changed things at once. */
const me = Array.from({ length: 10 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
let db: SupabaseClient | null = null;
let channel: RealtimeChannel | null = null;
let stopWatching: (() => void) | null = null;
let rev = 0;
let applyingRemote = false;
let saving = false;
let saveAgain = false;
let retryTimer: number | undefined;
/** Counts states taken from other devices, so a save can tell one arrived while it was in flight. */
let adopted = 0;

/** Six characters that are hard to misread aloud or on a screen. */
export function newRoomCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

export const cleanRoomCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

/** The link someone opens, or scans, to join from another device. */
export function roomLink(room: string, path = '/help'): string {
  return `${window.location.origin}${window.location.pathname}?room=${room}#${path}`;
}

/**
 * Whether a stored state should replace what this device has.
 * Newer revision wins; when two devices changed things at the same moment, the same one always
 * wins on every device, so they still end up identical. The database applies the same rule.
 */
export function shouldApply(msg: { rev: number; from: string }, localRev: number, self: string): boolean {
  if (msg.from === self) return false;
  return msg.rev > localRev || (msg.rev === localRev && msg.from > self);
}

const setRev = (next: number) => {
  rev = next;
  useLink.setState({ rev: next });
};

/** Takes the room's stored state if it is newer than ours and from this build. */
function adopt(row: RoomRow | null | undefined): boolean {
  if (!row?.world || row.state_version !== STATE_VERSION || row.world.version !== STATE_VERSION) return false;
  if (!shouldApply({ rev: Number(row.rev), from: row.updated_by }, rev, me)) return false;
  setRev(Number(row.rev));
  adopted += 1;
  applyingRemote = true;
  useStore.setState({ world: row.world });
  applyingRemote = false;
  useLink.setState({ lastSyncAt: Date.now() });
  return true;
}

async function fetchRoom(room: string): Promise<RoomRow | null> {
  if (!db) return null;
  const { data, error } = await db.from('rooms').select('rev, updated_by, state_version, world').eq('code', room).maybeSingle();
  if (error) throw error;
  return (data as RoomRow | null) ?? null;
}

/**
 * Saves this device's state. Taps that come while a save is in flight are folded into one more
 * save of the latest state, so a burst of taps costs two writes, not twenty.
 */
async function save(room: string): Promise<void> {
  if (saving) {
    saveAgain = true;
    return;
  }
  if (!db) {
    useLink.setState({ unsent: true });
    return;
  }
  saving = true;
  useLink.setState({ pending: true });
  window.clearTimeout(retryTimer);
  try {
    do {
      saveAgain = false;
      const next = rev + 1;
      const sent = useStore.getState().world;
      const adoptedBefore = adopted;
      const { data, error } = await db.rpc('push_world', { p_code: room, p_world: sent, p_rev: next, p_from: me });
      if (useLink.getState().room !== room) return;
      if (error) throw error;
      const stored = (Array.isArray(data) ? data[0] : data) as { rev: number; updated_by: string; accepted: boolean } | undefined;
      if (stored?.accepted) {
        setRev(next);
        // Another device's state arrived while this save was in flight, and this save then won:
        // the database now holds what was sent, so show that too, or this device would disagree.
        if (adopted !== adoptedBefore && !saveAgain) {
          applyingRemote = true;
          useStore.setState({ world: sent });
          applyingRemote = false;
        }
      } else {
        // Another device saved a newer state first: theirs is the room's state now.
        adopt(await fetchRoom(room));
      }
      if (!saveAgain) useLink.setState({ lastSyncAt: Date.now(), unsent: false });
    } while (saveAgain);
  } catch {
    // No network, or the database did not answer: keep the change and try again shortly.
    useLink.setState({ unsent: true });
    retryTimer = window.setTimeout(() => {
      if (useLink.getState().room === room) void save(room);
    }, 4000);
  } finally {
    saving = false;
    if (useLink.getState().room === room) useLink.setState({ pending: false });
  }
}

export function leaveRoom(): void {
  stopWatching?.();
  stopWatching = null;
  window.clearTimeout(retryTimer);
  if (channel && db) void db.removeChannel(channel);
  channel = null;
  setRev(0);
  saving = false;
  saveAgain = false;
  try {
    window.sessionStorage.removeItem(ROOM_KEY);
  } catch {
    /* private mode: nothing to forget */
  }
  useLink.setState({ status: 'off', room: null, lastSyncAt: null, unsent: false, pending: false });
}

export async function joinRoom(rawCode: string): Promise<void> {
  const room = cleanRoomCode(rawCode);
  if (room.length < 4) return;
  leaveRoom();
  useLink.setState({ status: 'connecting', room });

  let existing: RoomRow | null = null;
  try {
    // Loaded only when someone links devices, so nobody else pays for it.
    db = await cloud();
    existing = await fetchRoom(room);
  } catch {
    if (useLink.getState().room === room) useLink.setState({ status: 'failed' });
    return;
  }
  // The user may have left, or joined another room, while we were connecting.
  if (useLink.getState().room !== room) return;

  // A room that already exists is adopted. If it is new, or was saved by an older build,
  // this device's state becomes the room's.
  if (existing && !adopt(existing)) setRev(Number(existing.rev));

  const ch = db
    .channel(`room:${room}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${room}` }, (payload) => {
      if (useLink.getState().room === room) adopt(payload.new as RoomRow);
    });
  channel = ch;

  const giveUp = window.setTimeout(() => {
    if (useLink.getState().room === room && useLink.getState().status === 'connecting') useLink.setState({ status: 'failed' });
  }, 12_000);

  ch.subscribe((status) => {
    if (useLink.getState().room !== room || channel !== ch) return;
    if (status === 'SUBSCRIBED') {
      window.clearTimeout(giveUp);
      useLink.setState({ status: 'live' });
      // Catch up on anything saved while this device was not listening, then send what it holds.
      void fetchRoom(room)
        .then((row) => adopt(row))
        .catch(() => undefined)
        .finally(() => {
          if (useLink.getState().room === room && (rev === 0 || useLink.getState().unsent)) void save(room);
        });
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      useLink.setState({ status: 'connecting' });
    }
  });

  stopWatching = useStore.subscribe((state, previous) => {
    if (state.world !== previous.world && !applyingRemote) void save(room);
  });

  try {
    window.sessionStorage.setItem(ROOM_KEY, room);
  } catch {
    /* private mode: the room simply is not remembered across reloads */
  }
}

/** Join the room named in the link (?room=CODE) or the one this tab was already in. */
export function autoJoin(): void {
  if (window.self !== window.top) return; // frames follow the page that contains them
  let room = new URLSearchParams(window.location.search).get('room');
  if (!room) {
    try {
      room = window.sessionStorage.getItem(ROOM_KEY);
    } catch {
      room = null;
    }
  }
  if (room) void joinRoom(room);
  // Back online: send anything saved while the connection was down.
  window.addEventListener('online', () => {
    const { room: current, unsent } = useLink.getState();
    if (current && unsent) void save(current);
  });
}

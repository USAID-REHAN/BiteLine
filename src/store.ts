import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Bite, Case, Lang, Med } from './core/types';
import * as W from './core/world';

/** Dog-bite course in progress on this phone. */
export interface FollowUp {
  /** ISO date of the first dose. */
  day0: string;
  /** Visit days already done: 0, 3, 7. */
  done: number[];
}

/**
 * The trip this phone is on, kept across reloads: closing the app on the way must not lose the
 * "On the way" screen, nor leave the hospital holding medicine for a family it can no longer reach.
 */
export interface Trip {
  caseId: string;
  facilityId: string;
  travelMin: number;
  bite: Bite;
  patients: number;
  category: 2 | 3 | null;
  /** Set when this trip is visit 2 or 3 of a rabies course already started. */
  visitDay: number | null;
}

interface AppState {
  world: W.World;
  lang: Lang;
  /** Demo control: pretend it is this hour (0 to 23) at the facilities. null = real time. */
  clockHour: number | null;
  followUp: FollowUp | null;
  trip: Trip | null;

  setLang: (lang: Lang) => void;
  setClockHour: (hour: number | null) => void;
  setFollowUp: (f: FollowUp | null) => void;

  adjustStock: (facilityId: string, med: Med, delta: number) => void;
  setFridge: (facilityId: string, ok: boolean) => void;
  setDoctor: (facilityId: string, present: boolean) => void;
  confirmCounts: (facilityId: string) => void;
  undoLast: (facilityId: string) => void;
  /** Starts a trip. Any trip this phone was already on is cancelled first, so a family is never booked twice. */
  startTrip: (input: W.JourneyInput, extra: { travelMin: number; visitDay: number | null }) => Case;
  /** The family is not going to the place they chose: the hospital is told and the hold released. */
  cancelTrip: () => void;
  /** The trip is over (treated, or turned away and recorded): forget it on this phone. */
  endTrip: () => void;
  ackCase: (caseId: string) => void;
  resolveCase: (caseId: string, outcome: 'treated' | 'turned_away') => void;
  applyTransfers: (moves: { from: string; to: string; vials: number; min?: number }[]) => void;
  receiveIncoming: (facilityId: string, incomingId: string) => void;
  receiveAllIncoming: () => void;
  reset: () => void;
}

const STORAGE_KEY = 'biteline-state';

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      world: W.seedWorld(Date.now()),
      lang: 'ur',
      clockHour: null,
      followUp: null,
      trip: null,

      setLang: (lang) => set({ lang }),
      setClockHour: (clockHour) => set({ clockHour }),
      setFollowUp: (followUp) => set({ followUp }),

      adjustStock: (id, med, delta) => set({ world: W.adjustStock(get().world, id, med, delta, Date.now()) }),
      setFridge: (id, ok) => set({ world: W.setFridge(get().world, id, ok, Date.now()) }),
      setDoctor: (id, present) => set({ world: W.setDoctor(get().world, id, present, Date.now()) }),
      confirmCounts: (id) => set({ world: W.confirmCounts(get().world, id, Date.now()) }),
      undoLast: (id) => set({ world: W.undoLast(get().world, id, Date.now()) }),
      startTrip: (input, extra) => {
        const now = Date.now();
        const { world, trip } = get();
        const cleared = trip ? W.cancelCase(world, trip.caseId, now) : world;
        const result = W.startJourney(cleared, input, now);
        set({
          world: result.world,
          trip: { caseId: result.case.id, facilityId: input.facilityId, travelMin: extra.travelMin, bite: input.bite, patients: input.patients, category: input.category, visitDay: extra.visitDay },
        });
        return result.case;
      },
      cancelTrip: () => {
        const { world, trip } = get();
        if (!trip) return;
        set({ world: W.cancelCase(world, trip.caseId, Date.now()), trip: null });
      },
      endTrip: () => set({ trip: null }),
      ackCase: (caseId) => set({ world: W.ackCase(get().world, caseId) }),
      resolveCase: (caseId, outcome) => set({ world: W.resolveCase(get().world, caseId, outcome, Date.now()) }),
      applyTransfers: (moves) => set({ world: W.applyTransfers(get().world, moves, Date.now()) }),
      receiveIncoming: (facilityId, incomingId) => set({ world: W.receiveIncoming(get().world, facilityId, incomingId, Date.now()) }),
      receiveAllIncoming: () => set({ world: W.receiveAllIncoming(get().world, Date.now()) }),
      reset: () => set({ world: W.seedWorld(Date.now()), clockHour: null, followUp: null, trip: null }),
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({ world: s.world, lang: s.lang, clockHour: s.clockHour, followUp: s.followUp, trip: s.trip }),
      // Saved state from an older build, or anything unreadable, is replaced by seed data.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        const trip = p.trip && typeof p.trip.caseId === 'string' && typeof p.trip.facilityId === 'string' ? p.trip : null;
        return {
          ...current,
          lang: p.lang === 'en' || p.lang === 'ur' ? p.lang : current.lang,
          clockHour: typeof p.clockHour === 'number' ? p.clockHour : null,
          followUp: p.followUp ?? null,
          trip,
          world: W.hydrate(p.world, Date.now()),
        };
      },
    },
  ),
);

/**
 * Live sync between screens: another tab or frame on this device changed the saved state,
 * so read it again. A hosted database would replace this in a pilot.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) void useStore.persist.rehydrate();
  });
}

/** Current time, re-read every few seconds so ages and hold timers stay honest on screen. */
export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Hour of day used for "is a doctor on duty", honouring the demo clock. */
export function useHour(): number {
  const clockHour = useStore((s) => s.clockHour);
  const now = useNow(60_000);
  return clockHour ?? new Date(now).getHours();
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

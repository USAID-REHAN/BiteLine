import { describe, expect, it } from 'vitest';
import { STATE_VERSION } from './constants';
import {
  activeHolds, adjustStock, applyTransfers, confirmCounts, hydrate, lastUndoable, reportOut, resolveCase, seedWorld, setFridge, startJourney, undoLast,
} from './world';

const NOW = Date.UTC(2026, 10, 28, 9, 0, 0);
const MIN = 60_000;

const totalOf = (w: ReturnType<typeof seedWorld>, med: 'asv' | 'arv' | 'rig') =>
  Object.values(w.states).reduce((sum, s) => sum + s.stock[med], 0);

describe('seedWorld', () => {
  it('starts with 498 antivenom vials, the figure in the pitch', () => {
    expect(totalOf(seedWorld(NOW), 'asv')).toBe(498);
  });
  it('leaves the private hospitals without rabies vaccine, as in the Rawalpindi story', () => {
    const w = seedWorld(NOW);
    expect(w.states.pvt_saddar.stock.arv).toBe(0);
    expect(w.states.dhq_rwp.stock.arv).toBeGreaterThan(0);
  });
});

describe('adjustStock', () => {
  it('changes the count and stamps the update time', () => {
    const w = adjustStock(seedWorld(NOW), 'hfh', 'asv', -10, NOW + 5 * MIN);
    expect(w.states.hfh.stock.asv).toBe(140);
    expect(w.states.hfh.updatedAt).toBe(NOW + 5 * MIN);
  });
  it('never goes below zero', () => {
    const w = adjustStock(seedWorld(NOW), 'thq_taxila', 'asv', -500, NOW);
    expect(w.states.thq_taxila.stock.asv).toBe(0);
  });
  it('releases a hold and flags the case when staff count below what was promised', () => {
    const started = startJourney(seedWorld(NOW), { facilityId: 'thq_taxila', bite: 'snake', patients: 1, category: null, etaMin: 20 }, NOW);
    expect(activeHolds(started.world, NOW)).toHaveLength(1);

    const w = adjustStock(started.world, 'thq_taxila', 'asv', -15, NOW + MIN);
    expect(w.states.thq_taxila.stock.asv).toBe(5);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(0);
    expect(w.cases.find((c) => c.id === started.case.id)?.flag).toBe('hold_released');
  });
});

describe('startJourney', () => {
  it('holds one course for 90 minutes and tells the facility who is coming', () => {
    const { world, case: c } = startJourney(seedWorld(NOW), { facilityId: 'hfh', bite: 'snake', patients: 1, category: null, etaMin: 35 }, NOW);
    expect(c).toMatchObject({ facilityId: 'hfh', status: 'enroute', etaMin: 35, need: { asv: 10 } });
    expect(world.holds).toEqual([expect.objectContaining({ facilityId: 'hfh', med: 'asv', units: 10, expiresAt: NOW + 90 * MIN })]);
    expect(activeHolds(world, NOW + 91 * MIN)).toHaveLength(0);
  });
});

describe('resolveCase', () => {
  const begin = () => startJourney(seedWorld(NOW), { facilityId: 'dhq_rwp', bite: 'dog', patients: 1, category: 3, etaMin: 10 }, NOW);

  it('subtracts what was used, frees the hold and records the patient confirmation', () => {
    const { world, case: c } = begin();
    const before = world.states.dhq_rwp.stock;
    const w = resolveCase(world, c.id, 'treated', NOW + 30 * MIN);
    expect(w.states.dhq_rwp.stock.arv).toBe(before.arv - 1);
    expect(w.states.dhq_rwp.stock.rig).toBe(before.rig - 1);
    expect(w.states.dhq_rwp.verifiedAt).toBe(NOW + 30 * MIN);
    expect(w.holds).toHaveLength(0);
    expect(w.cases[0].status).toBe('treated');
  });

  it('records a patient-reported stock-out when the patient is turned away', () => {
    const { world, case: c } = begin();
    const w = resolveCase(world, c.id, 'turned_away', NOW + 30 * MIN);
    expect(w.states.dhq_rwp.reportedOut).toEqual({ arv: NOW + 30 * MIN, rig: NOW + 30 * MIN });
    expect(w.holds).toHaveLength(0);
  });
});

describe('staff and patient signals', () => {
  it('confirming counts refreshes the timestamp and clears a patient report', () => {
    const reported = reportOut(seedWorld(NOW), 'hfh', 'asv', NOW + MIN);
    expect(reported.states.hfh.reportedOut.asv).toBe(NOW + MIN);
    const w = confirmCounts(reported, 'hfh', NOW + 2 * MIN);
    expect(w.states.hfh.updatedAt).toBe(NOW + 2 * MIN);
    expect(w.states.hfh.reportedOut).toEqual({});
  });
  it('records a fridge failure', () => {
    expect(setFridge(seedWorld(NOW), 'hfh', false, NOW).states.hfh.fridgeOk).toBe(false);
  });
});

describe('applyTransfers', () => {
  it('moves vials without creating or losing any', () => {
    const before = seedWorld(NOW);
    const w = applyTransfers(before, [{ from: 'hfh', to: 'thq_kotli', vials: 10 }, { from: 'bbh', to: 'thq_jand', vials: 20 }], NOW + MIN);
    expect(totalOf(w, 'asv')).toBe(498);
    expect(w.states.thq_kotli.stock.asv).toBe(before.states.thq_kotli.stock.asv + 10);
    expect(w.states.hfh.stock.asv).toBe(before.states.hfh.stock.asv - 10);
    expect(w.states.thq_jand.updatedAt).toBe(NOW + MIN);
  });
  it('moves no more than the source holds', () => {
    const w = applyTransfers(seedWorld(NOW), [{ from: 'thq_taxila', to: 'thq_kotli', vials: 999 }], NOW);
    expect(w.states.thq_taxila.stock.asv).toBe(0);
    expect(totalOf(w, 'asv')).toBe(498);
  });
});

describe('hydrate', () => {
  it('keeps saved state from the current version', () => {
    const saved = adjustStock(seedWorld(NOW), 'hfh', 'asv', -10, NOW);
    expect(hydrate(JSON.parse(JSON.stringify(saved)), NOW + MIN).states.hfh.stock.asv).toBe(140);
  });
  it('replaces state saved by an older build with fresh seed data', () => {
    const old = { ...seedWorld(NOW), version: STATE_VERSION - 1, states: {} };
    expect(totalOf(hydrate(old, NOW), 'asv')).toBe(498);
  });
  it('replaces unreadable state with fresh seed data', () => {
    expect(totalOf(hydrate('not an object', NOW), 'asv')).toBe(498);
    expect(totalOf(hydrate(null, NOW), 'asv')).toBe(498);
    expect(totalOf(hydrate({ version: STATE_VERSION }, NOW), 'asv')).toBe(498);
  });
});

describe('undo', () => {
  it('reverses the last stock change with one tap', () => {
    const wrong = adjustStock(seedWorld(NOW), 'hfh', 'asv', -10, NOW + MIN);
    expect(lastUndoable(wrong, 'hfh', NOW + 2 * MIN)).toMatchObject({ med: 'asv', delta: -10 });
    const fixed = undoLast(wrong, 'hfh', NOW + 2 * MIN);
    expect(fixed.states.hfh.stock.asv).toBe(150);
    expect(lastUndoable(fixed, 'hfh', NOW + 2 * MIN)).toBeNull();
  });
  it('is no longer offered after ten minutes', () => {
    const w = adjustStock(seedWorld(NOW), 'hfh', 'asv', -10, NOW);
    expect(lastUndoable(w, 'hfh', NOW + 11 * MIN)).toBeNull();
    expect(undoLast(w, 'hfh', NOW + 11 * MIN).states.hfh.stock.asv).toBe(140);
  });
  it('has nothing to undo before any change, or at another facility', () => {
    expect(lastUndoable(seedWorld(NOW), 'hfh', NOW)).toBeNull();
    const w = adjustStock(seedWorld(NOW), 'hfh', 'asv', -10, NOW);
    expect(lastUndoable(w, 'bbh', NOW + MIN)).toBeNull();
  });
  it('undoes only what was actually applied when a count hit zero', () => {
    const w = adjustStock(seedWorld(NOW), 'thq_taxila', 'asv', -500, NOW);
    expect(undoLast(w, 'thq_taxila', NOW + MIN).states.thq_taxila.stock.asv).toBe(20);
  });
});

describe('activity record', () => {
  it('keeps the newest change first, with what happened', () => {
    let w = adjustStock(seedWorld(NOW), 'hfh', 'arv', 5, NOW + MIN);
    w = setFridge(w, 'hfh', false, NOW + 2 * MIN);
    w = confirmCounts(w, 'hfh', NOW + 3 * MIN);
    expect(w.log.map((l) => l.kind)).toEqual(['confirm', 'fridge', 'stock']);
    expect(w.log[2].text).toContain('+5');
  });
  it('does not record a tap that changed nothing', () => {
    const w = adjustStock(seedWorld(NOW), 'cgh', 'asv', -1, NOW);
    expect(w.log).toHaveLength(0);
  });
});

describe('learning from patients', () => {
  const go = (w: ReturnType<typeof seedWorld>, at: number) => startJourney(w, { facilityId: 'dhq_rwp', bite: 'dog', patients: 1, category: 2, etaMin: 10 }, at);

  it('counts one report, then two, and lowers the facility each time', () => {
    const first = go(seedWorld(NOW), NOW);
    const afterOne = resolveCase(first.world, first.case.id, 'turned_away', NOW + 10 * MIN);
    expect(afterOne.states.dhq_rwp.reports).toEqual({ arv: 1 });
    expect(afterOne.states.dhq_rwp.trust).toEqual({ ok: 0, bad: 1 });

    const second = go(afterOne, NOW + 20 * MIN);
    const afterTwo = resolveCase(second.world, second.case.id, 'turned_away', NOW + 30 * MIN);
    expect(afterTwo.states.dhq_rwp.reports).toEqual({ arv: 2 });
    expect(afterTwo.states.dhq_rwp.trust.bad).toBe(2);
  });

  it('raises the facility when a patient is treated', () => {
    const j = go(seedWorld(NOW), NOW);
    expect(resolveCase(j.world, j.case.id, 'treated', NOW + 10 * MIN).states.dhq_rwp.trust).toEqual({ ok: 1, bad: 0 });
  });

  it('cannot be resolved twice', () => {
    const j = go(seedWorld(NOW), NOW);
    const once = resolveCase(j.world, j.case.id, 'treated', NOW + 10 * MIN);
    expect(resolveCase(once, j.case.id, 'turned_away', NOW + 11 * MIN)).toBe(once);
  });

  it('treats staff changing a count as their answer to the reports', () => {
    const reported = reportOut(reportOut(seedWorld(NOW), 'hfh', 'asv', NOW + MIN), 'hfh', 'asv', NOW + 2 * MIN);
    expect(reported.states.hfh.reports.asv).toBe(2);
    const w = adjustStock(reported, 'hfh', 'asv', -10, NOW + 3 * MIN);
    expect(w.states.hfh.reports).toEqual({});
    expect(w.states.hfh.reportedOut).toEqual({});
  });
});

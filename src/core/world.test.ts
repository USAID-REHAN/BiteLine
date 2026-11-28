import { describe, expect, it } from 'vitest';
import { STATE_VERSION } from './constants';
import {
  ackCase, activeHolds, adjustStock, applyTransfers, cancelCase, confirmCounts, hydrate, lastUndoable, planningStates, receiveAllIncoming, receiveIncoming, reportOut,
  resolveCase, seedWorld, setDoctor, setFridge, startJourney, undoLast,
} from './world';

const NOW = Date.UTC(2026, 10, 28, 9, 0, 0);
const MIN = 60_000;

const totalOf = (w: ReturnType<typeof seedWorld>, med: 'asv' | 'arv' | 'rig') =>
  Object.values(w.states).reduce((sum, s) => sum + s.stock[med], 0);
/** On the shelf plus on the road: vials are never created or lost by a move. */
const allOf = (w: ReturnType<typeof seedWorld>, med: 'asv' | 'arv' | 'rig') =>
  totalOf(w, med) + Object.values(w.states).reduce((sum, s) => sum + s.incoming.filter((d) => d.med === med).reduce((a, d) => a + d.vials, 0), 0);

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

describe('fridge or doctor lost while a family is on the way', () => {
  const begin = () => startJourney(seedWorld(NOW), { facilityId: 'dhq_rwp', bite: 'dog', patients: 1, category: 3, etaMin: 6 }, NOW);

  it('releases the hold and flags the case when the fridge fails', () => {
    const { world, case: c } = begin();
    const w = setFridge(world, 'dhq_rwp', false, NOW + MIN);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(0);
    expect(w.cases.find((x) => x.id === c.id)?.flag).toBe('cannot_treat');
  });
  it('releases the hold and flags the case when the doctor leaves', () => {
    const { world, case: c } = begin();
    const w = setDoctor(world, 'dhq_rwp', false, NOW + MIN);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(0);
    expect(w.cases.find((x) => x.id === c.id)?.flag).toBe('cannot_treat');
  });
  it('leaves families going elsewhere alone', () => {
    const { world, case: c } = begin();
    const w = setFridge(world, 'hfh', false, NOW + MIN);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(2);
    expect(w.cases.find((x) => x.id === c.id)?.flag).toBeUndefined();
  });
  it('changes nothing for the family when the fridge is reported working', () => {
    const { world, case: c } = begin();
    const w = setFridge(world, 'dhq_rwp', true, NOW + MIN);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(2);
    expect(w.cases.find((x) => x.id === c.id)?.flag).toBeUndefined();
  });
  it('also flags a family the hospital had already told it was ready for', () => {
    const { world, case: c } = begin();
    const w = setFridge(ackCase(world, c.id), 'dhq_rwp', false, NOW + MIN);
    expect(w.cases.find((x) => x.id === c.id)?.flag).toBe('cannot_treat');
  });
  it('no longer lets staff say "we are ready" to a flagged family', () => {
    const { world, case: c } = begin();
    const w = ackCase(setFridge(world, 'dhq_rwp', false, NOW + MIN), c.id);
    expect(w.cases.find((x) => x.id === c.id)?.status).toBe('enroute');
  });
});

describe('fridge and doctor switches are not stock counts', () => {
  it('never make the counts look freshly confirmed', () => {
    const w0 = seedWorld(NOW);
    const before = w0.states.dhq_rwp.updatedAt;
    const w = setDoctor(setDoctor(setFridge(setFridge(w0, 'dhq_rwp', false, NOW), 'dhq_rwp', true, NOW + MIN), 'dhq_rwp', false, NOW + MIN), 'dhq_rwp', true, NOW + MIN);
    expect(w.states.dhq_rwp.updatedAt).toBe(before);
  });
  it('leave the stock to be re-checked after the fridge comes back, until staff confirm the counts', () => {
    const off = setFridge(seedWorld(NOW), 'dhq_rwp', false, NOW);
    expect(off.states.dhq_rwp.recheck).toBe(false);
    const on = setFridge(off, 'dhq_rwp', true, NOW + MIN);
    expect(on.states.dhq_rwp.recheck).toBe(true);
    expect(confirmCounts(on, 'dhq_rwp', NOW + 2 * MIN).states.dhq_rwp.recheck).toBe(false);
  });
  it('ask for no re-check when a working fridge is reported working', () => {
    expect(setFridge(seedWorld(NOW), 'dhq_rwp', true, NOW).states.dhq_rwp.recheck).toBe(false);
  });
});

describe('cancelCase', () => {
  const begin = () => startJourney(seedWorld(NOW), { facilityId: 'dhq_rwp', bite: 'dog', patients: 1, category: 3, etaMin: 6 }, NOW);

  it('takes the family off the hospital list and releases what was held', () => {
    const { world, case: c } = begin();
    const w = cancelCase(world, c.id, NOW + MIN);
    expect(w.cases.find((x) => x.id === c.id)?.status).toBe('cancelled');
    expect(activeHolds(w, NOW + MIN)).toHaveLength(0);
    expect(w.log[0]).toMatchObject({ facilityId: 'dhq_rwp', kind: 'cancelled' });
  });
  it('leaves a family booked at only one place when they switch hospital', () => {
    const first = begin();
    const switched = startJourney(cancelCase(first.world, first.case.id, NOW + MIN), { facilityId: 'bbh', bite: 'dog', patients: 1, category: 3, etaMin: 12 }, NOW + MIN);
    const open = switched.world.cases.filter((c) => c.status === 'enroute' || c.status === 'ack');
    expect(open.map((c) => c.facilityId)).toEqual(['bbh']);
    expect(new Set(activeHolds(switched.world, NOW + MIN).map((h) => h.facilityId))).toEqual(new Set(['bbh']));
  });
  it('does nothing to a case already closed', () => {
    const { world, case: c } = begin();
    const treated = resolveCase(world, c.id, 'treated', NOW + MIN);
    expect(cancelCase(treated, c.id, NOW + 2 * MIN)).toBe(treated);
  });
  it('cannot be treated or turned away once cancelled', () => {
    const { world, case: c } = begin();
    const cancelled = cancelCase(world, c.id, NOW + MIN);
    expect(resolveCase(cancelled, c.id, 'turned_away', NOW + 2 * MIN)).toBe(cancelled);
  });
});

describe('applyTransfers and families on the way', () => {
  it('never sends away the medicine held for a family on the way', () => {
    const started = startJourney(seedWorld(NOW), { facilityId: 'bbh', bite: 'snake', patients: 1, category: null, etaMin: 20 }, NOW);
    const w = applyTransfers(started.world, [{ from: 'bbh', to: 'thq_kotli', vials: 120 }], NOW + MIN);
    expect(w.states.bbh.stock.asv).toBe(10);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(1);
    expect(w.cases.find((c) => c.id === started.case.id)?.flag).toBeUndefined();
  });
  it('keeps the hold when enough is left for the family', () => {
    const started = startJourney(seedWorld(NOW), { facilityId: 'bbh', bite: 'snake', patients: 1, category: null, etaMin: 20 }, NOW);
    const w = applyTransfers(started.world, [{ from: 'bbh', to: 'thq_kotli', vials: 110 }], NOW + MIN);
    expect(activeHolds(w, NOW + MIN)).toHaveLength(1);
    expect(w.cases.find((c) => c.id === started.case.id)?.flag).toBeUndefined();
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
    const w = applyTransfers(before, [{ from: 'hfh', to: 'thq_kotli', vials: 10, min: 114 }, { from: 'bbh', to: 'thq_jand', vials: 20 }], NOW + MIN);
    expect(allOf(w, 'asv')).toBe(498);
    expect(w.states.hfh.stock.asv).toBe(before.states.hfh.stock.asv - 10);
  });
  it('puts the vials on the road, not on the receiving shelf, until staff there confirm them', () => {
    const before = seedWorld(NOW);
    const w = applyTransfers(before, [{ from: 'hfh', to: 'thq_kotli', vials: 10, min: 114 }], NOW + MIN);
    expect(w.states.thq_kotli.stock.asv).toBe(before.states.thq_kotli.stock.asv);
    expect(w.states.thq_kotli.updatedAt).toBe(before.states.thq_kotli.updatedAt);
    expect(w.states.thq_kotli.incoming).toEqual([expect.objectContaining({ from: 'hfh', vials: 10, med: 'asv', arriveAt: NOW + MIN + 114 * MIN })]);

    const got = receiveIncoming(w, 'thq_kotli', w.states.thq_kotli.incoming[0].id, NOW + 120 * MIN);
    expect(got.states.thq_kotli.stock.asv).toBe(before.states.thq_kotli.stock.asv + 10);
    expect(got.states.thq_kotli.incoming).toHaveLength(0);
    expect(got.states.thq_kotli.updatedAt).toBe(NOW + 120 * MIN);
    expect(totalOf(got, 'asv')).toBe(498);
  });
  it('counts vials on the road where they are going, for planning only', () => {
    const w = applyTransfers(seedWorld(NOW), [{ from: 'hfh', to: 'thq_kotli', vials: 20, min: 114 }], NOW);
    expect(planningStates(w.states).thq_kotli.stock.asv).toBe(20);
    expect(w.states.thq_kotli.stock.asv).toBe(0);
  });
  it('can skip ahead to after every delivery, for the demo', () => {
    const w = applyTransfers(seedWorld(NOW), [{ from: 'hfh', to: 'thq_kotli', vials: 10 }, { from: 'bbh', to: 'thq_jand', vials: 20 }], NOW);
    const done = receiveAllIncoming(w, NOW + MIN);
    expect(done.states.thq_kotli.stock.asv).toBe(10);
    expect(done.states.thq_jand.stock.asv).toBe(20);
    expect(totalOf(done, 'asv')).toBe(498);
  });
  it('moves no more than the source holds', () => {
    const w = applyTransfers(seedWorld(NOW), [{ from: 'thq_taxila', to: 'thq_kotli', vials: 999 }], NOW);
    expect(w.states.thq_taxila.stock.asv).toBe(0);
    expect(allOf(w, 'asv')).toBe(498);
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

describe('ids stay unique once the activity record is full', () => {
  it('gives every log line and delivery its own id after the log is trimmed', () => {
    const t = Date.now();
    let w = seedWorld(t);
    for (let i = 0; i < 160; i++) w = adjustStock(w, 'dhq_rwp', 'arv', i % 2 ? 1 : -1, t + i);
    // Two moves in the same millisecond write four lines and two deliveries.
    w = applyTransfers(w, [{ from: 'hfh', to: 'thq_kotli', vials: 10 }, { from: 'hfh', to: 'thq_murree', vials: 10 }], t + 500);
    const ids = w.log.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const deliveries = [...w.states.thq_kotli.incoming, ...w.states.thq_murree.incoming].map((d) => d.id);
    expect(new Set(deliveries).size).toBe(2);
  });
});

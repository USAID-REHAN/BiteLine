import { describe, expect, it } from 'vitest';
import { cleanRoomCode, newRoomCode, shouldApply } from './sync';

describe('shouldApply', () => {
  it('takes a newer revision from another device', () => {
    expect(shouldApply({ rev: 5, from: 'b' }, 4, 'a')).toBe(true);
  });
  it('ignores an older revision', () => {
    expect(shouldApply({ rev: 3, from: 'b' }, 4, 'a')).toBe(false);
  });
  it('ignores its own writes coming back from the database', () => {
    expect(shouldApply({ rev: 9, from: 'a' }, 4, 'a')).toBe(false);
  });
  it('breaks a tie the same way on both devices, so they end up identical', () => {
    // a and b both made revision 5 at the same moment
    const aTakesB = shouldApply({ rev: 5, from: 'b' }, 5, 'a');
    const bTakesA = shouldApply({ rev: 5, from: 'a' }, 5, 'b');
    expect(aTakesB).toBe(true);
    expect(bTakesA).toBe(false);
  });
});

describe('room codes', () => {
  it('are six characters with nothing easy to misread', () => {
    for (let i = 0; i < 50; i++) expect(newRoomCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
  it('are cleaned up when typed by hand', () => {
    expect(cleanRoomCode(' ab-c 9k ')).toBe('ABC9K');
  });
});

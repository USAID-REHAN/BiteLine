import { describe, expect, it } from 'vitest';
import { countPatients, understand } from './intake';
import { HELD_OUT } from './intake.heldout';
import { normalise } from './intakeFeatures';

describe('normalise', () => {
  it('treats the Arabic and Urdu forms of a letter as one', () => {
    expect(normalise('كتي')).toBe(normalise('کتی'));
  });
  it('drops punctuation and squeezes stretched letters', () => {
    expect(normalise('Helppp!!!   me')).toBe('helpp me');
  });
});

describe('understand, on hand-written sentences it never trained on', () => {
  it('gets the bite type right at least 9 times in 10', () => {
    const right = HELD_OUT.filter((h) => understand(h.text).bite === h.bite).length;
    expect(right / HELD_OUT.length).toBeGreaterThanOrEqual(0.9);
  });

  it('never invents a bite when the sentence is about something else', () => {
    for (const h of HELD_OUT.filter((x) => x.bite === null)) {
      expect(understand(h.text).bite, h.text).toBeNull();
    }
  });

  it('reads whether a dog bite broke the skin at least 8 times in 10', () => {
    const cases = HELD_OUT.filter((h) => h.exposure);
    const right = cases.filter((h) => understand(h.text).exposure === h.exposure).length;
    expect(right / cases.length).toBeGreaterThanOrEqual(0.8);
  });

  it('understands Urdu script, Roman Urdu, English and Punjabi', () => {
    expect(understand('سانپ نے ڈس لیا ہے').bite).toBe('snake');
    expect(understand('mere bete ko kuttay ne kaat liya').bite).toBe('dog');
    expect(understand('a dog bit my daughter').bite).toBe('dog');
    expect(understand('sapp lar gaya ae').bite).toBe('snake');
  });

  it('says nothing about exposure for a snakebite', () => {
    expect(understand('saanp ne kaat liya khoon nikal raha hai').exposure).toBeNull();
  });

  it('gives up on an empty message', () => {
    expect(understand('   ')).toMatchObject({ bite: null, patients: 1, exposure: null });
  });
});

describe('countPatients', () => {
  it('reads a number that is followed by a word for people', () => {
    expect(countPatients('pagal kuttay ne teen logon ko kaata')).toBe(3);
    expect(countPatients('street dog attacked two kids')).toBe(2);
    expect(countPatients('ایک پاگل کتے نے پانچ افراد کو کاٹ لیا')).toBe(5);
    expect(countPatients('4 bachon ko kaat liya')).toBe(4);
  });
  it('ignores numbers that count something else', () => {
    expect(countPatients('do din pehle kutte ne kaata tha')).toBe(1);
    expect(countPatients('15 minute pehle saanp ne kaata')).toBe(1);
  });
  it('assumes one person when no number is given', () => {
    expect(countPatients('mujhe kutte ne kaat liya')).toBe(1);
  });
});

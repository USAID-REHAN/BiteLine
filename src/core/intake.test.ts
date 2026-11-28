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

describe('other animal bites go the rabies way, as WHO treats them', () => {
  it('reads cat, monkey, jackal, fox, mongoose and bat bites as the dog (rabies) label', () => {
    for (const text of [
      'billi ne kaat liya', 'monkey bit my son', 'بلی نے کاٹ لیا', 'bandar ne haath par kaat liya', 'geedar ne kaata hai', 'a fox bit my father',
      'nevle ne kaat liya', 'chamgadar ne kaat liya', 'بندر نے کاٹ لیا ہے', 'a stray cat bit my daughter',
    ]) {
      expect(understand(text).bite, text).toBe('dog');
    }
  });
  it('still does not take insect stings or bites for an animal bite', () => {
    for (const text of ['bichhu ne kaat liya', 'bee sting', 'machhar ne kaata', 'scorpion sting on my foot']) {
      expect(understand(text).bite, text).toBeNull();
    }
  });
  it('still knows a snake', () => {
    expect(understand('saanp ne das liya').bite).toBe('snake');
  });
});

describe('how bad the bite is: only what was said', () => {
  it('leaves it unanswered when the sentence does not say', () => {
    expect(understand('mere bete ko kuttay ne kaat liya').exposure).toBeNull();
    expect(understand('a dog bit my daughter').exposure).toBeNull();
    expect(understand('billi ne kaat liya').exposure).toBeNull();
  });
  it('reads bleeding as broken skin', () => {
    expect(understand('mere bete ko kuttay ne kaat liya, khoon nikal raha hai').exposure).toBe('broken');
    expect(understand('dog bit me and it is bleeding').exposure).toBe('broken');
    expect(understand('کتے نے کاٹا، خون بہہ رہا ہے').exposure).toBe('broken');
  });
  it('reads scratches as a scratch', () => {
    expect(understand('my 3 kids were bitten by a dog, just scratches')).toMatchObject({ bite: 'dog', patients: 3, exposure: 'scratch' });
    expect(understand('kutte ne kaata, sirf kharash hai').exposure).toBe('scratch');
    expect(understand('کتے نے کاٹا ہے، خون نہیں نکلا').exposure).toBe('scratch');
  });
  it('reads "only licked" as touch, which the next screen shows for checking', () => {
    expect(understand('kutte ne chaat liya bas')).toMatchObject({ bite: 'dog', exposure: 'touch' });
    expect(understand('the dog licked my hand').exposure).toBe('touch');
    expect(understand('کتے نے ہاتھ چاٹ لیا').exposure).toBe('touch');
  });
  it('does not call it "only licked" when the animal also bit', () => {
    expect(understand('kutte ne kaata aur chaat liya').exposure).toBeNull();
  });
  it('treats saliva on a wound, the eyes or the mouth as broken skin', () => {
    expect(understand('kutte ne zakhm ko chaat liya').exposure).toBe('broken');
    expect(understand('the dog licked an open cut on his leg').exposure).toBe('broken');
  });
  it('lets the more serious answer win when a sentence says both', () => {
    expect(understand('dog bite, a scratch but now it is bleeding').exposure).toBe('broken');
    expect(understand('kutte ne kaata, kharash hai aur khoon bhi nikla').exposure).toBe('broken');
  });
  it('does not read "the bleeding will not stop" as "no bleeding"', () => {
    expect(understand('kutte ne kaata, khoon nahi ruk raha').exposure).toBe('broken');
    expect(understand('dog bite, the blood will not stop').exposure).toBe('broken');
  });
  it('says nothing about exposure for a snakebite', () => {
    expect(understand('saanp ne das liya, khoon nikal raha hai').exposure).toBeNull();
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
  it('gives the real number however large, so the form can say it is too many for one trip', () => {
    expect(countPatients('kutte ne kaata 100 log')).toBe(100);
    expect(countPatients('stray dog bit 15 people')).toBe(15);
    expect(countPatients('pagal kutte ne bees logon ko kaata')).toBe(20);
    expect(understand('kutte ne kaata 100 log')).toMatchObject({ bite: 'dog', patients: 100 });
  });
  it('reads a number before a word for people in any phrasing', () => {
    expect(countPatients('my 3 kids were bitten by a dog, just scratches')).toBe(3);
  });
  it('does not take a phone number or a year for a count', () => {
    expect(countPatients('1122 log kahan hain')).toBe(1);
    expect(countPatients('2026 logon ko')).toBe(1);
  });
});

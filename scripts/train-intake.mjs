// Trains the intake model: a small text classifier that reads what someone says or types
// ("mere bete ko kuttay ne kaat liya, khoon nikal raha hai") and fills in the triage form.
//
//   node scripts/train-intake.mjs
//
// It builds training sentences from phrase lists in Urdu script, Roman Urdu, English and
// Punjabi, fits one logistic regression per bite label (snake; dog or other mammal) on hashed
// character n-grams, measures itself on hand-written sentences it never saw
// (src/core/intake.heldout.ts), and writes src/data/intake-model.json. How bad a bite is comes
// from fixed word rules (readExposure in src/core/intakeFeatures.ts), measured here on the same
// unseen sentences. No external data or service is used.
//
// "dog" is the rabies label: WHO treats bites from cats, monkeys, jackals, foxes, mongooses, bats
// and other mammals as rabies exposures, so they go the same way as a dog bite.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELD_OUT } from '../src/core/intake.heldout.ts';
import { DIM, featureIndices, readExposure } from '../src/core/intakeFeatures.ts';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'intake-model.json');

// Deterministic randomness so the model can be rebuilt exactly.
let seed = 20261128;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(rnd() * list.length)];
const maybe = (p, list) => (rnd() < p ? pick(list) : '');

/* ------------------------------------------------------------ phrase lists */

const L = {
  roman: {
    snake: ['saanp', 'sanp', 'saamp', 'samp', 'naag', 'nag', 'kala saanp', 'zehreela saanp', 'cobra', 'sanp'],
    dog: ['kutta', 'kutte', 'kuttay', 'kuta', 'kutay', 'awara kutta', 'awara kuttay', 'pagal kutta', 'pagal kuttay', 'gali ka kutta', 'kutiya', 'kuttiya', 'dog'],
    other: [
      'billi', 'bili', 'billa', 'awara billi', 'paltu billi', 'bandar', 'bandr', 'geedar', 'gidar', 'gidad', 'lomri', 'lomdi', 'nevla', 'newla', 'neola', 'nevle', 'newle', 'neole',
      'chamgadar', 'chamgaadar', 'chamgadad', 'bheriya', 'bhediya', 'bheriye', 'janwar', 'jangli janwar', 'cat', 'monkey',
    ],
    lick: ['ne chaat liya', 'ne chaat liya hai', 'ne chata hai', 'ne chaata', 'ne sirf chaata hai'],
    who: ['mere bete ko', 'meri beti ko', 'mere bhai ko', 'meri behan ko', 'mere walid ko', 'abbu ko', 'ammi ko', 'bache ko', 'bachay ko', 'bachi ko', 'mujhe', 'mujhay', 'ek aadmi ko', 'hamsaye ko', 'mere dost ko', 'chacha ko', 'mazdoor ko', 'kisaan ko', ''],
    bit: ['ne kaat liya hai', 'ne kaata hai', 'ne kat liya', 'ne kaat liya', 'kaat gaya hai', 'ne kaata', 'ne kaat khaya'],
    bitSnake: ['ne das liya hai', 'ne dasa hai', 'das gaya hai', 'ne das liya', 'ne dank maara hai'],
    body: ['haath par', 'hath pe', 'paon par', 'pair pe', 'taang par', 'tang pe', 'bazu par', 'ungli par', 'chehre par', 'gardan par', 'pindli par', ''],
    place: ['khet mein', 'gali mein', 'ghar ke bahar', 'raaste mein', 'school ke paas', 'raat ko', 'subah', ''],
    bleed: ['khoon nikal raha hai', 'khoon beh raha hai', 'khoon aa raha hai', 'zakhm gehra hai', 'khaal phat gayi hai', 'bohat khoon nikla hai', 'khoon ruk nahi raha'],
    scratch: ['sirf kharash hai', 'halki kharash aayi hai', 'khoon nahi nikla', 'khoon nahi hai', 'bas nishan hai', 'mamooli kharash hai', 'khoon nahi aaya'],
    ask: ['kya karun', 'kahan jaun', 'jaldi batao', 'madad chahiye', 'ilaaj kahan hoga', 'hospital kahan hai', 'teeka kahan lagega', ''],
    none: [
      'mujhe bukhar hai', 'sar mein dard hai', 'pet mein dard hai', 'accident ho gaya hai', 'bacha gir gaya hai', 'haddi toot gayi hai', 'saans nahi aa rahi',
      'bichhu ne kaat liya', 'bichhu ne dank maara', 'machhar ne kaata', 'shehad ki makhi ne kaata', 'bhirr ne kaat liya', 'keeray ne kaata', 'makri ne kaata',
      'cheonti ne kaata', 'ulti aa rahi hai', 'chot lag gayi hai', 'jal gaya hai haath',
      'dawai kahan milegi', 'doctor se milna hai', 'ambulance chahiye', 'khansi ho rahi hai', 'ankh mein dard hai', 'daant mein dard hai', 'salam', 'shukriya',
    ],
    count: [['do', 2], ['teen', 3], ['char', 4], ['chaar', 4], ['panch', 5], ['paanch', 5], ['2', 2], ['3', 3], ['4', 4]],
    people: ['bachon ko', 'logon ko', 'afraad ko', 'aadmiyon ko', 'mazdooron ko'],
  },
  urdu: {
    snake: ['سانپ', 'ناگ', 'کالا سانپ', 'زہریلا سانپ', 'کوبرا', 'سانپ'],
    dog: ['کتا', 'کتے', 'آوارہ کتا', 'آوارہ کتے', 'پاگل کتا', 'پاگل کتے', 'گلی کا کتا', 'کتیا'],
    other: ['بلی', 'آوارہ بلی', 'پالتو بلی', 'بندر', 'گیدڑ', 'لومڑی', 'نیولا', 'نیولے', 'چمگادڑ', 'بھیڑیا', 'جانور', 'جنگلی جانور'],
    lick: ['نے چاٹ لیا', 'نے چاٹ لیا ہے', 'نے چاٹا ہے', 'نے صرف چاٹا ہے'],
    who: ['میرے بیٹے کو', 'میری بیٹی کو', 'میرے بھائی کو', 'میری بہن کو', 'میرے والد کو', 'ابو کو', 'امی کو', 'بچے کو', 'بچی کو', 'مجھے', 'ایک آدمی کو', 'ہمسائے کو', 'کسان کو', ''],
    bit: ['نے کاٹ لیا ہے', 'نے کاٹا ہے', 'نے کاٹ لیا', 'کاٹ گیا ہے', 'نے کاٹ کھایا'],
    bitSnake: ['نے ڈس لیا ہے', 'نے ڈسا ہے', 'ڈس گیا ہے', 'نے ڈس لیا'],
    body: ['ہاتھ پر', 'پاؤں پر', 'ٹانگ پر', 'بازو پر', 'انگلی پر', 'چہرے پر', 'گردن پر', 'پنڈلی پر', ''],
    place: ['کھیت میں', 'گلی میں', 'گھر کے باہر', 'راستے میں', 'سکول کے پاس', 'رات کو', ''],
    bleed: ['خون نکل رہا ہے', 'خون بہہ رہا ہے', 'خون آ رہا ہے', 'زخم گہرا ہے', 'کھال پھٹ گئی ہے', 'بہت خون نکلا ہے', 'خون رک نہیں رہا'],
    scratch: ['صرف خراش ہے', 'ہلکی خراش آئی ہے', 'خون نہیں نکلا', 'خون نہیں ہے', 'بس نشان ہے', 'معمولی خراش ہے'],
    ask: ['کیا کروں', 'کہاں جاؤں', 'جلدی بتائیں', 'مدد چاہیے', 'علاج کہاں ہوگا', 'ہسپتال کہاں ہے', 'ٹیکہ کہاں لگے گا', ''],
    none: [
      'مجھے بخار ہے', 'سر میں درد ہے', 'پیٹ میں درد ہے', 'حادثہ ہو گیا ہے', 'بچہ گر گیا ہے', 'ہڈی ٹوٹ گئی ہے', 'سانس نہیں آ رہی',
      'بچھو نے کاٹ لیا', 'بچھو نے ڈنک مارا', 'مچھر نے کاٹا', 'شہد کی مکھی نے کاٹا', 'بھڑ نے کاٹ لیا', 'کیڑے نے کاٹا', 'چیونٹی نے کاٹا', 'مکڑی نے کاٹا',
      'الٹی آ رہی ہے', 'چوٹ لگ گئی ہے', 'ہاتھ جل گیا ہے',
      'دوائی کہاں ملے گی', 'ڈاکٹر سے ملنا ہے', 'ایمبولینس چاہیے', 'کھانسی ہو رہی ہے', 'السلام علیکم', 'شکریہ',
    ],
    count: [['دو', 2], ['تین', 3], ['چار', 4], ['پانچ', 5], ['2', 2], ['3', 3]],
    people: ['بچوں کو', 'لوگوں کو', 'افراد کو', 'آدمیوں کو', 'مزدوروں کو'],
  },
  english: {
    snake: ['snake', 'cobra', 'viper', 'krait', 'black snake', 'poisonous snake', 'serpent', 'snake'],
    dog: ['dog', 'stray dog', 'street dog', 'mad dog', 'rabid dog', 'puppy', 'neighbour dog', 'wild dog'],
    other: ['cat', 'stray cat', 'kitten', 'monkey', 'jackal', 'fox', 'mongoose', 'bat', 'wolf', 'wild animal', 'rabid cat', 'pet cat'],
    who: ['my son', 'my daughter', 'my brother', 'my sister', 'my father', 'my mother', 'a child', 'a man', 'my friend', 'my neighbour', 'a farmer', 'a worker', 'me', 'my uncle'],
    body: ['on the hand', 'on the leg', 'on the foot', 'on the arm', 'on the finger', 'on the face', 'on the neck', 'on the ankle', ''],
    place: ['in the field', 'on the street', 'outside the house', 'on the way home', 'near the school', 'at night', ''],
    bleed: ['it is bleeding', 'blood is coming out', 'the wound is deep', 'the skin is torn', 'lots of blood', 'bleeding badly', 'blood will not stop'],
    scratch: ['just a scratch', 'no bleeding', 'no blood', 'only a small scratch', 'skin is not broken', 'only a mark'],
    ask: ['what should i do', 'where should we go', 'please help', 'need help fast', 'where is the hospital', 'where can i get the injection', ''],
    none: [
      'i have a fever', 'my head hurts', 'stomach pain', 'there was a road accident', 'my child fell down', 'broken bone', 'cannot breathe',
      'scorpion sting', 'mosquito bites', 'bee sting', 'wasp sting', 'an ant bit me', 'spider bite', 'insect bite on my arm', 'a scorpion stung my son',
      'vomiting', 'burned my hand', 'where can i find medicine', 'i need a doctor',
      'need an ambulance', 'bad cough', 'eye pain', 'toothache', 'hello', 'thank you', 'good morning',
    ],
    count: [['two', 2], ['three', 3], ['four', 4], ['five', 5], ['2', 2], ['3', 3], ['4', 4]],
    people: ['children', 'people', 'kids', 'men', 'workers', 'persons'],
  },
  punjabi: {
    snake: ['sapp', 'sap', 'kala sapp', 'naag'],
    dog: ['kutta', 'kutte', 'kuttay', 'pagal kutta', 'awara kutta'],
    other: ['billi', 'bandar', 'gidar', 'gidad', 'lumbad', 'nyola', 'chamgidar', 'janwar'],
    lick: ['ne chattya ae', 'ne chat leya ae'],
    who: ['mere munday nu', 'meri kuri nu', 'mere bhra nu', 'mere pyo nu', 'bache nu', 'menu', 'ik banday nu', ''],
    bit: ['ne vaddya ae', 'ne vadd leya ae', 'vadd gaya ae', 'ne kattya ae'],
    bitSnake: ['lar gaya ae', 'ne dang maarya ae', 'ne das leya ae', 'lar gya'],
    body: ['hath te', 'pair te', 'lat te', 'munh te', ''],
    bleed: ['khoon vag reha ae', 'lahu nikal reha ae', 'zakhm dunga ae'],
    scratch: ['sirf kharash ae', 'khoon nai nikleya'],
    ask: ['ki kariye', 'kithe jaiye', 'chheti dasso', ''],
  },
};

/* ---------------------------------------------------------- build sentences */

const join2 = (...parts) => parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

function sentence(lang, kind) {
  const v = L[lang];
  const label = { snake: 0, dog: 0 };
  if (kind === 'none') return { text: pick(v.none), label };

  label[kind] = 1;
  // Four in ten rabies sentences name another mammal, so a cat or a monkey is not read as "none".
  const animal = kind === 'dog' && v.other && rnd() < 0.4 ? pick(v.other) : pick(v[kind]);
  // Some families say the animal only licked: still the same label, and the verb must not decide it.
  const licks = kind === 'dog' && v.lick && rnd() < 0.1;
  const extra = rnd();
  let tail = '';
  if (kind === 'dog' && !licks && extra < 0.34) tail = pick(v.bleed);
  else if (kind === 'dog' && !licks && extra < 0.6) tail = pick(v.scratch);
  else if (kind === 'snake' && extra < 0.12) tail = pick(v.bleed);

  let text;
  if (lang === 'english') {
    const verb = pick(kind === 'dog' ? ['bit', 'has bitten', 'attacked', 'just bit', 'bit', 'scratched', 'licked'] : ['bit', 'has bitten', 'attacked', 'just bit']);
    const who = rnd() < 0.2 ? `${pick(v.count)[0]} ${pick(v.people)}` : pick(v.who);
    const forms = [
      () => join2('a', animal, verb, who, pick(v.body), maybe(0.4, v.place)),
      () => join2(who, 'was bitten by a', animal, pick(v.body)),
      () => join2(animal, 'bite', pick(v.body), maybe(0.5, v.ask)),
      () => join2(who, 'got bitten by a', animal, maybe(0.5, v.place)),
    ];
    text = join2(pick(forms)(), tail, maybe(0.4, v.ask));
  } else {
    const verbs = licks ? v.lick : kind === 'snake' && v.bitSnake ? [...v.bit, ...v.bitSnake, ...v.bitSnake] : v.bit;
    const who = v.count && rnd() < 0.2 ? `${pick(v.count)[0]} ${pick(v.people)}` : pick(v.who);
    const forms = [
      () => join2(who, animal, pick(verbs), pick(v.body)),
      () => join2(animal, who, pick(v.body), pick(verbs)),
      () => join2(maybe(0.6, v.place ?? ['']), animal, pick(verbs), who),
      () => join2(who, pick(v.body), animal, pick(verbs)),
    ];
    text = join2(pick(forms)(), tail, maybe(0.4, v.ask));
  }
  // People type carelessly: drop a word now and then so the model does not lean on any one.
  if (rnd() < 0.15) {
    const words = text.split(' ');
    if (words.length > 3) words.splice(1 + Math.floor(rnd() * (words.length - 2)), 1);
    text = words.join(' ');
  }
  return { text, label };
}

const data = [];
const plan = [
  ['roman', 1500],
  ['urdu', 1100],
  ['english', 1100],
  ['punjabi', 500],
];
for (const [lang, n] of plan) {
  for (let i = 0; i < n; i++) {
    const r = rnd();
    const kind = r < 0.36 ? 'snake' : r < 0.78 ? 'dog' : 'none';
    if (kind === 'none' && !L[lang].none) continue;
    data.push(sentence(lang, kind));
  }
}
const unique = [...new Map(data.map((d) => [d.text, d])).values()];

/* ------------------------------------------------------------------- train */

const HEADS = ['snake', 'dog'];
const X = unique.map((d) => featureIndices(d.text));
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function fit(head) {
  const w = new Float64Array(DIM);
  let b = 0;
  const lr = 0.25;
  const l2 = 1e-4;
  const order = unique.map((_, i) => i);
  for (let epoch = 0; epoch < 40; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const i of order) {
      const idx = X[i];
      let z = b;
      for (const k of idx) z += w[k];
      const scale = 1 / Math.sqrt(idx.length || 1);
      const g = sigmoid(z * scale) - unique[i].label[head];
      b -= lr * g * scale;
      for (const k of idx) w[k] -= lr * (g * scale + l2 * w[k]);
    }
  }
  return { b: Number(b.toFixed(4)), w: Array.from(w, (v) => Number(v.toFixed(3))) };
}

const heads = Object.fromEntries(HEADS.map((h) => [h, fit(h)]));

const score = (head, text) => {
  const idx = featureIndices(text);
  if (!idx.length) return 0;
  let z = heads[head].b;
  for (const k of idx) z += heads[head].w[k];
  return sigmoid(z / Math.sqrt(idx.length));
};

/* ---------------------------------------------------------------- evaluate */

const THRESHOLD = 0.6;
const predictBite = (text) => {
  const s = score('snake', text);
  const d = score('dog', text);
  if (Math.max(s, d) < THRESHOLD) return null;
  return s > d ? 'snake' : 'dog';
};

let biteRight = 0;
let expRight = 0;
let expTotal = 0;
const misses = [];
for (const h of HELD_OUT) {
  const got = predictBite(h.text);
  if (got === h.bite) biteRight++;
  else misses.push(`  bite: wanted ${h.bite}, got ${got}: "${h.text}"`);
  if (h.exposure) {
    expTotal++;
    const e = readExposure(h.text);
    if (e === h.exposure) expRight++;
    else misses.push(`  exposure: wanted ${h.exposure}, got ${e}: "${h.text}"`);
  }
}

const model = {
  dim: DIM,
  threshold: THRESHOLD,
  heads,
  trainedOn: unique.length,
  heldOut: { sentences: HELD_OUT.length, biteCorrect: biteRight, exposureSentences: expTotal, exposureCorrect: expRight },
  generatedAt: new Date().toISOString().slice(0, 10),
};
writeFileSync(OUT, JSON.stringify(model));

console.log(`Trained on ${unique.length} generated sentences (${DIM} features, ${HEADS.length} labels).`);
console.log(`  of which ${unique.filter((d) => d.label.dog).length} rabies (dog or other mammal), ${unique.filter((d) => d.label.snake).length} snake, ${unique.filter((d) => !d.label.dog && !d.label.snake).length} neither.`);
console.log(`Held-out, hand-written: bite type ${biteRight}/${HELD_OUT.length}, exposure ${expRight}/${expTotal}.`);
if (misses.length) console.log(`Misses:\n${misses.join('\n')}`);
console.log(`Wrote ${OUT}`);

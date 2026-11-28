import type { BlockReason, ReasonKey } from './core/ranking';
import type { Lang, Med } from './core/types';
import { useStore } from './store';

/** Helper-view strings. Facility and officer screens are English only. */
const S = {
  tagline: { en: 'Right place, right time', ur: 'صحیح جگہ، صحیح وقت' },
  demoData: { en: 'Demo data. Stock levels are simulated.', ur: 'نمونہ ڈیٹا۔ اسٹاک کے اعداد فرضی ہیں۔' },
  call1122: { en: 'Call 1122', ur: '1122 پر کال کریں' },
  back: { en: 'Back', ur: 'واپس' },
  yes: { en: 'Yes', ur: 'ہاں' },
  no: { en: 'No', ur: 'نہیں' },
  minutes: { en: 'min', ur: 'منٹ' },
  disclaimer: { en: 'BiteLine does not replace a doctor. In an emergency call 1122.', ur: 'بائٹ لائن ڈاکٹر کا متبادل نہیں۔ ہنگامی حالت میں 1122 پر کال کریں۔' },
  offline: { en: 'No internet. First aid and the 1122 button still work.', ur: 'انٹرنیٹ نہیں ہے۔ ابتدائی طبی امداد اور 1122 کا بٹن پھر بھی کام کرتے ہیں۔' },

  demoShort: { en: 'Demo data: stock levels are simulated', ur: 'نمونہ ڈیٹا: اسٹاک کے اعداد فرضی ہیں' },
  trust: { en: 'No login. Works without internet.', ur: 'لاگ اِن کی ضرورت نہیں۔ انٹرنیٹ کے بغیر بھی چلتا ہے۔' },
  stepDetails: { en: 'A few details', ur: 'چند تفصیلات' },
  stepAid: { en: 'First aid', ur: 'ابتدائی طبی امداد' },
  stepWhere: { en: 'Where to go', ur: 'کہاں جانا ہے' },
  stepWay: { en: 'On the way', ur: 'راستے میں' },
  stepOf: { en: 'Step {n} of 4', ur: 'مرحلہ {n} / 4' },
  waitingConfirm: { en: 'Waiting for the hospital to confirm', ur: 'ہسپتال کی تصدیق کا انتظار ہے' },
  language: { en: 'Language', ur: 'زبان' },

  sayIt: { en: 'Or tell us in your own words', ur: 'یا اپنے الفاظ میں بتائیں' },
  sayPlaceholder: { en: 'e.g. a dog bit my son, it is bleeding', ur: 'مثلاً: میرے بیٹے کو کتے نے کاٹ لیا ہے' },
  speak: { en: 'Speak', ur: 'بولیں' },
  listening: { en: 'Listening...', ur: 'سن رہا ہے...' },
  go: { en: 'Go', ur: 'آگے' },
  notUnderstood: { en: 'Could not tell which bite this is. Please choose one of the two signs above.', ur: 'سمجھ نہیں آیا کہ کس نے کاٹا ہے۔ اوپر دیے گئے دو بٹنوں میں سے ایک چنیں۔' },
  aiFilled: { en: 'Filled in from what you said: {what}. Please check it.', ur: 'آپ کی بات سے یہ بھرا گیا: {what}۔ ایک نظر دیکھ لیں۔' },
  aiWhatBite: { en: 'the kind of bite', ur: 'کس نے کاٹا' },
  aiWhatCount: { en: 'how many people', ur: 'کتنے لوگ' },
  aiWhatExposure: { en: 'what the animal did', ur: 'جانور نے کیا کیا' },
  aiAskExposure: { en: 'It could not tell what the animal did. Please answer that below.', ur: 'یہ معلوم نہیں ہو سکا کہ جانور نے کیا کیا۔ نیچے جواب دیں۔' },
  exposureQ: { en: 'What did the animal do?', ur: 'جانور نے کیا کیا؟' },
  exposureUnsure: { en: 'Not sure? Leave it: BiteLine then plans for the most serious case.', ur: 'یقین نہیں؟ رہنے دیں، بائٹ لائن سب سے سنگین صورت کے حساب سے رہنمائی کرے گی۔' },
  bigGroup: { en: 'More than 12 people? Call 1122 now.', ur: '12 سے زیادہ لوگ؟ ابھی 1122 پر کال کریں۔' },
  expBroken: { en: 'Skin is broken or bleeding', ur: 'جلد کٹی ہے یا خون نکلا ہے' },
  expBrokenSub: { en: 'Or saliva got into the eyes, the mouth or a wound', ur: 'یا لعاب آنکھ، منہ یا زخم پر لگا ہے' },
  expScratch: { en: 'Scratch or nibble, no bleeding', ur: 'خراش یا ہلکا سا کاٹا، خون نہیں نکلا' },
  expTouch: { en: 'Only touched or licked unbroken skin', ur: 'صرف چھوا یا چاٹا، جلد سلامت ہے' },
  noVaccineTitle: { en: 'No vaccine is needed for this', ur: 'اس صورت میں ویکسین کی ضرورت نہیں' },
  treatAsScratch: { en: 'Not sure? Treat it as a scratch', ur: 'یقین نہیں؟ اسے خراش سمجھیں' },
  examplePlaces: { en: 'Demo examples', ur: 'ڈیمو کی مثالیں' },
  towns: { en: 'Towns and villages', ur: 'شہر اور قصبے' },
  onMap: { en: 'Point chosen on the map', ur: 'نقشے پر چنی ہوئی جگہ' },
  tapMap: { en: 'Tap the map to move your position', ur: 'اپنی جگہ بدلنے کے لیے نقشے پر دبائیں' },
  noPhone: { en: 'No phone number on file. Call 1122 and ask them to check.', ur: 'فون نمبر موجود نہیں۔ 1122 پر کال کر کے تصدیق کروائیں۔' },
  vaccineOnlyTitle: { en: 'Much closer, vaccine only', ur: 'بہت قریب، مگر صرف ویکسین' },
  vaccineOnlyBody: { en: 'This centre has the vaccine but not the antibody shot. A doctor there can start the vaccine and advise on the antibody shot.', ur: 'اس مرکز میں ویکسین ہے مگر اینٹی باڈی ٹیکہ نہیں۔ وہاں ڈاکٹر ویکسین شروع کر کے اینٹی باڈی ٹیکے کے بارے میں بتا سکتا ہے۔' },
  goVaccineOnly: { en: 'Go here for the vaccine', ur: 'ویکسین کے لیے یہاں جائیں' },
  holdEnded: { en: 'The hold on your medicine has ended. It may still be there; check when you arrive.', ur: 'آپ کی دوا محفوظ رکھنے کا وقت ختم ہو گیا ہے۔ ممکن ہے دوا اب بھی موجود ہو، پہنچ کر تصدیق کریں۔' },
  sms: { en: 'SMS', ur: 'ایس ایم ایس' },
  smsDates: { en: 'Send the dates by SMS', ur: 'تاریخیں ایس ایم ایس سے بھیجیں' },

  whatHappened: { en: 'What happened?', ur: 'کیا ہوا ہے؟' },
  forHelpers: { en: 'For the patient, the family, or anyone helping.', ur: 'مریض، گھر والوں یا مدد کرنے والے کے لیے۔' },
  snake: { en: 'Snake bite', ur: 'سانپ نے کاٹا' },
  dog: { en: 'Dog or other animal bite', ur: 'کتے یا کسی جانور نے کاٹا' },

  howMany: { en: 'How many people were bitten?', ur: 'کتنے لوگوں کو کاٹا ہے؟' },
  skinBroken: { en: 'Is the skin broken or bleeding?', ur: 'کیا جلد کٹی ہے یا خون نکلا ہے؟' },
  headNeck: { en: 'Is the bite on the head, face or neck?', ur: 'کیا زخم سر، چہرے یا گردن پر ہے؟' },
  whereAreYou: { en: 'Where are you?', ur: 'آپ کہاں ہیں؟' },
  useGps: { en: 'My current location', ur: 'میری موجودہ جگہ' },
  locateMe: { en: 'Use my current location', ur: 'میری موجودہ جگہ معلوم کریں' },
  chooseWhere: { en: 'Choose where you are', ur: 'اپنی جگہ چنیں' },
  locating: { en: 'Finding your location...', ur: 'آپ کی جگہ معلوم کی جا رہی ہے...' },
  refining: { en: 'Still sharpening the position...', ur: 'جگہ مزید درست کی جا رہی ہے...' },
  foundAt: { en: 'Found your position, accurate to about {acc}.', ur: 'آپ کی جگہ مل گئی، تقریباً {acc} تک درست۔' },
  foundNear: { en: 'Found you near {place}, accurate to about {acc}.', ur: 'آپ {place} کے قریب ہیں، تقریباً {acc} تک درست۔' },
  roughFix: { en: 'This is only a rough position. If it is wrong, choose your place from the list or tap the map.', ur: 'یہ صرف اندازاً جگہ ہے۔ اگر غلط ہو تو فہرست سے اپنی جگہ چنیں یا نقشے پر دبائیں۔' },
  gpsDenied: { en: 'Location is blocked for this site. Allow it in the browser settings, or choose your place from the list.', ur: 'اس سائٹ کے لیے لوکیشن بند ہے۔ براؤزر کی سیٹنگ میں اجازت دیں، یا فہرست سے اپنی جگہ چنیں۔' },
  gpsFailed: { en: 'Could not read your location. Choose the nearest place from the list.', ur: 'آپ کی جگہ معلوم نہیں ہو سکی۔ فہرست سے قریب ترین جگہ چنیں۔' },
  outside: { en: 'Your location is outside the pilot area (Rawalpindi, Murree, Attock). In an emergency call 1122. To try the demo, choose a place from the list.', ur: 'آپ کی جگہ پائلٹ علاقے (راولپنڈی، مری، اٹک) سے باہر ہے۔ ہنگامی حالت میں 1122 پر کال کریں۔ ڈیمو دیکھنے کے لیے فہرست سے کوئی جگہ چنیں۔' },
  needPlace: { en: 'Tell us where you are to see the nearest place with the medicine.', ur: 'دوا والی قریب ترین جگہ دیکھنے کے لیے بتائیں کہ آپ کہاں ہیں۔' },
  showAid: { en: 'Show first aid', ur: 'ابتدائی طبی امداد دکھائیں' },

  doNow: { en: 'Do this now', ur: 'ابھی یہ کریں' },
  doNot: { en: 'Do not', ur: 'یہ ہرگز نہ کریں' },
  listen: { en: 'Listen', ur: 'سنیں' },
  stop: { en: 'Stop', ur: 'روکیں' },
  findMedicine: { en: 'Find the medicine', ur: 'دوا تلاش کریں' },
  source: { en: 'Source', ur: 'ماخذ' },
  needSnake: { en: 'The treatment is antivenom, given by a doctor in a hospital.', ur: 'اس کا علاج سانپ کے زہر کا تریاق ہے، جو ہسپتال میں ڈاکٹر لگاتا ہے۔' },
  needDog2: { en: 'This needs the rabies vaccine, today.', ur: 'اس کے لیے آج ہی ریبیز ویکسین ضروری ہے۔' },
  needDog3: { en: 'This needs the rabies vaccine and the antibody shot, today.', ur: 'اس کے لیے آج ہی ریبیز ویکسین اور اینٹی باڈی ٹیکہ، دونوں ضروری ہیں۔' },

  goHere: { en: 'Go here now', ur: 'ابھی یہاں جائیں' },
  weAreGoing: { en: 'We are going here', ur: 'ہم یہاں جا رہے ہیں' },
  away: { en: 'away', ur: 'دور' },
  otherPlaces: { en: 'Other places that can treat this', ur: 'دوسری جگہیں جہاں علاج ممکن ہے' },
  cantTreat: { en: 'Closer, but cannot treat this right now', ur: 'قریب ہیں، مگر اس وقت علاج نہیں کر سکتیں' },
  nothing: { en: 'No place nearby has confirmed stock.', ur: 'قریب کسی جگہ دوا کی تصدیق نہیں ہو سکی۔' },
  nothingDo: { en: 'Call 1122 now and go to the nearest 24-hour hospital. Stock there is not confirmed.', ur: 'ابھی 1122 پر کال کریں اور قریب ترین 24 گھنٹے کھلے ہسپتال جائیں۔ وہاں دوا کی تصدیق نہیں ہے۔' },
  splitTitle: { en: 'No single place has enough for everyone. Split up like this:', ur: 'کسی ایک جگہ سب کے لیے دوا نہیں۔ اس طرح تقسیم ہو جائیں:' },
  people: { en: 'people', ur: 'افراد' },
  roadTimes: { en: 'Times by road', ur: 'وقت سڑک کے حساب سے' },
  estTimes: { en: 'Estimated times (offline)', ur: 'اندازاً وقت (آف لائن)' },
  motorway: { en: 'You are on the motorway. Nearest exit: {exit}. Call 1122: the motorway rescue team can reach you.', ur: 'آپ موٹروے پر ہیں۔ قریب ترین ایگزٹ: {exit}۔ 1122 پر کال کریں، موٹروے کی ریسکیو ٹیم آپ تک پہنچ سکتی ہے۔' },
  routeChanged: { en: 'Stock just changed. This is now the best place.', ur: 'اسٹاک ابھی بدلا ہے۔ اب بہترین جگہ یہ ہے۔' },
  callToCheck: { en: 'Call to check', ur: 'فون کر کے پوچھیں' },
  chanceThere: { en: 'chance it is in stock', ur: 'امکان کہ دوا موجود ہے' },

  headsUp: { en: 'The hospital knows you are coming', ur: 'ہسپتال کو آپ کے آنے کی اطلاع دے دی گئی ہے' },
  held: { en: 'Your medicine is held until {time}', ur: 'آپ کی دوا {time} تک محفوظ رکھی گئی ہے' },
  ready: { en: 'The hospital has confirmed. They are ready for you.', ur: 'ہسپتال نے تصدیق کر دی ہے۔ وہ آپ کے لیے تیار ہیں۔' },
  holdLost: { en: 'Stock at this hospital just changed. Check the options again.', ur: 'اس ہسپتال کا اسٹاک ابھی بدلا ہے۔ جگہیں دوبارہ دیکھیں۔' },
  reaching: { en: 'Reaching the hospital...', ur: 'ہسپتال سے رابطہ ہو رہا ہے...' },
  notToldOffline: { en: 'No internet: the hospital has NOT been told you are coming, and nothing is held for you. Call 1122, or call the hospital before you go.', ur: 'انٹرنیٹ نہیں: ہسپتال کو آپ کے آنے کی اطلاع نہیں دی جا سکی اور آپ کے لیے دوا محفوظ نہیں کی گئی۔ 1122 پر یا جانے سے پہلے ہسپتال کو فون کریں۔' },
  notToldUnlinked: { en: 'The hospital has NOT been told you are coming: this demo phone is not linked to a hospital console. Call 1122, or call the hospital before you go.', ur: 'ہسپتال کو آپ کے آنے کی اطلاع نہیں دی گئی: یہ ڈیمو فون کسی ہسپتال کنسول سے منسلک نہیں۔ 1122 پر یا جانے سے پہلے ہسپتال کو فون کریں۔' },
  cancelTrip: { en: 'Cancel this trip', ur: 'یہ سفر منسوخ کریں' },
  cannotTreatNow: { en: 'This hospital cannot treat you right now. Check the options again.', ur: 'یہ ہسپتال اس وقت آپ کا علاج نہیں کر سکتا۔ جگہیں دوبارہ دیکھیں۔' },
  seeOptions: { en: 'See the options again', ur: 'جگہیں دوبارہ دیکھیں' },
  openMaps: { en: 'Directions in Google Maps', ur: 'گوگل میپس میں راستہ' },
  whatsapp: { en: 'WhatsApp', ur: 'واٹس ایپ' },
  callHospital: { en: 'Call hospital', ur: 'ہسپتال کو فون' },
  keepAid: { en: 'Keep following the first aid steps on the way.', ur: 'راستے میں ابتدائی طبی امداد کی ہدایات پر عمل جاری رکھیں۔' },
  arrived: { en: 'We have arrived', ur: 'ہم پہنچ گئے ہیں' },
  gotIt: { en: 'Did you get the medicine?', ur: 'کیا دوا مل گئی؟' },
  gotYes: { en: 'Yes, treated', ur: 'ہاں، علاج ہو گیا' },
  gotNo: { en: 'No, they did not have it', ur: 'نہیں، دوا نہیں تھی' },
  redirected: { en: 'Thank you. The next family will be told to check before going there. Here is the next place for you.', ur: 'شکریہ۔ اگلے خاندان کو وہاں جانے سے پہلے تصدیق کرنے کا کہا جائے گا۔ آپ کے لیے اگلی جگہ یہ ہے۔' },

  treated: { en: 'Treated', ur: 'علاج ہو گیا' },
  thanks: { en: 'Thank you. Your confirmation helps the next patient.', ur: 'شکریہ۔ آپ کی تصدیق اگلے مریض کے کام آئے گی۔' },
  pepTitle: { en: 'Two more visits finish the course', ur: 'کورس مکمل کرنے کے لیے دو دورے باقی ہیں' },
  pepOneLeft: { en: 'One more visit finishes the course', ur: 'کورس مکمل کرنے کے لیے ایک دورہ باقی ہے' },
  pepDone: { en: 'The course is complete.', ur: 'کورس مکمل ہو گیا ہے۔' },
  day: { en: 'Day', ur: 'دن' },
  done: { en: 'done', ur: 'ہو گیا' },
  addCalendar: { en: 'Add reminders to my calendar', ur: 'یاد دہانیاں کیلنڈر میں شامل کریں' },
  pepNote: { en: 'On the day, open BiteLine again. It will send you to wherever has vaccine that day.', ur: 'اس دن بائٹ لائن دوبارہ کھولیں۔ یہ آپ کو وہاں بھیجے گی جہاں اس دن ویکسین موجود ہو۔' },
  startOver: { en: 'Back to start', ur: 'شروع پر واپس' },
  nextVisit: { en: 'Your next rabies vaccine visit', ur: 'آپ کا اگلا ریبیز ویکسین کا دورہ' },
  findVaccine: { en: 'Find vaccine for this visit', ur: 'اس دورے کے لیے ویکسین تلاش کریں' },
  endCourse: { en: 'Clear this reminder', ur: 'یہ یاد دہانی ہٹائیں' },
} as const;

export type Key = keyof typeof S;

const REASON: Record<ReasonKey, { en: string; ur: string }> = {
  in_stock: { en: 'Medicine in stock', ur: 'دوا موجود ہے' },
  doctor_now: { en: 'Doctor on duty now', ur: 'ڈاکٹر اس وقت موجود ہے' },
  fresh: { en: 'Stock confirmed {age} ago', ur: 'اسٹاک کی تصدیق {age} پہلے ہوئی' },
  ageing: { en: 'Stock confirmed {age} ago', ur: 'اسٹاک کی تصدیق {age} پہلے ہوئی' },
  stale: { en: 'Stock count is {age} old. Call first.', ur: 'اسٹاک کی اطلاع {age} پرانی ہے۔ پہلے فون کریں۔' },
  recheck: { en: 'The fridge failed earlier and the medicine has not been re-checked. Call first.', ur: 'یہاں فریج خراب ہوا تھا اور دوا دوبارہ چیک نہیں ہوئی۔ پہلے فون کریں۔' },
  patient_confirmed: { en: 'A patient was treated here {age} ago', ur: '{age} پہلے یہاں ایک مریض کا علاج ہوا' },
  one_report: { en: 'One patient reported it missing. Check before you go.', ur: 'ایک مریض نے بتایا کہ دوا نہیں ملی۔ جانے سے پہلے تصدیق کریں۔' },
  last_units: { en: 'Only a little left', ur: 'تھوڑی مقدار باقی ہے' },
  free: { en: 'Public hospital: treatment is free', ur: 'سرکاری ہسپتال: علاج مفت ہے' },
};

const BLOCK: Record<BlockReason, { en: string; ur: string }> = {
  no_stock: { en: 'No {med}', ur: '{med} موجود نہیں' },
  not_enough: { en: 'Not enough {med} here', ur: '{med} کافی مقدار میں موجود نہیں' },
  no_doctor_now: { en: 'No doctor on duty now', ur: 'اس وقت ڈاکٹر موجود نہیں' },
  fridge: { en: 'Fridge failed: medicine may be spoiled', ur: 'فریج خراب ہے، دوا خراب ہو سکتی ہے' },
  reported_out: { en: 'Two patients reported it missing', ur: 'دو مریضوں نے بتایا کہ دوا نہیں ملی' },
};

export const MED_NAME: Record<Med, { en: string; ur: string }> = {
  asv: { en: 'antivenom', ur: 'سانپ کا تریاق' },
  arv: { en: 'rabies vaccine', ur: 'ریبیز ویکسین' },
  rig: { en: 'antibody shot', ur: 'اینٹی باڈی ٹیکہ' },
};

const fill = (text: string, vars?: Record<string, string | number>) =>
  vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')) : text;

/** "25 min", "3 h", "2 days" in the chosen language. */
export function formatAge(hours: number, lang: Lang): string {
  if (hours < 1) {
    const m = Math.max(1, Math.round(hours * 60));
    return lang === 'ur' ? `${m} منٹ` : `${m} min`;
  }
  if (hours < 48) {
    const h = Math.round(hours);
    return lang === 'ur' ? `${h} گھنٹے` : `${h} h`;
  }
  const d = Math.round(hours / 24);
  return lang === 'ur' ? `${d} دن` : `${d} days`;
}

export function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function useT() {
  const lang = useStore((s) => s.lang);
  return {
    lang,
    t: (key: Key, vars?: Record<string, string | number>) => fill(S[key][lang], vars),
    /** The same string in the other language, for buttons that show both scripts. */
    other: (key: Key) => S[key][lang === 'ur' ? 'en' : 'ur'],
    reason: (key: ReasonKey, ageHours: number) => fill(REASON[key][lang], { age: formatAge(ageHours, lang) }),
    block: (why: BlockReason, med?: Med) => fill(BLOCK[why][lang], { med: med ? MED_NAME[med][lang] : '' }),
    med: (m: Med) => MED_NAME[m][lang],
  };
}

/**
 * Sentences the intake model never trains on, written by hand in the ways people actually
 * type: Urdu script, Roman Urdu, English, and some Punjabi. Used to measure the model honestly.
 */
export interface HeldOut {
  text: string;
  bite: 'snake' | 'dog' | null;
  /** 'dog' is the rabies label: a dog or any other mammal. */
  exposure?: 'broken' | 'scratch' | 'touch';
  patients?: number;
}

export const HELD_OUT: HeldOut[] = [
  // Snake
  { text: 'saanp ne mere bhai ko dasa hai khet mein', bite: 'snake' },
  { text: 'A snake bit my father on the foot', bite: 'snake' },
  { text: 'ناگ نے ڈس لیا ہے جلدی بتائیں کہاں جائیں', bite: 'snake' },
  { text: 'sapp lar gaya ae jaldi dasso', bite: 'snake' },
  { text: 'meri ammi ko sanp ne kaat liya hai paon par', bite: 'snake' },
  { text: 'کھیت میں کام کرتے ہوئے سانپ نے کاٹ لیا', bite: 'snake' },
  { text: 'snake bite emergency what to do', bite: 'snake' },
  { text: 'cobra ne das liya hai uncle ko', bite: 'snake' },
  { text: 'raat ko sote hue saamp kaat gaya bachi ko', bite: 'snake' },
  { text: 'میرے والد کو سانپ نے پاؤں پر ڈسا ہے', bite: 'snake' },
  { text: 'two farmers were bitten by a snake in the field', bite: 'snake', patients: 2 },
  { text: 'do bachon ko saanp ne das liya', bite: 'snake', patients: 2 },
  { text: 'kala naag nikla aur haath par kaat gaya', bite: 'snake' },
  { text: 'my brother got bitten by a viper near the canal', bite: 'snake' },
  { text: 'سپ نے وڈ لیا اے', bite: 'snake' },
  { text: 'sanp k kaatne ka ilaaj kahan hoga', bite: 'snake' },

  // Dog
  { text: 'mere bachay ko kuttay ne kaat liya hai aur khoon beh raha hai', bite: 'dog', exposure: 'broken' },
  { text: 'کتے نے میری بیٹی کو کاٹا ہے، خون نہیں نکلا', bite: 'dog', exposure: 'scratch' },
  { text: 'street dog attacked two kids, they are bleeding', bite: 'dog', exposure: 'broken', patients: 2 },
  { text: 'kutte ne vaddya ae munday nu', bite: 'dog' },
  { text: 'pagal kuttay ne teen logon ko kaata', bite: 'dog', patients: 3 },
  { text: 'dog bite, only a small scratch, no blood', bite: 'dog', exposure: 'scratch' },
  { text: 'آوارہ کتے نے ٹانگ پر کاٹ لیا خون بہت نکل رہا ہے', bite: 'dog', exposure: 'broken' },
  { text: 'gali ke kutay ne haath par kaata hai zakhm gehra hai', bite: 'dog', exposure: 'broken' },
  { text: 'my son was bitten by a stray dog on his leg', bite: 'dog' },
  { text: 'kutta kaat gaya hai sirf halki si kharash aayi hai', bite: 'dog', exposure: 'scratch' },
  { text: 'ایک پاگل کتے نے پانچ افراد کو کاٹ لیا', bite: 'dog', patients: 5 },
  { text: 'hamsaye ke kuttay ne beti ko kaat liya, khoon nikal raha hai', bite: 'dog', exposure: 'broken' },
  { text: 'a puppy scratched me but there is no bleeding', bite: 'dog', exposure: 'scratch' },
  { text: 'kutte ne chehre par kaat liya hai', bite: 'dog' },
  { text: 'rabies ka teeka kahan lagega kuttay ne kaata hai', bite: 'dog' },
  { text: 'میرے بھائی کو کتے نے کاٹ لیا ہے زخم گہرا ہے', bite: 'dog', exposure: 'broken' },
  { text: 'dog ne bite kar liya hai bache ko blood aa raha hai', bite: 'dog', exposure: 'broken' },
  { text: 'kuttiya ne pair pe kaat liya khoon nahi nikla bas nishan hai', bite: 'dog', exposure: 'scratch' },
  { text: 'char bachon ko awara kutte ne kaat liya school ke bahar', bite: 'dog', patients: 4 },
  { text: 'mad dog bit me on the hand and it is bleeding a lot', bite: 'dog', exposure: 'broken' },
  { text: 'kuttay ne sirf haath chaat liya hai, kaata nahi', bite: 'dog', exposure: 'touch' },
  { text: 'the puppy only licked my hand, the skin is fine', bite: 'dog', exposure: 'touch' },
  { text: 'کتے نے بچے کا ہاتھ چاٹا ہے بس', bite: 'dog', exposure: 'touch' },
  { text: 'kutte ne zakhm ko chaat liya', bite: 'dog', exposure: 'broken' },
  { text: 'teen bachon ko kuttay ne kaata, sab ko kharashein aayi hain', bite: 'dog', exposure: 'scratch', patients: 3 },
  { text: 'stray dog bit 15 people in the market', bite: 'dog', patients: 15 },
  { text: 'gaon mein pagal kutte ne 20 logon ko kaat liya', bite: 'dog', patients: 20 },
  { text: 'mere bete ko dog ne bite kiya, bleeding ho rahi hai', bite: 'dog', exposure: 'broken' },
  { text: 'میرے بیٹے کو dog نے کاٹا ہے، خون نکل رہا ہے', bite: 'dog', exposure: 'broken' },

  // Other mammals: WHO treats these as rabies exposures, the same as a dog bite
  { text: 'hamari paltu billi ne bachi ko kaat liya, khoon aa raha hai', bite: 'dog', exposure: 'broken' },
  { text: 'A monkey bit my son on the arm near Murree', bite: 'dog' },
  { text: 'بندر نے میرے بیٹے کو ہاتھ پر کاٹ لیا ہے', bite: 'dog' },
  { text: 'raat ko geedar ne chacha ko kaata, zakhm gehra hai', bite: 'dog', exposure: 'broken' },
  { text: 'a jackal attacked two men near the river', bite: 'dog', patients: 2 },
  { text: 'chamgadar ne ungli par kaat liya hai', bite: 'dog' },
  { text: 'a bat bit my brother while he was sleeping', bite: 'dog' },
  { text: 'ایک لومڑی نے کسان کو کاٹ لیا', bite: 'dog' },
  { text: 'nevle ne bache ke pair par kaata hai', bite: 'dog' },
  { text: 'the cat scratched my daughter, no blood', bite: 'dog', exposure: 'scratch' },
  { text: 'بلی نے پنجہ مارا، ہلکی سی خراش ہے', bite: 'dog', exposure: 'scratch' },

  // Neither: the app must not guess
  { text: 'mujhe bukhar hai aur sar dard ho raha hai', bite: null },
  { text: 'bichhu ne kaat liya hai', bite: null },
  { text: 'road accident ho gaya hai ambulance chahiye', bite: null },
  { text: 'میرے پیٹ میں درد ہے', bite: null },
  { text: 'I fell off the roof and my arm hurts', bite: null },
  { text: 'bacha gir gaya hai sar par chot lagi', bite: null },
  { text: 'bee sting on my face', bite: null },
  { text: 'bhirr ne gardan par kaata hai', bite: null },
  { text: 'شہد کی مکھی نے ڈنک مارا ہے', bite: null },
  { text: 'a scorpion stung my uncle in the field', bite: null },
  { text: 'hello', bite: null },
];

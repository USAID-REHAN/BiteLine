import type { DemoSpot, Facility, HelpPoint, Zone } from '../core/types';

/**
 * Pilot region: Rawalpindi, Murree and Attock districts (13 tehsils).
 *
 * DEMO DATA. Stock is simulated. Private facility names are fictional. Public
 * facilities were checked against OpenStreetMap and web sources on 28 Nov 2026;
 * each carries a `checked` status and the unverified ones are marked on screen.
 * No phone numbers are stored: the app never dials a number it cannot vouch for.
 */

/**
 * How each public facility was checked on 28 Nov 2026 (see scripts/verify-facilities.mjs):
 *   map         found by name in OpenStreetMap; its position comes from there
 *   report      named in a news report, a government document or an encyclopedia found by web search
 *   unverified  typed from memory and not confirmed; must be checked before any pilot
 * Private facilities are fictional.
 */
const CHECKED: Record<string, Facility['checked']> = {
  hfh: 'map', dhq_rwp: 'map', thq_gk: 'map', rhc_mandra: 'map', thq_taxila: 'map', dhq_attock: 'map', thq_jand: 'map',
  bbh: 'report', cgh: 'report', thq_kahuta: 'report', thq_murree: 'report', thq_hazro: 'report', thq_hassan: 'report',
  thq_fateh: 'report', thq_pindi: 'report', rhc_rangoo: 'report', rhc_chhab: 'report',
};

const f = (
  id: string, name: string, nameUr: string, kind: Facility['kind'], tehsil: string, district: string,
  lat: number, lng: number, doctor: Facility['doctor'], rabiesCentre = false,
): Facility => ({
  id, name, nameUr, kind,
  sector: kind === 'private' ? 'private' : kind === 'cantonment' ? 'cantonment' : 'public',
  district, tehsil, lat, lng, phone: '', doctor, rabiesCentre,
  checked: kind === 'private' ? 'fictional' : (CHECKED[id] ?? 'unverified'),
});

export const FACILITIES_RAW: Facility[] = [
  // Rawalpindi tehsil
  f('hfh', 'Holy Family Hospital', 'ہولی فیملی ہسپتال', 'teaching', 'Rawalpindi', 'Rawalpindi', 33.64072, 73.05698, '24h', true),
  f('bbh', 'Benazir Bhutto Hospital', 'بینظیر بھٹو ہسپتال', 'teaching', 'Rawalpindi', 'Rawalpindi', 33.6297, 73.0716, '24h', true),
  f('dhq_rwp', 'DHQ Hospital Rawalpindi', 'ڈی ایچ کیو ہسپتال راولپنڈی', 'dhq', 'Rawalpindi', 'Rawalpindi', 33.6126, 73.05314, '24h', true),
  f('cgh', 'Cantonment General Hospital', 'کنٹونمنٹ جنرل ہسپتال', 'cantonment', 'Rawalpindi', 'Rawalpindi', 33.5975, 73.0495, '24h'),
  f('pvt_saddar', 'Saddar Care Hospital', 'صدر کیئر ہسپتال', 'private', 'Rawalpindi', 'Rawalpindi', 33.5946, 73.0553, '24h'),
  f('pvt_satellite', 'Rehmat Medical Centre', 'رحمت میڈیکل سنٹر', 'private', 'Rawalpindi', 'Rawalpindi', 33.6385, 73.0668, '24h'),
  f('pvt_gt', 'Gulzar Family Hospital', 'گلزار فیملی ہسپتال', 'private', 'Rawalpindi', 'Rawalpindi', 33.51, 73.165, 'day'),
  f('rhc_chakri', 'RHC Chakri', 'دیہی مرکز صحت چکری', 'rhc', 'Rawalpindi', 'Rawalpindi', 33.31, 72.786, 'day'),
  // Gujar Khan
  f('thq_gk', 'THQ Hospital Gujar Khan', 'ٹی ایچ کیو ہسپتال گوجر خان', 'thq', 'Gujar Khan', 'Rawalpindi', 33.25361, 73.30866, '24h', true),
  f('rhc_mandra', 'RHC Mandra', 'دیہی مرکز صحت مندرہ', 'rhc', 'Gujar Khan', 'Rawalpindi', 33.35652, 73.24466, 'day'),
  f('rhc_daultala', 'RHC Daultala', 'دیہی مرکز صحت دولتالہ', 'rhc', 'Gujar Khan', 'Rawalpindi', 33.191, 73.14, 'day'),
  // Kahuta, Kallar Syedan
  f('thq_kahuta', 'THQ Hospital Kahuta', 'ٹی ایچ کیو ہسپتال کہوٹہ', 'thq', 'Kahuta', 'Rawalpindi', 33.59, 73.387, '24h'),
  f('thq_kallar', 'THQ Hospital Kallar Syedan', 'ٹی ایچ کیو ہسپتال کلر سیداں', 'thq', 'Kallar Syedan', 'Rawalpindi', 33.414, 73.378, '24h'),
  f('rhc_choha', 'RHC Choha Khalsa', 'دیہی مرکز صحت چوآ خالصہ', 'rhc', 'Kallar Syedan', 'Rawalpindi', 33.35, 73.46, 'day'),
  // Murree district
  f('thq_kotli', 'THQ Hospital Kotli Sattian', 'ٹی ایچ کیو ہسپتال کوٹلی ستیاں', 'thq', 'Kotli Sattian', 'Murree', 33.807, 73.525, '24h'),
  f('rhc_lehtrar', 'RHC Lehtrar', 'دیہی مرکز صحت لہتراڑ', 'rhc', 'Kotli Sattian', 'Murree', 33.717, 73.446, 'day'),
  // Murree became a district; its tehsil hospital was upgraded to a district hospital.
  f('thq_murree', 'DHQ Hospital Murree', 'ڈی ایچ کیو ہسپتال مری', 'dhq', 'Murree', 'Murree', 33.907, 73.393, '24h', true),
  f('rhc_phagwari', 'RHC Phagwari', 'دیہی مرکز صحت پھگواڑی', 'rhc', 'Murree', 'Murree', 33.965, 73.44, 'day'),
  // Taxila
  f('thq_taxila', 'THQ Hospital Taxila', 'ٹی ایچ کیو ہسپتال ٹیکسلا', 'thq', 'Taxila', 'Rawalpindi', 33.74547, 72.81722, '24h', true),
  f('pvt_wah', 'Wah Valley Clinic', 'واہ ویلی کلینک', 'private', 'Taxila', 'Rawalpindi', 33.77, 72.74, 'day'),
  // Attock district
  f('dhq_attock', 'DHQ Hospital Attock', 'ڈی ایچ کیو ہسپتال اٹک', 'dhq', 'Attock', 'Attock', 33.78181, 72.36001, '24h', true),
  f('thq_hazro', 'THQ Hospital Hazro', 'ٹی ایچ کیو ہسپتال حضرو', 'thq', 'Hazro', 'Attock', 33.909, 72.493, '24h'),
  f('rhc_rangoo', 'RHC Rangoo', 'دیہی مرکز صحت رنگو', 'rhc', 'Hazro', 'Attock', 33.88, 72.45, 'day'),
  f('thq_hassan', 'THQ Hospital Hassan Abdal', 'ٹی ایچ کیو ہسپتال حسن ابدال', 'thq', 'Hassan Abdal', 'Attock', 33.8195, 72.689, '24h'),
  f('thq_fateh', 'THQ Hospital Fateh Jang', 'ٹی ایچ کیو ہسپتال فتح جنگ', 'thq', 'Fateh Jang', 'Attock', 33.568, 72.64, '24h'),
  f('thq_pindi', 'THQ Hospital Pindi Gheb', 'ٹی ایچ کیو ہسپتال پنڈی گھیب', 'thq', 'Pindi Gheb', 'Attock', 33.24, 72.266, '24h'),
  f('thq_jand', 'THQ Hospital Jand', 'ٹی ایچ کیو ہسپتال جنڈ', 'thq', 'Jand', 'Attock', 33.42383, 72.00819, '24h'),
  f('rhc_chhab', 'RHC Chabb', 'دیہی مرکز صحت چھب', 'rhc', 'Jand', 'Attock', 33.27, 72.0, 'day'),
];

const z = (
  id: string, name: string, tehsil: string, district: string,
  lat: number, lng: number, popThousands: number, terrain: Zone['terrain'],
): Zone => ({ id, name, tehsil, district, lat, lng, pop: popThousands * 1000, terrain });

/** Catchment populations are rounded estimates that add up to roughly the 2017 census tehsil totals. */
export const ZONES_RAW: Zone[] = [
  // Rawalpindi tehsil
  z('z_saddar', 'Rawalpindi Saddar', 'Rawalpindi', 'Rawalpindi', 33.595, 73.048, 520, 'urban'),
  z('z_raja', 'Raja Bazaar', 'Rawalpindi', 'Rawalpindi', 33.615, 73.058, 560, 'urban'),
  z('z_satellite', 'Satellite Town', 'Rawalpindi', 'Rawalpindi', 33.64, 73.065, 480, 'urban'),
  z('z_chaklala', 'Chaklala', 'Rawalpindi', 'Rawalpindi', 33.585, 73.095, 300, 'urban'),
  z('z_westridge', 'Westridge', 'Rawalpindi', 'Rawalpindi', 33.61, 73.01, 320, 'urban'),
  z('z_adiala', 'Adiala', 'Rawalpindi', 'Rawalpindi', 33.46, 73.03, 230, 'agri'),
  z('z_dhamial', 'Dhamial', 'Rawalpindi', 'Rawalpindi', 33.535, 73.02, 150, 'agri'),
  z('z_rawat', 'Rawat', 'Rawalpindi', 'Rawalpindi', 33.496, 73.196, 180, 'agri'),
  z('z_chakri', 'Chakri', 'Rawalpindi', 'Rawalpindi', 33.31, 72.785, 150, 'agri'),
  z('z_chakbeli', 'Chak Beli Khan', 'Rawalpindi', 'Rawalpindi', 33.218, 72.905, 140, 'agri'),
  z('z_chontra', 'Chontra', 'Rawalpindi', 'Rawalpindi', 33.35, 72.93, 110, 'agri'),
  // Gujar Khan
  z('z_gk', 'Gujar Khan', 'Gujar Khan', 'Rawalpindi', 33.254, 73.304, 220, 'agri'),
  z('z_mandra', 'Mandra', 'Gujar Khan', 'Rawalpindi', 33.363, 73.24, 110, 'agri'),
  z('z_daultala', 'Daultala', 'Gujar Khan', 'Rawalpindi', 33.191, 73.14, 110, 'agri'),
  z('z_bewal', 'Bewal', 'Gujar Khan', 'Rawalpindi', 33.24, 73.47, 90, 'agri'),
  z('z_sukho', 'Sukho', 'Gujar Khan', 'Rawalpindi', 33.19, 73.24, 80, 'agri'),
  z('z_jatli', 'Jatli', 'Gujar Khan', 'Rawalpindi', 33.28, 73.1, 70, 'agri'),
  // Kahuta
  z('z_kahuta', 'Kahuta', 'Kahuta', 'Rawalpindi', 33.59, 73.387, 110, 'hill'),
  z('z_thoha', 'Thoha Khalsa', 'Kahuta', 'Rawalpindi', 33.49, 73.42, 60, 'hill'),
  z('z_nara', 'Nara', 'Kahuta', 'Rawalpindi', 33.53, 73.5, 50, 'hill'),
  // Kallar Syedan
  z('z_kallar', 'Kallar Syedan', 'Kallar Syedan', 'Rawalpindi', 33.414, 73.378, 110, 'agri'),
  z('z_choha', 'Choha Khalsa', 'Kallar Syedan', 'Rawalpindi', 33.35, 73.46, 60, 'agri'),
  z('z_doberan', 'Doberan Kalan', 'Kallar Syedan', 'Rawalpindi', 33.46, 73.45, 50, 'hill'),
  // Kotli Sattian
  z('z_kotli', 'Kotli Sattian', 'Kotli Sattian', 'Murree', 33.807, 73.525, 50, 'hill'),
  z('z_lehtrar', 'Lehtrar', 'Kotli Sattian', 'Murree', 33.717, 73.446, 40, 'hill'),
  z('z_karor', 'Karor', 'Kotli Sattian', 'Murree', 33.78, 73.43, 30, 'hill'),
  // Murree
  z('z_murree', 'Murree', 'Murree', 'Murree', 33.907, 73.393, 90, 'hill'),
  z('z_ghoragali', 'Ghora Gali', 'Murree', 'Murree', 33.88, 73.35, 50, 'hill'),
  z('z_phagwari', 'Phagwari', 'Murree', 'Murree', 33.965, 73.44, 40, 'hill'),
  z('z_tret', 'Tret', 'Murree', 'Murree', 33.845, 73.29, 50, 'hill'),
  // Taxila
  z('z_taxila', 'Taxila', 'Taxila', 'Rawalpindi', 33.7458, 72.7875, 250, 'urban'),
  z('z_wah', 'Wah Cantt', 'Taxila', 'Rawalpindi', 33.7715, 72.751, 330, 'urban'),
  z('z_usman', 'Usman Khattar', 'Taxila', 'Rawalpindi', 33.8, 72.84, 60, 'agri'),
  z('z_thatha', 'Thatha Khalil', 'Taxila', 'Rawalpindi', 33.69, 72.76, 40, 'agri'),
  // Attock
  z('z_attock', 'Attock City', 'Attock', 'Attock', 33.7667, 72.3598, 220, 'urban'),
  z('z_kamra', 'Kamra', 'Attock', 'Attock', 33.86, 72.4, 90, 'urban'),
  z('z_hajishah', 'Haji Shah', 'Attock', 'Attock', 33.82, 72.37, 50, 'agri'),
  z('z_akhori', 'Akhori', 'Attock', 'Attock', 33.69, 72.44, 60, 'agri'),
  // Hazro
  z('z_hazro', 'Hazro', 'Hazro', 'Attock', 33.909, 72.493, 160, 'agri'),
  z('z_rangoo', 'Rangoo', 'Hazro', 'Attock', 33.88, 72.45, 70, 'agri'),
  z('z_ghourghushti', 'Ghourghushti', 'Hazro', 'Attock', 33.95, 72.57, 80, 'agri'),
  z('z_shamsabad', 'Shamsabad', 'Hazro', 'Attock', 33.9, 72.41, 60, 'agri'),
  // Hassan Abdal
  z('z_hassan', 'Hassan Abdal', 'Hassan Abdal', 'Attock', 33.8195, 72.689, 120, 'agri'),
  z('z_burhan', 'Burhan', 'Hassan Abdal', 'Attock', 33.82, 72.62, 50, 'agri'),
  z('z_pathargarh', 'Pathargarh', 'Hassan Abdal', 'Attock', 33.77, 72.65, 50, 'agri'),
  // Fateh Jang
  z('z_fateh', 'Fateh Jang', 'Fateh Jang', 'Attock', 33.568, 72.64, 150, 'agri'),
  z('z_bahtar', 'Bahtar', 'Fateh Jang', 'Attock', 33.69, 72.66, 70, 'agri'),
  z('z_kotfateh', 'Kot Fateh Khan', 'Fateh Jang', 'Attock', 33.51, 72.48, 70, 'agri'),
  z('z_qutbal', 'Qutbal', 'Fateh Jang', 'Attock', 33.62, 72.77, 80, 'agri'),
  // Jand
  z('z_jand', 'Jand', 'Jand', 'Attock', 33.43, 72.02, 110, 'agri'),
  z('z_chhab', 'Chhab', 'Jand', 'Attock', 33.27, 72.0, 60, 'agri'),
  z('z_domail', 'Domail', 'Jand', 'Attock', 33.53, 72.19, 60, 'agri'),
  z('z_pindsultani', 'Pind Sultani', 'Jand', 'Attock', 33.39, 72.29, 60, 'agri'),
  // Pindi Gheb
  z('z_pindi', 'Pindi Gheb', 'Pindi Gheb', 'Attock', 33.24, 72.266, 110, 'agri'),
  z('z_ikhlas', 'Ikhlas', 'Pindi Gheb', 'Attock', 33.31, 72.46, 60, 'agri'),
  z('z_khaur', 'Khaur', 'Pindi Gheb', 'Attock', 33.265, 72.46, 50, 'agri'),
  z('z_dhurnal', 'Dhurnal', 'Pindi Gheb', 'Attock', 33.14, 72.5, 50, 'agri'),
];

export const HELP_POINTS_RAW: HelpPoint[] = [
  { id: 'hp_chakri', name: 'M-2 Chakri service area', nameUr: 'موٹروے ایم ٹو، چکری سروس ایریا', kind: 'motorway', lat: 33.305, lng: 72.765, exit: 'Chakri interchange', exitUr: 'چکری انٹرچینج' },
  { id: 'hp_burhan', name: 'M-1 Burhan interchange', nameUr: 'موٹروے ایم ون، برہان انٹرچینج', kind: 'motorway', lat: 33.825, lng: 72.625, exit: 'Burhan interchange', exitUr: 'برہان انٹرچینج' },
  { id: 'hp_rwp_station', name: 'Rawalpindi railway station', nameUr: 'راولپنڈی ریلوے اسٹیشن', kind: 'rail', lat: 33.5995, lng: 73.0445 },
  { id: 'hp_gk_station', name: 'Gujar Khan railway station', nameUr: 'گوجر خان ریلوے اسٹیشن', kind: 'rail', lat: 33.256, lng: 73.302 },
  { id: 'hp_attock_station', name: 'Attock City junction', nameUr: 'اٹک سٹی جنکشن', kind: 'rail', lat: 33.77, lng: 72.365 },
];

/** Preset locations for the helper view, so a demo does not depend on where the laptop is. */
export const DEMO_SPOTS: DemoSpot[] = [
  { id: 'spot_saddar', name: 'Saddar, Rawalpindi', nameUr: 'صدر، راولپنڈی', lat: 33.5958, lng: 73.0535 },
  { id: 'spot_chakri', name: 'Field near Chakri', nameUr: 'چکری کے قریب کھیت', lat: 33.33, lng: 72.815 },
  { id: 'spot_kotli', name: 'Village near Kotli Sattian', nameUr: 'کوٹلی ستیاں کے قریب گاؤں', lat: 33.8, lng: 73.518 },
  { id: 'spot_m2', name: 'On the M-2 near Chakri', nameUr: 'موٹروے ایم ٹو، چکری کے قریب', lat: 33.306, lng: 72.768 },
  { id: 'spot_pindigheb', name: 'Village near Pindi Gheb', nameUr: 'پنڈی گھیب کے قریب گاؤں', lat: 33.27, lng: 72.31 },
  { id: 'spot_gk', name: 'Farm near Gujar Khan', nameUr: 'گوجر خان کے قریب کھیت', lat: 33.225, lng: 73.27 },
];

/** Bounding box of the pilot region, with a small margin. */
export const REGION_BOUNDS = { south: 32.95, north: 34.1, west: 71.85, east: 73.7 };

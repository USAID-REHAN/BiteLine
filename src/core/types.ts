/** asv = snake antivenom, arv = rabies vaccine, rig = rabies antibody shot (immunoglobulin). */
export type Med = 'asv' | 'arv' | 'rig';
export type Bite = 'snake' | 'dog';
export type Lang = 'ur' | 'en';
export type Need = Partial<Record<Med, number>>;
export type Terrain = 'urban' | 'agri' | 'hill';
export type FacilityKind = 'teaching' | 'dhq' | 'thq' | 'rhc' | 'cantonment' | 'private';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Facility extends LatLng {
  id: string;
  name: string;
  nameUr: string;
  kind: FacilityKind;
  /** 'public' means run by the provincial health department. A cantonment hospital is neither that nor private. */
  sector: 'public' | 'cantonment' | 'private';
  district: string;
  tehsil: string;
  /** Emergency desk number. Empty in the demo: no real numbers are stored. */
  phone: string;
  /** '24h' = a doctor is on duty day and night; 'day' = 08:00 to 20:00 only. */
  doctor: '24h' | 'day';
  /** A busy rabies treatment centre, suitable as a vaccine hub. */
  rabiesCentre: boolean;
  /** How the facility's existence and position were checked. See src/data/places.raw.ts. */
  checked: 'map' | 'report' | 'unverified' | 'fictional';
}

/** Everything facility staff can change with one tap. */
export interface FacilityState {
  stock: Record<Med, number>;
  /** Earliest expiry date per medicine, ISO yyyy-mm-dd. */
  expiry: Record<Med, string | null>;
  fridgeOk: boolean;
  /** Staff can switch this off when the doctor is away. */
  doctorPresent: boolean;
  /** Last staff update, epoch ms. */
  updatedAt: number;
  /** Last time a patient confirmed they were treated here, epoch ms. */
  verifiedAt: number | null;
  /** When a patient last reported the medicine was not there, epoch ms per medicine. */
  reportedOut: Partial<Record<Med, number>>;
  /** How many patients have reported it missing since staff last confirmed. Two are needed to block. */
  reports: Partial<Record<Med, number>>;
  /** This facility's record with patients: confirmations against contradictions. Feeds the availability model. */
  trust: { ok: number; bad: number };
  /**
   * The fridge failed and has since been reported working again, but nobody has re-checked the
   * medicine yet. Families are asked to call first until staff tap "Counts are correct".
   */
  recheck: boolean;
  /** Vials sent here by the district office that staff have not yet confirmed receiving. Not on the shelf. */
  incoming: Incoming[];
}

/** A delivery on the road: it counts as stock only once the receiving site confirms it arrived. */
export interface Incoming {
  id: string;
  med: Med;
  vials: number;
  from: string;
  sentAt: number;
  /** Expected arrival, from the road time between the two sites. */
  arriveAt: number;
  expiry: string | null;
}

/** One line of the activity record: what changed, and whether it can be undone. */
export interface LogEntry {
  id: string;
  at: number;
  facilityId: string;
  kind: 'stock' | 'fridge' | 'doctor' | 'confirm' | 'transfer' | 'received' | 'treated' | 'turned_away' | 'cancelled';
  text: string;
  /** For stock changes: what to reverse. */
  med?: Med;
  delta?: number;
  undone?: boolean;
}

/** Stock set aside for a patient who is on the way. */
export interface Hold {
  id: string;
  caseId: string;
  facilityId: string;
  med: Med;
  units: number;
  expiresAt: number;
}

/** 'cancelled': the family chose another place, or cancelled the trip on their phone. */
export type CaseStatus = 'enroute' | 'ack' | 'treated' | 'turned_away' | 'cancelled';

/** A patient heading to a facility: the heads-up staff see. */
export interface Case {
  id: string;
  facilityId: string;
  bite: Bite;
  patients: number;
  /** WHO rabies exposure category, dog bites only. */
  category: 2 | 3 | null;
  need: Need;
  etaMin: number;
  createdAt: number;
  status: CaseStatus;
  /**
   * Set when the facility stopped being able to treat this patient after they set off:
   * the count dropped below what was held for them, or the fridge failed or the doctor left.
   */
  flag?: 'hold_released' | 'cannot_treat';
}

/** A town or village cluster used to model where bites happen. */
export interface Zone extends LatLng {
  id: string;
  name: string;
  tehsil: string;
  district: string;
  /** Catchment population. */
  pop: number;
  terrain: Terrain;
}

/** Motorway service area or railway station: guidance only, no medicine stored. */
export interface HelpPoint extends LatLng {
  id: string;
  name: string;
  nameUr: string;
  kind: 'motorway' | 'rail';
  exit?: string;
  exitUr?: string;
}

export interface DemoSpot extends LatLng {
  id: string;
  name: string;
  nameUr: string;
}

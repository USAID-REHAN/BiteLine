import {
  ArrowLeft, ArrowRight, CalendarPlus, Check, CircleCheck, Clock, Dog, Loader, LocateFixed, MapPin, MessageCircle, MessageSquareText, Mic, Minus, Navigation, Phone,
  Plus, SendHorizontal, TriangleAlert, Users, Volume2, VolumeX, WifiOff, X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { HELP_POINT_RADIUS_KM } from '../core/constants';
import { FIRST_AID, NO_VACCINE_NEEDED } from '../core/firstAid';
import { smoothedDailyUse, usageHistory } from '../core/forecast';
import { facilityToFacilityMin, fetchRoadTimes, fetchRoute, haversineKm, nearestZone, regionContains, travelFromPoint } from '../core/geo';
import { understand } from '../core/intake';
import { exposureCategory, nextVisit, pepSchedule, toICS, visitsAsText, type Exposure } from '../core/rabies';
import { cannotTreatNow, rankFacilities, type Blocked, type Option } from '../core/ranking';
import type { Bite, Facility, LatLng, Med } from '../core/types';
import { DEMO_SPOTS, FACILITIES, FACILITY_BY_ID, HELP_POINTS, ZONES } from '../data/places';
import { formatClock, useT, type Key } from '../i18n';
import { useConsoleOnThisDevice } from '../presence';
import { useHour, useNow, useOnline, useStore, type FollowUp } from '../store';
import { useLink } from '../sync';
import { BrandMark, SnakeGlyph } from '../ui/bits';
import type { MapDot, MapLine } from '../ui/RegionMap';

/** The map library is the heaviest thing here, so first aid never waits for it. */
const RegionMap = lazy(() => import('../ui/RegionMap'));

type Step = 'home' | 'triage' | 'aid' | 'where' | 'journey' | 'done';

interface Origin extends LatLng {
  id: string;
  name: string;
  nameUr: string;
  /** For a position from the phone: how far off it may be, in metres. */
  accuracy?: number;
}

const GPS_ID = 'gps';
const MAP_ID = 'map';
/** Group size the + button stops at; beyond it the screen says to call 1122. */
const MAX_GROUP = 12;
/** A reading this good ends the search; a rough one (network or Wi-Fi based) is shown as rough. */
const GOOD_FIX_M = 60;
const ROUGH_FIX_M = 2000;
/** A rough reading outside the region may be the internet provider's town: wait for a better one. */
const OUTSIDE_TRUST_M = 5000;
const LOCATE_FOR_MS = 30_000;
const NEAR_TOWN_KM = 5;

type LocateStatus = 'idle' | 'locating' | 'found' | 'denied' | 'failed' | 'outside';

interface Locator {
  status: LocateStatus;
  locate: () => void;
  /** Stop listening: the person chose their place themselves. */
  cancel: () => void;
}

/**
 * Finds the phone's position. A quick network-based reading comes first (seconds, works indoors),
 * then GPS refines it for up to half a minute; each clearly better reading replaces the last.
 * Asking only for a precise GPS fix with a short timeout fails indoors on many phones, which
 * left people at a default place without them noticing.
 */
function useLocator(onFound: (o: Origin) => void): Locator {
  const [status, setStatus] = useState<LocateStatus>('idle');
  const found = useRef(onFound);
  found.current = onFound;
  const run = useRef<{ watch: number | null; timer: number | null; best: number; outside: boolean } | null>(null);

  const stop = () => {
    const r = run.current;
    if (!r) return;
    if (r.watch != null) navigator.geolocation.clearWatch(r.watch);
    if (r.timer != null) window.clearTimeout(r.timer);
    run.current = null;
  };
  useEffect(() => stop, []);

  const locate = () => {
    stop();
    if (typeof navigator === 'undefined' || !navigator.geolocation) return setStatus('failed');
    const r: NonNullable<typeof run.current> = { watch: null, timer: null, best: Infinity, outside: false };
    run.current = r;
    setStatus('locating');

    const accept = (pos: GeolocationPosition) => {
      if (run.current !== r) return;
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const accuracy = Math.max(1, pos.coords.accuracy || 0);
      if (accuracy > r.best * 0.7) return; // not clearly better than what is on screen
      if (!regionContains(p)) {
        r.outside = true;
        if (accuracy <= OUTSIDE_TRUST_M) {
          stop();
          setStatus('outside');
        }
        return;
      }
      r.best = accuracy;
      r.outside = false;
      setStatus('found');
      found.current({ id: GPS_ID, name: 'My current location', nameUr: 'میری موجودہ جگہ', ...p, accuracy });
      if (accuracy <= GOOD_FIX_M) stop();
    };
    const fail = (err: GeolocationPositionError) => {
      if (run.current !== r || r.best < Infinity) return; // a reading is already on screen: keep it
      if (err.code === err.PERMISSION_DENIED) {
        stop();
        setStatus('denied');
      }
    };

    navigator.geolocation.getCurrentPosition(accept, fail, { enableHighAccuracy: false, maximumAge: 120_000, timeout: 15_000 });
    r.watch = navigator.geolocation.watchPosition(accept, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: LOCATE_FOR_MS });
    r.timer = window.setTimeout(() => {
      if (run.current !== r) return;
      const { best, outside } = r;
      stop();
      if (best === Infinity) setStatus(outside ? 'outside' : 'failed');
    }, LOCATE_FOR_MS);
  };

  const cancel = () => {
    stop();
    setStatus('idle');
  };

  return { status, locate, cancel };
}

/** "40 m", "2.5 km". */
function distanceText(m: number, lang: 'ur' | 'en'): string {
  if (m < 1000) {
    const v = Math.max(10, Math.round(m / 10) * 10);
    return lang === 'ur' ? `${v} میٹر` : `${v} m`;
  }
  const km = m < 10_000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000));
  return lang === 'ur' ? `${km} کلومیٹر` : `${km} km`;
}
const STEP_INDEX: Partial<Record<Step, number>> = { triage: 0, aid: 1, where: 2, journey: 3 };
const STEP_NAME: Key[] = ['stepDetails', 'stepAid', 'stepWhere', 'stepWay'];
const TOWNS = [...ZONES].sort((a, b) => a.name.localeCompare(b.name));

/** How fast each facility usually uses each medicine, from the forecast. Worked out once. */
const useCache = new Map<string, number>();
function usePerDay(facilityId: string, med: Med): number {
  const key = `${facilityId}:${med}`;
  let v = useCache.get(key);
  if (v === undefined) {
    v = smoothedDailyUse(usageHistory(facilityId, FACILITY_BY_ID[facilityId].kind, med));
    useCache.set(key, v);
  }
  return v;
}

/** Reads text aloud when the device has a voice for the language. Many phones have Urdu; many laptops do not. */
function useSpeech(lang: 'ur' | 'en') {
  const [hasVoice, setHasVoice] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!supported) return;
    const check = () => setHasVoice(window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(lang)));
    check();
    window.speechSynthesis.addEventListener('voiceschanged', check);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', check);
      window.speechSynthesis.cancel();
    };
  }, [lang, supported]);

  const speak = (lines: string[]) => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(lines.join(' '));
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
    if (voice) u.voice = voice;
    u.lang = lang === 'ur' ? 'ur-PK' : 'en-GB';
    u.rate = 0.92;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };
  const stop = () => {
    if (supported) window.speechSynthesis.cancel();
    setSpeaking(false);
  };
  return { available: supported && hasVoice, speaking, speak, stop };
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

/** Speech to text through the browser, where it exists. Typing always works. */
function useDictation(lang: 'ur' | 'en', onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const ref = useRef<Recognition | null>(null);
  const Ctor =
    typeof window === 'undefined'
      ? undefined
      : ((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as
          | (new () => Recognition)
          | undefined;

  const start = () => {
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang === 'ur' ? 'ur-PK' : 'en-IN';
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => onText(e.results[0][0].transcript);
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    ref.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  };
  const stop = () => {
    ref.current?.stop();
    setListening(false);
  };
  return { available: !!Ctor, listening, start, stop };
}

/**
 * The bar under every screen. The 1122 call never moves, and the one thing to do next sits
 * beside it, where a thumb already is. Nobody has to scroll to find the way forward.
 */
function BottomBar({ primary }: { primary?: { label: string; onClick: () => void; icon?: ReactNode } }) {
  const { t } = useT();
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[480px] border-t border-line bg-white/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur">
      <div className="flex gap-3">
        <a href="tel:1122" aria-label={t('call1122')} className={`btn btn-lg btn-danger ${primary ? 'shrink-0 !px-4' : 'flex-1'}`}>
          <Phone size={22} strokeWidth={2.6} />
          {primary ? <span className="latin text-[19px] font-extrabold">1122</span> : <span className="ur-tight">{t('call1122')}</span>}
        </a>
        {primary && (
          <button type="button" onClick={primary.onClick} className="btn btn-lg btn-primary min-w-0 flex-1 !px-3 whitespace-nowrap">
            {primary.icon}
            <span className="ur-tight truncate">{primary.label}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Marks something a model filled in, so nobody mistakes it for something they entered. */
function AiTag() {
  return <span className="latin rounded-md bg-cold px-1.5 py-0.5 text-[11px] leading-none font-extrabold tracking-wide text-white">AI</span>;
}

export default function Helper() {
  const { t, lang } = useT();
  const setLang = useStore((s) => s.setLang);
  const followUp = useStore((s) => s.followUp);
  const setFollowUp = useStore((s) => s.setFollowUp);
  const trip = useStore((s) => s.trip);
  const online = useOnline();
  const link = useLink();

  // A trip in progress survives a reload or a closed app: "On the way" reopens where it was.
  const [saved] = useState(() => {
    const t0 = useStore.getState().trip;
    const facility = t0 ? FACILITY_BY_ID[t0.facilityId] : undefined;
    return t0 && facility ? { trip: t0, facility } : null;
  });

  const [step, setStep] = useState<Step>(saved ? 'journey' : 'home');
  const [bite, setBite] = useState<Bite>(saved?.trip.bite ?? 'snake');
  const [patients, setPatients] = useState(saved?.trip.patients ?? 1);
  /** null until someone says: the safest case is assumed, and nothing claims it was answered. */
  const [exposure, setExposure] = useState<Exposure | null>(null);
  /** No default place: a family in a panic must never be routed from somewhere they are not. */
  const [origin, setOriginState] = useState<Origin | null>(null);
  const [caseId, setCaseId] = useState<string | null>(saved?.trip.caseId ?? null);
  const [chosen, setChosen] = useState<{ facility: Facility; travelMin: number; category: 2 | 3 | null } | null>(
    saved ? { facility: saved.facility, travelMin: saved.trip.travelMin, category: saved.trip.category } : null,
  );
  /** Set when this trip is visit 2 or 3 of a rabies course already started. */
  const [visitDay, setVisitDay] = useState<number | null>(saved?.trip.visitDay ?? null);
  const [notice, setNotice] = useState<'redirected' | null>(null);
  /** What the intake model filled in, waiting to be checked. null when the person used the buttons. */
  const [ai, setAi] = useState<{ count: boolean; exposure: boolean } | null>(null);
  /** Facilities that turned this family away on this trip: never offered to them again. */
  const [avoid, setAvoid] = useState<string[]>([]);

  const locator = useLocator(setOriginState);
  const setOrigin = (o: Origin) => {
    locator.cancel();
    setOriginState(o);
  };
  const autoLocate = () => {
    if (!origin && locator.status === 'idle') locator.locate();
  };

  // Where permission was given before, look up the position straight away, before anyone asks.
  useEffect(() => {
    if (saved) return;
    navigator.permissions
      ?.query({ name: 'geolocation' as PermissionName })
      .then((p) => {
        if (p.state === 'granted') locator.locate();
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The trip vanished under us (the demo was reset, or a live room replaced the data): start again.
  const caseStatus = useStore((s) => (caseId ? s.world.cases.find((c) => c.id === caseId)?.status : undefined));
  useEffect(() => {
    if (step !== 'journey') return;
    if (!trip || !caseStatus || caseStatus === 'cancelled') {
      useStore.getState().endTrip();
      setCaseId(null);
      setChosen(null);
      setStep('home');
    }
  }, [step, trip, caseStatus]);

  // Every step starts at the top of the screen.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Shown inside a phone frame (landing page, demo page): no scrollbar, as on a real phone.
  useEffect(() => {
    if (window.self === window.top) return;
    document.documentElement.classList.add('in-phone');
    return () => document.documentElement.classList.remove('in-phone');
  }, []);

  // Not answered yet: plan for the most serious kind of contact.
  const whoCategory = bite === 'dog' ? (visitDay != null ? 2 : exposureCategory(exposure ?? 'broken')) : null;
  /** What the routing needs to know: vaccine only (2), vaccine and antibody shot (3), or a snakebite (null). */
  const category: 2 | 3 | null = whoCategory === null ? null : whoCategory === 3 ? 3 : 2;

  const begin = (b: Bite) => {
    setBite(b);
    setPatients(1);
    setExposure(null);
    setVisitDay(null);
    setNotice(null);
    setAi(null);
    setAvoid([]);
    setStep('triage');
    autoLocate();
  };

  const restart = () => {
    // Leaving a trip that is still open tells the hospital the family is not coming.
    useStore.getState().cancelTrip();
    setCaseId(null);
    setChosen(null);
    setVisitDay(null);
    setNotice(null);
    setAi(null);
    setAvoid([]);
    setStep('home');
  };

  const go = (facility: Facility, travelMin: number, cat: 2 | 3 | null) => {
    // Any trip already started on this phone is cancelled first: a family is booked at one place only.
    const c = useStore.getState().startTrip(
      { facilityId: facility.id, bite, patients, category: cat, etaMin: Math.round(travelMin) },
      { travelMin, visitDay },
    );
    setCaseId(c.id);
    setChosen({ facility, travelMin, category: cat });
    setNotice(null);
    setStep('journey');
  };

  /** The family is not going where they chose: the hospital is told and the hold released. */
  const leaveTrip = () => {
    useStore.getState().cancelTrip();
    setCaseId(null);
    setChosen(null);
    setStep('where');
    autoLocate();
  };

  const back: Partial<Record<Step, Step>> = { triage: 'home', aid: 'triage', where: visitDay != null ? 'home' : 'aid' };
  const BackIcon = lang === 'ur' ? ArrowRight : ArrowLeft;
  const stepIndex = STEP_INDEX[step];
  const seg = (on: boolean) => `rounded-full px-3.5 py-1.5 text-[14px] font-bold transition-colors ${on ? 'bg-ink text-white' : 'text-ink-2'}`;

  return (
    <div lang={lang} dir={lang === 'ur' ? 'rtl' : 'ltr'} className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-white sm:shadow-[0_0_0_1px_var(--color-line),var(--shadow-soft)]">
      <p className="flex items-center justify-center gap-2 bg-amber-soft px-4 py-1 text-center text-[12.5px] font-semibold text-amber-deep">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />
        {t('demoShort')}
        {link.room && (
          <span className="latin flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-[11.5px] font-extrabold tracking-wider text-sign-deep" dir="ltr">
            <span className={`h-1.5 w-1.5 rounded-full ${link.status === 'live' ? 'live-dot bg-sign-mid' : 'bg-amber'}`} />
            {link.room}
          </span>
        )}
      </p>

      <header className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
        <div className="flex items-center gap-2">
          {back[step] ? (
            <button type="button" onClick={() => setStep(back[step]!)} className="-ms-2 grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-page" aria-label={t('back')}>
              <BackIcon size={24} />
            </button>
          ) : (
            <BrandMark size={34} />
          )}
          <span className="latin text-[19px] font-extrabold tracking-tight">BiteLine</span>
        </div>
        <div role="group" aria-label={t('language')} className="flex rounded-full bg-page p-1 ring-1 ring-line ring-inset">
          <button type="button" lang="ur" aria-pressed={lang === 'ur'} onClick={() => setLang('ur')} className={`ur-tight ${seg(lang === 'ur')}`}>
            اردو
          </button>
          <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => setLang('en')} className={`latin ${seg(lang === 'en')}`}>
            English
          </button>
        </div>
      </header>

      {stepIndex != null && (
        <div className="px-4 pb-1">
          <div className="flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={stepIndex + 1} aria-label={t('stepOf', { n: stepIndex + 1 })}>
            {STEP_NAME.map((_, i) => (
              <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= stepIndex ? 'bg-sign' : 'bg-line'}`} />
            ))}
          </div>
          <p className="mt-1.5 flex items-center gap-2 text-[13px] font-semibold text-ink-3">
            <span className="latin" dir="ltr">
              {stepIndex + 1}/4
            </span>
            <span>{t(STEP_NAME[stepIndex])}</span>
          </p>
        </div>
      )}

      {!online && (
        <div className="mx-4 mt-1 flex items-center gap-2 rounded-xl bg-page px-3 py-2 text-sm font-semibold text-ink-2">
          <WifiOff size={16} className="shrink-0" />
          {t('offline')}
        </div>
      )}

      {/* No entrance animation here: this screen is for emergencies, and the fixed action bar must never move. */}
      <main key={step} className="flex-1 px-4 pb-32">
        {step === 'home' && (
          <Home
            onPick={begin}
            onUnderstood={(r) => {
              // Only a clear statement fills in what the animal did. "Only licked" is left for the
              // person to choose: on broken skin it is the most serious kind of contact.
              const said = r.exposure === 'broken' || r.exposure === 'scratch' ? r.exposure : null;
              setBite(r.bite);
              setPatients(Math.min(MAX_GROUP, Math.max(1, r.patients)));
              setExposure(said);
              setVisitDay(null);
              setNotice(null);
              setAi({ count: r.patients > 1, exposure: said != null });
              setAvoid([]);
              setStep('triage');
              autoLocate();
            }}
            followUp={followUp}
            onFollowUp={(day) => {
              setBite('dog');
              setPatients(1);
              setVisitDay(day);
              setNotice(null);
              setStep('where');
              autoLocate();
            }}
            onClearFollowUp={() => setFollowUp(null)}
          />
        )}
        {step === 'triage' && (
          <Triage
            bite={bite}
            patients={patients}
            setPatients={setPatients}
            exposure={exposure}
            setExposure={setExposure}
            origin={origin}
            setOrigin={setOrigin}
            locator={locator}
            ai={ai}
            onNext={() => {
              setAi(null);
              setStep('aid');
            }}
          />
        )}
        {step === 'aid' &&
          (whoCategory === 1 ? (
            <NoVaccine onTreatAsScratch={() => setExposure('scratch')} onRestart={restart} />
          ) : (
            <FirstAid bite={bite} category={category} onNext={() => setStep('where')} />
          ))}
        {step === 'where' &&
          (origin ? (
            <Where bite={bite} patients={patients} category={category} origin={origin} setOrigin={setOrigin} locator={locator} notice={notice} avoid={avoid} onGo={go} />
          ) : (
            <ChooseOrigin setOrigin={setOrigin} locator={locator} />
          ))}
        {step === 'journey' && caseId && chosen && (
          <Journey
            caseId={caseId}
            facility={chosen.facility}
            travelMin={chosen.travelMin}
            bite={bite}
            category={chosen.category}
            onTreated={() => {
              if (bite === 'dog') {
                if (visitDay != null && followUp) setFollowUp({ ...followUp, done: [...new Set([...followUp.done, visitDay])] });
                else setFollowUp({ day0: new Date().toISOString(), done: [0] });
              }
              useStore.getState().endTrip();
              setStep('done');
            }}
            onTurnedAway={() => {
              useStore.getState().endTrip();
              setAvoid((list) => [...list, chosen.facility.id]);
              setCaseId(null);
              setChosen(null);
              setNotice('redirected');
              setStep('where');
              autoLocate();
            }}
            onReroute={leaveTrip}
          />
        )}
        {step === 'done' && <Done bite={bite} onRestart={restart} />}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ home */

function BiteTile({ bite, onPick, icon }: { bite: Bite; onPick: (b: Bite) => void; icon: ReactNode }) {
  const { t, lang, other } = useT();
  return (
    <button type="button" onClick={() => onPick(bite)} className="sign flex min-h-[116px] w-full items-center justify-between gap-4 text-start">
      <span className="min-w-0">
        <span className="block text-[30px] font-bold">{t(bite)}</span>
        {/* Both scripts on the two buttons that matter most, whichever language is chosen. */}
        <span lang={lang === 'ur' ? 'en' : 'ur'} className={`mt-0.5 block text-[16px] font-semibold opacity-80 ${lang === 'ur' ? 'latin' : 'ur-tight'}`}>
          {other(bite)}
        </span>
      </span>
      {icon}
    </button>
  );
}

/**
 * AI intake. Say or type what happened in any mix of Urdu, Roman Urdu, English or Punjabi; a small
 * on-device model fills in the form. It never advises and never routes: the next screen shows what
 * it understood, and the person confirms or corrects it.
 */
function Intake({ onUnderstood }: { onUnderstood: (r: { bite: Bite; patients: number; exposure: Exposure | null }) => void }) {
  const { t, lang } = useT();
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);

  const submit = (value: string) => {
    const r = understand(value);
    if (!r.bite) return setFailed(value.trim().length > 0);
    setFailed(false);
    onUnderstood({ bite: r.bite, patients: r.patients, exposure: r.exposure });
  };
  const dictation = useDictation(lang, (heard) => {
    setText(heard);
    submit(heard);
  });

  return (
    <section className="mt-5 rounded-2xl bg-page p-3.5 ring-1 ring-line ring-inset">
      <label htmlFor="intake" className="flex items-center gap-2 text-[15px] font-bold text-ink">
        <AiTag />
        {t('sayIt')}
      </label>
      <form
        className="mt-2.5 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        {dictation.available && (
          <button
            type="button"
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
            aria-label={dictation.listening ? t('listening') : t('speak')}
            aria-pressed={dictation.listening}
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors ${dictation.listening ? 'live-dot bg-rescue text-white' : 'bg-ink text-white'}`}
          >
            <Mic size={22} />
          </button>
        )}
        <input
          id="intake"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFailed(false);
          }}
          placeholder={dictation.listening ? t('listening') : t('sayPlaceholder')}
          autoComplete="off"
          enterKeyHint="go"
          className="field min-w-0 flex-1 !font-medium placeholder:text-ink-3"
        />
        <button type="submit" disabled={!text.trim()} aria-label={t('go')} className="btn btn-primary !min-h-12 shrink-0 !px-3.5">
          <SendHorizontal size={20} className={lang === 'ur' ? '-scale-x-100' : ''} />
        </button>
      </form>
      {failed && (
        <p role="alert" className="mt-2.5 flex items-start gap-2 rounded-xl bg-amber-soft px-3 py-2 text-[14.5px] font-semibold text-ink">
          <TriangleAlert size={16} className="mt-1 shrink-0 text-amber-deep" />
          {t('notUnderstood')}
        </p>
      )}
    </section>
  );
}

function Home({
  onPick, onUnderstood, followUp, onFollowUp, onClearFollowUp,
}: {
  onPick: (b: Bite) => void;
  onUnderstood: (r: { bite: Bite; patients: number; exposure: Exposure | null }) => void;
  followUp: FollowUp | null;
  onFollowUp: (day: number) => void;
  onClearFollowUp: () => void;
}) {
  const { t } = useT();
  return (
    <div className="pt-3">
      <h1 className="text-[36px] font-extrabold tracking-tight text-ink">{t('whatHappened')}</h1>
      <p className="text-[16px] text-ink-2">{t('forHelpers')}</p>

      <div className="mt-5 grid gap-4">
        <BiteTile bite="snake" onPick={onPick} icon={<SnakeGlyph className="h-[68px] w-[68px] shrink-0" />} />
        <BiteTile bite="dog" onPick={onPick} icon={<Dog className="h-[68px] w-[68px] shrink-0" strokeWidth={1.7} />} />
      </div>

      <Intake onUnderstood={onUnderstood} />

      {followUp && <FollowUpCard followUp={followUp} onFind={onFollowUp} onClear={onClearFollowUp} />}

      <p className="mt-5 flex items-start gap-2 text-[14.5px] font-semibold text-ink-2">
        <Check size={17} strokeWidth={3} className="mt-1 shrink-0 text-sign" />
        {t('trust')}
      </p>
      <p className="mt-2 text-[14px] text-ink-3">{t('disclaimer')}</p>

      <BottomBar />
    </div>
  );
}

function VisitList({ day0, done }: { day0: string; done: number[] }) {
  const { t, lang } = useT();
  const visits = pepSchedule(new Date(day0));
  const fmt = (d: Date) => d.toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <ol className="mt-3 grid gap-2">
      {visits.map((v) => {
        const isDone = done.includes(v.day);
        return (
          <li key={v.day} className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 ${isDone ? 'bg-sign-soft' : 'bg-white ring-1 ring-line ring-inset'}`}>
            <span className="flex items-center gap-2.5 font-bold text-ink">
              {isDone ? <CircleCheck size={19} className="text-sign" /> : <Clock size={19} className="text-ink-3" />}
              <span>
                {t('day')} <span className="latin">{v.day}</span>
              </span>
            </span>
            <span className={`text-[14.5px] font-semibold ${isDone ? 'text-sign-deep' : 'text-ink-2'}`}>{isDone ? t('done') : fmt(v.date)}</span>
          </li>
        );
      })}
    </ol>
  );
}

function FollowUpCard({ followUp, onFind, onClear }: { followUp: FollowUp; onFind: (day: number) => void; onClear: () => void }) {
  const { t } = useT();
  const next = nextVisit(pepSchedule(new Date(followUp.day0)), followUp.done);
  return (
    <section className="mt-5 rounded-2xl bg-cold-soft p-4">
      <h2 className="text-[19px] font-extrabold text-ink">{next ? t('nextVisit') : t('pepDone')}</h2>
      <VisitList day0={followUp.day0} done={followUp.done} />
      {next ? (
        <button type="button" onClick={() => onFind(next.day)} className="btn mt-3 w-full bg-cold text-white hover:brightness-95">
          <MapPin size={18} />
          <span className="ur-tight">{t('findVaccine')}</span>
        </button>
      ) : (
        <button type="button" onClick={onClear} className="btn btn-quiet mt-3 w-full">
          <span className="ur-tight">{t('endCourse')}</span>
        </button>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- triage */

function Question({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[18px] font-bold text-ink">{label}</p>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

/** WHO's three kinds of contact, as three plain choices. */
function ExposureChoice({ value, onChange }: { value: Exposure | null; onChange: (v: Exposure) => void }) {
  const { t } = useT();
  const items: { id: Exposure; label: string; sub?: string }[] = [
    { id: 'broken', label: t('expBroken'), sub: t('expBrokenSub') },
    { id: 'scratch', label: t('expScratch') },
    { id: 'touch', label: t('expTouch') },
  ];
  return (
    <div role="radiogroup" className="grid gap-2.5">
      {items.map((item) => {
        const on = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(item.id)}
            className={`flex items-center gap-3 rounded-xl border-[1.5px] px-4 py-3 text-start transition-colors ${on ? 'border-sign bg-sign-tint' : 'border-line bg-white hover:border-ink-3'}`}
          >
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-sign bg-sign text-white' : 'border-ink-3'}`}>{on && <Check size={14} strokeWidth={3.5} />}</span>
            <span className="min-w-0">
              <span className="block text-[17px] font-bold text-ink">{item.label}</span>
              {item.sub && <span className="block text-[14.5px] text-ink-2">{item.sub}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OriginPicker({
  origin, setOrigin, locator, compact = false,
}: {
  origin: Origin | null;
  setOrigin: (o: Origin) => void;
  locator: Locator;
  compact?: boolean;
}) {
  const { t, lang } = useT();
  const locating = locator.status === 'locating';
  const gps = origin?.id === GPS_ID ? origin : null;
  // Name a town only when one is close by; otherwise "near" it would mislead.
  const closest = gps ? nearestZone(gps) : null;
  const near = closest && closest.km <= NEAR_TOWN_KM ? closest.zone.name : null;

  const locateButton = (
    <button
      type="button"
      onClick={locator.locate}
      disabled={locating}
      aria-label={t('locateMe')}
      className={`btn shrink-0 bg-cold text-white hover:brightness-95 disabled:opacity-80 ${compact ? '!min-h-13 !px-3.5' : 'w-full'}`}
    >
      {locating ? <Loader size={19} className="shrink-0 animate-spin" /> : <LocateFixed size={19} className="shrink-0" />}
      {!compact && <span className="ur-tight">{locating ? t('locating') : t('locateMe')}</span>}
    </button>
  );

  return (
    <div>
      <label htmlFor="origin" className={`block font-bold ${compact ? 'text-[14px] text-ink-3' : 'text-[18px] text-ink'}`}>
        {t('whereAreYou')}
      </label>
      {!compact && <div className="mt-2">{locateButton}</div>}
      <div className="mt-2 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <MapPin size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-cold" />
          <select
            id="origin"
            value={origin?.id ?? ''}
            onChange={(e) => {
              const id = e.target.value;
              const place = DEMO_SPOTS.find((x) => x.id === id) ?? TOWNS.find((z) => z.id === id);
              if (!place) return;
              setOrigin({ id: place.id, name: place.name, nameUr: 'nameUr' in place ? place.nameUr : place.name, lat: place.lat, lng: place.lng });
            }}
            className={`field !h-13 !ps-11 ${origin ? '' : 'text-ink-3'}`}
          >
            {!origin && (
              <option value="" disabled>
                {t('chooseWhere')}
              </option>
            )}
            {gps && (
              <option value={GPS_ID}>
                {t('useGps')}
                {near ? ` (${near})` : ''}
              </option>
            )}
            {origin?.id === MAP_ID && <option value={MAP_ID}>{t('onMap')}</option>}
            <optgroup label={t('towns')}>
              {TOWNS.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('examplePlaces')}>
              {DEMO_SPOTS.map((x) => (
                <option key={x.id} value={x.id}>
                  {lang === 'ur' ? x.nameUr : x.name}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        {compact && locateButton}
      </div>
      <LocateMessage status={locator.status} gps={gps} near={near} />
    </div>
  );
}

/** Says what the phone found, how sure it is, and what to do when it found nothing. */
function LocateMessage({ status, gps, near }: { status: LocateStatus; gps: Origin | null; near: string | null }) {
  const { t, lang } = useT();
  const box = 'mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-[14.5px] font-semibold';
  if (gps) {
    const rough = (gps.accuracy ?? 0) > ROUGH_FIX_M;
    return (
      <div role="status" className={`${box} ${rough ? 'bg-amber-soft text-ink' : 'bg-cold-soft text-ink'}`}>
        {rough ? <TriangleAlert size={16} className="mt-1 shrink-0 text-amber-deep" /> : <LocateFixed size={16} className="mt-1 shrink-0 text-cold" />}
        <span>
          {near ? t('foundNear', { place: near, acc: distanceText(gps.accuracy ?? 0, lang) }) : t('foundAt', { acc: distanceText(gps.accuracy ?? 0, lang) })}
          {rough && <span className="block">{t('roughFix')}</span>}
          {status === 'locating' && <span className="block font-normal text-ink-2">{t('refining')}</span>}
        </span>
      </div>
    );
  }
  if (status === 'locating') {
    return (
      <p role="status" className={`${box} bg-page text-ink-2`}>
        <Loader size={16} className="mt-1 shrink-0 animate-spin" />
        {t('locating')}
      </p>
    );
  }
  if (status === 'denied' || status === 'failed' || status === 'outside') {
    return (
      <p role="alert" className={`${box} bg-amber-soft text-ink`}>
        <TriangleAlert size={16} className="mt-1 shrink-0 text-amber-deep" />
        {status === 'denied' ? t('gpsDenied') : status === 'outside' ? t('outside') : t('gpsFailed')}
      </p>
    );
  }
  return null;
}

function Triage(props: {
  bite: Bite;
  patients: number;
  setPatients: (n: number) => void;
  exposure: Exposure | null;
  setExposure: (v: Exposure) => void;
  origin: Origin | null;
  setOrigin: (o: Origin) => void;
  locator: Locator;
  ai: { count: boolean; exposure: boolean } | null;
  onNext: () => void;
}) {
  const { t, lang } = useT();
  const { bite, patients, setPatients, ai } = props;
  const filled = ai ? [t('aiWhatBite'), ...(ai.count ? [t('aiWhatCount')] : []), ...(ai.exposure ? [t('aiWhatExposure')] : [])] : [];
  const round = 'grid h-14 w-14 shrink-0 place-items-center rounded-full transition-colors';
  return (
    <div className="grid gap-6 pt-3">
      <h1 className="flex items-center gap-3 text-[30px] font-extrabold tracking-tight text-ink">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sign text-white">
          {bite === 'snake' ? <SnakeGlyph className="h-8 w-8" /> : <Dog className="h-8 w-8" strokeWidth={1.8} />}
        </span>
        {t(bite)}
      </h1>

      {ai && (
        <p role="status" className="-mt-2 flex items-start gap-2.5 rounded-xl bg-cold-soft px-3.5 py-2.5 text-[15px] font-semibold text-ink">
          <span className="mt-1">
            <AiTag />
          </span>
          <span>
            {t('aiFilled', { what: filled.join(lang === 'ur' ? '، ' : ', ') })}
            {bite === 'dog' && !ai.exposure && <span className="block">{t('aiAskExposure')}</span>}
          </span>
        </p>
      )}

      <Question label={t('howMany')}>
        <div dir="ltr" className="flex items-center justify-between gap-4 rounded-2xl bg-page p-2 ring-1 ring-line ring-inset">
          <button type="button" onClick={() => setPatients(Math.max(1, patients - 1))} disabled={patients <= 1} aria-label="-" className={`${round} border-[1.5px] border-ink bg-white text-ink disabled:border-line disabled:text-none`}>
            <Minus size={22} strokeWidth={3} />
          </button>
          <span className="latin flex items-center gap-2.5 text-[40px] leading-none font-extrabold tabular-nums">
            <Users size={24} className="text-ink-3" />
            {patients}
          </span>
          <button type="button" onClick={() => setPatients(Math.min(MAX_GROUP, patients + 1))} disabled={patients >= MAX_GROUP} aria-label="+" className={`${round} bg-ink text-white disabled:bg-line`}>
            <Plus size={22} strokeWidth={3} />
          </button>
        </div>
        {patients >= MAX_GROUP && (
          <a href="tel:1122" role="alert" className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-rescue-soft px-3.5 py-2.5 text-[15.5px] font-bold text-rescue-deep">
            <Phone size={18} className="shrink-0" />
            {t('bigGroup')}
          </a>
        )}
      </Question>

      {bite === 'dog' && (
        <Question label={t('exposureQ')}>
          <ExposureChoice value={props.exposure} onChange={props.setExposure} />
          {props.exposure == null && <p className="mt-2 px-1 text-[14.5px] text-ink-2">{t('exposureUnsure')}</p>}
        </Question>
      )}

      <OriginPicker origin={props.origin} setOrigin={props.setOrigin} locator={props.locator} />

      <BottomBar primary={{ label: t('showAid'), onClick: props.onNext }} />
    </div>
  );
}

/* ------------------------------------------------------------- first aid */

function FirstAid({ bite, category, onNext }: { bite: Bite; category: 2 | 3 | null; onNext: () => void }) {
  const { t, lang } = useT();
  const aid = FIRST_AID[bite];
  const speech = useSpeech(lang);
  const need = bite === 'snake' ? t('needSnake') : category === 3 ? t('needDog3') : t('needDog2');

  return (
    <div className="pt-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[30px] font-extrabold tracking-tight text-ink">{t('doNow')}</h1>
        {speech.available && (
          <button
            type="button"
            onClick={() => (speech.speaking ? speech.stop() : speech.speak([...aid.do.map((s) => s[lang]), t('doNot'), ...aid.dont.map((s) => s[lang])]))}
            className="btn btn-quiet !min-h-11 !rounded-full !px-4"
          >
            {speech.speaking ? <VolumeX size={18} /> : <Volume2 size={18} />}
            <span className="ur-tight">{speech.speaking ? t('stop') : t('listen')}</span>
          </button>
        )}
      </div>

      <ol className="mt-4 grid gap-1">
        {aid.do.map((s, i) => (
          <li key={i} className="flex gap-3.5 rounded-2xl px-1 py-2">
            <span className="latin mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sign text-[17px] font-extrabold text-white">{i + 1}</span>
            <span className="text-[18.5px] font-semibold text-ink">{s[lang]}</span>
          </li>
        ))}
      </ol>

      <section className="mt-5 rounded-2xl bg-rescue-soft p-4">
        <h2 className="text-[21px] font-extrabold text-rescue-deep">{t('doNot')}</h2>
        <ul className="mt-2 grid gap-2">
          {aid.dont.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-1.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-rescue text-white">
                <X size={14} strokeWidth={3.5} />
              </span>
              <span className="text-[17px] text-ink">{s[lang]}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-4 rounded-2xl bg-sign-tint px-4 py-3 text-[16px] font-semibold text-sign-deep ring-1 ring-sign-soft ring-inset">{need}</p>

      <p className="latin mt-4 text-[12px] text-ink-3" dir="ltr">
        {t('source')}: {aid.source}
      </p>

      <BottomBar primary={{ label: t('findMedicine'), onClick: onNext, icon: <MapPin size={20} className="shrink-0" /> }} />
    </div>
  );
}

/** WHO category I: the skin was not broken, so washing is the whole treatment. */
function NoVaccine({ onTreatAsScratch, onRestart }: { onTreatAsScratch: () => void; onRestart: () => void }) {
  const { t, lang } = useT();
  return (
    <div className="pt-3">
      <h1 className="text-[28px] font-extrabold tracking-tight text-ink">{t('noVaccineTitle')}</h1>
      <ol className="mt-4 grid gap-1">
        {NO_VACCINE_NEEDED.map((s, i) => (
          <li key={i} className="flex gap-3.5 rounded-2xl px-1 py-2">
            <span className="latin mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sign text-[17px] font-extrabold text-white">{i + 1}</span>
            <span className="text-[18.5px] font-semibold text-ink">{s[lang]}</span>
          </li>
        ))}
      </ol>
      <button type="button" onClick={onTreatAsScratch} className="btn btn-quiet mt-5 w-full">
        <span className="ur-tight">{t('treatAsScratch')}</span>
      </button>
      <p className="latin mt-4 text-[12px] text-ink-3" dir="ltr">
        {t('source')}: {FIRST_AID.dog.source}
      </p>
      <BottomBar primary={{ label: t('startOver'), onClick: onRestart }} />
    </div>
  );
}

/* ----------------------------------------------------------------- where */

function SignCard({ facility, minutes, label, tone = 'green' }: { facility: Facility; minutes: number; label: string; tone?: 'green' | 'blue' }) {
  const { t, lang } = useT();
  return (
    <div className={`sign ${tone === 'blue' ? 'sign--blue' : ''}`}>
      {/* Like a road sign: the direction and the distance on top, the destination in both scripts below. */}
      <div className="flex items-start justify-between gap-4">
        <p className="flex items-center gap-2 pt-1.5 text-[15px] font-semibold opacity-95">
          <Navigation size={16} className="shrink-0" />
          {label}
        </p>
        <p className="shrink-0 leading-none">
          <span className="latin text-[50px] font-extrabold tracking-tight tabular-nums">{Math.round(minutes)}</span>
          <span className="ms-1.5 text-lg font-bold" lang={lang}>
            {t('minutes')}
          </span>
        </p>
      </div>
      <p lang="ur" dir="rtl" className={`ur-tight mt-1 text-[24px] font-bold ${lang === 'ur' ? 'text-right' : 'text-left'}`}>
        {facility.nameUr}
      </p>
      <p className="latin text-[17px] font-semibold opacity-95">{facility.name}</p>
    </div>
  );
}

function PlaceRow({ name, sub, minutes, tone, onClick }: { name: string; sub: ReactNode; minutes: number; tone: 'ok' | 'blocked'; onClick?: () => void }) {
  const { t } = useT();
  const body = (
    <>
      <span className="min-w-0">
        <span className={`block font-bold ${tone === 'ok' ? 'text-ink' : 'text-ink-2'}`}>{name}</span>
        <span className={`flex items-center gap-1.5 text-[14.5px] ${tone === 'ok' ? 'text-ink-2' : 'font-semibold text-rescue-deep'}`}>{sub}</span>
      </span>
      <span className={`shrink-0 text-[21px] font-extrabold ${tone === 'ok' ? 'text-ink' : 'text-ink-3'}`}>
        <span className="latin tabular-nums">{Math.round(minutes)}</span> <span className="text-[14px] font-bold">{t('minutes')}</span>
      </span>
    </>
  );
  const frame = 'flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-start';
  return onClick ? (
    <button type="button" onClick={onClick} className={`${frame} border-[1.5px] border-line bg-white transition-colors hover:border-sign`}>
      {body}
    </button>
  ) : (
    <div className={`${frame} bg-page`}>{body}</div>
  );
}

/** Where the person has not said where they are yet: ask, and show nothing that pretends to know. */
function ChooseOrigin({ setOrigin, locator }: { setOrigin: (o: Origin) => void; locator: Locator }) {
  const { t } = useT();
  return (
    <div className="grid gap-4 pt-3">
      <h1 className="text-[28px] font-extrabold tracking-tight text-ink">{t('stepWhere')}</h1>
      <p className="rounded-2xl bg-cold-soft px-4 py-3 text-[16px] font-semibold text-ink">{t('needPlace')}</p>
      <OriginPicker origin={null} setOrigin={setOrigin} locator={locator} />
      <BottomBar />
    </div>
  );
}

function Where({
  bite, patients, category, origin, setOrigin, locator, notice, avoid, onGo,
}: {
  bite: Bite;
  patients: number;
  category: 2 | 3 | null;
  origin: Origin;
  setOrigin: (o: Origin) => void;
  locator: Locator;
  notice: 'redirected' | null;
  avoid: string[];
  onGo: (facility: Facility, travelMin: number, category: 2 | 3 | null) => void;
}) {
  const { t, lang, reason, block } = useT();
  const world = useStore((s) => s.world);
  const hour = useHour();
  const now = useNow();

  // Offline estimate first, so something useful shows at once; real road times replace it if the network answers.
  const [travel, setTravel] = useState(() => ({ byRoad: false, min: travelFromPoint(origin) }));
  useEffect(() => {
    let live = true;
    setTravel({ byRoad: false, min: travelFromPoint(origin) });
    void fetchRoadTimes(origin).then((min) => {
      if (live && min) setTravel({ byRoad: true, min });
    });
    return () => {
      live = false;
    };
  }, [origin.lat, origin.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = useMemo(
    () =>
      rankFacilities({
        bite, patients, category, facilities: FACILITIES.filter((f) => !avoid.includes(f.id)), states: world.states, holds: world.holds, now, hour,
        travelMin: travel.min, betweenMin: facilityToFacilityMin, usePerDay,
      }),
    [bite, patients, category, world, now, hour, travel, avoid],
  );

  const best = result.options[0] as Option | undefined;
  const others = result.options.slice(1, 3);
  const closerBlocked: Blocked[] = best ? result.blocked.filter((b) => b.travelMin < best.travelMin).slice(0, 4) : result.blocked.slice(0, 4);
  const vaccineOnly = result.vaccineOnly;

  // Tell the helper when the answer changed under them because a facility's state changed,
  // and only then: picking another location or getting better travel times is not news.
  const question = `${origin.lat},${origin.lng}|${bite}|${patients}|${category}`;
  const last = useRef<{ question: string; best: string | undefined; states: typeof world.states } | null>(null);
  const [changed, setChanged] = useState(false);
  const bestId = best?.facility.id;
  useEffect(() => {
    const prev = last.current;
    last.current = { question, best: bestId, states: world.states };
    if (prev && prev.question === question && prev.states !== world.states && prev.best !== bestId) setChanged(true);
    else if (prev && prev.question !== question) setChanged(false);
  }, [question, bestId, world.states]);
  useEffect(() => {
    if (!changed) return;
    const timer = window.setTimeout(() => setChanged(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [changed]);

  const target = best?.facility ?? result.fallback?.facility;
  const [route, setRoute] = useState<[number, number][] | null>(null);
  useEffect(() => {
    setRoute(null);
    if (!target) return;
    let live = true;
    void fetchRoute(origin, target).then((line) => {
      if (live) setRoute(line);
    });
    return () => {
      live = false;
    };
  }, [origin.lat, origin.lng, target?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const helpPoint = HELP_POINTS.find((h) => h.kind === 'motorway' && haversineKm(origin, h) <= HELP_POINT_RADIUS_KM);

  const dots: MapDot[] = [
    ...closerBlocked.map((b) => ({ ...b.facility, id: `b-${b.facility.id}`, label: `${b.facility.name}: ${block(b.why, b.med)}`, color: '#ffffff', ring: '#e11d48', radius: 6 })),
    ...others.map((o) => ({ ...o.facility, id: `o-${o.facility.id}`, label: `${o.facility.name}, ${Math.round(o.travelMin)} min`, color: '#6d6af8', radius: 7 })),
    ...(target ? [{ ...target, id: `t-${target.id}`, label: target.name, color: '#4f46e5', radius: 12, ringWidth: 3.5, permanent: true }] : []),
    { id: 'you', lat: origin.lat, lng: origin.lng, label: lang === 'ur' ? origin.nameUr : origin.name, color: '#0891b2', radius: 8, ringWidth: 3 },
  ];
  const lines: MapLine[] = target
    ? [{ id: `r-${target.id}-${route ? 'road' : 'straight'}`, points: route ?? [[origin.lat, origin.lng], [target.lat, target.lng]], color: '#4f46e5', dashed: !route, animate: !!route }]
    : [];

  return (
    <div className="grid gap-4 pt-2">
      <OriginPicker origin={origin} setOrigin={setOrigin} locator={locator} compact />

      {notice === 'redirected' && <p className="rounded-2xl bg-sign-tint px-4 py-3 text-[15px] font-semibold text-sign-deep ring-1 ring-sign-soft ring-inset">{t('redirected')}</p>}
      {changed && (
        <p className="flash flex items-center gap-2.5 rounded-2xl bg-amber-soft px-4 py-3 text-[15.5px] font-bold text-ink" role="status">
          <span className="live-dot h-2.5 w-2.5 shrink-0 rounded-full bg-amber" />
          {t('routeChanged')}
        </p>
      )}
      {helpPoint && <p className="sign sign--blue text-[15px] font-semibold">{t('motorway', { exit: (lang === 'ur' ? helpPoint.exitUr : helpPoint.exit) ?? '' })}</p>}

      {best ? (
        <section key={best.facility.id} className="enter grid gap-3">
          <SignCard facility={best.facility} minutes={best.travelMin} label={t('goHere')} />

          <ul className="grid gap-1.5 px-1">
            {best.reasons.map((r) => {
              const warn = r === 'stale' || r === 'last_units' || r === 'one_report' || r === 'recheck';
              return (
                <li key={r} className="flex items-start gap-2.5 text-[16px] text-ink">
                  {warn ? <TriangleAlert size={18} className="mt-1 shrink-0 text-amber-deep" /> : <Check size={18} strokeWidth={3} className="mt-1 shrink-0 text-sign" />}
                  <span className={warn ? 'font-bold' : ''}>{reason(r, best.ageHours)}</span>
                </li>
              );
            })}
          </ul>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[13.5px] text-ink-3">
            <AiTag />
            <span>
              <span className="latin font-bold text-ink-2">{Math.round(best.confidence * 100)}%</span> {t('chanceThere')}
            </span>
            <span className="text-line">|</span>
            <span>{travel.byRoad ? t('roadTimes') : t('estTimes')}</span>
          </p>

          {best.callFirst &&
            (best.facility.phone ? (
              <a href={`tel:${best.facility.phone.replace(/\s/g, '')}`} className="btn bg-amber-soft text-ink ring-1 ring-amber ring-inset">
                <Phone size={18} />
                <span className="ur-tight">{t('callToCheck')}</span>
              </a>
            ) : (
              <p className="flex items-start gap-2.5 rounded-xl bg-amber-soft px-3.5 py-2.5 text-[15px] font-semibold text-ink">
                <Phone size={17} className="mt-1 shrink-0 text-amber-deep" />
                {t('noPhone')}
              </p>
            ))}
        </section>
      ) : result.split ? (
        <section className="rounded-2xl bg-amber-soft p-4">
          <p className="text-[17px] font-bold text-ink">{t('splitTitle')}</p>
          <ul className="mt-3 grid gap-2">
            {result.split.map((p) => (
              <li key={p.facility.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block font-bold">{lang === 'ur' ? p.facility.nameUr : p.facility.name}</span>
                  <span className="text-[14.5px] text-ink-2">
                    <span className="latin">{p.patients}</span> {t('people')}
                  </span>
                </span>
                <span className="shrink-0 text-xl font-extrabold">
                  <span className="latin">{Math.round(p.travelMin)}</span> <span className="text-sm font-bold">{t('minutes')}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="grid gap-3">
          <div className="rounded-2xl bg-rescue-soft p-4">
            <p className="text-[18px] font-bold text-rescue-deep">{t('nothing')}</p>
            <p className="mt-1 text-[16px] text-ink">{t('nothingDo')}</p>
          </div>
          {result.fallback && <SignCard facility={result.fallback.facility} minutes={result.fallback.travelMin} label={t('goHere')} tone="blue" />}
        </section>
      )}

      {vaccineOnly && (
        <section className="rounded-2xl bg-cold-soft p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-bold text-cold">{t('vaccineOnlyTitle')}</p>
              <p className="text-[18px] font-extrabold text-ink">{lang === 'ur' ? vaccineOnly.facility.nameUr : vaccineOnly.facility.name}</p>
            </div>
            <p className="shrink-0 text-[24px] leading-none font-extrabold text-ink">
              <span className="latin tabular-nums">{Math.round(vaccineOnly.travelMin)}</span> <span className="text-[14px] font-bold">{t('minutes')}</span>
            </p>
          </div>
          <p className="mt-2 text-[15px] text-ink-2">{t('vaccineOnlyBody')}</p>
          <button type="button" onClick={() => onGo(vaccineOnly.facility, vaccineOnly.travelMin, 2)} className="btn mt-3 w-full bg-cold text-white hover:brightness-95">
            <span className="ur-tight">{t('goVaccineOnly')}</span>
          </button>
        </section>
      )}

      <div>
        <Suspense fallback={<div className="h-56 rounded-2xl bg-page ring-1 ring-line" />}>
          <RegionMap
            dots={dots}
          lines={lines}
          fit={target ? [origin, target] : [origin]}
          fitKey={`${origin.lat},${origin.lng},${target?.id}`}
          className="h-56 rounded-2xl ring-1 ring-line"
            onPick={(p) => setOrigin({ id: MAP_ID, name: 'Point chosen on the map', nameUr: 'نقشے پر چنی ہوئی جگہ', ...p })}
          />
        </Suspense>
        <p className="mt-1.5 px-1 text-[13px] text-ink-3">{t('tapMap')}</p>
      </div>

      {others.length > 0 && (
        <section>
          <h2 className="px-1 text-[15px] font-bold text-ink-3">{t('otherPlaces')}</h2>
          <ul className="mt-2 grid gap-2">
            {others.map((o) => (
              <li key={o.facility.id}>
                <PlaceRow
                  name={lang === 'ur' ? o.facility.nameUr : o.facility.name}
                  sub={reason(o.reported ? 'one_report' : o.recheck ? 'recheck' : o.reasons.includes('patient_confirmed') ? 'patient_confirmed' : o.stale ? 'stale' : 'fresh', o.ageHours)}
                  minutes={o.travelMin}
                  tone="ok"
                  onClick={() => onGo(o.facility, o.travelMin, category)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {closerBlocked.length > 0 && (
        <section>
          <h2 className="px-1 text-[15px] font-bold text-ink-3">{t('cantTreat')}</h2>
          <ul className="mt-2 grid gap-2">
            {closerBlocked.map((b) => (
              <li key={b.facility.id}>
                <PlaceRow
                  name={lang === 'ur' ? b.facility.nameUr : b.facility.name}
                  sub={
                    <>
                      <X size={14} strokeWidth={3.5} className="shrink-0" />
                      {block(b.why, b.med)}
                    </>
                  }
                  minutes={b.travelMin}
                  tone="blocked"
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <BottomBar primary={best ? { label: t('weAreGoing'), onClick: () => onGo(best.facility, best.travelMin, category) } : undefined} />
    </div>
  );
}

/* --------------------------------------------------------------- journey */

function StatusLine({ state, children }: { state: 'done' | 'waiting' | 'warn'; children: ReactNode }) {
  const dot =
    state === 'done' ? 'bg-sign text-white' : state === 'warn' ? 'bg-amber text-ink' : 'bg-white text-ink-3 ring-1 ring-line ring-inset';
  return (
    <li className="flex items-start gap-3">
      <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${dot}`}>
        {state === 'done' ? <Check size={16} strokeWidth={3.2} /> : state === 'warn' ? <Clock size={15} /> : <Loader size={15} className="animate-spin [animation-duration:2.4s]" />}
      </span>
      <span className={`text-[16.5px] ${state === 'waiting' ? 'font-semibold text-ink-3' : 'font-bold text-ink'}`}>{children}</span>
    </li>
  );
}

function Journey({
  caseId, facility, travelMin, bite, category, onTreated, onTurnedAway, onReroute,
}: {
  caseId: string;
  facility: Facility;
  travelMin: number;
  bite: Bite;
  category: 2 | 3 | null;
  onTreated: () => void;
  onTurnedAway: () => void;
  onReroute: () => void;
}) {
  const { t, med, block } = useT();
  const online = useOnline();
  const link = useLink();
  const consoleHere = useConsoleOnThisDevice();
  // Give a console on this device a moment to answer before saying nobody heard.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(true), 1500);
    return () => window.clearTimeout(id);
  }, []);
  const c = useStore((s) => s.world.cases.find((x) => x.id === caseId));
  const hold = useStore((s) => s.world.holds.find((h) => h.caseId === caseId));
  const facilityState = useStore((s) => s.world.states[facility.id]);
  const resolveCase = useStore((s) => s.resolveCase);
  const now = useNow(20_000);
  const hour = useHour();
  // Checked live as well as from the case flag, so a day clinic closing on the way also warns.
  const blockedNow = facilityState ? cannotTreatNow(facility, facilityState, hour) : null;
  const warning = c?.flag === 'hold_released' ? 'holdLost' : c?.flag === 'cannot_treat' || blockedNow ? 'cannotTreatNow' : null;
  // The hospital has heard only if the message really left this phone: through a live room, or to
  // a console open on this same device. Anything else must say plainly that nobody was told.
  // A save still on its way counts as "reaching", not "nobody was told".
  const roomLive = !!link.room && link.status === 'live' && !link.unsent && !link.pending;
  const told = online && (roomLive || consoleHere);
  const reaching = online && !told && (!settled || (!!link.room && (link.status === 'connecting' || link.pending)));
  const [arrived, setArrived] = useState(false);
  const askRef = useRef<HTMLDivElement>(null);

  // Staff can close the case from their side; follow them.
  const status = c?.status;
  useEffect(() => {
    if (status === 'treated') onTreated();
    else if (status === 'turned_away') onTurnedAway();
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (arrived) askRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [arrived]);

  const meds: Med[] = bite === 'snake' ? ['asv'] : category === 3 ? ['arv', 'rig'] : ['arv'];
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${facility.lat},${facility.lng}&travelmode=driving`;
  const shareText = `${facility.name} / ${facility.nameUr}\n${meds.map((m) => med(m)).join(' + ')}: ${t('goHere')} (${Math.round(travelMin)} min)\n${mapsUrl}\nBiteLine (demo)`;

  return (
    <div className="grid gap-4 pt-2">
      <SignCard facility={facility} minutes={travelMin} label={t('goHere')} />

      {warning ? (
        <div role="alert" className="rounded-2xl bg-rescue-soft p-4">
          <p className="flex items-start gap-2.5 text-[17px] font-bold text-rescue-deep">
            <TriangleAlert size={20} className="mt-1 shrink-0" />
            {t(warning)}
          </p>
          {warning === 'cannotTreatNow' && blockedNow && <p className="mt-1 ps-[30px] text-[15px] font-semibold text-rescue-deep">{block(blockedNow)}</p>}
          <button type="button" onClick={onReroute} className="btn btn-danger mt-3 w-full">
            <span className="ur-tight">{t('seeOptions')}</span>
          </button>
        </div>
      ) : told ? (
        <ul className="grid gap-3 rounded-2xl bg-sign-tint p-4 ring-1 ring-sign-soft ring-inset">
          <StatusLine state="done">{t('headsUp')}</StatusLine>
          {hold && (hold.expiresAt > now ? <StatusLine state="done">{t('held', { time: formatClock(hold.expiresAt) })}</StatusLine> : <StatusLine state="warn">{t('holdEnded')}</StatusLine>)}
          <StatusLine state={status === 'ack' ? 'done' : 'waiting'}>{status === 'ack' ? t('ready') : t('waitingConfirm')}</StatusLine>
        </ul>
      ) : reaching ? (
        <ul className="grid gap-3 rounded-2xl bg-page p-4 ring-1 ring-line ring-inset">
          <StatusLine state="waiting">{t('reaching')}</StatusLine>
        </ul>
      ) : (
        <div role="alert" className="rounded-2xl bg-rescue-soft p-4">
          <p className="flex items-start gap-2.5 text-[17px] font-bold text-rescue-deep">
            {online ? <TriangleAlert size={20} className="mt-1 shrink-0" /> : <WifiOff size={20} className="mt-1 shrink-0" />}
            {online ? t('notToldUnlinked') : t('notToldOffline')}
          </p>
          <a href="tel:1122" className="btn btn-danger mt-3 w-full">
            <Phone size={18} />
            <span className="ur-tight">{t('call1122')}</span>
          </a>
        </div>
      )}

      <div className="grid gap-2.5">
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-dark">
          <Navigation size={19} />
          <span className="ur-tight">{t('openMaps')}</span>
        </a>
        {/* Sending the destination by message is how a helper reaches a family with no smartphone. */}
        <div className={`grid gap-2.5 ${facility.phone ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className="btn btn-quiet !px-2 !text-[15px]">
            <MessageCircle size={18} className="shrink-0" />
            <span className="ur-tight">{t('whatsapp')}</span>
          </a>
          <a href={`sms:?&body=${encodeURIComponent(shareText)}`} className="btn btn-quiet !px-2 !text-[15px]">
            <MessageSquareText size={18} className="shrink-0" />
            <span className="ur-tight">{t('sms')}</span>
          </a>
          {facility.phone && (
            <a href={`tel:${facility.phone.replace(/\s/g, '')}`} className="btn btn-quiet !px-2 !text-[15px]">
              <Phone size={18} className="shrink-0" />
              <span className="ur-tight">{t('callHospital')}</span>
            </a>
          )}
        </div>
      </div>

      <p className="px-1 text-[15px] text-ink-2">{t('keepAid')}</p>

      {!arrived && (
        <button type="button" onClick={onReroute} className="btn btn-quiet w-full">
          <X size={18} className="shrink-0" />
          <span className="ur-tight">{t('cancelTrip')}</span>
        </button>
      )}

      {arrived && (
        <div ref={askRef} className="enter rounded-2xl border-[1.5px] border-ink p-4">
          <p className="text-[20px] font-extrabold text-ink">{t('gotIt')}</p>
          <div className="mt-3 grid gap-2.5">
            <button type="button" onClick={() => resolveCase(caseId, 'treated')} className="btn btn-lg btn-primary">
              <Check size={20} strokeWidth={3} />
              <span className="ur-tight">{t('gotYes')}</span>
            </button>
            <button type="button" onClick={() => resolveCase(caseId, 'turned_away')} className="btn btn-lg bg-white text-rescue-deep ring-[1.5px] ring-rescue ring-inset hover:bg-rescue-soft">
              <X size={20} strokeWidth={3} />
              <span className="ur-tight">{t('gotNo')}</span>
            </button>
          </div>
        </div>
      )}

      <BottomBar primary={arrived ? undefined : { label: t('arrived'), onClick: () => setArrived(true) }} />
    </div>
  );
}

/* ------------------------------------------------------------------ done */

function Done({ bite, onRestart }: { bite: Bite; onRestart: () => void }) {
  const { t, lang } = useT();
  const followUp = useStore((s) => s.followUp);
  const remaining = followUp ? pepSchedule(new Date(followUp.day0)).filter((v) => !followUp.done.includes(v.day)) : [];

  const downloadCalendar = () => {
    const blob = new Blob([toICS(remaining, lang)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'biteline-rabies-visits.ics';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="grid gap-4 pt-4">
      <div className="sign grid place-items-center gap-1 py-8 text-center">
        <CircleCheck size={60} strokeWidth={1.7} />
        <h1 className="text-[30px] font-extrabold">{t('treated')}</h1>
        <p className="px-4 text-[16px] font-semibold opacity-90">{t('thanks')}</p>
      </div>

      {bite === 'dog' && followUp && (
        <section className="rounded-2xl bg-cold-soft p-4">
          <h2 className="text-[19px] font-extrabold text-ink">{remaining.length === 2 ? t('pepTitle') : remaining.length === 1 ? t('pepOneLeft') : t('pepDone')}</h2>
          <VisitList day0={followUp.day0} done={followUp.done} />
          {remaining.length > 0 && (
            <>
              <div className="mt-3 grid gap-2.5">
                <button type="button" onClick={downloadCalendar} className="btn bg-cold text-white hover:brightness-95">
                  <CalendarPlus size={18} />
                  <span className="ur-tight">{t('addCalendar')}</span>
                </button>
                <a href={`sms:?&body=${encodeURIComponent(visitsAsText(remaining, lang))}`} className="btn btn-quiet">
                  <MessageSquareText size={18} />
                  <span className="ur-tight">{t('smsDates')}</span>
                </a>
              </div>
              <p className="mt-3 text-[15px] text-ink-2">{t('pepNote')}</p>
            </>
          )}
        </section>
      )}

      <BottomBar primary={{ label: t('startOver'), onClick: onRestart }} />
    </div>
  );
}

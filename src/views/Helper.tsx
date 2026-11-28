import {
  ArrowLeft, ArrowRight, CalendarPlus, Check, CircleCheck, Clock, Dog, MapPin, MessageCircle, Minus, Navigation, Phone, Plus, TriangleAlert, Users,
  Volume2, VolumeX, WifiOff, X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HELP_POINT_RADIUS_KM } from '../core/constants';
import { FIRST_AID } from '../core/firstAid';
import { facilityToFacilityMin, fetchRoadTimes, fetchRoute, haversineKm, regionContains, travelFromPoint } from '../core/geo';
import { exposureCategory, nextVisit, pepSchedule, toICS } from '../core/rabies';
import { rankFacilities, type Blocked, type Option } from '../core/ranking';
import type { Bite, Facility, LatLng, Med } from '../core/types';
import { DEMO_SPOTS, FACILITIES, HELP_POINTS } from '../data/places';
import { formatClock, useT } from '../i18n';
import { useHour, useNow, useOnline, useStore } from '../store';
import { BrandMark, DemoStrip, SnakeGlyph } from '../ui/bits';
import RegionMap, { type MapDot, type MapLine } from '../ui/RegionMap';

type Step = 'home' | 'triage' | 'aid' | 'where' | 'journey' | 'done';

interface Origin extends LatLng {
  id: string;
  name: string;
  nameUr: string;
}

const GPS_ID = 'gps';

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

export default function Helper() {
  const { t, lang } = useT();
  const setLang = useStore((s) => s.setLang);
  const followUp = useStore((s) => s.followUp);
  const setFollowUp = useStore((s) => s.setFollowUp);
  const online = useOnline();

  const [step, setStep] = useState<Step>('home');
  const [bite, setBite] = useState<Bite>('snake');
  const [patients, setPatients] = useState(1);
  const [skinBroken, setSkinBroken] = useState(true);
  const [headOrNeck, setHeadOrNeck] = useState(false);
  const [origin, setOrigin] = useState<Origin>(DEMO_SPOTS[0]);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ facility: Facility; travelMin: number } | null>(null);
  /** Set when this trip is visit 2 or 3 of a rabies course already started. */
  const [visitDay, setVisitDay] = useState<number | null>(null);
  const [notice, setNotice] = useState<'redirected' | null>(null);

  // Every step starts at the top of the screen.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  const category: 2 | 3 | null = bite === 'dog' ? (visitDay != null ? 2 : exposureCategory({ skinBroken, headOrNeck })) : null;

  const begin = (b: Bite) => {
    setBite(b);
    setPatients(1);
    setVisitDay(null);
    setNotice(null);
    setStep('triage');
  };

  const restart = () => {
    setCaseId(null);
    setChosen(null);
    setVisitDay(null);
    setNotice(null);
    setStep('home');
  };

  const back: Partial<Record<Step, Step>> = { triage: 'home', aid: 'triage', where: visitDay != null ? 'home' : 'aid' };
  const BackIcon = lang === 'ur' ? ArrowRight : ArrowLeft;

  return (
    <div lang={lang} dir={lang === 'ur' ? 'rtl' : 'ltr'} className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-white shadow-[0_0_0_1px_var(--color-line)]">
      <DemoStrip>{t('demoData')}</DemoStrip>
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          {back[step] ? (
            <button type="button" onClick={() => setStep(back[step]!)} className="-ms-2 grid h-11 w-11 place-items-center rounded-full text-ink active:bg-page" aria-label={t('back')}>
              <BackIcon size={24} />
            </button>
          ) : (
            <BrandMark size={32} />
          )}
          <span className="latin text-lg font-extrabold tracking-tight">BiteLine</span>
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === 'ur' ? 'en' : 'ur')}
          className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-ink active:bg-page"
          lang={lang === 'ur' ? 'en' : 'ur'}
        >
          {lang === 'ur' ? <span className="latin">English</span> : 'اردو'}
        </button>
      </header>

      {!online && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm text-ink-2">
          <WifiOff size={16} className="shrink-0" />
          {t('offline')}
        </div>
      )}

      <main className="flex-1 px-4 pb-28">
        {step === 'home' && (
          <Home
            onPick={begin}
            followUp={followUp}
            onFollowUp={(day) => {
              setBite('dog');
              setPatients(1);
              setVisitDay(day);
              setNotice(null);
              setStep('where');
            }}
            onClearFollowUp={() => setFollowUp(null)}
          />
        )}
        {step === 'triage' && (
          <Triage
            bite={bite}
            patients={patients}
            setPatients={setPatients}
            skinBroken={skinBroken}
            setSkinBroken={setSkinBroken}
            headOrNeck={headOrNeck}
            setHeadOrNeck={setHeadOrNeck}
            origin={origin}
            setOrigin={setOrigin}
            onNext={() => setStep('aid')}
          />
        )}
        {step === 'aid' && <FirstAid bite={bite} category={category} onNext={() => setStep('where')} />}
        {step === 'where' && (
          <Where
            bite={bite}
            patients={patients}
            category={category}
            origin={origin}
            setOrigin={setOrigin}
            notice={notice}
            onGo={(option) => {
              const c = useStore.getState().startJourney({ facilityId: option.facility.id, bite, patients, category, etaMin: Math.round(option.travelMin) });
              setCaseId(c.id);
              setChosen({ facility: option.facility, travelMin: option.travelMin });
              setNotice(null);
              setStep('journey');
            }}
          />
        )}
        {step === 'journey' && caseId && chosen && (
          <Journey
            caseId={caseId}
            facility={chosen.facility}
            travelMin={chosen.travelMin}
            bite={bite}
            category={category}
            onTreated={() => {
              if (bite === 'dog') {
                if (visitDay != null && followUp) setFollowUp({ ...followUp, done: [...new Set([...followUp.done, visitDay])] });
                else setFollowUp({ day0: new Date().toISOString(), done: [0] });
              }
              setStep('done');
            }}
            onTurnedAway={() => {
              setCaseId(null);
              setChosen(null);
              setNotice('redirected');
              setStep('where');
            }}
            onReroute={() => {
              setCaseId(null);
              setChosen(null);
              setStep('where');
            }}
          />
        )}
        {step === 'done' && <Done bite={bite} onRestart={restart} />}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[480px] border-t border-line bg-white/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur">
        <a href="tel:1122" className="flex h-14 items-center justify-center gap-3 rounded-xl bg-rescue text-lg font-bold text-white active:bg-rescue-deep">
          <Phone size={22} strokeWidth={2.6} />
          <span className="ur-tight">{t('call1122')}</span>
        </a>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ home */

function Home({
  onPick, followUp, onFollowUp, onClearFollowUp,
}: {
  onPick: (b: Bite) => void;
  followUp: ReturnType<typeof useStore.getState>['followUp'];
  onFollowUp: (day: number) => void;
  onClearFollowUp: () => void;
}) {
  const { t } = useT();
  return (
    <div className="pt-2">
      <h1 className="text-[34px] font-extrabold tracking-tight text-ink">{t('whatHappened')}</h1>
      <p className="mt-1 text-[15px] text-ink-2">{t('forHelpers')}</p>

      <div className="mt-6 grid gap-4">
        <button type="button" onClick={() => onPick('snake')} className="sign flex items-center justify-between gap-4 text-start active:brightness-95">
          <span className="text-[28px] font-bold">{t('snake')}</span>
          <SnakeGlyph className="h-16 w-16 shrink-0" />
        </button>
        <button type="button" onClick={() => onPick('dog')} className="sign flex items-center justify-between gap-4 text-start active:brightness-95">
          <span className="text-[28px] font-bold">{t('dog')}</span>
          <Dog className="h-16 w-16 shrink-0" strokeWidth={1.8} />
        </button>
      </div>

      {followUp && <FollowUpCard followUp={followUp} onFind={onFollowUp} onClear={onClearFollowUp} />}

      <p className="mt-8 text-sm text-ink-3">{t('disclaimer')}</p>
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
          <li key={v.day} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 ${isDone ? 'bg-sign-soft' : 'bg-page'}`}>
            <span className="flex items-center gap-2 font-semibold">
              {isDone ? <CircleCheck size={18} className="text-sign" /> : <Clock size={18} className="text-ink-3" />}
              <span>
                {t('day')} <span className="latin">{v.day}</span>
              </span>
            </span>
            <span className="text-sm text-ink-2">{isDone ? t('done') : fmt(v.date)}</span>
          </li>
        );
      })}
    </ol>
  );
}

function FollowUpCard({ followUp, onFind, onClear }: { followUp: NonNullable<ReturnType<typeof useStore.getState>['followUp']>; onFind: (day: number) => void; onClear: () => void }) {
  const { t } = useT();
  const next = nextVisit(pepSchedule(new Date(followUp.day0)), followUp.done);
  return (
    <section className="mt-6 rounded-2xl border-2 border-cold bg-cold-soft/50 p-4">
      <h2 className="text-lg font-bold text-ink">{next ? t('nextVisit') : t('pepDone')}</h2>
      <VisitList day0={followUp.day0} done={followUp.done} />
      {next ? (
        <button type="button" onClick={() => onFind(next.day)} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cold font-bold text-white active:brightness-95">
          <MapPin size={18} />
          {t('findVaccine')}
        </button>
      ) : (
        <button type="button" onClick={onClear} className="mt-3 h-11 w-full rounded-xl border border-line bg-white font-semibold text-ink">
          {t('endCourse')}
        </button>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- triage */

function YesNo({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const { t } = useT();
  const base = 'h-12 flex-1 rounded-xl border-2 text-lg font-bold';
  return (
    <div className="mt-2 flex gap-3">
      <button type="button" aria-pressed={value} onClick={() => onChange(true)} className={`${base} ${value ? 'border-sign bg-sign text-white' : 'border-line bg-white text-ink'}`}>
        {t('yes')}
      </button>
      <button type="button" aria-pressed={!value} onClick={() => onChange(false)} className={`${base} ${!value ? 'border-sign bg-sign text-white' : 'border-line bg-white text-ink'}`}>
        {t('no')}
      </button>
    </div>
  );
}

function OriginPicker({ origin, setOrigin }: { origin: Origin; setOrigin: (o: Origin) => void }) {
  const { t, lang } = useT();
  const [error, setError] = useState<'gps' | 'outside' | null>(null);

  const locate = () => {
    if (!navigator.geolocation) return setError('gps');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setError(regionContains(p) ? null : 'outside');
        setOrigin({ id: GPS_ID, name: 'My current location', nameUr: 'میری موجودہ جگہ', ...p });
      },
      () => setError('gps'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  return (
    <div>
      <label htmlFor="origin" className="block text-[17px] font-bold text-ink">
        {t('whereAreYou')}
      </label>
      <select
        id="origin"
        value={origin.id}
        onChange={(e) => {
          if (e.target.value === GPS_ID) return locate();
          const spot = DEMO_SPOTS.find((s) => s.id === e.target.value);
          if (spot) {
            setError(null);
            setOrigin(spot);
          }
        }}
        className="mt-2 h-12 w-full rounded-xl border-2 border-line bg-white px-3 text-[16px] font-semibold text-ink"
      >
        <option value={GPS_ID}>{t('useGps')}</option>
        {DEMO_SPOTS.map((s) => (
          <option key={s.id} value={s.id}>
            {lang === 'ur' ? s.nameUr : s.name}
          </option>
        ))}
      </select>
      {error && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-soft px-3 py-2 text-sm text-ink">
          <TriangleAlert size={16} className="mt-1 shrink-0 text-amber-deep" />
          {error === 'gps' ? t('gpsFailed') : t('outside')}
        </p>
      )}
    </div>
  );
}

function Triage(props: {
  bite: Bite;
  patients: number;
  setPatients: (n: number) => void;
  skinBroken: boolean;
  setSkinBroken: (v: boolean) => void;
  headOrNeck: boolean;
  setHeadOrNeck: (v: boolean) => void;
  origin: Origin;
  setOrigin: (o: Origin) => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const { bite, patients, setPatients } = props;
  return (
    <div className="grid gap-6 pt-2">
      <h1 className="flex items-center gap-3 text-[28px] font-extrabold text-ink">
        {bite === 'snake' ? <SnakeGlyph className="h-9 w-9 text-sign" /> : <Dog className="h-9 w-9 text-sign" />}
        {t(bite)}
      </h1>

      <div>
        <p className="text-[17px] font-bold text-ink">{t('howMany')}</p>
        <div className="mt-2 flex items-center gap-4">
          <button type="button" onClick={() => setPatients(Math.max(1, patients - 1))} disabled={patients <= 1} aria-label="-" className="grid h-12 w-12 place-items-center rounded-xl border-2 border-ink text-ink disabled:border-line disabled:text-none">
            <Minus size={22} strokeWidth={3} />
          </button>
          <span className="latin flex min-w-16 items-center justify-center gap-2 text-4xl font-extrabold tabular-nums">
            <Users size={22} className="text-ink-3" />
            {patients}
          </span>
          <button type="button" onClick={() => setPatients(Math.min(12, patients + 1))} aria-label="+" className="grid h-12 w-12 place-items-center rounded-xl bg-ink text-white">
            <Plus size={22} strokeWidth={3} />
          </button>
        </div>
      </div>

      {bite === 'dog' && (
        <>
          <div>
            <p className="text-[17px] font-bold text-ink">{t('skinBroken')}</p>
            <YesNo value={props.skinBroken} onChange={props.setSkinBroken} />
          </div>
          <div>
            <p className="text-[17px] font-bold text-ink">{t('headNeck')}</p>
            <YesNo value={props.headOrNeck} onChange={props.setHeadOrNeck} />
          </div>
        </>
      )}

      <OriginPicker origin={props.origin} setOrigin={props.setOrigin} />

      <button type="button" onClick={props.onNext} className="h-14 rounded-xl bg-sign text-lg font-bold text-white active:bg-sign-deep">
        {t('showAid')}
      </button>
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
    <div className="pt-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[28px] font-extrabold text-ink">{t('doNow')}</h1>
        {speech.available && (
          <button
            type="button"
            onClick={() => (speech.speaking ? speech.stop() : speech.speak([...aid.do.map((s) => s[lang]), t('doNot'), ...aid.dont.map((s) => s[lang])]))}
            className="flex h-11 items-center gap-2 rounded-full border-2 border-ink px-4 font-bold text-ink active:bg-page"
          >
            {speech.speaking ? <VolumeX size={18} /> : <Volume2 size={18} />}
            {speech.speaking ? t('stop') : t('listen')}
          </button>
        )}
      </div>

      <ol className="mt-4 grid gap-3">
        {aid.do.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="latin mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sign text-base font-extrabold text-white">{i + 1}</span>
            <span className="text-[18px] font-semibold text-ink">{s[lang]}</span>
          </li>
        ))}
      </ol>

      <h2 className="mt-7 text-[22px] font-extrabold text-rescue-deep">{t('doNot')}</h2>
      <ul className="mt-3 grid gap-2.5">
        {aid.dont.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="mt-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rescue-soft text-rescue-deep">
              <X size={16} strokeWidth={3.2} />
            </span>
            <span className="text-[17px] text-ink">{s[lang]}</span>
          </li>
        ))}
      </ul>

      <p className="mt-6 rounded-xl bg-sign-soft px-4 py-3 text-[16px] font-semibold text-sign-deep">{need}</p>

      <button type="button" onClick={onNext} className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-sign text-lg font-bold text-white active:bg-sign-deep">
        <MapPin size={20} />
        {t('findMedicine')}
      </button>

      <p className="latin mt-4 text-xs text-ink-3" dir="ltr">
        {t('source')}: {aid.source}
      </p>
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
          <span className="latin text-[48px] font-extrabold tabular-nums">{Math.round(minutes)}</span>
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

function Where({
  bite, patients, category, origin, setOrigin, notice, onGo,
}: {
  bite: Bite;
  patients: number;
  category: 2 | 3 | null;
  origin: Origin;
  setOrigin: (o: Origin) => void;
  notice: 'redirected' | null;
  onGo: (o: Option) => void;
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
        bite, patients, category, facilities: FACILITIES, states: world.states, holds: world.holds, now, hour,
        travelMin: travel.min, betweenMin: facilityToFacilityMin,
      }),
    [bite, patients, category, world, now, hour, travel],
  );

  const best = result.options[0] as Option | undefined;
  const others = result.options.slice(1, 3);
  const closerBlocked: Blocked[] = best
    ? result.blocked.filter((b) => b.travelMin < best.travelMin).slice(0, 4)
    : result.blocked.slice(0, 4);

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
    ...closerBlocked.map((b) => ({ ...b.facility, id: `b-${b.facility.id}`, label: `${b.facility.name}: ${block(b.why, b.med)}`, color: '#c7d0cb', ring: '#d62839', radius: 6 })),
    ...others.map((o) => ({ ...o.facility, id: `o-${o.facility.id}`, label: `${o.facility.name}, ${Math.round(o.travelMin)} min`, color: '#3e9b6e', radius: 7 })),
    ...(target ? [{ ...target, id: `t-${target.id}`, label: target.name, color: '#0a5c3a', radius: 11, permanent: true }] : []),
    { id: 'you', lat: origin.lat, lng: origin.lng, label: lang === 'ur' ? origin.nameUr : origin.name, color: '#1f6fb2', radius: 8 },
  ];
  const lines: MapLine[] = target
    ? [{ id: `r-${target.id}-${route ? 'road' : 'straight'}`, points: route ?? [[origin.lat, origin.lng], [target.lat, target.lng]], color: '#0a5c3a', dashed: !route, animate: !!route }]
    : [];

  return (
    <div className="grid gap-4 pt-1">
      <OriginPicker origin={origin} setOrigin={setOrigin} />

      {notice === 'redirected' && <p className="rounded-xl bg-sign-soft px-4 py-3 text-[15px] font-semibold text-sign-deep">{t('redirected')}</p>}
      {changed && (
        <p className="flash flex items-center gap-2 rounded-xl border-2 border-amber px-4 py-3 text-[15px] font-bold text-ink" role="status">
          <TriangleAlert size={18} className="shrink-0 text-amber-deep" />
          {t('routeChanged')}
        </p>
      )}
      {helpPoint && (
        <p className="sign sign--blue text-[15px] font-semibold">{t('motorway', { exit: (lang === 'ur' ? helpPoint.exitUr : helpPoint.exit) ?? '' })}</p>
      )}

      {best ? (
        <section key={best.facility.id} className="grid gap-3">
          <SignCard facility={best.facility} minutes={best.travelMin} label={t('goHere')} />

          <ul className="grid gap-1.5">
            {best.reasons.map((r) => {
              const warn = r === 'stale' || r === 'last_units';
              return (
                <li key={r} className="flex items-start gap-2 text-[16px] text-ink">
                  {warn ? <TriangleAlert size={18} className="mt-1 shrink-0 text-amber-deep" /> : <Check size={18} strokeWidth={3} className="mt-1 shrink-0 text-sign" />}
                  <span className={warn ? 'font-semibold' : ''}>{reason(r, best.ageHours)}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-ink-3">
            <span className="latin font-bold text-ink-2">{Math.round(best.confidence * 100)}%</span> {t('chanceThere')}
            <span className="mx-2 text-line">|</span>
            {travel.byRoad ? t('roadTimes') : t('estTimes')}
          </p>

          <button type="button" onClick={() => onGo(best)} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-sign text-lg font-bold text-white active:bg-sign-deep">
            {t('weAreGoing')}
          </button>
          {best.stale && (
            <a href={`tel:${best.facility.phone.replace(/\s/g, '')}`} className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-amber bg-amber-soft font-bold text-ink">
              <Phone size={18} />
              {t('callToCheck')}
            </a>
          )}
        </section>
      ) : result.split ? (
        <section className="rounded-2xl border-2 border-amber bg-amber-soft/60 p-4">
          <p className="text-[17px] font-bold text-ink">{t('splitTitle')}</p>
          <ul className="mt-3 grid gap-2">
            {result.split.map((p) => (
              <li key={p.facility.id} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-bold">{lang === 'ur' ? p.facility.nameUr : p.facility.name}</span>
                  <span className="text-sm text-ink-2">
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
          <div className="rounded-2xl border-2 border-rescue bg-rescue-soft p-4">
            <p className="text-[18px] font-bold text-rescue-deep">{t('nothing')}</p>
            <p className="mt-1 text-[16px] text-ink">{t('nothingDo')}</p>
          </div>
          {result.fallback && <SignCard facility={result.fallback.facility} minutes={result.fallback.travelMin} label={t('goHere')} tone="blue" />}
        </section>
      )}

      <RegionMap dots={dots} lines={lines} fit={target ? [origin, target] : [origin]} fitKey={`${origin.lat},${origin.lng},${target?.id}`} className="h-56 rounded-2xl border border-line" />

      {others.length > 0 && (
        <section>
          <h2 className="text-[16px] font-bold text-ink-2">{t('otherPlaces')}</h2>
          <ul className="mt-2 grid gap-2">
            {others.map((o) => (
              <li key={o.facility.id}>
                <button type="button" onClick={() => onGo(o)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-start active:bg-page">
                  <span className="min-w-0">
                    <span className="block font-bold text-ink">{lang === 'ur' ? o.facility.nameUr : o.facility.name}</span>
                    <span className="text-sm text-ink-2">{reason(o.reasons.includes('patient_confirmed') ? 'patient_confirmed' : o.stale ? 'stale' : 'fresh', o.ageHours)}</span>
                  </span>
                  <span className="shrink-0 text-xl font-extrabold text-ink">
                    <span className="latin">{Math.round(o.travelMin)}</span> <span className="text-sm font-bold">{t('minutes')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {closerBlocked.length > 0 && (
        <section>
          <h2 className="text-[16px] font-bold text-ink-2">{t('cantTreat')}</h2>
          <ul className="mt-2 grid gap-2">
            {closerBlocked.map((b) => (
              <li key={b.facility.id} className="flex items-center justify-between gap-3 rounded-xl bg-page px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-semibold text-ink-2">{lang === 'ur' ? b.facility.nameUr : b.facility.name}</span>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-rescue-deep">
                    <X size={14} strokeWidth={3} className="shrink-0" />
                    {block(b.why, b.med)}
                  </span>
                </span>
                <span className="shrink-0 text-lg font-bold text-ink-3">
                  <span className="latin">{Math.round(b.travelMin)}</span> <span className="text-sm">{t('minutes')}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- journey */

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
  const { t, med } = useT();
  const c = useStore((s) => s.world.cases.find((x) => x.id === caseId));
  const hold = useStore((s) => s.world.holds.find((h) => h.caseId === caseId));
  const resolveCase = useStore((s) => s.resolveCase);
  const [arrived, setArrived] = useState(false);

  // Staff can close the case from their side; follow them.
  const status = c?.status;
  useEffect(() => {
    if (status === 'treated') onTreated();
    else if (status === 'turned_away') onTurnedAway();
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  const meds: Med[] = bite === 'snake' ? ['asv'] : category === 3 ? ['arv', 'rig'] : ['arv'];
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${facility.lat},${facility.lng}&travelmode=driving`;
  const shareText = `${facility.name} / ${facility.nameUr}\n${meds.map((m) => med(m)).join(' + ')}: ${t('goHere')} (${Math.round(travelMin)} min)\n${mapsUrl}\nBiteLine (demo)`;

  return (
    <div className="grid gap-4 pt-1">
      <SignCard facility={facility} minutes={travelMin} label={t('goHere')} />

      {c?.flag === 'hold_released' ? (
        <div className="rounded-2xl border-2 border-rescue bg-rescue-soft p-4">
          <p className="flex items-start gap-2 text-[17px] font-bold text-rescue-deep">
            <TriangleAlert size={20} className="mt-1 shrink-0" />
            {t('holdLost')}
          </p>
          <button type="button" onClick={onReroute} className="mt-3 h-12 w-full rounded-xl bg-rescue font-bold text-white">
            {t('seeOptions')}
          </button>
        </div>
      ) : (
        <div className="grid gap-2 rounded-2xl bg-sign-soft p-4 text-sign-deep">
          <p className="flex items-start gap-2 text-[17px] font-bold">
            <CircleCheck size={20} className="mt-1 shrink-0" />
            {status === 'ack' ? t('ready') : t('headsUp')}
          </p>
          {hold && (
            <p className="flex items-start gap-2 text-[15px] font-semibold">
              <Clock size={18} className="mt-1 shrink-0" />
              {t('held', { time: formatClock(hold.expiresAt) })}
            </p>
          )}
        </div>
      )}

      <p className="text-[15px] text-ink-2">{t('keepAid')}</p>

      <div className="grid gap-2.5">
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="flex h-13 items-center justify-center gap-2 rounded-xl bg-ink py-3.5 font-bold text-white">
          <Navigation size={18} />
          {t('openMaps')}
        </a>
        <div className="grid grid-cols-2 gap-2.5">
          <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl border-2 border-line bg-white px-2 py-3 text-[15px] font-bold text-ink">
            <MessageCircle size={18} className="shrink-0" />
            {t('whatsapp')}
          </a>
          <a href={`tel:${facility.phone.replace(/\s/g, '')}`} className="flex items-center justify-center gap-2 rounded-xl border-2 border-line bg-white px-2 py-3 text-[15px] font-bold text-ink">
            <Phone size={18} className="shrink-0" />
            {t('callHospital')}
          </a>
        </div>
      </div>

      {!arrived ? (
        <button type="button" onClick={() => setArrived(true)} className="mt-2 h-14 rounded-xl border-2 border-sign bg-white text-lg font-bold text-sign active:bg-sign-soft">
          {t('arrived')}
        </button>
      ) : (
        <div className="mt-2 rounded-2xl border-2 border-ink p-4">
          <p className="text-[19px] font-extrabold text-ink">{t('gotIt')}</p>
          <div className="mt-3 grid gap-2.5">
            <button type="button" onClick={() => resolveCase(caseId, 'treated')} className="flex h-13 items-center justify-center gap-2 rounded-xl bg-sign py-3.5 text-[17px] font-bold text-white">
              <Check size={20} strokeWidth={3} />
              {t('gotYes')}
            </button>
            <button type="button" onClick={() => resolveCase(caseId, 'turned_away')} className="flex h-13 items-center justify-center gap-2 rounded-xl border-2 border-rescue bg-white py-3.5 text-[17px] font-bold text-rescue-deep">
              <X size={20} strokeWidth={3} />
              {t('gotNo')}
            </button>
          </div>
        </div>
      )}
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
      <div className="grid place-items-center gap-2 rounded-2xl bg-sign-soft px-4 py-8 text-center text-sign-deep">
        <CircleCheck size={56} strokeWidth={1.8} />
        <h1 className="text-[28px] font-extrabold">{t('treated')}</h1>
        <p className="text-[16px] font-semibold">{t('thanks')}</p>
      </div>

      {bite === 'dog' && followUp && (
        <section className="rounded-2xl border-2 border-cold p-4">
          <h2 className="text-[19px] font-extrabold text-ink">{remaining.length === 2 ? t('pepTitle') : remaining.length === 1 ? t('pepOneLeft') : t('pepDone')}</h2>
          <VisitList day0={followUp.day0} done={followUp.done} />
          {remaining.length > 0 && (
            <>
              <button type="button" onClick={downloadCalendar} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cold font-bold text-white">
                <CalendarPlus size={18} />
                {t('addCalendar')}
              </button>
              <p className="mt-3 text-[15px] text-ink-2">{t('pepNote')}</p>
            </>
          )}
        </section>
      )}

      <button type="button" onClick={onRestart} className="h-12 rounded-xl border-2 border-line bg-white font-bold text-ink">
        {t('startOver')}
      </button>
    </div>
  );
}

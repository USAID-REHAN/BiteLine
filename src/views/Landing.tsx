import { ArrowDown, ArrowRight, Building2, Check, Database, LandPlot, Play, Radio, Smartphone, Snowflake, X } from 'lucide-react';
import { lazy, Suspense, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { confidence } from '../core/ranking';
import { PhoneFrame } from '../ui/bits';
import { PageBand } from '../ui/chrome';
import { CountUp, useReveal, useTilt } from '../ui/motion';

/** The 3D scenes load after the words, so the page is readable at once even on a slow phone. */
// If the chunk cannot load (offline, flaky wifi, a redeploy mid-visit) the page goes on without 3D.
const Nothing = () => null;
const HeroScene = lazy(() =>
  import('../ui/Landing3D').then((m) => ({ default: m.HeroScene }), () => ({ default: Nothing })),
);
const VialTrio = lazy(() =>
  import('../ui/Landing3D').then((m) => ({ default: m.VialTrio }), () => ({ default: Nothing as (p: { active: number; onActive: (i: number) => void }) => null })),
);

const ROLES = [
  {
    href: '#/help', icon: Smartphone, title: 'Helper', ur: 'مدد کرنے والا',
    who: 'The patient, the family, a bystander, a 1122 dispatcher.',
    does: 'First aid in two taps, then the nearest place that can treat this, now.',
    sends: 'Tells the hospital who is coming, and afterwards whether the medicine was there.',
  },
  {
    href: '#/facility', icon: Building2, title: 'Hospital console', ur: 'ہسپتال',
    who: 'Staff at a hospital, clinic or rabies centre.',
    does: 'Stock counts in one tap. Fridge and doctor switches. Patients on the way.',
    sends: 'Every tap changes where the next family is sent, within a second.',
  },
  {
    href: '#/officer', icon: LandPlot, title: 'District office', ur: 'ضلعی دفتر',
    who: 'Health officials who decide where scarce vials go.',
    does: 'The supply gap, an exact placement plan, and the stock moves to get there.',
    sends: 'Applies the moves, and families are routed on the new stock at once.',
  },
];

const AI_ROLES = [
  {
    title: 'Understands what people say',
    body: 'Speak or type in Urdu, Roman Urdu, English or Punjabi. A language model fills in the form, and the person checks it before anything else happens.',
  },
  {
    title: 'Judges whether a count can be trusted',
    body: "A model turns the age of a stock count, the depth of stock and the facility's record with patients into the chance the medicine is really there.",
  },
  {
    title: 'Warns before a shelf empties',
    body: "A forecast from each facility's recent use tells officials which centres will run out of vaccine first, with a range, so stock moves before patients are turned away.",
  },
];

/** The three medicines, in the order the 3D stands show them. */
const MEDICINE_CARDS = [
  {
    name: 'Antivenom', ur: 'سانپ کے زہر کا تریاق', tag: 'Snakebite',
    body: 'Given slowly into a vein by a doctor, with adrenaline ready. Planned in whole 10-vial courses, never sent where there is no doctor day and night.',
  },
  {
    name: 'Rabies vaccine', ur: 'ریبیز ویکسین', tag: 'Dog and animal bites',
    body: "WHO's one-week course: visits on days 0, 3 and 7. BiteLine keeps the dates, and holds the doses for a family on the way.",
  },
  {
    name: 'Rabies antibody (RIG)', ur: 'ریبیز امیونوگلوبیولن', tag: 'Severe bites',
    body: 'For category III wounds, into and around the wound on day 0. The scarcest of the three, so it is held for the patients who need it.',
  },
];

/** Figures from the running app's simulation on demo data (District office, Evidence tab). */
const STATS: { value: ReactNode; label: string; note: string }[] = [
  { value: <><CountUp to={44} /> → <CountUp to={19} /></>, label: 'minutes to antivenom', note: 'Median, same patients, with routing and the plan' },
  { value: <><CountUp to={3.6} decimals={1} /> → <CountUp to={0} /></>, label: 'wasted hospital visits', note: 'Places visited that could not treat, per patient' },
  { value: <><CountUp to={11} suffix="%" /> → <CountUp to={20} suffix="%" /></>, label: 'treated within the hour', note: 'Simulation of 250 years of bites' },
  { value: <CountUp to={76} suffix="%" />, label: 'of patients would go without', note: '498 antivenom vials against a yearly need of about 2,010' },
];

interface Choice {
  travel: number;
  conf: number;
}

const DETOUR = 30;
const SCALE = 26; // minutes shown across the full bar
const expectedMin = (h: Choice) => h.travel + (1 - h.conf) * DETOUR;

function ChoiceRow({ name, sub, h, win }: { name: string; sub: string; h: Choice; win: boolean }) {
  const risk = (1 - h.conf) * DETOUR;
  return (
    <div className={`rounded-2xl border-[1.5px] p-4 transition-all duration-500 sm:p-5 ${win ? 'border-sign bg-sign-tint shadow-[var(--shadow-glow)]' : 'border-line bg-white'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[17px] font-bold text-ink">
          {name} <span className="font-semibold text-ink-3">{sub}</span>
        </p>
        <p className={`text-[15px] font-bold transition-colors ${win ? 'text-sign' : 'text-ink-3'}`}>
          {win && <Check size={16} strokeWidth={3} className="me-1 inline -translate-y-px" />}
          {expectedMin(h).toFixed(1)} expected minutes
        </p>
      </div>
      <div className="mt-3 flex h-7 gap-[2px]" role="img" aria-label={`${h.travel} minutes of travel plus ${risk.toFixed(1)} minutes of risk`}>
        <div className="grid place-items-center rounded-s-md bg-gradient-to-r from-sign to-sign-mid text-[13px] font-bold whitespace-nowrap text-white transition-[width] duration-500" style={{ width: `${(h.travel / SCALE) * 100}%` }}>
          {h.travel} min travel
        </div>
        <div
          className="grid place-items-center overflow-hidden rounded-e-md bg-amber text-[13px] font-bold whitespace-nowrap text-ink transition-[width] duration-500"
          style={{ width: `${(risk / SCALE) * 100}%`, minWidth: risk > 0.3 ? 6 : 0 }}
        >
          {risk >= 4.5 ? `+${risk.toFixed(1)} risk` : ''}
        </div>
      </div>
      <p className="mt-2 text-[14px] text-ink-2">{Math.round(h.conf * 100)}% chance the medicine is really there</p>
    </div>
  );
}

/**
 * The ranking rule, live. The numbers come from the same confidence function the app uses,
 * so this explainer cannot drift from the product.
 */
function RankingExplainer() {
  const [age, setAge] = useState(60);
  const near: Choice = { travel: 10, conf: confidence(30, 10, age) };
  const far: Choice = { travel: 16, conf: confidence(30, 10, 1) };
  const nearWins = expectedMin(near) <= expectedMin(far);
  const ageText = age < 48 ? `${age} hour${age === 1 ? '' : 's'} ago` : `${Math.round(age / 24)} days ago`;

  return (
    <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
      <div className="reveal">
        <Eyebrow>How the phone decides</Eyebrow>
        <h2 className="mt-3 text-[34px] leading-tight font-extrabold text-ink">The nearest hospital is not always the fastest treatment</h2>
        <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
          BiteLine ranks by expected time to treatment: the drive, plus the chance the medicine is not there times the detour that would cost. A stock count nobody has confirmed for days loses rank on its own.
        </p>
        <label className="mt-6 block rounded-2xl bg-white p-4 ring-1 ring-line">
          <span className="flex items-baseline justify-between gap-3 text-[15px] font-bold text-ink">
            The nearer hospital last confirmed its stock
            <span className="tabular-nums text-sign">{ageText}</span>
          </span>
          <input type="range" min={1} max={96} value={age} onChange={(e) => setAge(Number(e.target.value))} className="mt-3 w-full" aria-label="Hours since the nearer hospital confirmed its stock" />
          <span className="mt-1 flex justify-between text-[13px] text-ink-3">
            <span>1 hour</span>
            <span>4 days</span>
          </span>
        </label>
      </div>
      <div className="reveal grid gap-3" style={{ '--d': '0.12s' } as CSSProperties}>
        <ChoiceRow name="Hospital A" sub="10 minutes away" h={near} win={nearWins} />
        <ChoiceRow name="Hospital B" sub="16 minutes away, confirmed 1 hour ago" h={far} win={!nearWins} />
        <p className="text-[15px] font-semibold text-ink">
          BiteLine sends the family to <span className="text-sign">{nearWins ? 'Hospital A' : 'Hospital B'}</span>
          {nearWins ? '.' : ', and offers a button to call Hospital A first.'}
        </p>
      </div>
    </div>
  );
}

function Eyebrow({ children, light = false }: { children: ReactNode; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] font-extrabold tracking-[0.14em] uppercase ${light ? 'text-aqua' : 'text-sign'}`}>
      <span className={`h-[2px] w-6 rounded-full ${light ? 'bg-aqua' : 'bg-sign'}`} />
      {children}
    </span>
  );
}

function RoleCard({ r, i }: { r: (typeof ROLES)[number]; i: number }) {
  const tilt = useTilt<HTMLAnchorElement>(5);
  return (
    <div className="reveal flex" style={{ '--d': `${i * 0.1}s` } as CSSProperties}>
    <a ref={tilt} href={r.href} className="tilt panel group relative flex w-full flex-col p-6">
      <span className="tilt-glare" />
      <div className="flex items-center justify-between">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-sign-mid to-sign text-white shadow-[0_10px_20px_-10px_rgb(79_70_229/0.9)] transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-6">
          <r.icon size={24} />
        </span>
        <span lang="ur" dir="rtl" className="ur-tight text-[19px] font-bold text-ink-3">
          {r.ur}
        </span>
      </div>
      <h3 className="mt-5 text-[22px] font-extrabold text-ink">{r.title}</h3>
      <p className="mt-1 text-[15px] text-ink-3">{r.who}</p>
      <p className="mt-4 text-[16px] leading-relaxed text-ink">{r.does}</p>
      <p className="mt-3 border-t border-line pt-3 text-[15px] leading-relaxed text-ink-2">{r.sends}</p>
      <span className="mt-auto inline-flex items-center gap-2 pt-5 text-[15px] font-bold text-sign">
        Open {r.title.toLowerCase()} <ArrowRight size={17} className="transition-transform duration-300 group-hover:translate-x-1.5" />
      </span>
    </a>
    </div>
  );
}

/** Live-looking map labels that float over the 3D district. */
function FloatingLabel({ className, tone, title, sub, delay }: { className: string; tone: 'ok' | 'bad' | 'move'; title: string; sub: string; delay: string }) {
  const dot = tone === 'ok' ? 'bg-aqua' : tone === 'bad' ? 'bg-rose-400' : 'bg-amber';
  return (
    <div className={`glass float pointer-events-none absolute hidden rounded-2xl px-4 py-3 shadow-[0_20px_40px_-20px_rgb(0_0_0/0.6)] lg:block ${className}`} style={{ animationDelay: delay }}>
      <p className="flex items-center gap-2 text-[13.5px] font-extrabold text-white">
        <span className={`live-dot h-2 w-2 rounded-full ${dot}`} />
        {title}
      </p>
      <p className="mt-0.5 text-[12.5px] font-semibold text-white/70">{sub}</p>
    </div>
  );
}

function PhoneShowcase({ src }: { src: string }) {
  const tilt = useTilt<HTMLDivElement>(4);
  // A hidden iframe still boots a whole second copy of the app, so phones never get one.
  const [wide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1024px)').matches);
  if (!wide) return null;
  return (
    <div ref={tilt} className="tilt relative mx-auto w-full max-w-[400px]">
      <div className="absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(closest-side,rgb(109_106_248/0.45),transparent)] blur-2xl" />
      <PhoneFrame src={src} title="BiteLine helper view, live" height={680} />
    </div>
  );
}

export default function Landing() {
  const base = window.location.pathname + window.location.search;
  const root = useRef<HTMLDivElement>(null);
  const [medicine, setMedicine] = useState(0);
  useReveal(root);

  return (
    <div ref={root} className="bg-white">
      <PageBand
        active="/"
        className="min-h-[92svh]"
        backdrop={
          <div className="pointer-events-none absolute inset-0">
            <Suspense fallback={null}>
              <HeroScene />
            </Suspense>
            {/* Keeps the words readable over the scene. */}
            <div className="absolute inset-0 bg-[linear-gradient(90deg,#1e1b4b_0%,rgb(30_27_75/0.92)_30%,rgb(30_27_75/0.35)_58%,transparent_80%)] max-lg:bg-[linear-gradient(180deg,rgb(30_27_75/0.55),rgb(30_27_75/0.9)_55%,#1e1b4b)]" />
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#17153d] to-transparent" />
          </div>
        }
      >
        <div className="relative pt-10 pb-24 lg:pt-20 lg:pb-36">
          <div className="max-w-[640px]">
            <p className="screen-in inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[13.5px] font-bold text-white/85 ring-1 ring-white/15 backdrop-blur">
              <span className="live-dot h-2 w-2 rounded-full bg-aqua" /> CYE Hackathon 2026 <span className="h-1 w-1 rounded-full bg-white/50" /> Healthcare track
            </p>
            <h1 className="mt-6 text-[42px] leading-[1.04] font-extrabold tracking-tight sm:text-[58px] xl:text-[68px]">
              Maps show hospitals.
              <br />
              <span className="text-gradient">BiteLine shows medicine.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[19px] leading-relaxed text-white/80">
              After a snakebite or a dog bite, BiteLine sends you to the nearest place that has the medicine and a doctor right now. It shows health officials where scarce vials should sit.
            </p>
            <p lang="ur" dir="rtl" className="ur-tight mt-4 text-left text-[26px] font-bold text-amber">
              صحیح جگہ، صحیح وقت
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#/help" className="btn btn-lg btn-light">
                Someone has been bitten <ArrowRight size={20} />
              </a>
              <a href="#/demo" className="btn btn-lg btn-ghost-light">
                <Play size={18} /> See it work end to end
              </a>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-7 gap-y-2 text-[15px] font-semibold text-white/75">
              {['No login, no install', 'Urdu and English', 'Works with no internet'].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <Check size={16} strokeWidth={3} className="text-aqua" /> {x}
                </li>
              ))}
            </ul>
          </div>
          <FloatingLabel className="top-[8%] right-[24%]" tone="ok" title="DHQ Rawalpindi" sub="Antivenom ready, counted 1 h ago" delay="0s" />
          <FloatingLabel className="top-[52%] right-[30%]" tone="move" title="20 vials on the road" sub="To THQ Kotli Sattian, from the plan" delay="-2s" />
          <FloatingLabel className="right-[6%] bottom-[16%]" tone="bad" title="THQ Hassan Abdal" sub="Fridge not working: do not send" delay="-4s" />
          <a
            href="#problem"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById('problem')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 items-center gap-2 text-[13px] font-bold text-white/60 transition-colors hover:text-white sm:flex">
            <ArrowDown size={16} className="float" /> Scroll
          </a>
        </div>
      </PageBand>

      {/* The numbers, from the app's own simulation. */}
      <section className="relative -mt-14 px-5 sm:px-8">
        <div className="mx-auto grid max-w-[1240px] gap-px overflow-hidden rounded-3xl bg-line shadow-[var(--shadow-lift)] ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((s, i) => (
            <div key={s.label} className="reveal bg-white p-6" style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
              <p className="text-[34px] leading-none font-extrabold tracking-tight text-ink">{s.value}</p>
              <p className="mt-2 text-[15px] font-bold text-sign">{s.label}</p>
              <p className="mt-1 text-[13.5px] leading-snug text-ink-3">{s.note}</p>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-3 max-w-[1240px] text-[12.5px] text-ink-3">Simulation on demo stock and modelled demand. Reproduce it on the District office's Smart plan and Evidence tabs.</p>
      </section>

      <section id="problem" className="mx-auto max-w-[1240px] scroll-mt-6 px-5 pt-20 sm:px-8">
        <div className="reveal max-w-2xl">
          <Eyebrow>The problem</Eyebrow>
          <h2 className="mt-3 text-[34px] leading-tight font-extrabold text-ink">In October, the vaccine was there. Nobody could see it.</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
            Families in Rawalpindi went door to door for rabies vaccine. Private hospitals had run out; public hospitals nearby had free stock. BiteLine connects the three people who each hold part of the picture.
          </p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {ROLES.map((r, i) => (
            <RoleCard key={r.href} r={r} i={i} />
          ))}
        </div>
      </section>

      {/* The three medicines, in 3D. */}
      <section className="band relative mt-24 overflow-hidden py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="reveal max-w-2xl">
            <Eyebrow light>Three medicines, one cold chain</Eyebrow>
            <h2 className="mt-3 text-[34px] leading-tight font-extrabold">Scarce, kept at 2–8 °C, and needed within hours</h2>
            <p className="mt-4 text-[17px] leading-relaxed text-white/75">
              Pakistan has one antivenom producer. BiteLine cannot make more vials. It makes sure the ones that exist are where the bites happen, and that nobody spends the critical hours looking for them.
            </p>
          </div>
          <div className="reveal relative mt-6 h-[340px] sm:h-[400px]">
            <Suspense fallback={null}>
              <VialTrio active={medicine} onActive={setMedicine} />
            </Suspense>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {MEDICINE_CARDS.map((m, i) => (
              <div key={m.name} className="reveal flex" style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
              <button
                type="button"
                onMouseEnter={() => setMedicine(i)}
                onFocus={() => setMedicine(i)}
                onClick={() => setMedicine(i)}
                className={`glass w-full rounded-2xl p-5 text-start transition-all duration-500 ${medicine === i ? 'ring-2 ring-aqua/70 !bg-white/[0.14] -translate-y-1' : 'opacity-80 hover:opacity-100'}`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-extrabold tracking-wide text-aqua uppercase">{m.tag}</span>
                  <Snowflake size={16} className="text-aqua/80" />
                </span>
                <span className="mt-3 block text-[20px] font-extrabold">{m.name}</span>
                <span lang="ur" dir="rtl" className="ur-tight block text-left text-[16px] font-semibold text-white/60">
                  {m.ur}
                </span>
                <span className="mt-2 block text-[15px] leading-relaxed text-white/75">{m.body}</span>
              </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-page py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <RankingExplainer />
        </div>
      </section>

      {/* The real app, running in a phone. */}
      <section className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_auto]">
        <div className="reveal max-w-xl">
          <Eyebrow>Try it here</Eyebrow>
          <h2 className="mt-3 text-[34px] leading-tight font-extrabold text-ink">This is the real app, running</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
            Tap a bite, choose a village, and watch it rank the facilities by expected time to treatment. Open the hospital console in another tab and switch its fridge off: the phone warns the family within a second.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#/demo" className="btn btn-lg btn-primary">
              <Play size={18} /> All three screens together
            </a>
            <a href="#/officer" className="btn btn-lg btn-quiet">
              District office <ArrowRight size={18} />
            </a>
          </div>
        </div>
        <div className="reveal hidden lg:block" style={{ '--d': '0.1s' } as CSSProperties}>
          <PhoneShowcase src={`${base}#/help`} />
        </div>
      </section>

      <section className="bg-page py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="reveal max-w-2xl">
            <Eyebrow>AI with limits</Eyebrow>
            <h2 className="mt-3 text-[34px] leading-tight font-extrabold text-ink">AI does the uncertain parts. Rules do the dangerous ones.</h2>
            <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
              Three small models run on the device, with no cloud service. Each one helps a person decide; none of them writes medical advice or overrides a safety rule.
            </p>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {AI_ROLES.map((r, i) => (
              <div key={r.title} className="reveal group rounded-2xl bg-white p-6 ring-1 ring-line transition-all duration-500 hover:-translate-y-1 hover:shadow-[var(--shadow-glow)]" style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
                <span className="rounded-md bg-cold px-2 py-1 text-[12px] leading-none font-extrabold tracking-wide text-white">AI</span>
                <h3 className="mt-4 text-[20px] font-extrabold text-ink">{r.title}</h3>
                <p className="mt-2 text-[15.5px] leading-relaxed text-ink-2">{r.body}</p>
              </div>
            ))}
          </div>
          <ul className="mt-6 grid gap-2.5 text-[15.5px] text-ink-2 md:grid-cols-3">
            {['First-aid text is fixed and comes from WHO guidance.', 'No stock, no doctor or a failed fridge always blocks a facility.', 'Where antivenom is stored is solved exactly, with stated rules.'].map((x) => (
              <li key={x} className="reveal flex gap-2.5">
                <X size={18} strokeWidth={3} className="mt-1 shrink-0 text-rescue" /> <span>Not AI: {x}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* The hosted database. */}
      <section className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-2">
        <div className="reveal">
          <Eyebrow>Live database</Eyebrow>
          <h2 className="mt-3 text-[34px] leading-tight font-extrabold text-ink">Every screen, one shared record</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
            Start a live room and every phone, hospital console and district office in it shares the same stock, holds and patients on the way, saved in a hosted Postgres database (Supabase). A write is kept only if it is newer than what is stored, so two devices never end up disagreeing.
          </p>
          <ul className="mt-6 grid gap-3 text-[16px] text-ink-2">
            {[
              [Radio, 'Changes reach every device in the room the moment they are saved.'],
              [Database, 'Stock per facility, every journey and the activity record become tables an official can query.'],
              [Check, 'Browsers can read; they can change data only through one checked function.'],
            ].map(([Icon, text], i) => {
              const I = Icon as typeof Radio;
              return (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sign-tint text-sign">
                    <I size={16} />
                  </span>
                  {text as string}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="reveal" style={{ '--d': '0.1s' } as CSSProperties}>
          <div className="overflow-hidden rounded-3xl bg-sign-night shadow-[var(--shadow-lift)] ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 border-b border-white/10 px-5 py-3">
              {['bg-rose-400', 'bg-amber', 'bg-aqua'].map((c) => (
                <span key={c} className={`h-2.5 w-2.5 rounded-full ${c}`} />
              ))}
              <span className="ms-3 text-[12.5px] font-bold text-white/50">tehsil_stock</span>
            </div>
            <pre className="latin overflow-x-auto px-5 py-4 text-[13.5px] leading-relaxed text-white/85">
              <code>
                <span className="text-violet">select</span> tehsil, can_treat_snakebite,{'\n'}       antivenom_vials, fridges_down{'\n'}
                <span className="text-violet">from</span> tehsil_stock{'\n'}
                <span className="text-violet">where</span> room_code = <span className="text-amber">'K7MQ2P'</span>{'\n'}
                <span className="text-violet">order by</span> antivenom_vials;
              </code>
            </pre>
            <div className="border-t border-white/10 px-5 py-4">
              <table className="latin w-full text-left text-[13px] text-white/80">
                <thead className="text-white/45">
                  <tr>
                    <th className="pb-2 font-bold">tehsil</th>
                    <th className="pb-2 font-bold">can treat</th>
                    <th className="pb-2 font-bold">vials</th>
                    <th className="pb-2 font-bold">fridges down</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {[
                    ['Kotli Sattian', 0, 0, 0],
                    ['Hassan Abdal', 0, 3, 1],
                    ['Murree', 1, 8, 0],
                    ['Taxila', 1, 20, 0],
                  ].map(([t, c, v, f]) => (
                    <tr key={t as string} className="border-t border-white/[0.06]">
                      <td className="py-1.5 font-semibold text-white">{t}</td>
                      <td className={c ? 'text-aqua' : 'text-rose-300'}>{c}</td>
                      <td>{v}</td>
                      <td className={f ? 'text-rose-300' : ''}>{f}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1240px] gap-10 border-t border-line px-5 py-16 sm:px-8 md:grid-cols-2">
        <div className="reveal">
          <h2 className="text-[26px] font-extrabold text-ink">Real in this prototype</h2>
          <ul className="mt-4 grid gap-3 text-[16px] text-ink-2">
            {[
              'Road travel times between 57 towns and 28 facilities, from the OpenStreetMap road network.',
              'The ranking rule, and an exact placement solver that runs in your browser in milliseconds.',
              'A hosted database for live rooms, with every journey and stock change recorded.',
              'First aid from WHO guidance, as fixed text. No chatbot decides anything medical.',
              'It opens and gives first aid with no internet.',
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <Check size={18} strokeWidth={3} className="mt-1 shrink-0 text-sign" /> {x}
              </li>
            ))}
          </ul>
        </div>
        <div className="reveal" style={{ '--d': '0.1s' } as CSSProperties}>
          <h2 className="text-[26px] font-extrabold text-ink">Simulated, and labelled as such</h2>
          <ul className="mt-4 grid gap-3 text-[16px] text-ink-2">
            {[
              'Stock levels and update times are demo data. No phone numbers are stored.',
              'Private hospital names are fictional. Seven public facilities are not yet verified, and say so on screen.',
              'Demand is modelled from population and published figures, not from bite reports.',
              'No clinician has reviewed the rules yet. That comes before any pilot.',
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber" /> {x}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="band">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-8 text-[14px] text-white/70 sm:px-8">
          <span>BiteLine. CYE Hackathon 2026, Healthcare track.</span>
          <span>
            In an emergency in Pakistan, call{' '}
            <a href="tel:1122" className="font-bold text-white underline decoration-aqua underline-offset-4">
              1122
            </a>
            .
          </span>
        </div>
      </footer>
    </div>
  );
}

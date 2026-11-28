import { ArrowRight, Building2, Check, LandPlot, Play, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { confidence } from '../core/ranking';
import { PhoneFrame } from '../ui/bits';
import { PageBand } from '../ui/chrome';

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
    body: 'A model turns the age of a stock count, the depth of stock and the facility\'s record with patients into the chance the medicine is really there.',
  },
  {
    title: 'Warns before a shelf empties',
    body: 'A forecast from each facility\'s recent use tells officials which centres will run out of vaccine first, with a range, so stock moves before patients are turned away.',
  },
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
    <div className={`rounded-2xl border-[1.5px] p-4 transition-colors sm:p-5 ${win ? 'border-sign bg-sign-tint' : 'border-line bg-white'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[17px] font-bold text-ink">
          {name} <span className="font-semibold text-ink-3">{sub}</span>
        </p>
        <p className={`text-[15px] font-bold ${win ? 'text-sign' : 'text-ink-3'}`}>
          {win && <Check size={16} strokeWidth={3} className="me-1 inline -translate-y-px" />}
          {expectedMin(h).toFixed(1)} expected minutes
        </p>
      </div>
      <div className="mt-3 flex h-7 gap-[2px]" role="img" aria-label={`${h.travel} minutes of travel plus ${risk.toFixed(1)} minutes of risk`}>
        <div className="grid place-items-center rounded-s-md bg-sign text-[13px] font-bold whitespace-nowrap text-white transition-[width] duration-300" style={{ width: `${(h.travel / SCALE) * 100}%` }}>
          {h.travel} min travel
        </div>
        <div
          className="grid place-items-center overflow-hidden rounded-e-md bg-amber text-[13px] font-bold whitespace-nowrap text-ink transition-[width] duration-300"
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
      <div>
        <h2 className="text-[34px] leading-tight font-extrabold text-ink">The nearest hospital is not always the fastest treatment</h2>
        <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
          BiteLine ranks by expected time to treatment: the drive, plus the chance the medicine is not there times the detour that would cost. A stock count nobody has confirmed for days loses rank on its own.
        </p>
        <label className="mt-6 block">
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
      <div className="grid gap-3">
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

export default function Landing() {
  const base = window.location.pathname + window.location.search;
  return (
    <div className="bg-white">
      <PageBand active="/">
        <div className="grid items-center gap-12 pt-10 pb-16 lg:grid-cols-[1.3fr_0.7fr] lg:pt-14 lg:pb-0">
          <div className="lg:pb-20">
            <h1 className="text-[40px] leading-[1.05] font-extrabold tracking-tight sm:text-[54px] xl:text-[60px]">
              Maps show hospitals.
              <br />
              BiteLine shows medicine.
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
                  <Check size={16} strokeWidth={3} className="text-amber" /> {x}
                </li>
              ))}
            </ul>
          </div>
          {/* The product itself, running. It hangs over the edge of the band into the page below. */}
          <div className="hidden lg:-mb-28 lg:block">
            <PhoneFrame src={`${base}#/help`} title="BiteLine helper view, live" height={640} />
          </div>
        </div>
      </PageBand>

      <section className="mx-auto max-w-[1240px] px-5 pt-16 sm:px-8 lg:pt-40">
        <div className="max-w-2xl">
          <h2 className="text-[34px] leading-tight font-extrabold text-ink">In October, the vaccine was there. Nobody could see it.</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
            Families in Rawalpindi went door to door for rabies vaccine. Private hospitals had run out; public hospitals nearby had free stock. BiteLine connects the three people who each hold part of the picture.
          </p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {ROLES.map((r) => (
            <a key={r.href} href={r.href} className="panel group flex flex-col p-6 transition-shadow hover:shadow-[var(--shadow-soft)]">
              <div className="flex items-center justify-between">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sign text-white">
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
                Open {r.title.toLowerCase()} <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="mt-20 bg-page py-16">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <RankingExplainer />
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 pt-16 sm:px-8">
        <div className="max-w-2xl">
          <h2 className="text-[34px] leading-tight font-extrabold text-ink">AI does the uncertain parts. Rules do the dangerous ones.</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
            Three small models run on the device, with no cloud service. Each one helps a person decide; none of them writes medical advice or overrides a safety rule.
          </p>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {AI_ROLES.map((r) => (
            <div key={r.title} className="rounded-2xl bg-cold-soft p-6">
              <span className="rounded-md bg-cold px-2 py-1 text-[12px] leading-none font-extrabold tracking-wide text-white">AI</span>
              <h3 className="mt-4 text-[20px] font-extrabold text-ink">{r.title}</h3>
              <p className="mt-2 text-[15.5px] leading-relaxed text-ink-2">{r.body}</p>
            </div>
          ))}
        </div>
        <ul className="mt-6 grid gap-2.5 text-[15.5px] text-ink-2 md:grid-cols-3">
          {['First-aid text is fixed and comes from WHO guidance.', 'No stock, no doctor or a failed fridge always blocks a facility.', 'Where antivenom is stored is solved exactly, with stated rules.'].map((x) => (
            <li key={x} className="flex gap-2.5">
              <X size={18} strokeWidth={3} className="mt-1 shrink-0 text-rescue" /> <span>Not AI: {x}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto grid max-w-[1240px] gap-10 px-5 py-16 sm:px-8 md:grid-cols-2">
        <div>
          <h2 className="text-[26px] font-extrabold text-ink">Real in this prototype</h2>
          <ul className="mt-4 grid gap-3 text-[16px] text-ink-2">
            {[
              'Road travel times between 57 towns and 28 facilities, from the OpenStreetMap road network.',
              'The ranking rule, and an exact placement solver that runs in your browser in milliseconds.',
              'First aid from WHO guidance, as fixed text. No chatbot decides anything medical.',
              'It opens and gives first aid with no internet.',
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <Check size={18} strokeWidth={3} className="mt-1 shrink-0 text-sign" /> {x}
              </li>
            ))}
          </ul>
        </div>
        <div>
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

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[14px] text-ink-3 sm:px-8">
          <span>BiteLine. CYE Hackathon 2026, Healthcare track.</span>
          <span>In an emergency in Pakistan, call 1122.</span>
        </div>
      </footer>
    </div>
  );
}

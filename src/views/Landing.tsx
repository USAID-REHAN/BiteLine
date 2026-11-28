import { ArrowUpRight, Play } from 'lucide-react';

const ROLES = [
  { href: '#/help', en: 'Someone has been bitten', ur: 'کسی کو کاٹ لیا ہے', to: 'Helper' },
  { href: '#/facility', en: 'I work at a hospital or clinic', ur: 'میں ہسپتال کے عملے سے ہوں', to: 'Facility console' },
  { href: '#/officer', en: "I plan the district's stock", ur: 'میں ضلعی محکمہ صحت سے ہوں', to: 'District office' },
];

export default function Landing() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="max-w-3xl text-[44px] leading-[1.08] font-extrabold tracking-tight text-ink sm:text-[58px]">Maps show hospitals. BiteLine shows medicine.</h1>
      <p className="mt-5 max-w-2xl text-[19px] leading-relaxed text-ink-2">
        After a snakebite or a dog bite, BiteLine sends you to the nearest place that has the medicine and a doctor right now. It also shows health officials where scarce vials should sit.
      </p>

      {/* A direction sign: three destinations, one arrow each. */}
      <nav className="sign mt-9 !p-0" aria-label="Choose your screen">
        <ul className="divide-y-2 divide-white/90 px-[6px]">
          {ROLES.map((r) => (
            <li key={r.href}>
              <a href={r.href} className="group flex items-center justify-between gap-5 px-6 py-5 hover:bg-white/8">
                <span className="min-w-0">
                  <span lang="ur" dir="rtl" className="ur-tight block text-left text-[22px] font-bold">
                    {r.ur}
                  </span>
                  <span className="block text-[21px] font-bold">{r.en}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3 text-[17px] font-semibold">
                  <span className="hidden sm:inline">{r.to}</span>
                  <ArrowUpRight size={40} strokeWidth={2.6} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <a href="#/demo" className="mt-5 inline-flex h-14 items-center gap-3 rounded-xl bg-ink px-6 text-[17px] font-bold text-white hover:bg-ink-2">
        <Play size={20} /> See all three screens work together
      </a>

      <div className="mt-12 grid gap-8 border-t border-line pt-8 md:grid-cols-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Why it exists</h2>
          <p className="mt-2 text-[16px] leading-relaxed text-ink-2">
            In October 2026, families in Rawalpindi went door to door for rabies vaccine. Private hospitals had run out. Public hospitals nearby had free stock. Nobody could see it.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-bold text-ink">How it decides</h2>
          <p className="mt-2 text-[16px] leading-relaxed text-ink-2">
            It ranks by expected time to treatment: travel time, plus the chance the medicine is not there times the detour that would cost. Old stock counts lose rank on their own.
          </p>
        </div>
        <div>
          <h2 className="text-lg font-bold text-ink">What is real here</h2>
          <p className="mt-2 text-[16px] leading-relaxed text-ink-2">
            Road travel times, the routing rule and the placement solver are real and run in your browser. Stock levels are demo data. No doctor has reviewed the rules yet.
          </p>
        </div>
      </div>

      <p className="mt-10 text-sm text-ink-3">CYE Hackathon 2026, Healthcare track. Sahi jagah, sahi waqt.</p>
    </div>
  );
}

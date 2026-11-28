import { useState } from 'react';

const STEPS = [
  'On the phone, tap the dog bite sign and continue. The nearest hospitals are skipped: one has no vaccine, one has no antibody shot.',
  'Tap "We are going here". The hospital console on the right shows the family on the way, with the medicine held.',
  'In the console, switch to the district office and open Smart plan. Tap "Apply these moves".',
  'On the phone, start again with a snake bite near Kotli Sattian. Antivenom is now minutes away instead of two hours.',
  'Back in the hospital console, take the stock to zero. The phone reroutes on its own.',
];

/** The three screens side by side, sharing live state: the page for the video and the pitch. */
export default function Demo() {
  const [right, setRight] = useState<'facility' | 'officer'>('facility');
  const base = window.location.pathname + window.location.search;

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-extrabold tracking-tight text-ink">One change, every screen</h1>
          <p className="mt-1 max-w-2xl text-[16px] text-ink-2">A tap on any screen reaches the others at once. Each of these is the real app, not a recording.</p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 xl:grid-cols-[430px_minmax(0,1fr)]">
        <div>
          <p className="mb-2 text-sm font-bold text-ink-2">Helper's phone</p>
          <div className="mx-auto w-full max-w-[430px] rounded-[44px] border-[10px] border-ink bg-ink shadow-xl">
            <iframe title="Helper view" src={`${base}#/help`} className="h-[780px] w-full rounded-[34px] bg-white" />
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" className="flex gap-1 rounded-xl bg-white p-1">
              {(
                [
                  ['facility', 'Hospital console'],
                  ['officer', 'District office'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={right === id}
                  onClick={() => setRight(id)}
                  className={`h-10 rounded-lg px-4 text-[15px] font-bold ${right === id ? 'bg-ink text-white' : 'text-ink-2 hover:bg-page'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {/* Both frames stay mounted so neither loses its place when you switch. */}
          <iframe title="Hospital console" src={`${base}#/facility?id=dhq_rwp`} className={`h-[800px] w-full rounded-2xl border border-line bg-page ${right === 'facility' ? '' : 'hidden'}`} />
          <iframe title="District office" src={`${base}#/officer`} className={`h-[800px] w-full rounded-2xl border border-line bg-page ${right === 'officer' ? '' : 'hidden'}`} />
        </div>
      </div>

      <section className="mt-8 max-w-3xl">
        <h2 className="text-lg font-bold text-ink">A two-minute walk-through</h2>
        <ol className="mt-3 grid gap-2.5">
          {STEPS.map((s, i) => (
            <li key={i} className="flex gap-3 text-[16px] text-ink-2">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sign text-sm font-extrabold text-white">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

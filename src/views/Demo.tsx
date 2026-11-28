import { useState } from 'react';
import { PhoneFrame } from '../ui/bits';
import { PageBand } from '../ui/chrome';

/** Both screens fill the window under the app bar and title, so nothing that reacts is below the fold. */
const FRAME_HEIGHT = 'max(460px, calc(100dvh - 190px))';

const STEPS = [
  ['On the phone', 'Tap the dog or other animal bite sign, choose a place (or use your location), and continue to the results.'],
  ['On the phone', 'Tap "We are going here". The hospital sees the family coming.'],
  ['Hospital console', 'Switch the medicine fridge off. The phone warns the family at once and offers the next place.'],
  ['District office', 'Open Smart plan and tap "Apply these moves". The vials are on the road until each hospital confirms; tap "Skip to after delivery (demo)" to jump ahead.'],
  ['On the phone', 'Start again: snake bite, village near Kotli Sattian. Minutes, not hours.'],
];

/** The three screens side by side, sharing live state: the page for the video and the pitch. */
export default function Demo() {
  const [right, setRight] = useState<'facility' | 'officer'>('facility');
  const base = window.location.pathname + window.location.search;

  return (
    <PageBand active="/demo" wide className="min-h-dvh pb-14">
      {/* Kept short so both screens fit a 1366 x 768 laptop: judges watch one tap reach the other screen. */}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-1 pb-4">
        <h1 className="text-[24px] leading-tight font-extrabold tracking-tight">One change, every screen</h1>
        <p className="text-[15px] text-white/75">Each of these is the real app. A tap on one reaches the others within a second.</p>
      </div>

      <div className="grid gap-8 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div>
          <p className="mb-3 flex items-center gap-2 text-[14px] font-bold text-white/70">
            <span className="live-dot h-2 w-2 rounded-full bg-amber" /> Helper's phone
          </p>
          <PhoneFrame src={`${base}#/help`} title="Helper view" height={FRAME_HEIGHT} />
        </div>

        <div className="min-w-0">
          <div role="tablist" className="mb-3 flex gap-1">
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
                className={`rounded-full px-4 py-2 text-[14px] font-bold transition-colors ${right === id ? 'bg-white text-sign-deep' : 'text-white/75 ring-1 ring-white/25 ring-inset hover:bg-white/10'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {/* Both frames stay mounted so neither loses its place when you switch. */}
          <div className="overflow-hidden rounded-3xl shadow-[var(--shadow-lift)] ring-1 ring-white/15">
            <iframe title="Hospital console" src={`${base}#/facility?id=dhq_rwp`} style={{ height: FRAME_HEIGHT }} className={`block w-full bg-page ${right === 'facility' ? '' : 'hidden'}`} />
            <iframe title="District office" src={`${base}#/officer`} style={{ height: FRAME_HEIGHT }} className={`block w-full bg-page ${right === 'officer' ? '' : 'hidden'}`} />
          </div>
        </div>
      </div>

      <section className="mt-12">
        <h2 className="text-[20px] font-extrabold">A two-minute walk-through</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {STEPS.map(([where, what], i) => (
            <li key={i} className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-amber text-[15px] font-extrabold text-ink">{i + 1}</span>
              <p className="mt-3 text-[13px] font-bold text-amber">{where}</p>
              <p className="mt-1 text-[15px] leading-snug text-white/85">{what}</p>
            </li>
          ))}
        </ol>
      </section>
    </PageBand>
  );
}

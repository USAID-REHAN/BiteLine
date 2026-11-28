import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { useStore } from '../store';
import { DemoBadge, Wordmark } from './bits';

const NAV = [
  { href: '#/help', path: '/help', label: 'Helper' },
  { href: '#/facility', path: '/facility', label: 'Hospital console' },
  { href: '#/officer', path: '/officer', label: 'District office' },
  { href: '#/demo', path: '/demo', label: 'Live demo' },
];

export const isEmbedded = () => window.self !== window.top;

/** Controls that exist only so a demo can be reset or run "at night". */
function DemoMenu() {
  const clockHour = useStore((s) => s.clockHour);
  const setClockHour = useStore((s) => s.setClockHour);
  const reset = useStore((s) => s.reset);
  return (
    <details className="group relative">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-full px-3.5 text-[14px] font-bold text-white ring-1 ring-white/25 ring-inset hover:bg-white/10 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal size={15} />
        <span className="hidden sm:inline">Demo controls</span>
        {clockHour != null && <span className="rounded-full bg-amber px-2 py-0.5 text-[11px] text-ink">{clockHour === 2 ? '2 am' : '2 pm'}</span>}
      </summary>
      <div className="absolute end-0 z-30 mt-2 w-72 rounded-2xl bg-white p-4 text-ink shadow-[var(--shadow-lift)] ring-1 ring-line">
        <label className="block text-[14px] font-bold text-ink">
          Time at the facilities
          <select value={clockHour ?? ''} onChange={(e) => setClockHour(e.target.value === '' ? null : Number(e.target.value))} className="field mt-1.5 !h-11 !text-[15px]">
            <option value="">Real time</option>
            <option value="14">2 pm: day clinics open</option>
            <option value="2">2 am: only 24-hour hospitals</option>
          </select>
        </label>
        <button type="button" onClick={reset} className="btn btn-quiet mt-3 w-full !min-h-11 !text-[15px]">
          <RotateCcw size={16} /> Reset all demo data
        </button>
        <p className="mt-3 text-[13px] leading-snug text-ink-3">Stock levels, phone numbers and private hospital names are simulated.</p>
      </div>
    </details>
  );
}

function AppBar({ active }: { active: string }) {
  return (
    <header className="no-print flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
      <a href="#/" aria-label="BiteLine home">
        <Wordmark light />
      </a>
      <nav className="order-3 flex w-full gap-1 overflow-x-auto [scrollbar-width:none] md:order-none md:w-auto [&::-webkit-scrollbar]:hidden">
        {NAV.map((n) => {
          const on = active === n.path;
          return (
            <a
              key={n.href}
              href={n.href}
              aria-current={on ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-[15px] font-bold whitespace-nowrap transition-colors ${on ? 'bg-white text-sign-deep' : 'text-white/80 hover:bg-white/10 hover:text-white'}`}
            >
              {n.label}
            </a>
          );
        })}
      </nav>
      <div className="flex items-center gap-2">
        <DemoBadge dark />
        <DemoMenu />
      </div>
    </header>
  );
}

/**
 * Every desktop page opens with the same deep-green band: the app bar, then the page's own
 * heading. Inside the demo page's frames the app bar is dropped and only the heading stays.
 */
export function PageBand({ active, children, wide = false, className = '' }: { active: string; children?: ReactNode; wide?: boolean; className?: string }) {
  const embedded = isEmbedded();
  return (
    <div className={`band ${className}`}>
      <div className={`mx-auto px-5 sm:px-8 ${wide ? 'max-w-[1480px]' : 'max-w-[1240px]'}`}>
        {!embedded && <AppBar active={active} />}
        {embedded && (
          <div className="flex justify-end pt-3">
            <DemoBadge dark />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

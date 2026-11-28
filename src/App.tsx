import { RotateCcw } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useStore } from './store';
import { DemoStrip, Wordmark } from './ui/bits';
import Demo from './views/Demo';
import Facility from './views/Facility';
import Helper from './views/Helper';
import Landing from './views/Landing';

/** The district dashboard brings the solver with it, so it loads only when someone opens it. */
const Officer = lazy(() => import('./views/Officer'));

/** Hash routing, so the app works from any static host and any sub-path. */
function useRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const [path, query] = hash.replace(/^#/, '').split('?');
  return { path: path || '/', params: new URLSearchParams(query ?? '') };
}

const NAV = [
  { href: '#/help', label: 'Helper' },
  { href: '#/facility', label: 'Facility' },
  { href: '#/officer', label: 'District office' },
  { href: '#/demo', label: 'Live demo' },
];

function DemoControls() {
  const clockHour = useStore((s) => s.clockHour);
  const setClockHour = useStore((s) => s.setClockHour);
  const reset = useStore((s) => s.reset);
  return (
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-2 text-sm font-semibold text-ink-2">
        <span className="hidden sm:inline">Time at facilities</span>
        <select
          value={clockHour ?? ''}
          onChange={(e) => setClockHour(e.target.value === '' ? null : Number(e.target.value))}
          className="h-10 rounded-lg border border-line bg-white px-2 text-sm font-semibold text-ink"
        >
          <option value="">Real time</option>
          <option value="14">2 pm (day)</option>
          <option value="2">2 am (night)</option>
        </select>
      </label>
      <button type="button" onClick={reset} className="flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-page" title="Put every count back to the starting demo data">
        <RotateCcw size={15} /> Reset demo
      </button>
    </div>
  );
}

export default function App() {
  const { path, params } = useRoute();
  const embedded = window.self !== window.top;

  if (path === '/help') return <Helper />;

  const page =
    path === '/facility' ? (
      <Facility facilityId={params.get('id') ?? 'dhq_rwp'} onSelect={(id) => (window.location.hash = `#/facility?id=${id}`)} />
    ) : path === '/officer' ? (
      <Suspense fallback={<p className="px-4 py-10 text-center text-ink-2">Loading the district office...</p>}>
        <Officer />
      </Suspense>
    ) : path === '/demo' ? (
      <Demo />
    ) : (
      <Landing />
    );

  return (
    <div className="min-h-dvh">
      <DemoStrip>Demo data. Stock levels, phone numbers and private hospital names are simulated.</DemoStrip>
      {!embedded && (
        <header className="no-print border-b border-line bg-white">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5">
            <a href="#/" aria-label="BiteLine home">
              <Wordmark />
            </a>
            <nav className="flex flex-wrap gap-1">
              {NAV.map((n) => {
                const active = `#${path}` === n.href;
                return (
                  <a key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-[15px] font-bold ${active ? 'bg-sign-soft text-sign-deep' : 'text-ink-2 hover:bg-page'}`}>
                    {n.label}
                  </a>
                );
              })}
            </nav>
            <DemoControls />
          </div>
        </header>
      )}
      {page}
    </div>
  );
}

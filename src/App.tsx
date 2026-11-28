import { lazy, Suspense, useEffect, useState } from 'react';
import Helper from './views/Helper';

/**
 * The helper view is what someone opens in an emergency, so it is the only screen in the first
 * download. Everything else, including the solver and the map, loads when it is opened.
 */
const Landing = lazy(() => import('./views/Landing'));
const Facility = lazy(() => import('./views/Facility'));
const Demo = lazy(() => import('./views/Demo'));
const Officer = lazy(() => import('./views/Officer'));

const Opening = () => <div className="band min-h-dvh px-6 py-16 text-center text-lg font-semibold text-white/80">Opening...</div>;

/** Hash routing, so the app works from any static host and any sub-path. */
function useRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => {
      // An in-page anchor (#problem) is not a screen: leave the route alone.
      if (window.location.hash && !window.location.hash.startsWith('#/')) return;
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const [path, query] = hash.replace(/^#/, '').split('?');
  return { path: path || '/', params: new URLSearchParams(query ?? '') };
}

export default function App() {
  const { path, params } = useRoute();
  // Keyed by screen, so each one settles in when it opens. Not the emergency screen: it appears
  // at once, and a moving wrapper would briefly carry its fixed 1122 button with it.
  return (
    <div key={path} className={path === '/help' ? undefined : 'screen-in'}>
      <Screen path={path} params={params} />
    </div>
  );
}

function Screen({ path, params }: { path: string; params: URLSearchParams }) {
  if (path === '/help') return <Helper />;
  return (
    <Suspense fallback={<Opening />}>
      {path === '/facility' ? (
        <Facility facilityId={params.get('id') ?? 'dhq_rwp'} onSelect={(id) => (window.location.hash = `#/facility?id=${id}`)} />
      ) : path === '/officer' ? (
        <Officer />
      ) : path === '/demo' ? (
        <Demo />
      ) : (
        <Landing />
      )}
    </Suspense>
  );
}

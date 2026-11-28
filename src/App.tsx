import { lazy, Suspense, useEffect, useState } from 'react';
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

export default function App() {
  const { path, params } = useRoute();

  if (path === '/help') return <Helper />;
  if (path === '/facility') {
    return <Facility facilityId={params.get('id') ?? 'dhq_rwp'} onSelect={(id) => (window.location.hash = `#/facility?id=${id}`)} />;
  }
  if (path === '/officer') {
    return (
      <Suspense fallback={<div className="band min-h-dvh px-6 py-16 text-center text-lg font-semibold text-white/80">Opening the district office...</div>}>
        <Officer />
      </Suspense>
    );
  }
  if (path === '/demo') return <Demo />;
  return <Landing />;
}

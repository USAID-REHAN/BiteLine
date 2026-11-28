import '@fontsource-variable/overpass/wght.css';
import '@fontsource/noto-nastaliq-urdu/arabic-400.css';
import '@fontsource/noto-nastaliq-urdu/arabic-700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { autoJoin } from './sync';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// A link with ?room=CODE joins that live room; without one the app works on this device alone.
autoJoin();

// Offline support: first aid and the 1122 button must work with no network.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // If an old cached copy opened and a newer version takes over moments later, show the new one
  // straight away. Only in the first seconds, so nobody loses their place mid-task.
  const hadController = !!navigator.serviceWorker.controller;
  const loadedAt = Date.now();
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded || Date.now() - loadedAt > 15_000) return;
    reloaded = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* The app works without it; it just will not open offline. */
    });
  });
}

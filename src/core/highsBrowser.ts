import wasmUrl from 'highs/runtime?url';
import type { LpSolver } from './optimizer';

let cached: Promise<LpSolver> | null = null;

/** Loads the HiGHS solver (WebAssembly) once, on first use, and reuses it. Runs entirely in the browser. */
export function loadSolver(): Promise<LpSolver> {
  cached ??= import('highs').then(({ default: loadHighs }) => loadHighs({ locateFile: () => wasmUrl }) as unknown as LpSolver);
  return cached;
}

/** Forget a solver that failed, so the next plan tries a clean load. */
export function resetSolver(): void {
  cached = null;
}

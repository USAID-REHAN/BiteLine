import type { ReactNode } from 'react';

/**
 * Outcome bands are ordered (sooner is better), so they share one hue from dark to light;
 * "no antivenom" is a neutral grey. Every segment carries its value and the legend names
 * each band, so nothing depends on colour alone.
 */
export const OUTCOME = [
  { key: 'within60', label: 'Within 1 hour', color: '#4f46e5', text: '#ffffff' },
  { key: 'within120', label: '1 to 2 hours', color: '#8b87f5', text: '#ffffff' },
  { key: 'later', label: '2 to 4 hours', color: '#c9c7fb', text: '#13122b' },
  { key: 'none', label: 'No antivenom', color: '#dedfe8', text: '#46455f' },
] as const;

export type OutcomeKey = (typeof OUTCOME)[number]['key'];

export function OutcomeLegend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13.5px] font-semibold text-ink-2">
      {OUTCOME.map((o) => (
        <li key={o.key} className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px]" style={{ background: o.color }} />
          {o.label}
        </li>
      ))}
    </ul>
  );
}

/** One stacked bar: the four outcome bands as shares of all patients. */
export function OutcomeBar({
  title, headline, note, values, format, emphasis = false,
}: {
  title: string;
  /** The one figure to read first, shown large on the right. */
  headline?: string;
  note?: ReactNode;
  values: Record<OutcomeKey, number>;
  /** Turns a raw value into its label, for example "20%" or "49". */
  format: (v: number) => string;
  emphasis?: boolean;
}) {
  const total = OUTCOME.reduce((sum, o) => sum + values[o.key], 0) || 1;
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className={`text-[15px] font-bold ${emphasis ? 'text-sign-deep' : 'text-ink'}`}>{title}</p>
          {note && <p className="text-[13.5px] text-ink-3">{note}</p>}
        </div>
        {headline && <p className={`shrink-0 text-[26px] leading-none font-extrabold tracking-tight tabular-nums ${emphasis ? 'text-sign' : 'text-ink'}`}>{headline}</p>}
      </div>
      <div className="mt-2 flex h-9 gap-[2px]" role="img" aria-label={`${title}: ${OUTCOME.map((o) => `${o.label} ${format(values[o.key])}`).join(', ')}`}>
        {OUTCOME.map((o, i) => {
          const share = (values[o.key] / total) * 100;
          if (share <= 0.05) return null;
          return (
            <div
              key={o.key}
              title={`${o.label}: ${format(values[o.key])}`}
              className={`grid min-w-0 place-items-center overflow-hidden text-[13px] font-bold transition-[width] duration-500 ${i === 0 ? 'rounded-s-md' : ''} ${i === OUTCOME.length - 1 ? 'rounded-e-md' : ''}`}
              style={{ width: `${share}%`, background: o.color, color: o.text }}
            >
              {share >= 7 ? format(values[o.key]) : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Need against supply as one bar on a dark band: the bright part is what exists. */
export function GapBar({ need, have }: { need: number; have: number }) {
  const share = Math.min(100, (have / Math.max(need, 1)) * 100);
  return (
    <div role="img" aria-label={`${have} vials on the shelf against ${Math.round(need)} needed a year`}>
      <div className="relative h-4 overflow-hidden rounded-full bg-white/15">
        <div className="absolute inset-y-0 start-0 rounded-full bg-amber transition-[width] duration-700" style={{ width: `${share}%` }} />
      </div>
      <div className="mt-2 flex justify-between gap-4 text-[14px] font-semibold">
        <span className="text-amber">{have.toLocaleString()} vials on the shelf</span>
        <span className="text-white/75">{Math.round(need).toLocaleString()} needed a year</span>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';

/**
 * Outcome bands are ordered (sooner is better), so they share one hue from dark to light;
 * "not treated" is a neutral grey. Every segment also carries its value, and the legend names
 * each band, so nothing depends on colour alone.
 */
export const OUTCOME = [
  { key: 'within60', label: 'Within 1 hour', color: '#0a5c3a', text: '#ffffff' },
  { key: 'within120', label: '1 to 2 hours', color: '#3e9b6e', text: '#ffffff' },
  { key: 'later', label: '2 to 4 hours', color: '#a7d3bb', text: '#10231b' },
  { key: 'none', label: 'No antivenom', color: '#c7d0cb', text: '#10231b' },
] as const;

export type OutcomeKey = (typeof OUTCOME)[number]['key'];

export function OutcomeLegend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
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
  title, note, values, format,
}: {
  title: string;
  note?: ReactNode;
  values: Record<OutcomeKey, number>;
  /** Turns a raw value into its label, for example "20%" or "49". */
  format: (v: number) => string;
}) {
  const total = OUTCOME.reduce((sum, o) => sum + values[o.key], 0) || 1;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="text-[15px] font-bold text-ink">{title}</p>
        {note && <p className="text-sm text-ink-2">{note}</p>}
      </div>
      <div className="mt-1.5 flex h-8 gap-0.5" role="img" aria-label={`${title}: ${OUTCOME.map((o) => `${o.label} ${format(values[o.key])}`).join(', ')}`}>
        {OUTCOME.map((o, i) => {
          const share = (values[o.key] / total) * 100;
          if (share <= 0.05) return null;
          return (
            <div
              key={o.key}
              title={`${o.label}: ${format(values[o.key])}`}
              className={`grid min-w-0 place-items-center overflow-hidden text-[13px] font-bold transition-[width] duration-500 ${i === 0 ? 'rounded-s-[4px]' : ''} ${i === OUTCOME.length - 1 ? 'rounded-e-[4px]' : ''}`}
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

/** Need against supply as one bar: the filled part is what exists. */
export function GapBar({ need, have, unit }: { need: number; have: number; unit: string }) {
  const share = Math.min(100, (have / Math.max(need, 1)) * 100);
  return (
    <div>
      <div className="relative h-11 overflow-hidden rounded-[6px] bg-none" role="img" aria-label={`${have} ${unit} available against ${need} needed`}>
        <div className="absolute inset-y-0 start-0 bg-sign transition-[width] duration-500" style={{ width: `${share}%` }} />
        <span className="absolute inset-y-0 start-3 flex items-center text-[15px] font-bold text-white">{have.toLocaleString()} on the shelf</span>
        <span className="absolute inset-y-0 end-3 flex items-center text-[15px] font-bold text-ink">{Math.round(need).toLocaleString()} needed a year</span>
      </div>
    </div>
  );
}

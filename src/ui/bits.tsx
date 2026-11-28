import { Minus, Plus } from 'lucide-react';
import type { ReactNode, SVGProps } from 'react';

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0a5c3a" />
      <rect x="5" y="5" width="54" height="54" rx="10" fill="none" stroke="#fff" strokeWidth="2.5" />
      <circle cx="18" cy="44" r="5" fill="#f5b301" />
      <path d="M18 44 C 18 26, 34 34, 34 22" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 8" />
      <path d="M46 14v16M38 22h16" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`latin inline-flex items-center gap-2 font-extrabold tracking-tight text-ink ${className}`}>
      <BrandMark />
      <span className="text-xl">BiteLine</span>
    </span>
  );
}

/** A snake, because the icon set has none. */
export function SnakeGlyph(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path d="M9 39c9 4 22 2 22-6 0-8-17-6-17-15 0-8 11-10 19-6" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="35" cy="13.5" r="4.2" fill="currentColor" />
      <path d="M39 13.5l4.5-2.2M39 13.5l4.5 2.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const TONES = {
  ok: 'bg-sign-soft text-sign-deep',
  warn: 'bg-amber-soft text-amber-deep',
  bad: 'bg-rescue-soft text-rescue-deep',
  cold: 'bg-cold-soft text-cold',
  mute: 'bg-page text-ink-2',
} as const;

export type Tone = keyof typeof TONES;

/** Status is never colour alone: every pill carries an icon or words. */
export function Pill({ tone, icon, children }: { tone: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap ${TONES[tone]}`}>
      {icon}
      {children}
    </span>
  );
}

export function Toggle({
  checked, onChange, label, onText, offText, tone = 'ok',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  onText: string;
  offText: string;
  tone?: 'ok' | 'cold';
}) {
  const on = tone === 'cold' ? 'bg-cold' : 'bg-sign';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-line bg-white px-4 py-3 text-start"
    >
      <span>
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        <span className={`block text-sm font-semibold ${checked ? 'text-sign' : 'text-rescue-deep'}`}>{checked ? onText : offText}</span>
      </span>
      <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${checked ? on : 'bg-rescue'}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${checked ? 'left-7' : 'left-1'}`} />
      </span>
    </button>
  );
}

/** One medicine, one row: big plus and minus for a thumb at a pharmacy counter. */
export function Stepper({
  value, onStep, label, hint, step = 1, bigStep, flashKey,
}: {
  value: number;
  onStep: (delta: number) => void;
  label: string;
  hint?: string;
  step?: number;
  /** Optional second pair of buttons for a larger jump, such as a whole course of 10 vials. */
  bigStep?: number;
  flashKey?: string | number;
}) {
  const small = 'h-12 w-12 rounded-xl border border-line text-sm font-bold text-ink-2 active:bg-page disabled:text-none';
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-line bg-white px-4 py-3">
      <div className="min-w-40">
        <span className="block text-[16px] font-bold text-ink">{label}</span>
        {hint && <span className="block text-sm text-ink-3">{hint}</span>}
      </div>
      <div className="flex items-center gap-2">
        {bigStep && (
          <button type="button" onClick={() => onStep(-bigStep)} disabled={value <= 0} aria-label={`Remove ${bigStep} from ${label}`} className={small}>
            −{bigStep}
          </button>
        )}
        <button
          type="button"
          onClick={() => onStep(-step)}
          disabled={value <= 0}
          aria-label={`Remove ${step} from ${label}`}
          className="grid h-12 w-12 place-items-center rounded-xl border-2 border-ink bg-white text-ink active:bg-page disabled:border-line disabled:text-none"
        >
          <Minus size={24} strokeWidth={3} />
        </button>
        <span key={flashKey} className="flash min-w-20 rounded-lg px-1 text-center text-[40px] leading-none font-extrabold tabular-nums text-ink">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onStep(step)}
          aria-label={`Add ${step} to ${label}`}
          className="grid h-12 w-12 place-items-center rounded-xl bg-ink text-white active:bg-ink-2"
        >
          <Plus size={24} strokeWidth={3} />
        </button>
        {bigStep && (
          <button type="button" onClick={() => onStep(bigStep)} aria-label={`Add ${bigStep} to ${label}`} className={small}>
            +{bigStep}
          </button>
        )}
      </div>
    </div>
  );
}

/** The amber strip that says, on every screen, that nothing here is live data. */
export function DemoStrip({ children }: { children: ReactNode }) {
  return <div className="bg-amber px-4 py-1 text-center text-[13px] font-semibold text-ink">{children}</div>;
}

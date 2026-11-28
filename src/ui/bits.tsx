import { Info, Minus, Plus } from 'lucide-react';
import type { ReactNode, SVGProps } from 'react';

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <rect width="64" height="64" rx="15" fill="#4f46e5" />
      <rect x="5.5" y="5.5" width="53" height="53" rx="10.5" fill="none" stroke="#fff" strokeWidth="2.5" />
      <circle cx="18" cy="44" r="5" fill="#fbbf24" />
      <path d="M18 44 C 18 26, 34 34, 34 22" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 8" />
      <path d="M46 14v16M38 22h16" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ light = false, size = 30 }: { light?: boolean; size?: number }) {
  return (
    <span className={`latin inline-flex items-center gap-2.5 font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>
      <BrandMark size={size} />
      <span className="text-[21px]">BiteLine</span>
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
  mute: 'bg-page text-ink-2 ring-1 ring-line ring-inset',
} as const;

export type Tone = keyof typeof TONES;

/** Status is never colour alone: every pill carries an icon or words. */
export function Pill({ tone, icon, children }: { tone: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] leading-none font-semibold whitespace-nowrap transition-colors duration-300 ${TONES[tone]}`}>
      {icon}
      {children}
    </span>
  );
}

/** Says, on every screen, that the stock shown is not live data. Calm, but always there. */
export function DemoBadge({ children = 'Demo data', dark = false }: { children?: ReactNode; dark?: boolean }) {
  return (
    <span
      title="Stock levels, phone numbers and private hospital names are simulated."
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] leading-none font-bold whitespace-nowrap ${
        dark ? 'bg-white/10 text-white ring-1 ring-white/25 ring-inset' : 'bg-amber-soft text-amber-deep'
      }`}
    >
      <span className="h-2 w-2 rounded-full bg-amber" />
      {children}
    </span>
  );
}

/** A switch as a whole tile: the state is written out, never left to colour. */
export function Toggle({
  checked, onChange, label, onText, offText, icon,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  onText: string;
  offText: string;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3.5 text-start transition-[background-color,border-color,box-shadow] duration-300 hover:shadow-[var(--shadow-soft)] ${
        checked ? 'border-line bg-white hover:border-ink-3' : 'border-rescue bg-rescue-soft'
      }`}
    >
      {icon && <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${checked ? 'bg-sign-soft text-sign' : 'bg-white text-rescue-deep'}`}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold text-ink">{label}</span>
        <span className={`block text-sm font-semibold ${checked ? 'text-sign' : 'text-rescue-deep'}`}>{checked ? onText : offText}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 ${checked ? 'bg-sign' : 'bg-rescue'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all duration-300 ease-[var(--ease-spring)] ${checked ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  );
}

/** One medicine, one tile: a count you can read across a room and buttons for a thumb. */
export function Stepper({
  value, onStep, label, sub, hint, step = 1, bigStep, flashKey, tone = 'ok',
}: {
  /** The same name in Urdu, shown under the label. */
  sub?: string;
  value: number;
  onStep: (delta: number) => void;
  label: string;
  hint?: string;
  step?: number;
  /** Optional second pair of buttons for a larger jump, such as a whole course of 10 vials. */
  bigStep?: number;
  flashKey?: string | number;
  tone?: 'ok' | 'warn' | 'empty';
}) {
  const round = 'grid h-12 w-12 shrink-0 place-items-center rounded-full transition-[background-color,border-color,transform] duration-200 active:scale-90';
  const jump = 'h-9 rounded-full border border-line px-3 text-[13px] font-bold text-ink-2 hover:border-ink-3 hover:bg-page disabled:text-none disabled:hover:border-line';
  return (
    <div className="panel flex flex-col p-5 hover:shadow-[var(--shadow-soft)]">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[16px] font-bold text-ink">{label}</span>
          {sub && (
            <span lang="ur" dir="rtl" className="ur-tight block text-left text-[15px] font-semibold text-ink-3">
              {sub}
            </span>
          )}
        </span>
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${tone === 'ok' ? 'bg-sign-mid' : tone === 'warn' ? 'bg-amber' : 'bg-rescue'}`} aria-hidden="true" />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" onClick={() => onStep(-step)} disabled={value <= 0} aria-label={`Remove ${step} from ${label}`} className={`${round} border-[1.5px] border-ink bg-white text-ink hover:bg-page disabled:border-line disabled:text-none`}>
          <Minus size={22} strokeWidth={3} />
        </button>
        <span key={flashKey} className="flash min-w-0 flex-1 rounded-xl text-center text-[48px] leading-none font-extrabold tracking-tight tabular-nums text-ink">
          {value}
        </span>
        <button type="button" onClick={() => onStep(step)} aria-label={`Add ${step} to ${label}`} className={`${round} bg-ink text-white hover:bg-ink-2`}>
          <Plus size={22} strokeWidth={3} />
        </button>
      </div>
      <div className="mt-3 flex min-h-9 items-center justify-between gap-2">
        {bigStep ? (
          <button type="button" onClick={() => onStep(-bigStep)} disabled={value <= 0} className={jump}>
            −{bigStep}
          </button>
        ) : (
          <span />
        )}
        <span className={`text-center text-sm font-semibold ${tone === 'ok' ? 'text-ink-3' : tone === 'warn' ? 'text-amber-deep' : 'text-rescue-deep'}`}>{hint}</span>
        {bigStep ? (
          <button type="button" onClick={() => onStep(bigStep)} className={jump}>
            +{bigStep}
          </button>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

/** Methodology on demand, so screens stay short for people who just need the answer. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="more">
      <summary>
        <Info size={15} />
        {label}
      </summary>
      <div className="text-[14.5px] leading-relaxed text-ink-2">{children}</div>
    </details>
  );
}

/**
 * A phone, for showing the helper view on wide screens. The frame may ask for the location,
 * so "My current location" works inside it as it does on a real phone.
 */
export function PhoneFrame({ src, title, height = 760 }: { src: string; title: string; height?: number | string }) {
  return (
    <div className="relative mx-auto w-full max-w-[400px] rounded-[46px] bg-[#0c0a1f] p-[10px] shadow-[0_40px_80px_-30px_rgb(12_10_36/0.9),0_0_0_1px_rgb(255_255_255/0.08),0_0_60px_-20px_rgb(109_106_248/0.6)]">
      <iframe title={title} src={src} allow="geolocation" loading="lazy" className="block w-full rounded-[36px] bg-white" style={{ height }} />
    </div>
  );
}

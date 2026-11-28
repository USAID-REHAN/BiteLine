import { Database, Link2, RotateCcw, SlidersHorizontal, Unplug } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { roomRecord, type RoomRecord } from '../cloud';
import { useStore } from '../store';
import { cleanRoomCode, joinRoom, leaveRoom, newRoomCode, roomLink, useLink } from '../sync';
import { DemoBadge, Wordmark } from './bits';

const NAV = [
  { href: '#/help', path: '/help', label: 'Helper' },
  { href: '#/facility', path: '/facility', label: 'Hospital console' },
  { href: '#/officer', path: '/officer', label: 'District office' },
  { href: '#/demo', path: '/demo', label: 'Live demo' },
];

export const isEmbedded = () => window.self !== window.top;

/** A QR code for a link, drawn on the device. The library loads only when one is needed. */
function Qr({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import('qrcode').then((qr) => qr.toDataURL(value, { margin: 1, width: 240, color: { dark: '#1e1b4b', light: '#ffffff' } })).then((url) => {
      if (live) setSrc(url);
    });
    return () => {
      live = false;
    };
  }, [value]);
  return src ? <img src={src} alt="QR code to open the helper view on another device" className="mx-auto h-40 w-40 rounded-lg" /> : <div className="mx-auto h-40 w-40 rounded-lg bg-page" />;
}

/** What the hosted database has recorded for this room: proof the data outlives the tab. */
function SavedInDatabase() {
  const link = useLink();
  const [record, setRecord] = useState<RoomRecord | null>(null);
  useEffect(() => {
    if (!link.room || !link.lastSyncAt) return;
    let live = true;
    // The tables are written by the database a moment after each save.
    const id = window.setTimeout(() => {
      void roomRecord(link.room!).then((r) => live && setRecord(r));
    }, 600);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [link.room, link.lastSyncAt]);
  const saved = link.rev > 0 && !link.unsent && !link.pending;
  return (
    <div className="mt-2.5 rounded-xl bg-sign-tint px-3 py-2.5 text-[13px] leading-snug ring-1 ring-sign-soft">
      <p className="flex items-center gap-1.5 font-bold text-sign-deep">
        <Database size={14} /> {saved ? `Saved in the database · revision ${link.rev}` : link.unsent ? 'Not saved yet: retrying...' : 'Saving to the database...'}
      </p>
      {record && (
        <p className="mt-0.5 text-ink-2">
          {record.journeys} journey{record.journeys === 1 ? '' : 's'} recorded, {record.treated} treated, {record.activity} activity entr{record.activity === 1 ? 'y' : 'ies'}.
        </p>
      )}
    </div>
  );
}

/** Start or join a live room, so another phone or laptop shares the same state. */
function LinkDevices() {
  const link = useLink();
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);

  if (link.status === 'off' || link.status === 'failed') {
    return (
      <div>
        <p className="text-[14px] font-bold text-ink">Link another device</p>
        <p className="mt-1 text-[13px] leading-snug text-ink-3">Open the helper on a phone and this screen on a laptop, sharing the same live data, saved in the database.</p>
        <button type="button" onClick={() => void joinRoom(newRoomCode())} className="btn btn-primary mt-2.5 w-full !min-h-11 !text-[15px]">
          <Link2 size={16} /> Start a live room
        </button>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length >= 4) void joinRoom(code);
          }}
        >
          <input value={code} onChange={(e) => setCode(cleanRoomCode(e.target.value))} placeholder="Room code" aria-label="Room code" className="field !h-11 min-w-0 flex-1 !text-[15px] tracking-widest uppercase" />
          <button type="submit" disabled={code.length < 4} className="btn btn-quiet !min-h-11 !px-3.5 !text-[15px]">
            Join
          </button>
        </form>
        {link.status === 'failed' && <p className="mt-2 text-[13px] font-semibold text-rescue-deep">Could not reach the database. The app still works on this device.</p>}
      </div>
    );
  }

  const url = roomLink(link.room!);
  return (
    <div>
      <p className="flex items-center justify-between text-[14px] font-bold text-ink">
        Live room
        <span className={`flex items-center gap-1.5 text-[13px] ${link.status === 'live' ? 'text-sign' : 'text-amber-deep'}`}>
          <span className={`h-2 w-2 rounded-full ${link.status === 'live' ? 'live-dot bg-sign-mid' : 'bg-amber'}`} />
          {link.status === 'live' ? 'Connected' : 'Connecting...'}
        </span>
      </p>
      <p className="mt-1 text-center text-[30px] leading-none font-extrabold tracking-[0.18em] text-ink">{link.room}</p>
      <div className="mt-2.5">
        <Qr value={url} />
      </div>
      <p className="mt-2 text-center text-[13px] leading-snug text-ink-3">Scan to open the helper on a phone, or enter the code under Demo controls on another device.</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => setCopied(true));
          }}
          className="btn btn-quiet !min-h-10 !px-2 !text-[14px]"
        >
          {copied ? 'Link copied' : 'Copy link'}
        </button>
        <button type="button" onClick={leaveRoom} className="btn btn-quiet !min-h-10 !px-2 !text-[14px]">
          <Unplug size={15} /> Leave
        </button>
      </div>
      <SavedInDatabase />
      <p className="mt-2 text-[12.5px] leading-snug text-ink-3">Anyone with the code can see and change this room's demo data. A pilot adds facility logins.</p>
    </div>
  );
}

/** Controls that exist only so a demo can be linked, reset or run "at night". */
function DemoMenu() {
  const clockHour = useStore((s) => s.clockHour);
  const setClockHour = useStore((s) => s.setClockHour);
  const reset = useStore((s) => s.reset);
  const link = useLink();
  return (
    <details className="group relative">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-full px-3.5 text-[14px] font-bold text-white ring-1 ring-white/25 ring-inset hover:bg-white/10 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal size={15} />
        <span className="hidden sm:inline">Demo controls</span>
        {link.room && <span className="rounded-full bg-sign px-2 py-0.5 text-[11px] tracking-wider text-white">{link.room}</span>}
        {clockHour != null && <span className="rounded-full bg-amber px-2 py-0.5 text-[11px] text-ink">{clockHour === 2 ? '2 am' : '2 pm'}</span>}
      </summary>
      <div className="menu-pop absolute end-0 z-30 mt-2 grid w-80 gap-4 rounded-2xl bg-white p-4 text-ink shadow-[var(--shadow-lift)] ring-1 ring-line">
        <LinkDevices />
        <div className="border-t border-line pt-3">
          <label className="block text-[14px] font-bold text-ink">
            Time at the facilities
            <select value={clockHour ?? ''} onChange={(e) => setClockHour(e.target.value === '' ? null : Number(e.target.value))} className="field mt-1.5 !h-11 !text-[15px]">
              <option value="">Real time</option>
              <option value="14">2 pm: day clinics open</option>
              <option value="2">2 am: only 24-hour hospitals</option>
            </select>
          </label>
          <button type="button" onClick={reset} className="btn btn-quiet mt-2.5 w-full !min-h-11 !text-[15px]">
            <RotateCcw size={16} /> Reset all demo data
          </button>
        </div>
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
export function PageBand({
  active, children, wide = false, className = '', backdrop,
}: {
  active: string;
  children?: ReactNode;
  wide?: boolean;
  className?: string;
  /** Drawn behind everything in the band, edge to edge: the landing page's 3D scene. */
  backdrop?: ReactNode;
}) {
  const embedded = isEmbedded();
  return (
    <div className={`band ${backdrop ? 'relative overflow-hidden' : ''} ${className}`}>
      {backdrop}
      <div className={`relative mx-auto px-5 sm:px-8 ${wide ? 'max-w-[1480px]' : 'max-w-[1240px]'}`}>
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

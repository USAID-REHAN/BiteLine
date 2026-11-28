import { useEffect, useState } from 'react';

/**
 * Whether a hospital console is open on this device (another tab, or a frame on the demo page).
 *
 * Without a live room the phone's "we are going here" only reaches consoles on the same device.
 * The phone must never say "the hospital knows you are coming" unless one is actually listening,
 * so consoles announce themselves here and the phone asks.
 */

const CHANNEL = 'biteline-presence';
const ANNOUNCE_MS = 4000;
const FRESH_MS = 10_000;

type Message = { type: 'ping' } | { type: 'console' };

function open(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
}

/** Mounted by the hospital console: says "a console is here" now, every few seconds, and when asked. */
export function useAnnounceConsole(): void {
  useEffect(() => {
    const channel = open();
    if (!channel) return;
    const say = () => channel.postMessage({ type: 'console' } satisfies Message);
    channel.onmessage = (e: MessageEvent<Message>) => {
      if (e.data?.type === 'ping') say();
    };
    say();
    const id = window.setInterval(say, ANNOUNCE_MS);
    return () => {
      window.clearInterval(id);
      channel.close();
    };
  }, []);
}

/** Used by the phone: true while a hospital console on this device has answered recently. */
export function useConsoleOnThisDevice(): boolean {
  const [lastSeen, setLastSeen] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const channel = open();
    if (!channel) return;
    channel.onmessage = (e: MessageEvent<Message>) => {
      if (e.data?.type === 'console') setLastSeen(Date.now());
    };
    channel.postMessage({ type: 'ping' } satisfies Message);
    const id = window.setInterval(() => setNow(Date.now()), ANNOUNCE_MS);
    return () => {
      window.clearInterval(id);
      channel.close();
    };
  }, []);
  return lastSeen > 0 && now - lastSeen < FRESH_MS;
}

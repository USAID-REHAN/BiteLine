import type { MqttClient } from 'mqtt';
import { create } from 'zustand';
import { STATE_VERSION } from './core/constants';
import type { World } from './core/world';
import { useStore } from './store';

/**
 * Live rooms: the same stock, holds and cases on every device that joins.
 *
 * Devices in a room publish the shared state to a topic on a free public message relay (MQTT
 * over WebSocket) and apply what the others publish. It is opt-in, and with nobody in a room the
 * app works exactly as before, on one device.
 *
 * This is a prototype link, honest about what it is: anyone who knows the room code can read and
 * change the demo data, and the relay keeps only the latest state. A pilot needs a private
 * server with facility logins. Nothing personal is ever sent: the state holds no names or numbers.
 */

/**
 * Free public relays, tried in turn. Venue and university Wi-Fi often block these ports, so the
 * single-device demo page never depends on them.
 */
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081'];
const ROOM_KEY = 'biteline-room';
const topic = (room: string) => `biteline/v${STATE_VERSION}/${room}/world`;

export type LinkStatus = 'off' | 'connecting' | 'live' | 'failed';

interface LinkState {
  status: LinkStatus;
  room: string | null;
  /** When this device last sent or received the shared state. */
  lastSyncAt: number | null;
  /** A change made on this device has not reached the relay yet (the connection dropped). */
  unsent: boolean;
}

export const useLink = create<LinkState>(() => ({ status: 'off', room: null, lastSyncAt: null, unsent: false }));

interface Message {
  rev: number;
  from: string;
  world: World;
}

const me = Math.random().toString(36).slice(2, 10);
let client: MqttClient | null = null;
let stopWatching: (() => void) | null = null;
let rev = 0;
let applyingRemote = false;

/** Six characters that are hard to misread aloud or on a screen. */
export function newRoomCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

export const cleanRoomCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

/** The link someone opens, or scans, to join from another device. */
export function roomLink(room: string, path = '/help'): string {
  return `${window.location.origin}${window.location.pathname}?room=${room}#${path}`;
}

/**
 * Whether a message should replace what this device has.
 * Newer revision wins; when two devices changed things at the same moment, the same one always
 * wins on every device, so they still end up identical.
 */
export function shouldApply(msg: { rev: number; from: string }, localRev: number, self: string): boolean {
  if (msg.from === self) return false;
  return msg.rev > localRev || (msg.rev === localRev && msg.from > self);
}

function publish(room: string, world: World) {
  if (!client?.connected) {
    // Sent as soon as the connection is back, so the phone never claims a message got through.
    useLink.setState({ unsent: true });
    return;
  }
  rev += 1;
  const message: Message = { rev, from: me, world };
  client.publish(topic(room), JSON.stringify(message), { retain: true, qos: 0 });
  useLink.setState({ lastSyncAt: Date.now(), unsent: false });
}

export function leaveRoom(): void {
  stopWatching?.();
  stopWatching = null;
  client?.end(true);
  client = null;
  rev = 0;
  try {
    window.sessionStorage.removeItem(ROOM_KEY);
  } catch {
    /* private mode: nothing to forget */
  }
  useLink.setState({ status: 'off', room: null, lastSyncAt: null, unsent: false });
}

export async function joinRoom(rawCode: string): Promise<void> {
  const room = cleanRoomCode(rawCode);
  if (room.length < 4) return;
  leaveRoom();
  useLink.setState({ status: 'connecting', room });

  let connected: MqttClient | null = null;
  try {
    // Loaded only when someone links devices, so nobody else pays for it.
    const mqtt = (await import('mqtt')).default;
    for (const url of RELAYS) {
      connected = await new Promise<MqttClient | null>((resolve) => {
        const c = mqtt.connect(url, { connectTimeout: 7000, reconnectPeriod: 4000, clean: true });
        const giveUp = window.setTimeout(() => {
          c.end(true);
          resolve(null);
        }, 8000);
        c.once('connect', () => {
          window.clearTimeout(giveUp);
          resolve(c);
        });
        c.once('error', () => {
          window.clearTimeout(giveUp);
          c.end(true);
          resolve(null);
        });
      });
      if (connected) break;
    }
  } catch {
    connected = null;
  }

  // The user may have left, or joined another room, while we were connecting.
  if (useLink.getState().room !== room) {
    connected?.end(true);
    return;
  }
  if (!connected) {
    useLink.setState({ status: 'failed' });
    return;
  }

  client = connected;
  client.on('close', () => useLink.getState().room === room && useLink.setState({ status: 'connecting' }));
  client.on('connect', () => {
    if (useLink.getState().room !== room) return;
    useLink.setState({ status: 'live' });
    if (useLink.getState().unsent) publish(room, useStore.getState().world);
  });
  client.on('message', (_topic, payload) => {
    let msg: Message;
    try {
      msg = JSON.parse(payload.toString()) as Message;
    } catch {
      return;
    }
    // A device running a different build has a different state shape: ignore it rather than break.
    if (!msg?.world || msg.world.version !== STATE_VERSION || !shouldApply(msg, rev, me)) return;
    rev = msg.rev;
    applyingRemote = true;
    useStore.setState({ world: msg.world });
    applyingRemote = false;
    useLink.setState({ lastSyncAt: Date.now() });
  });
  client.subscribe(topic(room));

  stopWatching = useStore.subscribe((state, previous) => {
    if (state.world !== previous.world && !applyingRemote) publish(room, state.world);
  });

  // If the room already has a state, the relay sends it at once and we adopt it.
  // If nothing arrives, this device is the first one in: its state becomes the room's.
  window.setTimeout(() => {
    if (useLink.getState().room === room && rev === 0) publish(room, useStore.getState().world);
  }, 1800);

  try {
    window.sessionStorage.setItem(ROOM_KEY, room);
  } catch {
    /* private mode: the room simply is not remembered across reloads */
  }
  useLink.setState({ status: 'live' });
}

/** Join the room named in the link (?room=CODE) or the one this tab was already in. */
export function autoJoin(): void {
  if (window.self !== window.top) return; // frames follow the page that contains them
  let room = new URLSearchParams(window.location.search).get('room');
  if (!room) {
    try {
      room = window.sessionStorage.getItem(ROOM_KEY);
    } catch {
      room = null;
    }
  }
  if (room) void joinRoom(room);
}

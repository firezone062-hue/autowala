import { NET, isInviteCode, normalizeInviteCode, type RoomInfo } from '@autowala/shared';

/**
 * Small room helpers the landing screen needs. They live apart from Net.ts so the landing
 * page does not have to download the multiplayer library just to look up an invite code.
 */

/** Where the player wants to drive: with whoever is online, in a new private room, or in a friend's room. */
export type RoomTarget = { kind: 'public' } | { kind: 'create' } | { kind: 'join'; code: string };

export function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (fromEnv) return fromEnv;
  // In development Vite serves the page and the game server runs on its own port.
  // In production the game server serves the page itself.
  if (import.meta.env.DEV) return `${location.protocol}//${location.hostname}:${NET.defaultPort}`;
  return location.origin;
}

export type RoomLookup = { ok: true; info: RoomInfo } | { ok: false; why: 'network' | 'busy' };

export async function lookupRoom(code: string, signal?: AbortSignal): Promise<RoomLookup> {
  try {
    const res = await fetch(`${serverUrl()}/api/rooms/${encodeURIComponent(code)}`, { signal });
    if (res.status === 429) return { ok: false, why: 'busy' };
    if (!res.ok) return { ok: false, why: 'network' };
    return { ok: true, info: (await res.json()) as RoomInfo };
  } catch {
    return { ok: false, why: 'network' };
  }
}

/** The invite code in the page address (`?room=ABCDE`), or '' when there is none. */
export function inviteFromUrl(): string {
  const code = normalizeInviteCode(new URLSearchParams(location.search).get('room') ?? '');
  return isInviteCode(code) ? code : '';
}

function urlWithRoom(code: string | null): URL {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  url.hash = '';
  return url;
}

/** The link a friend opens to land on the join form with the code filled in. */
export function inviteLink(code: string): string {
  return urlWithRoom(code).toString();
}

/** Keeps the address bar in step with the room, so a reload offers the same room again. */
export function showRoomInUrl(code: string | null): void {
  try {
    history.replaceState(null, '', urlWithRoom(code));
  } catch {
    /* some embedded browsers forbid it; the game works without */
  }
}

/** The address of the landing screen without any room, used when the player leaves for good. */
export function landingUrl(): string {
  return urlWithRoom(null).toString();
}

/**
 * A random id for this browser install. The game server uses it for one thing only: a player
 * the host removed from a room cannot rejoin that room a second later.
 */
export function installId(): string {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    let id = localStorage.getItem('aw.pid');
    if (!id || !/^[a-z0-9]{8,40}$/.test(id)) {
      id = make();
      localStorage.setItem('aw.pid', id);
    }
    return id;
  } catch {
    return make();
  }
}

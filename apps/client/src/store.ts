import { create } from 'zustand';
import type { PersonalityId } from '@autowala/shared';
// Type only: the sound engine itself must not be pulled into the landing bundle through the store.
import type { AudioBus } from './audio/AudioEngine.ts';
import { DEFAULT_LANG, LANGS, LANG_IDS, type Lang } from './i18n/lang.ts';

export type Phase = 'landing' | 'loading' | 'playing' | 'error';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type NetStatus = 'online' | 'reconnecting' | 'offline' | 'removed';

export interface MissionView {
  personality: PersonalityId;
  destLabel: string;
  destX: number;
  destZ: number;
  fare: number;
  satisfaction: number;
  meter: number;
  timeLeft: number;
  /** Bhukkad Bhai: snacks eaten. Confused Chacha: destination changes so far. */
  count: number;
}

export interface Bubble {
  personality: PersonalityId;
  text: string;
  mood: 'neutral' | 'happy' | 'upset';
  until: number;
}

export interface Toast {
  id: number;
  kind: 'pickup' | 'drop' | 'warn' | 'info';
  title: string;
  lines: string[];
  stars?: number;
  until: number;
}

export interface RoomPlayer {
  nid: number;
  name: string;
  connected: boolean;
  coins: number;
  me: boolean;
  host: boolean;
  /** In the convoy group right now. Always false outside a convoy. */
  together: boolean;
}

export interface ConvoyView {
  phase: 'countdown' | 'on';
  count: number;
  metres: number;
  /** Bit n set: photo spot n is done. */
  photos: number;
  groupSize: number;
  together: boolean;
  coins: number;
  /** Metres to the nearest other auto, or -1 when nobody else is on the map. */
  gap: number;
}

function loadSetting<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

const QUALITIES = ['low', 'medium', 'high', 'ultra'] as const;

/**
 * A first guess at graphics quality. If the game had to lower the quality by itself on this
 * device before (see Game.trackPerformance), it starts from where it ended up. Otherwise the
 * guess comes from what the browser says about the device; it only has to be near, because the
 * game lowers it when frames run long.
 */
export function guessQuality(): Quality {
  const settled = loadSetting<Quality | ''>('aw.quality.auto', QUALITIES, '');
  if (settled) return settled;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency ?? 4;
  // Safari does not report memory at all; a phone that does and reports under 4 GB is a small one.
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (mobile) return cores >= 6 && (memory === undefined || memory >= 4) ? 'medium' : 'low';
  if (cores >= 8 && (memory ?? 4) >= 8) return 'high';
  return 'medium';
}

/** The next quality down, or null from the lowest. */
export function lowerQuality(q: Quality): Quality | null {
  const i = QUALITIES.indexOf(q);
  return i > 0 ? QUALITIES[i - 1] : null;
}

/** The volume groups in the order the pause menu lists them. `meme` is listed only when a pack of reaction clips is there. */
export const AUDIO_BUSES: readonly AudioBus[] = ['vehicle', 'effects', 'ambience', 'voice', 'meme'];

const DEFAULT_BUS_VOLUME: Record<AudioBus, number> = { vehicle: 0.8, effects: 0.9, ambience: 0.6, voice: 1, meme: 0.8 };

/** A saved volume, 0..1. Anything missing or unreadable falls back to the default. */
function loadVolume(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return fallback;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
  } catch {
    return fallback;
  }
}

function saveSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

/** Tells the browser (fonts, screen readers, hyphenation) which language the page is in. */
function markDocumentLang(lang: Lang): void {
  if (typeof document !== 'undefined') document.documentElement.lang = LANGS.find((l) => l.id === lang)?.tag ?? 'en';
}

const savedLang = loadSetting('aw.lang', LANG_IDS, DEFAULT_LANG);
markDocumentLang(savedLang);

export interface GameStore {
  phase: Phase;
  loadingText: string;
  error: string;
  name: string;
  /** The language all text is shown in. */
  lang: Lang;
  quality: Quality;
  /** The player picked the quality themselves, so the game leaves it alone however slow it runs. */
  qualityChosen: boolean;
  /** Master volume, 0..1. */
  volume: number;
  /** Volume of each group on top of the master, 0..1. */
  volumes: Record<AudioBus, number>;
  /** A local pack of reaction clips was found, so its volume slider is worth showing. */
  memePack: boolean;
  muted: boolean;
  paused: boolean;

  speedKmh: number;
  reversing: boolean;
  lights: boolean;
  cameraMode: string;
  fps: number;
  renderScale: number;
  backend: string;
  net: NetStatus;
  code: string;
  isPrivate: boolean;
  myNid: number;
  hostNid: number;
  /** The room sheet (invite code, drivers, convoy) is open. */
  roomOpen: boolean;
  convoy: ConvoyView | null;
  /** Changes every time a group photo is taken; the HUD flashes on it. */
  photoFlash: number;
  district: string;
  street: string;

  coins: number;
  xp: number;
  rides: number;
  rating: number;
  players: RoomPlayer[];
  waitingCount: number;

  mission: MissionView | null;
  bubble: Bubble | null;
  toasts: Toast[];
  hint: string;
  hold: number;

  set: (patch: Partial<GameStore>) => void;
  toast: (t: Omit<Toast, 'id' | 'until'>, ms?: number) => void;
  setLang: (lang: Lang) => void;
  setQuality: (q: Quality) => void;
  /** The game's own change of quality, to keep frames smooth. Remembered as this device's starting point. */
  settleQuality: (q: Quality) => void;
  setVolume: (v: number) => void;
  setBusVolume: (bus: AudioBus, v: number) => void;
}

let toastId = 1;

export const useGame = create<GameStore>((set, get) => ({
  phase: 'landing',
  loadingText: '',
  error: '',
  name: (() => {
    try {
      return localStorage.getItem('aw.name') ?? '';
    } catch {
      return '';
    }
  })(),
  lang: savedLang,
  quality: loadSetting('aw.quality', QUALITIES, guessQuality()),
  qualityChosen: loadSetting<Quality | ''>('aw.quality', QUALITIES, '') !== '',
  volume: loadVolume('aw.volume', 0.7),
  volumes: {
    vehicle: loadVolume('aw.vol.vehicle', DEFAULT_BUS_VOLUME.vehicle),
    effects: loadVolume('aw.vol.effects', DEFAULT_BUS_VOLUME.effects),
    ambience: loadVolume('aw.vol.ambience', DEFAULT_BUS_VOLUME.ambience),
    voice: loadVolume('aw.vol.voice', DEFAULT_BUS_VOLUME.voice),
    meme: loadVolume('aw.vol.meme', DEFAULT_BUS_VOLUME.meme),
  },
  memePack: false,
  muted: false,
  paused: false,

  speedKmh: 0,
  reversing: false,
  lights: false,
  cameraMode: 'chase',
  fps: 0,
  renderScale: 1,
  backend: '',
  net: 'offline',
  code: '',
  isPrivate: false,
  myNid: 0,
  hostNid: 0,
  roomOpen: false,
  convoy: null,
  photoFlash: 0,
  district: 'Purana Bazaar',
  street: '',

  coins: 0,
  xp: 0,
  rides: 0,
  rating: 0,
  players: [],
  waitingCount: 0,

  mission: null,
  bubble: null,
  toasts: [],
  hint: '',
  hold: 0,

  set: (patch) => set(patch),
  toast: (t, ms = 5200) => {
    const now = performance.now();
    const toasts = get().toasts.filter((x) => x.until > now);
    set({ toasts: [...toasts.slice(-2), { ...t, id: toastId++, until: now + ms }] });
  },
  setLang: (lang) => {
    saveSetting('aw.lang', lang);
    markDocumentLang(lang);
    set({ lang });
  },
  setQuality: (q) => {
    saveSetting('aw.quality', q);
    set({ quality: q, qualityChosen: true });
  },
  settleQuality: (q) => {
    saveSetting('aw.quality.auto', q);
    set({ quality: q });
  },
  setVolume: (v) => {
    saveSetting('aw.volume', String(v));
    set({ volume: v });
  },
  setBusVolume: (bus, v) => {
    saveSetting(`aw.vol.${bus}`, String(v));
    set({ volumes: { ...get().volumes, [bus]: v } });
  },
}));

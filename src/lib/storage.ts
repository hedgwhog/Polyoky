/**
 * Everything Polyoky remembers lives in the browser's localStorage.
 * Nothing is sent to a Polyoky server (there is none), and lyric text is never stored.
 */
import { PLAYER_PALETTE, type ThemeId } from '../config';
import type { Player, SplitMode } from '../types';

const PREFIX = 'polyoky.';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: Polyoky still works, it just forgets.
  }
}

function remove(key: string): void {
  localStorage.removeItem(PREFIX + key);
}

/* ---------- Settings ---------- */

export interface Settings {
  /** Used when VITE_SPOTIFY_CLIENT_ID is not set at build time. */
  spotifyClientId: string;
  countdownEnabled: boolean;
  countdownSeconds: number;
  breakSeconds: number;
  lyricsSize: 'small' | 'medium' | 'large';
  /**
   * 'line': the whole line lights up when it starts (honest: LRCLIB only times lines).
   * 'words': colours in word by word (estimated, unless the lyrics have real word timing).
   */
  lyricsHighlight: 'line' | 'words';
  /** Group-photo challenge after song 3, then every hour. */
  photoChallenge: boolean;
  theme: ThemeId;
  volume: number;
  /** The welcome/setup popup has been seen. */
  setupDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  spotifyClientId: '',
  countdownEnabled: true,
  countdownSeconds: 3,
  breakSeconds: 10,
  lyricsSize: 'medium',
  lyricsHighlight: 'line',
  photoChallenge: true,
  theme: 'ruby',
  volume: 0.8,
  setupDone: false,
};

export function loadSettings(): Settings {
  const saved = read<Partial<Settings>>('settings', {});
  // Only keep known settings (drops leftovers from older versions, like AI keys).
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
    if (saved[key] !== undefined) (settings as Record<string, unknown>)[key] = saved[key];
  }
  remove('splits'); // old AI split cache
  return settings;
}

export function saveSettings(settings: Settings): void {
  write('settings', settings);
}

/* ---------- Players (remembered between visits) ---------- */

export function defaultPlayers(): Player[] {
  return [1, 2, 3, 4].map((n, i) => ({
    id: `p${n}`,
    name: `Player ${n}`,
    color: PLAYER_PALETTE[i].value,
  }));
}

/** All four players are remembered; `count` says how many are active. */
export interface SavedPlayerSetup {
  allPlayers: Player[];
  count: number;
  mode: SplitMode;
  shufflePlaylist: boolean;
}

export function loadPlayerSetup(): SavedPlayerSetup {
  const saved = read<Partial<SavedPlayerSetup>>('players', {});
  const allPlayers = saved.allPlayers?.length === 4 ? saved.allPlayers : defaultPlayers();
  return {
    allPlayers,
    count: saved.count ?? 1,
    mode: saved.mode ?? 'logical',
    shufflePlaylist: saved.shufflePlaylist ?? false,
  };
}

export function savePlayerSetup(setup: SavedPlayerSetup): void {
  write('players', setup);
}

/* ---------- Sync nudges (per song) ---------- */

export function loadOffset(trackId: string): number {
  return read<Record<string, number>>('offsets', {})[trackId] ?? 0;
}

export function saveOffset(trackId: string, offsetMs: number): void {
  const offsets = read<Record<string, number>>('offsets', {});
  if (offsetMs === 0) delete offsets[trackId];
  else offsets[trackId] = offsetMs;
  write('offsets', offsets);
}

/* ---------- Chosen lyrics versions (LRCLIB record id per song) ---------- */

export function loadLyricsChoice(trackId: string): number | null {
  return read<Record<string, number>>('lyricsChoice', {})[trackId] ?? null;
}

export function saveLyricsChoice(trackId: string, lrclibId: number | null): void {
  const choices = read<Record<string, number>>('lyricsChoice', {});
  if (lrclibId === null) delete choices[trackId];
  else choices[trackId] = lrclibId;
  write('lyricsChoice', choices);
}

/* ---------- Spotify tokens ---------- */

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export const tokenStore = {
  load: () => read<StoredTokens | null>('tokens', null),
  save: (tokens: StoredTokens) => write('tokens', tokens),
  clear: () => remove('tokens'),
};

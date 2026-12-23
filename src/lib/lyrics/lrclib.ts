/**
 * Fetches lyrics from LRCLIB (https://lrclib.net), a free, open lyrics database.
 * No account or key is needed. Lyrics are kept in memory only, never stored.
 */
import type { Lyrics, Track } from '../../types';
import { APP_NAME, APP_VERSION } from '../../config';
import { parseLrc, parsePlain } from './parse';
import { loadLyricsChoice } from '../storage';

const API = 'https://lrclib.net/api';
const HEADERS = { 'Lrclib-Client': `${APP_NAME} v${APP_VERSION}` };

interface LrclibRecord {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

/** "Song - Remastered 2011" / "Song (feat. X)" -> "Song" */
export function cleanTitle(title: string): string {
  return title
    .replace(/\s*[([]\s*(feat|ft|with)\.?\s[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo|deluxe|bonus|from|radio).*$/i, '')
    .replace(/\s*[([][^)\]]*(remaster|version|edit|live|mono|stereo|deluxe|bonus)[^)\]]*[)\]]/gi, '')
    .trim() || title;
}

async function getJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, { headers: HEADERS });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`LRCLIB error ${response.status}`);
  return (await response.json()) as T;
}

/** Picks the best search result: synced lyrics with a matching duration first. */
function pickBest(records: LrclibRecord[], durationSec: number): LrclibRecord | null {
  const withLyrics = records.filter((r) => r.instrumental || r.plainLyrics || r.syncedLyrics);
  const close = (r: LrclibRecord, tolerance: number) => Math.abs(r.duration - durationSec) <= tolerance;
  return (
    withLyrics.find((r) => r.syncedLyrics && close(r, 3)) ??
    withLyrics.find((r) => r.plainLyrics && close(r, 5)) ??
    withLyrics.find((r) => r.plainLyrics) ??
    null
  );
}

function toLyrics(record: LrclibRecord, track: Track, trustDuration = false): Lyrics | null {
  if (record.instrumental) return null;
  const durationOk = trustDuration || Math.abs(record.duration - track.durationMs / 1000) <= 4;
  if (record.syncedLyrics && durationOk) {
    const lines = parseLrc(record.syncedLyrics);
    if (lines.some((l) => l.text)) return { lines, synced: true };
  }
  const plain = record.plainLyrics ?? (record.syncedLyrics ? record.syncedLyrics.replace(/\[[^\]]*\]/g, '') : null);
  if (!plain) return null;
  const lines = parsePlain(plain, track.durationMs);
  return lines.some((l) => l.text) ? { lines, synced: false } : null;
}

const memoryCache = new Map<string, Promise<Lyrics | null>>();

/** Forget cached lyrics for a track (e.g. after choosing another version). */
export function forgetLyrics(trackId: string): void {
  memoryCache.delete(trackId);
}

/** Returns lyrics for a track, or null when none were found (or it's instrumental). */
export function fetchLyrics(track: Track): Promise<Lyrics | null> {
  let pending = memoryCache.get(track.id);
  if (!pending) {
    pending = findLyrics(track).catch((error) => {
      memoryCache.delete(track.id); // allow a retry later
      throw error;
    });
    memoryCache.set(track.id, pending);
  }
  return pending;
}

async function findLyrics(track: Track): Promise<Lyrics | null> {
  // A version the user picked with "Wrong lyrics?" wins.
  const chosen = loadLyricsChoice(track.id);
  if (chosen !== null) {
    const record = await getJson<LrclibRecord>(`${API}/get/${chosen}`);
    const lyrics = record ? toLyrics(record, track, true) : null;
    if (lyrics) return lyrics;
  }

  const artist = track.artists[0] ?? '';
  const durationSec = Math.round(track.durationMs / 1000);
  const titles = [...new Set([track.name, cleanTitle(track.name)])];

  // 1. Exact lookup (fast, matches on title + artist + album + duration).
  for (const title of titles) {
    const params = new URLSearchParams({
      track_name: title,
      artist_name: artist,
      album_name: track.album,
      duration: String(durationSec),
    });
    const record = await getJson<LrclibRecord>(`${API}/get?${params}`);
    if (record) {
      if (record.instrumental) return null;
      const lyrics = toLyrics(record, track);
      if (lyrics) return lyrics;
    }
  }

  // 2. Search by title + artist, then by free text.
  const searches = [
    new URLSearchParams({ track_name: cleanTitle(track.name), artist_name: artist }),
    new URLSearchParams({ q: `${artist} ${cleanTitle(track.name)}` }),
  ];
  for (const params of searches) {
    const records = await getJson<LrclibRecord[]>(`${API}/search?${params}`);
    const best = records ? pickBest(records, durationSec) : null;
    if (best) return toLyrics(best, track);
  }
  return null;
}

/* ---------- Other versions ("Wrong lyrics?") ---------- */

export interface LyricsVersion {
  id: number;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  synced: boolean;
  /** First few sung lines, to recognise the version. */
  preview: string;
}

/** Lists the lyric versions LRCLIB has for a song, best matches first. */
export async function findLyricsVersions(track: Track): Promise<LyricsVersion[]> {
  const artist = track.artists[0] ?? '';
  const title = cleanTitle(track.name);
  const [byFields, byText] = await Promise.all([
    getJson<LrclibRecord[]>(`${API}/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`),
    getJson<LrclibRecord[]>(`${API}/search?${new URLSearchParams({ q: `${artist} ${title}` })}`),
  ]);
  const seen = new Set<number>();
  const durationSec = track.durationMs / 1000;
  return [...(byFields ?? []), ...(byText ?? [])]
    .filter((r) => !r.instrumental && (r.syncedLyrics || r.plainLyrics) && !seen.has(r.id) && seen.add(r.id))
    .map((r) => {
      const text = r.plainLyrics ?? r.syncedLyrics?.replace(/\[[^\]]*\]/g, '') ?? '';
      return {
        id: r.id,
        title: r.trackName,
        artist: r.artistName,
        album: r.albumName,
        durationSec: r.duration,
        synced: Boolean(r.syncedLyrics),
        preview: text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' / '),
      };
    })
    .sort((a, b) =>
      Number(b.synced) - Number(a.synced) ||
      Math.abs(a.durationSec - durationSec) - Math.abs(b.durationSec - durationSec))
    .slice(0, 15);
}

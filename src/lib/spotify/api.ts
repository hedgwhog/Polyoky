/**
 * Thin wrapper around the Spotify Web API.
 * Notes on Spotify's 2026 changes (handled here):
 *  - /playlists/{id}/tracks was replaced by /playlists/{id}/items,
 *    and each entry's `track` field is now called `item`.
 *  - /search returns at most 10 results per type.
 *  - /me no longer says whether the account is Premium
 *    (the Web Playback SDK reports that instead).
 */
import type { Track } from '../../types';
import { sleep } from '../util';
import { getAccessToken } from './auth';
import type { SpotifyLink } from './links';

const API = 'https://api.spotify.com/v1';

export class SpotifyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function spotifyFetch<T>(path: string, init: RequestInit = {}, retries = 2): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new SpotifyError(401, 'Not logged in');

  const response = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });

  if (response.status === 429 && retries > 0) {
    const wait = Number(response.headers.get('Retry-After') ?? '1');
    await sleep(Math.min(wait, 10) * 1000);
    return spotifyFetch<T>(path, init, retries - 1);
  }
  if (!response.ok) {
    let message = response.statusText;
    try {
      const body = await response.json();
      message = body?.error?.message ?? message;
    } catch { /* no JSON body */ }
    throw new SpotifyError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/* ---------- Raw Spotify shapes (only the fields we use) ---------- */

interface RawImage { url: string; width?: number | null }
interface RawArtist { name: string }
interface RawAlbum { id: string; name: string; images?: RawImage[]; release_date?: string }
interface RawTrack {
  id: string | null;
  uri: string;
  name: string;
  type?: string;
  is_local?: boolean;
  duration_ms: number;
  artists: RawArtist[];
  album?: RawAlbum;
}
interface Paging<T> { items: T[]; next: string | null; total: number }
interface RawPlaylist {
  id: string;
  name: string;
  description?: string;
  images?: RawImage[] | null;
  owner?: { id: string; display_name?: string };
  items?: { total: number };
  tracks?: { total: number };
}

/* ---------- Converters ---------- */

/** Picks a medium-sized image (Spotify lists them largest first). */
function pickImage(images?: RawImage[] | null): string | undefined {
  if (!images?.length) return undefined;
  return (images.find((img) => (img.width ?? 0) <= 320 && (img.width ?? 0) >= 160) ?? images[0]).url;
}

function toTrack(raw: RawTrack, album?: RawAlbum): Track | null {
  if (!raw?.id || raw.is_local || (raw.type && raw.type !== 'track')) return null;
  const albumInfo = raw.album ?? album;
  return {
    id: raw.id,
    uri: raw.uri,
    name: raw.name,
    artists: raw.artists.map((a) => a.name),
    album: albumInfo?.name ?? '',
    image: pickImage(albumInfo?.images),
    year: albumInfo?.release_date?.slice(0, 4) || undefined,
    durationMs: raw.duration_ms,
  };
}

export interface PlaylistSummary {
  id: string;
  name: string;
  image?: string;
  owner: string;
  trackCount: number;
}

function toPlaylist(raw: RawPlaylist): PlaylistSummary {
  return {
    id: raw.id,
    name: raw.name,
    image: pickImage(raw.images),
    owner: raw.owner?.display_name ?? '',
    trackCount: raw.items?.total ?? raw.tracks?.total ?? 0,
  };
}

export interface AlbumSummary {
  id: string;
  name: string;
  image?: string;
  artists: string;
}

/* ---------- Endpoints ---------- */

export interface SpotifyUser {
  id: string;
  displayName: string;
  image?: string;
}

export async function getMe(): Promise<SpotifyUser> {
  const me = await spotifyFetch<{ id: string; display_name?: string; images?: RawImage[] }>('/me');
  return { id: me.id, displayName: me.display_name || me.id, image: pickImage(me.images) };
}

/** Follows `next` links until done or `max` items are collected. */
async function collectPages<T>(firstPath: string, max: number): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = firstPath;
  while (next && items.length < max) {
    const page: Paging<T> = await spotifyFetch<Paging<T>>(next);
    items.push(...page.items);
    next = page.next;
  }
  return items.slice(0, max);
}

export async function getMyPlaylists(): Promise<PlaylistSummary[]> {
  const raw = await collectPages<RawPlaylist | null>('/me/playlists?limit=50', 500);
  return raw.filter((p): p is RawPlaylist => Boolean(p)).map(toPlaylist);
}

export async function getLikedSongsCount(): Promise<number> {
  const page = await spotifyFetch<Paging<unknown>>('/me/tracks?limit=1');
  return page.total;
}

export async function getLikedSongs(max = 1000): Promise<Track[]> {
  const raw = await collectPages<{ track: RawTrack }>('/me/tracks?limit=50', max);
  return raw.map((entry) => toTrack(entry.track)).filter((t): t is Track => t !== null);
}

export async function getPlaylist(id: string): Promise<PlaylistSummary> {
  return toPlaylist(await spotifyFetch<RawPlaylist>(`/playlists/${id}`));
}

export async function getPlaylistTracks(id: string, max = 1000): Promise<Track[]> {
  // `item` is the 2026 name, `track` the old one; accept both.
  const raw = await collectPages<{ item?: RawTrack; track?: RawTrack }>(
    `/playlists/${id}/items?limit=50`,
    max,
  );
  return raw
    .map((entry) => {
      const track = entry.item ?? entry.track;
      return track ? toTrack(track) : null;
    })
    .filter((t): t is Track => t !== null);
}

export async function getAlbumWithTracks(id: string): Promise<{ album: AlbumSummary; tracks: Track[] }> {
  const raw = await spotifyFetch<RawAlbum & { artists: RawArtist[]; tracks: Paging<RawTrack> }>(`/albums/${id}`);
  let trackItems = raw.tracks.items;
  if (raw.tracks.next) {
    trackItems = trackItems.concat(await collectPages<RawTrack>(raw.tracks.next, 500));
  }
  return {
    album: {
      id: raw.id,
      name: raw.name,
      image: pickImage(raw.images),
      artists: raw.artists.map((a) => a.name).join(', '),
    },
    tracks: trackItems.map((t) => toTrack(t, raw)).filter((t): t is Track => t !== null),
  };
}

export async function getTrack(id: string): Promise<Track> {
  const track = toTrack(await spotifyFetch<RawTrack>(`/tracks/${id}`));
  if (!track) throw new SpotifyError(404, 'Track not found');
  return track;
}

export interface SearchResults {
  tracks: Track[];
  albums: AlbumSummary[];
  playlists: PlaylistSummary[];
}

export async function search(
  query: string,
  types: Array<'track' | 'album' | 'playlist'> = ['track', 'album', 'playlist'],
): Promise<SearchResults> {
  const params = new URLSearchParams({ q: query, type: types.join(','), limit: '10' });
  const raw = await spotifyFetch<{
    tracks?: Paging<RawTrack | null>;
    albums?: Paging<(RawAlbum & { artists: RawArtist[] }) | null>;
    playlists?: Paging<RawPlaylist | null>;
  }>(`/search?${params}`);
  return {
    tracks: (raw.tracks?.items ?? [])
      .map((t) => (t ? toTrack(t) : null))
      .filter((t): t is Track => t !== null),
    albums: (raw.albums?.items ?? [])
      .filter((a): a is RawAlbum & { artists: RawArtist[] } => Boolean(a))
      .map((a) => ({ id: a.id, name: a.name, image: pickImage(a.images), artists: a.artists.map((x) => x.name).join(', ') })),
    playlists: (raw.playlists?.items ?? [])
      .filter((p): p is RawPlaylist => Boolean(p))
      .map(toPlaylist),
  };
}

/** Starts a single track on the given device (the Polyoky browser tab). */
export async function playOnDevice(deviceId: string, uri: string): Promise<void> {
  await spotifyFetch<void>(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
    method: 'PUT',
    body: JSON.stringify({ uris: [uri], position_ms: 0 }),
  });
}

/* ---------- Sources: something the user picked to sing ---------- */

export interface Source {
  title: string;
  subtitle?: string;
  image?: string;
  tracks: Track[];
}

export async function loadSourceFromLink(link: SpotifyLink): Promise<Source> {
  if (link.type === 'track') {
    const track = await getTrack(link.id);
    return { title: track.name, subtitle: track.artists.join(', '), image: track.image, tracks: [track] };
  }
  if (link.type === 'album') {
    const { album, tracks } = await getAlbumWithTracks(link.id);
    return { title: album.name, subtitle: album.artists, image: album.image, tracks };
  }
  const [playlist, tracks] = await Promise.all([getPlaylist(link.id), getPlaylistTracks(link.id)]);
  return { title: playlist.name, subtitle: playlist.owner, image: playlist.image, tracks };
}

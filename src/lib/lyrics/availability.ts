/**
 * Checks in the background whether songs have lyrics, so lists can show
 * ✓ / ✗ before a song is added. Runs a few requests at a time.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { Track } from '../../types';
import { fetchLyrics } from './lrclib';

export type Availability = 'checking' | 'synced' | 'plain' | 'none' | 'error';

const MAX_PARALLEL = 4;
const statuses = new Map<string, Availability>();
const waiting: Track[] = [];
const listeners = new Set<() => void>();
let running = 0;
let version = 0;
let notifyScheduled = false;

function notify(): void {
  if (notifyScheduled) return;
  notifyScheduled = true;
  setTimeout(() => {
    notifyScheduled = false;
    version++;
    listeners.forEach((l) => l());
  }, 100);
}

function pump(): void {
  while (running < MAX_PARALLEL && waiting.length) {
    const track = waiting.shift()!;
    running++;
    fetchLyrics(track)
      .then(
        (lyrics) => statuses.set(track.id, lyrics ? (lyrics.synced ? 'synced' : 'plain') : 'none'),
        () => statuses.set(track.id, 'error'),
      )
      .finally(() => {
        running--;
        notify();
        pump();
      });
  }
}

/** Queues tracks for checking (tracks already known are skipped). */
export function checkAvailability(tracks: Track[]): void {
  let added = false;
  for (const track of tracks) {
    if (statuses.has(track.id)) continue;
    statuses.set(track.id, 'checking');
    waiting.push(track);
    added = true;
  }
  if (added) {
    notify();
    pump();
  }
}

export function getAvailability(trackId: string): Availability | undefined {
  return statuses.get(trackId);
}

/** Forget a result (e.g. after picking another lyrics version). */
export function resetAvailability(trackId: string): void {
  statuses.delete(trackId);
  notify();
}

/** True when the song is known to have no lyrics (still unknown counts as "maybe"). */
export function knownWithoutLyrics(trackId: string): boolean {
  return statuses.get(trackId) === 'none';
}

/** Re-renders when results come in, and starts checking the given tracks. */
export function useAvailability(tracks: Track[]): (trackId: string) => Availability | undefined {
  useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => version,
    () => version,
  );
  const key = tracks.map((t) => t.id).join(',');
  useEffect(() => {
    checkAvailability(tracks);
  }, [key]);
  return getAvailability;
}

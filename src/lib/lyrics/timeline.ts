/**
 * Works out what the lyrics screen shows at a given moment:
 * which line is being sung, which line to center, and whether to show
 * the countdown dots before someone's part.
 */
import type { LyricLine, Split } from '../../types';
import { sameSingers } from '../split/segments';
import { clamp } from '../util';

export interface LyricsFrame {
  /** Line being sung now, or -1 (before the first line, during breaks/instrumentals). */
  active: number;
  /** Line to keep in the middle of the screen. */
  anchor: number;
  /** Countdown dots above `line`, or null. */
  cue: { line: number; dots: number } | null;
  /** During the intro or a long instrumental: time until `line` starts. */
  wait: { line: number; ms: number; total: number; intro: boolean } | null;
  /** How far the active line has been sung, 0–1 (drives the colour wipe). */
  progress: number;
}

export interface FrameOptions {
  countdownEnabled: boolean;
  countdownSeconds: number;
  synced: boolean;
}

/** Gaps shorter than this don't get an intro/instrumental countdown. */
const MIN_WAIT_GAP = 6000;

/** Rough time it takes to sing a line. */
function singDuration(text: string): number {
  return clamp(text.length * 110, 2500, 7000);
}

function nextSung(lines: LyricLine[], from: number): number {
  for (let i = from; i < lines.length; i++) if (lines[i].text) return i;
  return -1;
}

function previousSung(lines: LyricLine[], before: number): number {
  for (let i = before - 1; i >= 0; i--) if (lines[i].text) return i;
  return -1;
}

/** Index of the last line that started at or before `time`, or -1. */
export function lineAt(lines: LyricLine[], time: number): number {
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].time <= time) { found = mid; low = mid + 1; } else high = mid - 1;
  }
  return found;
}

export function computeFrame(lines: LyricLine[], split: Split, time: number, options: FrameOptions): LyricsFrame {
  const firstSung = nextSung(lines, 0);
  const index = lineAt(lines, time);
  let active = index;

  if (index === -1) active = -1;
  else if (!lines[index].text) active = -1;
  else {
    // Long instrumental after this line: stop highlighting once it has been sung.
    const next = nextSung(lines, index + 1);
    const line = lines[index];
    const gapToNext = next === -1 ? Infinity : lines[next].time - line.time;
    const sungFor = time - line.time;
    const limit = singDuration(line.text) + (next === -1 ? 3000 : 0);
    if (gapToNext > 10_000 && sungFor > limit) active = -1;
  }

  // Which line is next?
  const upcoming = nextSung(lines, index + 1);
  let anchor = active;
  if (anchor === -1) anchor = upcoming !== -1 ? upcoming : index === -1 ? firstSung : previousSung(lines, lines.length);
  if (index === -1) anchor = firstSung;

  let cue: LyricsFrame['cue'] = null;
  if (options.countdownEnabled && options.synced && upcoming !== -1) {
    const remaining = lines[upcoming].time - time;
    if (remaining > 0 && remaining <= options.countdownSeconds * 1000) {
      const previous = previousSung(lines, upcoming);
      const afterPause = previous === -1 ||
        lines[upcoming].time - lines[previous].time > singDuration(lines[previous].text) + 2500;
      const singerChanges = previous !== -1 &&
        split.source !== 'solo' &&
        !sameSingers(split.lines[previous]?.singers ?? 'all', split.lines[upcoming]?.singers ?? 'all');
      if (afterPause || singerChanges) {
        cue = { line: upcoming, dots: Math.ceil(remaining / 1000) };
      }
    }
  }

  // Intro / instrumental countdown. Only for real gaps (6+ seconds without singing),
  // and it hands over to the countdown dots for the last seconds, so the two never overlap.
  let wait: LyricsFrame['wait'] = null;
  if (active === -1 && upcoming !== -1 && options.synced) {
    const ms = lines[upcoming].time - time;
    const previous = previousSung(lines, upcoming);
    const silentFrom = previous === -1 ? 0 : lines[previous].time + singDuration(lines[previous].text);
    const gap = lines[upcoming].time - silentFrom;
    const handOver = options.countdownEnabled ? options.countdownSeconds * 1000 : 0;
    if (gap >= MIN_WAIT_GAP && ms > handOver) wait = { line: upcoming, ms, total: gap, intro: previous === -1 };
  }

  return { active, anchor: Math.max(0, anchor), cue, wait, progress: active === -1 ? 0 : lineProgress(lines, active, time) };
}

/**
 * 0–1: how much of line `index` has been sung at `time`. The line is assumed to take
 * until the next line starts, but never much longer than it takes to sing it.
 */
export function lineProgress(lines: LyricLine[], index: number, time: number): number {
  const line = lines[index];
  const next = lines[index + 1];
  if (line.words) return wordProgress(line, next?.time, time);
  const untilNext = next ? next.time - line.time : Infinity;
  const duration = Math.max(800, Math.min(untilNext * 0.92, singDuration(line.text) * 1.3));
  return clamp((time - line.time) / duration, 0, 1);
}

/** Progress from real word timing: exact per word, smooth within a word. */
function wordProgress(line: LyricLine, nextLineTime: number | undefined, time: number): number {
  const words = line.words ?? [];
  const length = line.text.length || 1;
  let k = -1;
  for (let i = 0; i < words.length; i++) if (words[i].time <= time) k = i;
  if (k === -1) return 0;
  const word = words[k];
  const following = words[k + 1];
  const endAt = following ? following.at : length;
  const endTime = following?.time ?? Math.min(word.time + 1200, nextLineTime ?? Infinity);
  const within = clamp((time - word.time) / Math.max(1, endTime - word.time), 0, 1);
  return clamp((word.at + within * (endAt - word.at)) / length, 0, 1);
}

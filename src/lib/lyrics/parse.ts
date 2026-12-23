/** Turns LRCLIB lyric text into Polyoky's `LyricLine[]`. */
import type { LyricLine } from '../../types';

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
/** Word-level timing tags ("enhanced LRC"), e.g. <01:02.34>. */
const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;

/** A line with only music symbols (♪) or nothing counts as a break. */
export function isBreakText(text: string): boolean {
  return !/[\p{L}\p{N}]/u.test(text);
}

function toMs(min: string, sec: string, frac?: string): number {
  const fraction = frac ? Number(frac.padEnd(3, '0').slice(0, 3)) : 0;
  return Number(min) * 60_000 + Number(sec) * 1000 + fraction;
}

/** Removes repeated breaks and breaks at the very start or end. */
function tidy(lines: LyricLine[]): LyricLine[] {
  const result: LyricLine[] = [];
  for (const line of lines) {
    const isBreak = line.text === '';
    const previous = result[result.length - 1];
    if (isBreak && (!previous || previous.text === '')) continue;
    result.push(line);
  }
  while (result.length && result[result.length - 1].text === '') result.pop();
  return result;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/^ /, '');
}

/** Word start times and positions from <mm:ss.xx> tags, or undefined if there are fewer than 2. */
function wordTimes(body: string, lineTime: number, length: number): LyricLine['words'] {
  const tags = [...body.matchAll(WORD_TAG)];
  if (tags.length < 2) return undefined;
  const words: NonNullable<LyricLine['words']> = [];
  let before = body.slice(0, tags[0].index);
  if (normalize(before).trim()) words.push({ time: lineTime, at: 0 });
  tags.forEach((tag, i) => {
    const at = Math.min(length, normalize(before.replace(WORD_TAG, '')).length);
    const next = tags[i + 1]?.index ?? body.length;
    const piece = body.slice((tag.index ?? 0) + tag[0].length, next);
    if (piece.trim()) words.push({ time: toMs(tag[1], tag[2], tag[3]), at });
    before = body.slice(0, next);
  });
  return words.length >= 2 ? words : undefined;
}

/** Parses synced LRC text (lines like "[01:23.45] Some words"). */
export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const rawLine of lrc.split(/\r?\n/)) {
    const tags = [...rawLine.matchAll(TIME_TAG)];
    if (!tags.length) continue; // metadata like [ar:Artist] or junk
    const body = rawLine.replace(TIME_TAG, '');
    const text = normalize(body.replace(WORD_TAG, '')).trim();
    for (const tag of tags) {
      const time = toMs(tag[1], tag[2], tag[3]);
      const line: LyricLine = { time, text: isBreakText(text) ? '' : text };
      // Word timing only makes sense for a line that's sung once.
      if (line.text && tags.length === 1) {
        const words = wordTimes(body, time, line.text.length);
        if (words) line.words = words;
      }
      lines.push(line);
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return tidy(lines);
}

/**
 * Plain (unsynced) lyrics: estimate a start time for each line by spreading the lines
 * over the song, weighted by line length. Blank lines become breaks.
 */
export function parsePlain(text: string, durationMs: number): LyricLine[] {
  const rows = text.split(/\r?\n/).map((row) => row.trim());
  const items = tidy(rows.map((row) => ({ time: 0, text: isBreakText(row) ? '' : row })));

  const start = Math.min(durationMs * 0.08, 15_000);
  const end = durationMs * 0.94;
  const BREAK_WEIGHT = 25;
  const weights = items.map((line) => (line.text ? line.text.length + 15 : BREAK_WEIGHT));
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;

  let cursor = start;
  return items.map((line, i) => {
    const time = Math.round(cursor);
    cursor += ((end - start) * weights[i]) / total;
    return { time, text: line.text };
  });
}

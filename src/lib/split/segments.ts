/** Helpers to show a split: break a line into coloured parts and compute role shares. */
import type { LineAssignment, LyricLine, Role, Singers } from '../../types';

export interface Segment {
  text: string;
  singers: Singers;
}

const PAREN = /(\([^)]*\))/;

/** Text in (parentheses) counts as an ad-lib. */
export function hasAdlib(text: string): boolean {
  return /\([^)]*[\p{L}\p{N}][^)]*\)/u.test(text);
}

/** Text without its (ad-libs). */
export function mainText(text: string): string {
  return text.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Splits a line into parts: main text for the singers, (ad-libs) for the ad-lib role. */
export function lineSegments(text: string, assignment: LineAssignment): Segment[] {
  if (!assignment.adlib) return [{ text, singers: assignment.singers }];
  const adlibSingers: Singers = [assignment.adlib];
  const segments: Segment[] = [];
  for (const part of text.split(PAREN)) {
    if (!part) continue;
    const singers = PAREN.test(part) ? adlibSingers : assignment.singers;
    const last = segments[segments.length - 1];
    if (last && sameSingers(last.singers, singers)) last.text += part;
    else segments.push({ text: part, singers });
  }
  return segments;
}

export function sameSingers(a: Singers, b: Singers): boolean {
  if (a === 'all' || b === 'all') return a === b;
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** Sets each role's `share` of solo-sung text (lines sung by everyone don't count). */
export function withShares(roles: Role[], lyrics: LyricLine[], lines: LineAssignment[]): Role[] {
  const load: Record<string, number> = Object.fromEntries(roles.map((r) => [r.id, 0]));
  lyrics.forEach((line, i) => {
    const assignment = lines[i];
    if (!line.text || !assignment) return;
    for (const segment of lineSegments(line.text, assignment)) {
      if (segment.singers === 'all') continue;
      const weight = segment.text.replace(/[^\p{L}\p{N}]/gu, '').length / segment.singers.length;
      segment.singers.forEach((id) => { if (id in load) load[id] += weight; });
    }
  });
  const total = Object.values(load).reduce((a, b) => a + b, 0) || 1;
  return roles.map((role) => ({ ...role, share: load[role.id] / total }));
}

import { describe, expect, it } from 'vitest';
import type { LyricLine } from '../../types';
import { rulesSplit } from './rules';
import { lineSegments } from './segments';
import { computeFrame } from '../lyrics/timeline';

/** A made-up song: verse, chorus, verse, chorus, bridge, chorus. */
function song(): LyricLine[] {
  const verse1 = ['Walking down the empty road', 'Counting stars I never told', 'Every step a little cold', 'Waiting for the night to fold'];
  const chorus = ['Sing it loud (sing it loud)', 'Hands up to the sky', 'We are never saying goodbye', 'Sing it loud tonight'];
  const verse2 = ['Morning comes in shades of blue', 'Coffee cups and something new', 'Every word I said was true', 'All I ever wanted was you'];
  const bridge = ['Hold on', 'Hold on'];
  const texts = [...verse1, '', ...chorus, '', ...verse2, '', ...chorus, '', ...bridge, '', ...chorus];
  return texts.map((text, i) => ({ time: i * 4000, text }));
}

describe('rulesSplit', () => {
  it('gives choruses to everyone and verses to individual singers (equal)', () => {
    const lines = song();
    const split = rulesSplit(lines, 2, 'equal', true);
    expect(split.roles.map((r) => r.id)).toEqual(['A', 'B']);
    expect(split.lines[5].singers).toBe('all'); // first chorus line
    expect(split.lines[0].singers).not.toBe('all');
    // Both singers get something, roughly equal.
    const [a, b] = split.roles.map((r) => r.share);
    expect(a).toBeGreaterThan(0.25);
    expect(b).toBeGreaterThan(0.25);
  });

  it('alternates whole verses between leads (logical, 2 players)', () => {
    const lines = song();
    const split = rulesSplit(lines, 2, 'logical', true);
    const verse1 = [0, 1, 2, 3].map((i) => split.lines[i].singers);
    const verse2 = [10, 11, 12, 13].map((i) => split.lines[i].singers);
    expect(new Set(verse1.map(String)).size).toBe(1); // one singer for the whole verse
    expect(String(verse1[0])).not.toBe(String(verse2[0])); // other lead for verse 2
  });

  it('has a hype role with 3+ players in logical mode', () => {
    const split = rulesSplit(song(), 3, 'logical', true);
    expect(split.roles[2].name).toMatch(/hype/i);
    expect(split.roles[2].share).toBeGreaterThan(0);
  });

  it('gives every lead a turn, even when the song has fewer verses than leads', () => {
    const verse = ['Lamp posts humming on the avenue', 'Puddles holding pieces of the moon', 'Footsteps keeping time beside the tram', 'Humming softly every little tune'];
    const chorus = ['Clap your hands and stamp your feet', 'Everybody move to the beat', 'Clap your hands and stamp your feet', 'Dancing all along the street'];
    const lines: LyricLine[] = [...verse, ...chorus, ...chorus].map((text, i) => ({ time: i * 4000, text }));
    const split = rulesSplit(lines, 4, 'logical', true);
    for (const role of split.roles) expect(role.share).toBeGreaterThan(0);
  });

  it('gives every line an assignment and keeps everyone in solo mode', () => {
    const lines = song();
    const solo = rulesSplit(lines, 1, 'equal', true);
    expect(solo.lines).toHaveLength(lines.length);
    expect(solo.source).toBe('solo');
    for (const n of [2, 3, 4]) {
      for (const mode of ['equal', 'logical'] as const) {
        const split = rulesSplit(lines, n, mode, true);
        expect(split.lines).toHaveLength(lines.length);
        expect(split.roles).toHaveLength(n);
      }
    }
  });
});

describe('lineSegments', () => {
  it('splits (ad-libs) off to the ad-lib role', () => {
    const segments = lineSegments('Sing it loud (sing it loud)', { singers: ['A'], adlib: 'B' });
    expect(segments).toEqual([
      { text: 'Sing it loud ', singers: ['A'] },
      { text: '(sing it loud)', singers: ['B'] },
    ]);
  });
});

describe('computeFrame', () => {
  const lines: LyricLine[] = [
    { time: 10_000, text: 'Hello there' },
    { time: 13_000, text: 'Second line' },
    { time: 16_000, text: '' },
    { time: 40_000, text: 'After the solo' },
  ];
  const split = rulesSplit(lines, 2, 'equal', true);
  const options = { countdownEnabled: true, countdownSeconds: 3, synced: true };

  it('shows countdown dots before the first line', () => {
    const frame = computeFrame(lines, split, 8_200, options);
    expect(frame.active).toBe(-1);
    expect(frame.anchor).toBe(0);
    expect(frame.cue).toEqual({ line: 0, dots: 2 });
  });

  it('highlights the current line and nothing during breaks', () => {
    expect(computeFrame(lines, split, 13_500, options).active).toBe(1);
    const during = computeFrame(lines, split, 25_000, options);
    expect(during.active).toBe(-1);
    expect(during.anchor).toBe(3);
  });

  it('shows an intro countdown that hands over to the dots', () => {
    expect(computeFrame(lines, split, 2_000, options).wait).toEqual({ line: 0, ms: 8_000, total: 10_000, intro: true });
    expect(computeFrame(lines, split, 25_000, options).wait).toEqual({ line: 3, ms: 15_000, total: 24_500, intro: false });
    // In the last 3 seconds the dots take over.
    const end = computeFrame(lines, split, 37_500, options);
    expect(end.wait).toBeNull();
    expect(end.cue).not.toBeNull();
  });

  it('skips the intro countdown for short intros', () => {
    const short = [{ time: 4_000, text: 'Quick start' }, { time: 7_000, text: 'Next' }];
    expect(computeFrame(short, rulesSplit(short, 1, 'equal', true), 500, options).wait).toBeNull();
  });

  it('reports how far the active line is sung', () => {
    expect(computeFrame(lines, split, 10_000, options).progress).toBe(0);
    const mid = computeFrame(lines, split, 11_000, options).progress;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(computeFrame(lines, split, 12_990, options).progress).toBe(1);
  });

  it('shows dots after a long pause', () => {
    expect(computeFrame(lines, split, 37_500, options).cue).toEqual({ line: 3, dots: 3 });
    expect(computeFrame(lines, split, 37_500, { ...options, countdownEnabled: false }).cue).toBeNull();
  });
});

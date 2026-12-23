import { describe, expect, it } from 'vitest';
import { parseLrc, parsePlain } from './parse';
import { cleanTitle } from './lrclib';

describe('parseLrc', () => {
  it('reads timestamps, turns ♪ and empty lines into breaks, and drops metadata', () => {
    const lines = parseLrc([
      '[ar:Someone]',
      '[00:01.50] First line',
      '[00:04.20] ♪',
      '[00:05.00]',
      '[00:08.123] Second <00:08.50>line',
      '[00:12.00][00:20.00] Repeated line',
      '[00:25.00] ',
    ].join('\n'));
    expect(lines).toEqual([
      { time: 1500, text: 'First line' },
      { time: 4200, text: '' },
      { time: 8123, text: 'Second line' },
      { time: 12000, text: 'Repeated line' },
      { time: 20000, text: 'Repeated line' },
    ]);
  });
});

describe('parsePlain', () => {
  it('spreads lines over the song in order', () => {
    const lines = parsePlain('One\nTwo\n\nThree', 200_000);
    expect(lines.map((l) => l.text)).toEqual(['One', 'Two', '', 'Three']);
    for (let i = 1; i < lines.length; i++) expect(lines[i].time).toBeGreaterThan(lines[i - 1].time);
    expect(lines[lines.length - 1].time).toBeLessThan(200_000);
  });
});

describe('cleanTitle', () => {
  it('removes remaster and feature suffixes', () => {
    expect(cleanTitle('Song Name - Remastered 2011')).toBe('Song Name');
    expect(cleanTitle('Song Name (feat. Other Artist)')).toBe('Song Name');
    expect(cleanTitle('Song Name - Live at Wembley')).toBe('Song Name');
    expect(cleanTitle('Plain')).toBe('Plain');
  });
});

describe('word timing (enhanced LRC)', () => {
  it('keeps word start times and positions', () => {
    const lines = parseLrc('[00:10.00] <00:10.00>Blue <00:10.50>sky <00:11.20>above');
    expect(lines[0].text).toBe('Blue sky above');
    expect(lines[0].words).toEqual([
      { time: 10000, at: 0 },
      { time: 10500, at: 5 },
      { time: 11200, at: 9 },
    ]);
  });

  it('ignores lines without word tags', () => {
    expect(parseLrc('[00:10.00] Blue sky above')[0].words).toBeUndefined();
  });
});

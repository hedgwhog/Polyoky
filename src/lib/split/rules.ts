/**
 * The lyrics splitter. Runs instantly in the browser.
 *
 * 1. Find choruses: runs of 4+ lines that repeat elsewhere in the song.
 * 2. Cut the song into blocks: at breaks, long pauses, and where chorus/verse changes.
 * 3. Choruses are sung by everyone. Other blocks are handed out:
 *    - equal:   balanced by amount of text, rotating singers;
 *    - logical: whole verses alternate between leads; with 3–4 players the last
 *               player is "Hype & ad-libs" (short hooks and ad-libs).
 */
import { ROLE_IDS } from '../../config';
import type { LineAssignment, LyricLine, Role, Split, SplitMode } from '../../types';
import { hasAdlib, mainText, withShares } from './segments';

interface Block {
  lines: number[];
  chorus: boolean;
}

const CHORUS_RUN = 4;

/** Normalises a line so small spelling differences still count as a repeat. */
export function normalize(text: string): string {
  return mainText(text)
    .toLowerCase()
    .replace(/in'(?=\s|$)/g, 'ing')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Returns, for each sung line (by position in `sung`), whether it's part of a repeated run. */
export function findChorusLines(texts: string[]): boolean[] {
  const keys = texts.map(normalize);
  const marked = new Array<boolean>(texts.length).fill(false);
  const starts = new Map<string, number[]>();
  for (let s = 0; s + CHORUS_RUN <= keys.length; s++) {
    const key = keys.slice(s, s + CHORUS_RUN).join('\n');
    starts.set(key, [...(starts.get(key) ?? []), s]);
  }
  for (const list of starts.values()) {
    if (list.length < 2) continue;
    for (const s of list) for (let k = 0; k < CHORUS_RUN; k++) marked[s + k] = true;
  }
  // If (almost) the whole song repeats, chorus detection is meaningless.
  const ratio = marked.filter(Boolean).length / Math.max(1, marked.length);
  return ratio > 0.8 ? marked.map(() => false) : marked;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function buildBlocks(lines: LyricLine[], synced: boolean): Block[] {
  const sung = lines.map((l, i) => (l.text ? i : -1)).filter((i) => i >= 0);
  const chorusFlags = findChorusLines(sung.map((i) => lines[i].text));
  const isChorus = new Map(sung.map((lineIndex, k) => [lineIndex, chorusFlags[k]]));

  const gaps = sung.slice(1).map((lineIndex, k) => lines[lineIndex].time - lines[sung[k]].time);
  const gapLimit = Math.max(8000, median(gaps) * 2.2);

  const blocks: Block[] = [];
  let current: Block | null = null;
  let previousSung = -1;
  lines.forEach((line, i) => {
    if (!line.text) {
      current = null;
      return;
    }
    const chorus = isChorus.get(i) ?? false;
    const longPause = synced && previousSung >= 0 && line.time - lines[previousSung].time > gapLimit;
    if (!current || current.chorus !== chorus || longPause) {
      current = { lines: [], chorus };
      blocks.push(current);
    }
    current.lines.push(i);
    previousSung = i;
  });
  return demotePreChoruses(blocks);
}

/**
 * When a lot of the song is marked as chorus, a repeated block that leads straight
 * into another repeated block is usually a pre-chorus: give it to a singer instead of everyone.
 */
function demotePreChoruses(blocks: Block[]): Block[] {
  const total = blocks.reduce((sum, b) => sum + b.lines.length, 0);
  const chorusLines = blocks.filter((b) => b.chorus).reduce((sum, b) => sum + b.lines.length, 0);
  if (chorusLines / Math.max(1, total) <= 0.35) return blocks;
  return blocks.map((block, k) => {
    if (!block.chorus) return block;
    const next = blocks[k + 1];
    const afterNext = blocks[k + 2];
    const leadsIntoChorus =
      next?.chorus || (next && next.lines.length <= 2 && afterNext?.chorus);
    return leadsIntoChorus ? { ...block, chorus: false } : block;
  });
}

/** Cuts a long block into nearly equal chunks of at most `max` lines. */
function chunk(block: Block, max: number): Block[] {
  if (block.lines.length <= max) return [block];
  const pieces = Math.ceil(block.lines.length / max);
  const size = Math.ceil(block.lines.length / pieces);
  const result: Block[] = [];
  for (let i = 0; i < block.lines.length; i += size) {
    result.push({ lines: block.lines.slice(i, i + size), chorus: block.chorus });
  }
  return result;
}

const textWeight = (lines: LyricLine[], block: Block) =>
  block.lines.reduce((sum, i) => sum + mainText(lines[i].text).length + 5, 0);

/**
 * Equal mode: moves whole sections between singers when that makes the shares
 * clearly more even, without giving someone two sections in a row.
 */
function rebalance(lines: LyricLine[], pieces: Block[], ids: string[], result: LineAssignment[]): void {
  const owner = (piece: Block) => {
    const singers = result[piece.lines[0]].singers;
    return singers === 'all' ? '' : singers[0];
  };
  const weights = pieces.map((piece) => textWeight(lines, piece));
  const loads = () => {
    const load: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
    pieces.forEach((piece, k) => { load[owner(piece)] += weights[k]; });
    return load;
  };
  const spread = (load: Record<string, number>) => Math.max(...Object.values(load)) - Math.min(...Object.values(load));

  for (let round = 0; round < 20; round++) {
    const load = loads();
    const best = { gain: 0, piece: -1, to: '' };
    pieces.forEach((piece, k) => {
      const from = owner(piece);
      for (const to of ids) {
        if (to === from) continue;
        if (owner(pieces[k - 1] ?? piece) === to && k > 0) continue;
        if (owner(pieces[k + 1] ?? piece) === to && k < pieces.length - 1) continue;
        const next = { ...load, [from]: load[from] - weights[k], [to]: load[to] + weights[k] };
        const gain = spread(load) - spread(next);
        if (gain > best.gain) Object.assign(best, { gain, piece: k, to });
      }
    });
    if (best.piece === -1 || best.gain < 10) return;
    for (const i of pieces[best.piece].lines) result[i] = { singers: [best.to] };
  }
}

/** The split for a song: whole song for 1 player, rules split for 2–4. */
export function makeSplit(lines: LyricLine[], players: number, mode: SplitMode, synced: boolean): Split {
  return players <= 1 ? soloSplit(lines) : rulesSplit(lines, players, mode, synced);
}

export function soloSplit(lines: LyricLine[]): Split {
  const roles: Role[] = [{ id: 'A', name: 'Solo', description: 'Sings the whole song.', share: 1 }];
  return { roles, lines: lines.map(() => ({ singers: ['A'] })), source: 'solo' };
}

export function rulesSplit(lines: LyricLine[], players: number, mode: SplitMode, synced: boolean): Split {
  if (players <= 1) return soloSplit(lines);

  const ids = ROLE_IDS.slice(0, players) as string[];
  const result: LineAssignment[] = lines.map(() => ({ singers: 'all' }));
  const blocks = buildBlocks(lines, synced);
  const set = (block: Block, roleId: string | 'all') => {
    for (const i of block.lines) result[i] = { singers: roleId === 'all' ? 'all' : [roleId] };
  };

  let roles: Role[];

  if (mode === 'equal') {
    roles = ids.map((id) => ({
      id, name: `Part ${id}`, description: 'An equal share of the solo lines.', share: 0,
    }));
    const pieces = blocks.flatMap((b) => (b.chorus ? [b] : chunk(b, 4)));
    const solo = pieces.filter((b) => !b.chorus);
    const avg = solo.reduce((s, b) => s + textWeight(lines, b), 0) / Math.max(1, solo.length);
    const load: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
    let previous = '';
    let previousWeight = 0;
    for (const piece of pieces) {
      if (piece.chorus) { set(piece, 'all'); continue; }
      // Least-loaded singer, with a penalty for singing twice in a row
      // (small when the previous part was short, like a few "oh"s).
      const penalty = Math.min(avg, previousWeight);
      const pick = ids
        .map((id, order) => ({ id, order, cost: load[id] + (id === previous ? penalty : 0) }))
        .sort((a, b) => a.cost - b.cost || a.order - b.order)[0].id;
      const weight = textWeight(lines, piece);
      set(piece, pick);
      load[pick] += weight;
      previous = pick;
      previousWeight = weight;
    }
    rebalance(lines, solo, ids, result);
  } else {
    const hype = players >= 3 ? ids[ids.length - 1] : null;
    const leads = hype ? ids.slice(0, -1) : ids;
    roles = [
      ...leads.map((id, n) => ({
        id,
        name: `Lead ${n + 1}`,
        description: leads.length === 2 && !hype
          ? 'Takes turns with the other lead on the verses.'
          : 'Shares the verses with the other leads.',
        share: 0,
      })),
      ...(hype ? [{ id: hype, name: 'Hype & ad-libs', description: 'Ad-libs, echoes and short hooks.', share: 0 }] : []),
    ];
    const pieces = blocks.flatMap((b) => (b.chorus ? [b] : chunk(b, 8)));
    // Fewer sections than singers (a short song, or many singers): halve the biggest
    // sections until every lead (and the hype role) can get a turn.
    const halves = new Set<Block>();
    const isHypePiece = (b: Block) => Boolean(hype) && b.lines.length <= 2 && !halves.has(b);
    const leadPieces = () => pieces.filter((b) => !b.chorus && !isHypePiece(b));
    const needed = leads.length + (hype && !pieces.some((b) => !b.chorus && isHypePiece(b)) ? 1 : 0);
    while (leadPieces().length < needed) {
      const biggest = leadPieces().filter((b) => b.lines.length >= 2).sort((a, b) => b.lines.length - a.lines.length)[0];
      if (!biggest) break;
      const mid = Math.ceil(biggest.lines.length / 2);
      const first: Block = { lines: biggest.lines.slice(0, mid), chorus: false };
      const second: Block = { lines: biggest.lines.slice(mid), chorus: false };
      halves.add(first);
      halves.add(second);
      pieces.splice(pieces.indexOf(biggest), 1, first, second);
    }
    const nonChorus: Block[] = [];
    const owner = new Map<Block, string>();
    const load: Record<string, number> = Object.fromEntries(leads.map((id) => [id, 0]));
    let previous = '';
    for (const piece of pieces) {
      if (piece.chorus) { set(piece, 'all'); continue; }
      nonChorus.push(piece);
      if (hype && isHypePiece(piece)) { set(piece, hype); continue; }
      // Whole sections go to the lead who sang least so far (so verses alternate).
      const weight = textWeight(lines, piece);
      const pick = leads
        .map((id, order) => ({ id, order, cost: load[id] + (id === previous ? weight * 0.5 : 0) }))
        .sort((a, b) => a.cost - b.cost || a.order - b.order)[0].id;
      set(piece, pick);
      owner.set(piece, pick);
      load[pick] += weight;
      previous = pick;
    }
    // Make sure the hype role gets at least one section, taken from a lead who has more than one.
    const hypeHasLines = hype && result.some((a) => a.singers !== 'all' && a.singers.includes(hype));
    if (hype && !hypeHasLines) {
      const count = (id: string) => [...owner.values()].filter((o) => o === id).length;
      const spare = [...nonChorus].reverse().find((b) => owner.has(b) && count(owner.get(b)!) > 1);
      if (spare) set(spare, hype);
    }
  }

  // Ad-libs in (parentheses) go to someone other than the main singer.
  const adlibCount: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  const hypeRole = mode === 'logical' && players >= 3 ? ids[ids.length - 1] : null;
  lines.forEach((line, i) => {
    const assignment = result[i];
    if (!line.text || assignment.singers === 'all' || !hasAdlib(line.text)) return;
    const singers = assignment.singers;
    const candidates = ids.filter((id) => !singers.includes(id));
    if (!candidates.length) return;
    const pick = hypeRole && candidates.includes(hypeRole)
      ? hypeRole
      : candidates.sort((a, b) => adlibCount[a] - adlibCount[b])[0];
    assignment.adlib = pick;
    adlibCount[pick]++;
  });

  return { roles: withShares(roles, lines, result), lines: result, source: 'rules' };
}

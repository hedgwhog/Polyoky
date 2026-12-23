/** A Spotify track, reduced to what Polyoky needs. */
export interface Track {
  id: string;
  uri: string;
  name: string;
  artists: string[];
  album: string;
  /** Release year of the album, if Spotify gives it. */
  year?: string;
  image?: string;
  durationMs: number;
}

/** One lyric line. An empty `text` marks a break (instrumental / section gap). */
export interface LyricLine {
  /** Start time in milliseconds. */
  time: number;
  text: string;
  /**
   * Real word timing, when the lyrics have it ("enhanced LRC"): when each word starts,
   * and at which character of `text` it starts.
   */
  words?: Array<{ time: number; at: number }>;
}

export interface Lyrics {
  lines: LyricLine[];
  /** false = LRCLIB only had plain lyrics; times are estimated. */
  synced: boolean;
}

export type SplitMode = 'equal' | 'logical';

/** Role ids are always "A", "B", "C", "D" (one per player). */
export type RoleId = string;

export interface Role {
  id: RoleId;
  /** Short name, e.g. "Lead", "Ad-libs & backing", "Part A". */
  name: string;
  /** One sentence explaining the role. */
  description: string;
  /** Share of solo-sung text, 0–1 (choruses sung by everyone are not counted). */
  share: number;
}

/** Who sings a line: a list of role ids, or everyone. */
export type Singers = RoleId[] | 'all';

export interface LineAssignment {
  singers: Singers;
  /** Role that sings the (parenthesised) ad-libs in this line, if any. */
  adlib?: RoleId | null;
}

export interface Split {
  roles: Role[];
  /** Same length and order as `Lyrics.lines`. Break lines get `{ singers: 'all' }`. */
  lines: LineAssignment[];
  source: 'rules' | 'solo';
}

export interface Player {
  id: string;
  name: string;
  color: string;
}

/** roleId -> playerId */
export type Assignment = Record<RoleId, string>;

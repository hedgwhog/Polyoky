/**
 * The app's state (one zustand store) and all actions that change it.
 *
 * Flow:  login → home (reserve songs) → [session popup] → break ("Up next") → karaoke → break → …
 *        → summary (end of the night) → home
 *
 * The queue (reserved songs) lives outside the session, so songs can be reserved
 * before singing starts. During a session, queue[0] is the song that's up next / playing.
 */
import { create } from 'zustand';
import { RESUME_COUNTDOWN_SECONDS } from '../config';
import { checkAvailability, knownWithoutLyrics, resetAvailability } from '../lib/lyrics/availability';
import { fetchLyrics, forgetLyrics } from '../lib/lyrics/lrclib';
import { getMe, type Source, type SpotifyUser } from '../lib/spotify/api';
import { getAccessToken, handleLoginCallback, logout as clearLogin } from '../lib/spotify/auth';
import { playerEngine, type PlayerErrorKind } from '../lib/spotify/player';
import { makeSplit } from '../lib/split/rules';
import { pickPose, type Pose } from '../poses';
import { PLACEHOLDER_PHOTO } from '../config';
import { deleteAllPhotos, deletePhoto, loadPhotos, savePhoto, type Photo } from '../lib/photos';
import {
  loadOffset, loadPlayerSetup, loadSettings, saveLyricsChoice, saveOffset, savePlayerSetup, saveSettings,
  type SavedPlayerSetup, type Settings,
} from '../lib/storage';
import { shuffled, uid } from '../lib/util';
import type { Assignment, Lyrics, Player, Split, SplitMode, Track } from '../types';

/* ---------- State shape ---------- */

export type Screen = 'loading' | 'login' | 'home' | 'break' | 'karaoke' | 'summary';

/** Lyrics + split for one song with one player/mode configuration. */
export interface Prepared {
  status: 'loading' | 'ready' | 'nolyrics' | 'error';
  lyrics?: Lyrics;
  split?: Split;
}

/** A reserved song. */
export interface QueueItem {
  key: string;
  track: Track;
  /** Player id of whoever picked it (optional). */
  pickedBy?: string;
}

/** A song that was sung, for the end-of-night summary. */
export interface PlayedSong {
  track: Track;
  /** Lines sung per player id (lines for everyone count for each player). */
  lines: Record<string, number>;
}

export type { Photo } from '../lib/photos';

export interface Session {
  title: string;
  players: Player[];
  mode: SplitMode;
  played: PlayedSong[];
  startedAt: number;
  /** Photos taken tonight (all saved photos are in AppState.photos). */
  photos: Photo[];
  /** When the last photo challenge was done or skipped; null = none yet. */
  lastChallengeAt: number | null;
}

export interface Summary {
  players: Player[];
  played: PlayedSong[];
  photos: Photo[];
}

/** The camera is open in the break: the photo challenge (required) or "More photos". */
export interface Challenge {
  pose: Pose | null;
  /** true: the group photo before the next song; false: extra photos, just for fun. */
  required: boolean;
}

export interface NowPlaying {
  track: Track;
  lyrics: Lyrics;
  split: Split;
  assignment: Assignment;
  players: Player[];
  /** Sync nudge in ms (positive = lyrics later). */
  offsetMs: number;
}

export type Dialog =
  | { type: 'session'; purpose: 'new'; source: Source; fromQueue?: boolean }
  | { type: 'session'; purpose: 'edit' }
  | { type: 'settings'; welcome?: boolean }
  | { type: 'queue' }
  | { type: 'help' }
  | { type: 'lyrics' }
  | { type: 'photos' }
  | { type: 'endSession' }
  | null;

export interface Toast {
  id: string;
  message: string;
  tone: 'info' | 'error';
}

export interface AppState {
  screen: Screen;
  user: SpotifyUser | null;
  settings: Settings;
  playerSetup: SavedPlayerSetup;
  session: Session | null;
  /** Reserved songs. During a session, queue[0] is up next / playing. */
  queue: QueueItem[];
  /** Playlist/album/link opened on Home (its song list). */
  homeView: Source | null;
  /** Who is picking songs in the queue popup (player id), if anyone. */
  pickedBy: string | null;
  summary: Summary | null;
  prepared: Record<string, Prepared>;
  assignment: Assignment;
  nowPlaying: NowPlaying | null;
  breakRemaining: number;
  breakPaused: boolean;
  /** Camera open in this break, or null. */
  challenge: Challenge | null;
  /** All saved group photos (oldest first). */
  photos: Photo[];
  /** Your own placeholder photo (public/photos/placeholder.jpg) exists. */
  placeholderOk: boolean;
  /** The photo shown in this break / behind these lyrics, or null for none. */
  featuredPhoto: string | null;
  /** Seconds left before playback resumes, or null. */
  resumeCountdown: number | null;
  dialog: Dialog;
  toasts: Toast[];
  playerError: string | null;
  /** Shown while a playlist/album is being loaded. */
  busy: string | null;
}

export const useApp = create<AppState>(() => ({
  screen: 'loading',
  user: null,
  settings: loadSettings(),
  playerSetup: loadPlayerSetup(),
  session: null,
  queue: [],
  homeView: null,
  pickedBy: null,
  summary: null,
  prepared: {},
  assignment: {},
  nowPlaying: null,
  breakRemaining: 0,
  breakPaused: false,
  challenge: null,
  photos: [],
  placeholderOk: false,
  featuredPhoto: null,
  resumeCountdown: null,
  dialog: null,
  toasts: [],
  playerError: null,
  busy: null,
}));

const get = useApp.getState;
const set = useApp.setState;

/* ---------- Small helpers ---------- */

export function prepKey(trackId: string, players: number, mode: SplitMode): string {
  return `${trackId}|${players}|${players > 1 ? mode : 'solo'}`;
}

export function currentTrack(state: AppState = get()): Track | null {
  return state.session ? state.queue[0]?.track ?? null : null;
}

export function currentPrepared(state: AppState = get()): Prepared | null {
  const s = state.session;
  const track = currentTrack(state);
  if (!s || !track) return null;
  return state.prepared[prepKey(track.id, s.players.length, s.mode)] ?? null;
}

export function toast(message: string, tone: Toast['tone'] = 'info'): void {
  const item = { id: uid(), message, tone };
  set((s) => ({ toasts: [...s.toasts, item].slice(-4) }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== item.id) })), tone === 'error' ? 7000 : 4500);
}

export function dismissToast(id: string): void {
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/* ---------- Startup & login ---------- */

let initStarted = false;

export async function initApp(): Promise<void> {
  if (initStarted) return; // React StrictMode runs effects twice in development
  initStarted = true;
  void loadPhotos().then((photos) => set({ photos }));
  checkPlaceholder();
  const loginError = await handleLoginCallback().catch(() => 'Spotify login failed, please try again.');
  if (loginError) toast(loginError, 'error');

  if (!(await getAccessToken())) {
    set({ screen: 'login' });
    return;
  }
  try {
    const user = await getMe();
    set({ user, screen: 'home' });
  } catch {
    clearLogin();
    set({ screen: 'login' });
    toast('Your Spotify session expired. Please log in again.', 'error');
    return;
  }
  if (!get().settings.setupDone) set({ dialog: { type: 'settings', welcome: true } });
  void connectPlayer();
}

async function connectPlayer(): Promise<void> {
  playerEngine.onEnded(() => {
    if (get().screen === 'karaoke') finishSong(true);
  });
  playerEngine.onError((kind: PlayerErrorKind, message: string) => {
    const messages: Record<PlayerErrorKind, string> = {
      premium: 'Spotify Premium is required to play music in Polyoky.',
      unsupported: "This browser can't play Spotify music. Please use Chrome on a desktop or laptop.",
      auth: 'Spotify login expired. Please log out and log in again.',
      playback: `Spotify playback error: ${message}`,
    };
    if (kind === 'playback') toast(messages.playback, 'error');
    else set({ playerError: messages[kind] });
  });
  try {
    await playerEngine.init(get().settings.volume);
  } catch (error) {
    set({ playerError: (error as Error).message });
  }
}

export function logout(): void {
  void playerEngine.stop();
  clearLogin();
  window.location.assign('/');
}

/* ---------- Settings ---------- */

export function updateSettings(patch: Partial<Settings>): void {
  const settings = { ...get().settings, ...patch };
  saveSettings(settings);
  set({ settings });
  if (patch.volume !== undefined) void playerEngine.setVolume(patch.volume);
}

/* ---------- Dialogs (opening one mid-song pauses the song) ---------- */

let pausedByDialog = false;

export function openDialog(dialog: Exclude<Dialog, null>): void {
  const state = get();
  if (state.screen === 'karaoke') {
    cancelResumeCountdown();
    if (!playerEngine.getSnapshot().paused) {
      pausedByDialog = true;
      void playerEngine.pause();
    }
  }
  set({ dialog });
}

export function closeDialog(): void {
  set({ dialog: null });
  if (pausedByDialog && get().screen === 'karaoke') resumeWithCountdown();
  pausedByDialog = false;
}

/* ---------- Pause / resume (always with a short countdown) ---------- */

let resumeTimer: ReturnType<typeof setInterval> | null = null;

function cancelResumeCountdown(): void {
  if (resumeTimer) clearInterval(resumeTimer);
  resumeTimer = null;
  set({ resumeCountdown: null });
}

export function resumeWithCountdown(): void {
  cancelResumeCountdown();
  set({ resumeCountdown: RESUME_COUNTDOWN_SECONDS });
  resumeTimer = setInterval(() => {
    const left = (get().resumeCountdown ?? 1) - 1;
    if (left > 0) {
      set({ resumeCountdown: left });
      return;
    }
    cancelResumeCountdown();
    void playerEngine.resume();
  }, 1000);
}

export function togglePlay(): void {
  if (get().resumeCountdown !== null) {
    cancelResumeCountdown(); // pressing pause during the countdown keeps it paused
    return;
  }
  if (playerEngine.getSnapshot().paused) resumeWithCountdown();
  else void playerEngine.pause();
}

export function seekTo(ms: number): void {
  void playerEngine.seek(ms);
}

export function nudgeSync(deltaMs: number): void {
  const now = get().nowPlaying;
  if (!now) return;
  const offsetMs = Math.max(-10_000, Math.min(10_000, now.offsetMs + deltaMs));
  saveOffset(now.track.id, offsetMs);
  set({ nowPlaying: { ...now, offsetMs } });
}

/* ---------- Preparing songs (lyrics + split) ---------- */

/** Loads lyrics and splits them for a track. Safe to call repeatedly. */
export function prepareTrack(track: Track, players: number, mode: SplitMode): void {
  const key = prepKey(track.id, players, mode);
  const existing = get().prepared[key];
  if (existing && existing.status !== 'error') return;

  const patch = (value: Prepared) => {
    set((s) => ({ prepared: { ...s.prepared, [key]: value } }));
    afterPrepared(track, players, mode);
  };
  patch({ status: 'loading' });

  // A network hiccup shouldn't cost a song: try up to 3 times before giving up.
  const fetchWithRetry = async (attempt = 1): Promise<Awaited<ReturnType<typeof fetchLyrics>>> => {
    try {
      return await fetchLyrics(track);
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      return fetchWithRetry(attempt + 1);
    }
  };
  fetchWithRetry().then(
    (lyrics) => {
      if (!lyrics) patch({ status: 'nolyrics' });
      else patch({ status: 'ready', lyrics, split: makeSplit(lyrics.lines, players, mode, lyrics.synced) });
    },
    () => patch({ status: 'error' }),
  );
}

/** "Try again" on the break screen after the lyrics couldn't be loaded. */
export function retryLyrics(): void {
  const state = get();
  const track = currentTrack(state);
  if (!state.session || !track) return;
  prepareTrack(track, state.session.players.length, state.session.mode);
}

/** Reacts when the song that's up next got its lyrics/split. */
function afterPrepared(track: Track, players: number, mode: SplitMode): void {
  const state = get();
  const session = state.session;
  if (state.screen !== 'break' || !session) return;
  if (currentTrack(state)?.id !== track.id || session.players.length !== players || session.mode !== mode) return;

  const prepared = currentPrepared(state);
  if (prepared?.status === 'nolyrics') {
    toast(`No lyrics found for “${track.name}”, skipped.`);
    setTimeout(advance, 0);
    return;
  }
  // Loading failed (network): stay in the break; the break screen offers "Try again" and "Skip".
  if (prepared?.status === 'error') return;
  ensureAssignment(false);
}

/* ---------- Roles ---------- */

/** Makes sure every role has a player. `randomize` = shuffle who sings what. */
export function ensureAssignment(randomize: boolean): void {
  const state = get();
  const split = currentPrepared(state)?.split;
  const players = state.session?.players;
  if (!split || !players) return;

  const roleIds = split.roles.map((r) => r.id);
  const current = state.assignment;
  const valid =
    roleIds.length === Object.keys(current).length &&
    roleIds.every((id) => players.some((p) => p.id === current[id])) &&
    new Set(Object.values(current)).size === roleIds.length;
  if (valid && !randomize) return;

  let order = shuffled(players.map((p) => p.id));
  // When shuffling on purpose, try to actually change something.
  if (randomize && valid && players.length > 1) {
    for (let i = 0; i < 5 && roleIds.every((id, n) => current[id] === order[n]); i++) {
      order = shuffled(order);
    }
  }
  set({ assignment: Object.fromEntries(roleIds.map((id, n) => [id, order[n]])) });
}

export function shuffleSingers(): void {
  ensureAssignment(true);
}

/** Gives `roleId` to `playerId`; the role that player had goes to the previous owner. */
export function assignRole(roleId: string, playerId: string): void {
  const assignment = { ...get().assignment };
  const otherRole = Object.keys(assignment).find((id) => assignment[id] === playerId);
  if (otherRole && otherRole !== roleId) assignment[otherRole] = assignment[roleId];
  assignment[roleId] = playerId;
  set({ assignment });
}

/* ---------- Home: opening playlists, albums and links ---------- */

/** Loads a playlist/album/link and shows its song list on Home. */
export async function openSource(label: string, load: () => Promise<Source>): Promise<void> {
  set({ busy: `Loading ${label}…` });
  try {
    const source = await load();
    if (!source.tracks.length) {
      toast('There are no playable songs in there.', 'error');
      return;
    }
    set({ homeView: source });
  } catch (error) {
    const status = (error as { status?: number }).status;
    toast(
      status === 403 || status === 404
        ? "Spotify doesn't allow Polyoky to open that one."
        : `Couldn't load ${label}: ${(error as Error).message}`,
      'error',
    );
  } finally {
    set({ busy: null });
  }
}

export function closeHomeView(): void {
  set({ homeView: null });
}

/* ---------- Reserving songs (the queue) ---------- */

/** Songs can be reserved on Home and during the break, not while a song plays. */
export function canReserve(state: AppState = get()): boolean {
  return state.screen !== 'karaoke';
}

/** Drops songs we already know have no lyrics. */
function singable(tracks: Track[]): Track[] {
  return tracks.filter((t) => !knownWithoutLyrics(t.id));
}

export function reserve(tracks: Track[]): void {
  if (!canReserve()) return;
  const usable = singable(tracks);
  const dropped = tracks.length - usable.length;
  if (!usable.length) {
    toast(dropped ? 'No lyrics available for that song.' : 'Nothing to add.', 'error');
    return;
  }
  const pickedBy = get().session ? get().pickedBy ?? undefined : undefined;
  const items = usable.map((track) => ({ key: uid(), track, pickedBy }));
  set((s) => ({ queue: [...s.queue, ...items] }));
  checkAvailability(usable);
  const what = usable.length === 1 ? `“${usable[0].name}”` : `${usable.length} songs`;
  toast(`Reserved ${what}.${dropped ? ` Skipped ${dropped} without lyrics.` : ''}`);
}

export function setPickedBy(playerId: string | null): void {
  set({ pickedBy: playerId });
}

/** During a session the first song is up next and stays where it is. */
function lockedCount(): number {
  return get().session ? 1 : 0;
}

export function removeFromQueue(key: string): void {
  const index = get().queue.findIndex((item) => item.key === key);
  if (index < lockedCount()) return;
  set((s) => ({ queue: s.queue.filter((item) => item.key !== key) }));
}

export function moveInQueue(key: string, delta: -1 | 1): void {
  const queue = get().queue.slice();
  const from = queue.findIndex((item) => item.key === key);
  const to = from + delta;
  if (from < lockedCount() || to < lockedCount() || to >= queue.length) return;
  [queue[from], queue[to]] = [queue[to], queue[from]];
  set({ queue });
}

/** Mixes the reserved songs. During a night the song that's up next stays first (it's already prepared). */
export function shuffleQueue(): void {
  const locked = lockedCount();
  set((s) => ({ queue: [...s.queue.slice(0, locked), ...shuffled(s.queue.slice(locked))] }));
}

/** Can the reserved list be shuffled (at least two songs that can move)? */
export function canShuffleQueue(state: AppState = get()): boolean {
  return state.queue.length - (state.session ? 1 : 0) >= 2;
}

export function clearQueue(): void {
  set((s) => ({ queue: s.queue.slice(0, lockedCount()) }));
}

/* ---------- Sessions ---------- */

function applyPlayerSetup(setup: SavedPlayerSetup): { players: Player[]; mode: SplitMode } {
  savePlayerSetup(setup);
  set({ playerSetup: setup });
  return { players: setup.allPlayers.slice(0, setup.count), mode: setup.mode };
}

/** Opens the players popup to sing these songs now (before any reserved songs). */
export function singNow(source: Source): void {
  const tracks = singable(source.tracks);
  if (!tracks.length) {
    toast('No lyrics available for that.', 'error');
    return;
  }
  set({ dialog: { type: 'session', purpose: 'new', source: { ...source, tracks } } });
}

/** Opens the players popup to sing the reserved songs. */
export function singReserved(): void {
  const queue = get().queue;
  if (!queue.length) return;
  set({
    dialog: {
      type: 'session', purpose: 'new', fromQueue: true,
      source: { title: 'Reserved songs', tracks: queue.map((item) => item.track) },
    },
  });
}

/**
 * Starts singing. `fromQueue`: sing the reserved songs; otherwise the source's
 * songs go first, followed by anything already reserved.
 */
export function startSession(source: Source, setup: SavedPlayerSetup, fromQueue = false): void {
  void playerEngine.activate(); // we're inside a click: allow audio
  const { players, mode } = applyPlayerSetup(setup);
  let queue = get().queue;
  if (fromQueue) {
    if (setup.shufflePlaylist) queue = shuffled(queue);
  } else {
    const tracks = setup.shufflePlaylist ? shuffled(source.tracks) : source.tracks;
    queue = [...tracks.map((track) => ({ key: uid(), track })), ...queue];
  }
  set({
    session: { title: source.title, players, mode, played: [], startedAt: Date.now(), photos: [], lastChallengeAt: null },
    queue,
    dialog: null,
    homeView: null,
    assignment: {},
    pickedBy: null,
    summary: null,
  });
  enterBreak();
}

/** Player/mode changes during the break. */
export function updateSessionSetup(setup: SavedPlayerSetup): void {
  const session = get().session;
  if (!session) return;
  const { players, mode } = applyPlayerSetup(setup);
  set({ session: { ...session, players, mode }, assignment: {}, pickedBy: null });
  const track = currentTrack();
  if (track) prepareTrack(track, players.length, mode);
  ensureAssignment(true);
}

function enterBreak(): void {
  const state = get();
  const session = state.session;
  const track = currentTrack(state);
  if (!session || !track) return;
  set({
    screen: 'break',
    nowPlaying: null,
    breakRemaining: state.settings.breakSeconds,
    breakPaused: false,
    assignment: {},
    challenge: state.settings.photoChallenge && challengeDue(session)
      ? { pose: pickPose(session.players.length), required: true }
      : null,
    featuredPhoto: pickFeatured(),
  });
  prepareTrack(track, session.players.length, session.mode);
  // Before every song the roles are shuffled; players can then pick their own.
  ensureAssignment(true);
  afterPrepared(track, session.players.length, session.mode);
}

/* ---------- Photo challenge ---------- */

const FIRST_CHALLENGE_AFTER_SONGS = 3;
const CHALLENGE_EVERY_MS = 60 * 60 * 1000;

/** First challenge after song 3, then every hour. */
export function challengeDue(session: Session, now = Date.now()): boolean {
  if (session.lastChallengeAt === null) return session.played.length >= FIRST_CHALLENGE_AFTER_SONGS;
  return now - session.lastChallengeAt >= CHALLENGE_EVERY_MS;
}

/** For the break screen's photo card: songs or ms until the next group photo. */
export function nextChallenge(session: Session, now = Date.now()): { songs: number } | { ms: number } {
  if (session.lastChallengeAt === null) return { songs: Math.max(0, FIRST_CHALLENGE_AFTER_SONGS - session.played.length) };
  return { ms: Math.max(0, session.lastChallengeAt + CHALLENGE_EVERY_MS - now) };
}

/** Seconds added to the break for every (extra) photo. */
export const PHOTO_SECONDS = 30;

function checkPlaceholder(): void {
  const image = new Image();
  image.onload = () => set({ placeholderOk: true, featuredPhoto: get().featuredPhoto ?? pickFeatured() });
  image.onerror = () => set({ placeholderOk: false });
  image.src = PLACEHOLDER_PHOTO;
}

/** A random photo of tonight, or the placeholder before the first one, or nothing. */
function pickFeatured(): string | null {
  const { session, placeholderOk } = get();
  const tonight = session?.photos ?? [];
  if (tonight.length) return tonight[Math.floor(Math.random() * tonight.length)].url;
  return placeholderOk ? PLACEHOLDER_PHOTO : null;
}

/** Saves a photo the camera just took. */
export function addPhoto(url: string): Photo | null {
  const { session, photos } = get();
  if (!session) return null;
  const photo: Photo = { id: uid(), url, takenAt: Date.now() };
  savePhoto(photo).catch(() => {
    toast("Couldn't save this photo on this computer (the storage may be full). It's kept for tonight only, so download it from the summary.", 'error');
  });
  set({ session: { ...session, photos: [...session.photos, photo] }, photos: [...photos, photo] });
  if (get().featuredPhoto === PLACEHOLDER_PHOTO || !get().featuredPhoto) set({ featuredPhoto: url });
  return photo;
}

/** "More photos" in the break: opens the camera and adds time to the break. */
export function startExtraPhotos(): void {
  const { session } = get();
  if (!session || get().challenge) return;
  set((s) => ({
    challenge: { pose: pickPose(session.players.length), required: false },
    breakRemaining: s.breakRemaining + PHOTO_SECONDS,
  }));
}

/** One more photo (new pose). Outside the challenge, the break gets 30 s longer. */
export function anotherPhoto(): void {
  const { session, challenge } = get();
  if (!session || !challenge) return;
  set((s) => ({
    challenge: { ...challenge, pose: pickPose(session.players.length, challenge.pose) },
    breakRemaining: challenge.required ? s.breakRemaining : s.breakRemaining + PHOTO_SECONDS,
  }));
}

/** Closes the camera. After the challenge, the break starts over. */
export function finishPhotos(): void {
  const { session, challenge, settings } = get();
  if (!session || !challenge) return;
  if (challenge.required) {
    set({ session: { ...session, lastChallengeAt: Date.now() }, challenge: null, breakRemaining: settings.breakSeconds });
  } else {
    set({ challenge: null });
  }
}

export function skipChallenge(): void {
  const { session, settings } = get();
  if (!session) return;
  set({ session: { ...session, lastChallengeAt: Date.now() }, challenge: null, breakRemaining: settings.breakSeconds });
}

export function otherPose(): void {
  const { session, challenge } = get();
  if (!session || !challenge) return;
  set({ challenge: { ...challenge, pose: pickPose(session.players.length, challenge.pose) } });
}

export async function removePhoto(id: string): Promise<void> {
  await deletePhoto(id);
  set((s) => ({
    photos: s.photos.filter((p) => p.id !== id),
    session: s.session ? { ...s.session, photos: s.session.photos.filter((p) => p.id !== id) } : null,
    summary: s.summary ? { ...s.summary, photos: s.summary.photos.filter((p) => p.id !== id) } : null,
  }));
}

export async function removeAllPhotos(): Promise<void> {
  await deleteAllPhotos();
  set((s) => ({
    photos: [],
    session: s.session ? { ...s.session, photos: [] } : null,
    summary: s.summary ? { ...s.summary, photos: [] } : null,
    featuredPhoto: s.placeholderOk ? PLACEHOLDER_PHOTO : null,
  }));
}

/** Called every second by the break screen. */
export function tickBreak(): void {
  const state = get();
  if (state.screen !== 'break' || state.breakPaused || state.dialog || state.challenge?.required) return;
  // Extra photos: don't start the song while the camera is still open.
  if (state.challenge && state.breakRemaining <= 1) return;
  const prepared = currentPrepared(state);
  if (!prepared || prepared.status !== 'ready') return; // wait for the lyrics
  if (state.breakRemaining <= 1) {
    void startSong();
    return;
  }
  set({ breakRemaining: state.breakRemaining - 1 });
}

export function toggleBreakPause(): void {
  set((s) => ({ breakPaused: !s.breakPaused }));
}

export function extendBreak(seconds: number): void {
  set((s) => ({ breakRemaining: s.breakRemaining + seconds }));
}

export async function startSong(): Promise<void> {
  const state = get();
  const session = state.session;
  const track = currentTrack(state);
  const prepared = currentPrepared(state);
  if (!session || !track || prepared?.status !== 'ready' || !prepared.lyrics || !prepared.split) return;
  if (state.challenge) return; // the group photo comes first

  ensureAssignment(false);
  set({
    screen: 'karaoke',
    breakPaused: false,
    featuredPhoto: pickFeatured(),
    nowPlaying: {
      track,
      lyrics: prepared.lyrics,
      split: prepared.split,
      assignment: get().assignment,
      players: session.players,
      offsetMs: loadOffset(track.id),
    },
  });

  try {
    await playerEngine.play(track.uri);
  } catch (error) {
    toast((error as Error).message, 'error');
    set({ screen: 'break', breakPaused: true, nowPlaying: null });
    return;
  }

  // Get the next song ready while this one plays.
  const next = get().queue[1]?.track;
  if (next) prepareTrack(next, session.players.length, session.mode);
}

/** Counts lines per player for the summary. */
function countLines(now: NowPlaying): Record<string, number> {
  const lines: Record<string, number> = Object.fromEntries(now.players.map((p) => [p.id, 0]));
  now.lyrics.lines.forEach((line, i) => {
    const singers = now.split.lines[i]?.singers;
    if (!line.text || !singers) return;
    const ids = singers === 'all'
      ? now.players.map((p) => p.id)
      : singers.map((roleId) => now.assignment[roleId]).filter(Boolean);
    for (const id of new Set(ids)) lines[id] = (lines[id] ?? 0) + 1;
  });
  return lines;
}

/**
 * The current song is done (ended, or skipped). Songs that were mostly sung
 * count for the summary. Then moves on.
 */
function finishSong(completed: boolean): void {
  const state = get();
  const now = state.nowPlaying;
  const session = state.session;
  if (now && session && state.screen === 'karaoke') {
    const duration = playerEngine.getSnapshot().duration || now.track.durationMs;
    if (completed || playerEngine.getPosition() > duration * 0.5) {
      set({ session: { ...session, played: [...session.played, { track: now.track, lines: countLines(now) }] } });
    }
  }
  advance();
}

/** Moves on to the next song (or ends the session). */
function advance(): void {
  cancelResumeCountdown();
  if (!get().session) return;
  const queue = get().queue.slice(1);
  set({ queue, pickedBy: null });
  if (queue.length) enterBreak();
  else endSession('That was the last song. Great singing! 🎤');
}

export function skipSong(): void {
  if (get().screen === 'karaoke') finishSong(false); // reads the position before stopping
  else advance();
  void playerEngine.stop();
}

export function restartSong(): void {
  seekTo(0);
}

/** Ends singing: shows the summary if anything was sung. Unsung reserved songs stay reserved. */
export function endSession(message?: string): void {
  cancelResumeCountdown();
  pausedByDialog = false;
  void playerEngine.stop();
  const session = get().session;
  const summary = session && session.played.length
    ? { players: session.players, played: session.played, photos: session.photos }
    : null;
  set({
    session: null,
    nowPlaying: null,
    screen: summary ? 'summary' : 'home',
    summary,
    dialog: null,
    challenge: null,
    assignment: {},
    pickedBy: null,
  });
  if (message && !summary) toast(message);
}

/** "End singing" from the menu: asks first (in a popup), so a stray click doesn't end the night. */
export function confirmEndSession(): void {
  openDialog({ type: 'endSession' });
}

export function closeSummary(): void {
  set({ screen: 'home', summary: null });
}

/* ---------- "Wrong lyrics?": choose another LRCLIB version ---------- */

/** Uses another lyrics version for a song (null = back to the automatic match). */
export async function chooseLyricsVersion(track: Track, lrclibId: number | null): Promise<void> {
  saveLyricsChoice(track.id, lrclibId);
  forgetLyrics(track.id);
  resetAvailability(track.id);
  // Throw away splits made with the old lyrics.
  set((s) => ({
    prepared: Object.fromEntries(Object.entries(s.prepared).filter(([key]) => !key.startsWith(`${track.id}|`))),
  }));

  const state = get();
  const session = state.session;
  if (!session) return;

  if (state.screen === 'karaoke' && state.nowPlaying?.track.id === track.id) {
    const lyrics = await fetchLyrics(track).catch(() => null);
    const now = get().nowPlaying;
    if (!lyrics || !now || now.track.id !== track.id) {
      toast("Couldn't load that version.", 'error');
      return;
    }
    const split = makeSplit(lyrics.lines, session.players.length, session.mode, lyrics.synced);
    set({ nowPlaying: { ...now, lyrics, split } });
    set((s) => ({
      prepared: { ...s.prepared, [prepKey(track.id, session.players.length, session.mode)]: { status: 'ready', lyrics, split } },
    }));
  } else if (currentTrack(state)?.id === track.id) {
    prepareTrack(track, session.players.length, session.mode);
  }
}

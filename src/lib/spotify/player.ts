/**
 * Plays music in this browser tab with the Spotify Web Playback SDK.
 * The tab shows up as a Spotify device called "Polyoky".
 * Docs: https://developer.spotify.com/documentation/web-playback-sdk
 *
 * The engine keeps track of the playback position (smoothly interpolated
 * between SDK updates) and reports when the current song has ended.
 */
import { getAccessToken } from './auth';
import { playOnDevice, SpotifyError } from './api';
import { sleep } from '../util';

/* ---------- Minimal SDK typings ---------- */

interface SdkTrack { uri: string; id: string | null; name: string }
interface SdkState {
  paused: boolean;
  position: number;
  duration: number;
  track_window: { current_track: SdkTrack | null; previous_tracks: SdkTrack[] };
}
interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(event: string, cb: (payload: never) => void): boolean;
  getCurrentState(): Promise<SdkState | null>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(ms: number): Promise<void>;
  setVolume(volume: number): Promise<void>;
  activateElement(): Promise<void>;
}
declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SdkPlayer;
    };
  }
}

/* ---------- Engine ---------- */

export type PlayerErrorKind = 'unsupported' | 'auth' | 'premium' | 'playback';

export interface PlaybackSnapshot {
  ready: boolean;
  paused: boolean;
  /** Position in ms at `updatedAt` (performance.now()). */
  position: number;
  duration: number;
  updatedAt: number;
  trackUri: string | null;
}

type Listener = () => void;

let sdkLoading: Promise<void> | null = null;

function loadSdkScript(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  sdkLoading ??= new Promise<void>((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement('script');
    script.src = 'https://sdk.scdn.co/spotify-player.js';
    script.async = true;
    script.onerror = () => reject(new Error('Could not load the Spotify player.'));
    document.body.appendChild(script);
  });
  return sdkLoading;
}

class PlayerEngine {
  private player: SdkPlayer | null = null;
  private deviceId: string | null = null;
  private listeners = new Set<Listener>();
  private snapshot: PlaybackSnapshot = {
    ready: false, paused: true, position: 0, duration: 0, updatedAt: 0, trackUri: null,
  };

  /** The song Polyoky asked to play, and the URI Spotify actually plays (can differ when relinked). */
  private requestedUri: string | null = null;
  private actualUri: string | null = null;
  private requestedAt = 0;
  /** After a seek, Spotify keeps reporting the old position for a moment; ignore that. */
  private seekGuard: { target: number; at: number; until: number } | null = null;
  private endFired = true;
  private endHandler: (() => void) | null = null;
  private errorHandler: ((kind: PlayerErrorKind, message: string) => void) | null = null;
  private volume = 0.8;

  private initializing: Promise<void> | null = null;

  /** Connects the SDK. Safe to call more than once. */
  init(volume: number): Promise<void> {
    this.initializing ??= this.connect(volume);
    return this.initializing;
  }

  private async connect(volume: number): Promise<void> {
    this.volume = volume;
    await loadSdkScript();
    if (!window.Spotify) throw new Error('Spotify player unavailable');

    const player = new window.Spotify.Player({
      name: 'Polyoky',
      volume,
      getOAuthToken: (cb) => { void getAccessToken().then((token) => token && cb(token)); },
    });
    this.player = player;

    player.addListener('ready', (({ device_id }: { device_id: string }) => {
      this.deviceId = device_id;
      this.update({ ready: true });
    }) as (p: never) => void);
    player.addListener('not_ready', (() => {
      this.deviceId = null;
      this.update({ ready: false });
    }) as (p: never) => void);
    player.addListener('player_state_changed', ((state: SdkState | null) => this.onState(state)) as (p: never) => void);

    const report = (kind: PlayerErrorKind) => (({ message }: { message: string }) => {
      this.errorHandler?.(kind, message);
    }) as (p: never) => void;
    player.addListener('initialization_error', report('unsupported'));
    player.addListener('authentication_error', report('auth'));
    player.addListener('account_error', report('premium'));
    player.addListener('playback_error', report('playback'));

    await player.connect();

    // Correct small drifts and catch song endings even if no event arrives.
    setInterval(() => void this.poll(), 1000);
    setInterval(() => this.checkEnded(), 200);
  }

  onEnded(handler: () => void) { this.endHandler = handler; }
  onError(handler: (kind: PlayerErrorKind, message: string) => void) { this.errorHandler = handler; }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): PlaybackSnapshot { return this.snapshot; }

  isReady(): boolean { return Boolean(this.deviceId); }

  /** Current position in ms, smoothly interpolated. */
  getPosition(): number {
    const s = this.snapshot;
    if (s.paused) return s.position;
    return Math.min(s.duration || Infinity, s.position + (performance.now() - s.updatedAt));
  }

  /** Must be called from a click/keypress once, so the browser allows audio. */
  async activate(): Promise<void> {
    await this.player?.activateElement().catch(() => undefined);
  }

  /** Waits for the device to be ready, then plays the song from the start. */
  async play(uri: string): Promise<void> {
    this.seekGuard = null;
    for (let i = 0; i < 20 && !this.deviceId; i++) await sleep(250);
    if (!this.deviceId) throw new Error('The Spotify player is not ready yet.');

    this.requestedUri = uri;
    this.actualUri = null;
    this.requestedAt = performance.now();
    this.endFired = false;

    // Right after connecting, Spotify sometimes doesn't know the device yet (404). Retry a few times.
    for (let attempt = 0; ; attempt++) {
      try {
        await playOnDevice(this.deviceId, uri);
        break;
      } catch (error) {
        if (attempt < 3 && error instanceof SpotifyError && (error.status === 404 || error.status === 502)) {
          await sleep(700);
          continue;
        }
        this.endFired = true;
        if (error instanceof SpotifyError && error.status === 403) {
          throw new Error('Spotify refused playback. A Spotify Premium account is required.');
        }
        throw error;
      }
    }
    await this.player?.setVolume(this.volume);
  }

  async pause(): Promise<void> {
    await this.player?.pause();
    this.update({ paused: true, position: this.getPosition(), updatedAt: performance.now() });
  }

  async resume(): Promise<void> {
    await this.player?.resume();
    this.update({ paused: false, updatedAt: performance.now() });
  }

  async seek(ms: number): Promise<void> {
    const duration = this.snapshot.duration;
    const target = Math.max(0, Math.round(duration > 0 ? Math.min(ms, duration - 1000) : ms));
    const now = performance.now();
    // Show the new position right away, and ignore stale positions for a moment.
    this.seekGuard = { target, at: now, until: now + 2500 };
    this.update({ position: target, updatedAt: now });
    await this.player?.seek(target).catch(() => undefined);
    const after = performance.now();
    this.seekGuard = { target, at: now, until: after + 2000 };
  }

  async setVolume(volume: number): Promise<void> {
    this.volume = volume;
    await this.player?.setVolume(volume);
  }

  /** Stops the current song without reporting it as ended. */
  async stop(): Promise<void> {
    this.endFired = true;
    this.requestedUri = null;
    if (!this.snapshot.paused) await this.player?.pause().catch(() => undefined);
  }

  /* ---------- internals ---------- */

  private update(patch: Partial<PlaybackSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  private onState(state: SdkState | null) {
    if (!state) return;
    const uri = state.track_window.current_track?.uri ?? null;

    // Remember which URI Spotify actually plays for our request (first update after play()).
    if (this.requestedUri && !this.actualUri && uri && performance.now() - this.requestedAt < 8000) {
      this.actualUri = uri;
    }

    // Song finished and Spotify went back to position 0 (paused), or moved on to something else.
    const ours = this.actualUri ?? this.requestedUri;
    if (!this.endFired && ours) {
      const finishedPaused = state.paused && state.position === 0 &&
        state.track_window.previous_tracks.some((t) => t.uri === ours);
      const movedOn = this.actualUri !== null && uri !== null && uri !== ours &&
        this.snapshot.duration > 0 && this.getPosition() > this.snapshot.duration - 5000;
      if (finishedPaused || movedOn) {
        this.fireEnded();
        return;
      }
    }

    // Right after a seek: positions far from where we jumped to are old news.
    let position = state.position;
    const updatedAt = performance.now();
    const guard = this.seekGuard;
    if (guard && updatedAt < guard.until) {
      const expected = guard.target + (state.paused ? 0 : updatedAt - guard.at);
      if (Math.abs(state.position - expected) > 1500) {
        position = this.getPosition();
      } else {
        this.seekGuard = null;
      }
    } else if (guard) {
      this.seekGuard = null;
    }

    this.update({
      paused: state.paused,
      position,
      duration: state.duration || this.snapshot.duration,
      updatedAt,
      trackUri: uri,
    });
  }

  private async poll() {
    if (!this.player) return;
    const state = await this.player.getCurrentState().catch(() => null);
    if (state) this.onState(state);
  }

  private checkEnded() {
    if (this.endFired || !this.actualUri) return;
    const s = this.snapshot;
    if (s.trackUri !== this.actualUri || s.duration <= 0 || s.paused) return;
    if (this.getPosition() >= s.duration - 300) this.fireEnded();
  }

  private fireEnded() {
    if (this.endFired) return;
    this.endFired = true;
    this.requestedUri = null;
    // Pause so Spotify's autoplay doesn't start a different song.
    void this.player?.pause().catch(() => undefined);
    this.update({ paused: true });
    this.endHandler?.();
  }
}

export const playerEngine = new PlayerEngine();

import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Legend } from '../components/Legend';
import { MoreMenu } from '../components/MoreMenu';
import { Key, Lcd, RemoteBar, RemoteGroup } from '../components/Remote';
import { EVERYONE_COLOR, SYNC_STEP_MS } from '../config';
import { useFullscreen } from '../hooks/useFullscreen';
import { keyboardFocusedButton, useKeyboard } from '../hooks/useKeyboard';
import { usePlayback, usePosition } from '../hooks/usePlayback';
import { playerForRole, singerColors } from '../lib/colors';
import { computeFrame, type LyricsFrame } from '../lib/lyrics/timeline';
import { playerEngine } from '../lib/spotify/player';
import { lineSegments } from '../lib/split/segments';
import { formatTime, songCode } from '../lib/util';
import {
  confirmEndSession, nudgeSync, openDialog, restartSong, seekTo, skipSong, togglePlay, toast, updateSettings, useApp,
  type NowPlaying,
} from '../store/app';
import type { LineAssignment, LyricLine as Line } from '../types';

/** Where a line is in the stack: the one before, the current one, the next two, or not shown. */
type Place = 'prev' | 'current' | 'up1' | 'up2' | 'hidden';

/** "EVERYONE", "LUCAS + SAM", or nothing for a line sung by one person. */
function singersLabel(assignment: LineAssignment, now: NowPlaying): string | null {
  if (now.players.length < 2) return null;
  if (assignment.singers === 'all') return 'EVERYONE';
  if (assignment.singers.length < 2) return null;
  return assignment.singers
    .map((id) => playerForRole(id, now.assignment, now.players)?.name)
    .filter(Boolean)
    .join(' + ')
    .toUpperCase();
}

/* ---------- One lyric line ---------- */

/**
 * The current line is shown in the singer's colour; lines coming up are white.
 * Every word is drawn twice (white underneath, the singer's colour on top), so with
 * "word by word" the colour can reveal the words while the text stays sharp.
 */
const LyricRow = memo(function LyricRow({
  line, assignment, now, place, started, fill, dots, dotColors, wait, rowRef, top, scale,
}: {
  top: number;
  scale: number;
  line: Line;
  assignment: LineAssignment;
  now: NowPlaying;
  place: Place;
  /** The line has started (it's being sung, or was sung). */
  started: boolean;
  /** How much is coloured in, 0–1. */
  fill: number;
  dots: number;
  dotColors: string[];
  wait?: { label: string; done: number };
  rowRef: (el: HTMLDivElement | null) => void;
}) {
  const segments = lineSegments(line.text, assignment);
  const total = segments.reduce((sum, s) => sum + s.text.length, 0) || 1;
  const sungChars = fill * total;
  const everyone = assignment.singers === 'all' && now.players.length > 1;
  const markerColors = everyone
    ? [EVERYONE_COLOR]
    : singerColors(assignment.singers, now.assignment, now.players);
  const label = place === 'current' || place === 'up1' || place === 'up2' ? singersLabel(assignment, now) : null;
  let position = 0;

  return (
    <div
      ref={rowRef}
      className={`lyric lyric--${place}${started ? ' is-started' : ''}${everyone ? ' lyric--all' : ''}`}
      style={{
        transform: `translate3d(0, ${top.toFixed(1)}px, 0) scale(${scale})`,
        '--s': scale,
        '--wrap': scale,
      } as CSSProperties}
      aria-hidden={place === 'hidden'}
    >
      {(label || wait || dots > 0) && place !== 'hidden' && place !== 'prev' && (
        <div className="lyric__above">
          {label && <span className={`lyric__tag${everyone ? ' lyric__tag--all' : ''}`}>{label}</span>}
          {wait && (
            <span className="lyric__wait">
              <span>{wait.label}</span>
              <span className="lyric__wait-bar"><span style={{ width: `${wait.done * 100}%` }} /></span>
            </span>
          )}
          {dots > 0 && (
            <span className="lyric__cue">
              {Array.from({ length: dots }, (_, i) => (
                <span key={i} style={{ background: dotColors[i % dotColors.length] }} />
              ))}
            </span>
          )}
        </div>
      )}
      <span className="lyric__text">
        <span className="lyric__marker" aria-hidden="true">
          {markerColors.map((color, i) => <i key={i} style={{ background: color }} />)}
        </span>
        {segments.map((segment, s) => {
          const color = segment.singers === 'all'
            ? EVERYONE_COLOR
            : singerColors(segment.singers, now.assignment, now.players)[0];
          const adlib = segment.singers !== assignment.singers;
          return (
            <span
              key={s}
              className={`lyric__seg${adlib ? ' lyric__seg--adlib' : ''}`}
              style={{ '--c': color } as CSSProperties}
            >
              {segment.text.split(/(\s+)/).map((token, t) => {
                const start = position;
                position += token.length;
                if (!token.trim()) return <Fragment key={t}>{token}</Fragment>;
                const wordFill = Math.min(1, Math.max(0, (sungChars - start) / token.length));
                return (
                  <span key={t} className="word">
                    <span className="word__base">{token}</span>
                    {wordFill > 0 && (
                      <span
                        className="word__fill"
                        aria-hidden="true"
                        style={{ clipPath: wordFill >= 1 ? 'none' : `inset(-0.4em ${((1 - wordFill) * 100).toFixed(1)}% -0.4em -0.4em)` }}
                      >
                        {token}
                      </span>
                    )}
                  </span>
                );
              })}
            </span>
          );
        })}
      </span>
    </div>
  );
});

/* ---------- The lyrics stack ---------- */

function useFrame(now: NowPlaying): { frame: LyricsFrame; time: number } {
  const settings = useApp((s) => s.settings);
  const position = usePosition(30);
  const time = position + now.offsetMs;
  const frame = computeFrame(now.lyrics.lines, now.split, time, {
    countdownEnabled: settings.countdownEnabled,
    countdownSeconds: settings.countdownSeconds,
    synced: now.lyrics.synced,
  });
  return { frame, time };
}

const PLACES: Record<number, Place> = { [-1]: 'prev', 0: 'current', 1: 'up1', 2: 'up2' };
/** How big each place is drawn, compared to the current line. */
const SCALE: Record<Place, number> = { prev: 0.62, current: 1, up1: 0.72, up2: 0.62, hidden: 0.62 };

/**
 * The line being sung, big, with the two next lines below it and the previous one fading out above.
 * Every line is laid out once at full size; moving and shrinking is done with transforms only,
 * so a new line slides in as one smooth movement.
 */
function LyricsStack({ now, frame, hidden }: { now: NowPlaying; frame: LyricsFrame; hidden: boolean }) {
  const settings = useApp((s) => s.settings);
  const { lines } = now.lyrics;
  const sung = useMemo(() => lines.flatMap((line, i) => (line.text ? [i] : [])), [lines]);
  const current = frame.active !== -1 ? frame.active : frame.anchor;
  const p = Math.max(0, sung.indexOf(current));

  const viewport = useRef<HTMLDivElement>(null);
  const rows = useRef<Array<HTMLDivElement | null>>([]);
  const refs = useMemo(() => sung.map((_, k) => (el: HTMLDivElement | null) => { rows.current[k] = el; }), [sung]);
  const [box, setBox] = useState<{ height: number; slot: number; text: number[] } | null>(null);

  // Measure the text of every line (again when the current line changes, because smaller lines
  // wrap at a different width, and when the size or the window changes).
  useLayoutEffect(() => {
    const measure = () => {
      const el = viewport.current;
      if (!el) return;
      const first = rows.current.find(Boolean);
      const size = first ? parseFloat(getComputedStyle(first).fontSize) : 0;
      const next = {
        height: el.clientHeight,
        slot: size * 0.72, // the label slot and bottom padding, the same on screen for every line
        text: sung.map((_, k) => (rows.current[k]?.querySelector('.lyric__text') as HTMLElement | null)?.offsetHeight ?? 0),
      };
      setBox((old) => (old && old.height === next.height && old.slot === next.slot
        && old.text.length === next.text.length && old.text.every((h, i) => h === next.text[i]) ? old : next));
    };
    measure();
    // Measure again whenever the stage or any line changes size (window, fonts loading late…).
    const observer = new ResizeObserver(measure);
    if (viewport.current) observer.observe(viewport.current);
    rows.current.forEach((row) => {
      const text = row?.querySelector('.lyric__text');
      if (text) observer.observe(text);
    });
    return () => observer.disconnect();
  }, [p, settings.lyricsSize, sung]);

  // Where each line goes: the current one at 36 % of the height, the others stacked around it.
  const tops = useMemo(() => {
    if (!box) return null;
    const placeOf = (k: number): Place => PLACES[k - p] ?? 'hidden';
    const size = (k: number) => (box.text[k] ?? 0) * SCALE[placeOf(k)] + box.slot;
    const out: number[] = new Array(sung.length);
    out[p] = box.height * 0.36 - size(p) / 2;
    for (let k = p + 1; k < sung.length; k++) out[k] = out[k - 1] + size(k - 1);
    for (let k = p - 1; k >= 0; k--) out[k] = out[k + 1] - size(k);
    return out;
  }, [box, p, sung.length]);

  const cueColors = frame.cue
    ? singerColors(now.split.lines[frame.cue.line]?.singers ?? 'all', now.assignment, now.players)
    : [];

  return (
    <div className={`lyrics lyrics-size--${settings.lyricsSize}${hidden ? ' is-hidden' : ''}`} ref={viewport}>
      <div className={`lyrics__inner${tops ? ' is-ready' : ''}`}>
        {sung.map((index, k) => {
          const place = PLACES[k - p] ?? 'hidden';
          const isActive = frame.active === index;
          const started = isActive || k < p;
          const exact = Boolean(lines[index].words);
          const fill = k < p ? 1 : isActive ? (settings.lyricsHighlight === 'words' || exact ? frame.progress : 1) : 0;
          const wait = frame.wait?.line === index
            ? {
              label: `${frame.wait.intro ? 'INTRO' : 'INSTRUMENTAL'} ${formatTime(frame.wait.ms + 999)}`,
              done: 1 - frame.wait.ms / Math.max(1, frame.wait.total),
            }
            : undefined;
          return (
            <LyricRow
              key={index}
              line={lines[index]}
              assignment={now.split.lines[index] ?? { singers: 'all' }}
              now={now}
              place={place}
              started={started}
              fill={place === 'hidden' ? 0 : fill}
              dots={frame.cue?.line === index ? frame.cue.dots : 0}
              dotColors={frame.cue?.line === index ? cueColors : []}
              wait={wait}
              rowRef={refs[k]}
              top={tops?.[k] ?? 0}
              scale={SCALE[place]}
            />
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Title card and "Next" strip ---------- */

/** Shown at the start of the song while the intro plays. */
function TitleCard({ now }: { now: NowPlaying }) {
  const pickedBy = useApp((s) => (s.queue[0]?.track.id === now.track.id ? s.queue[0]?.pickedBy : undefined));
  const picker = now.players.find((p) => p.id === pickedBy);
  const details = [now.track.album, now.track.year].filter(Boolean).join(' · ');
  return (
    <div className="title-card">
      <span className="title-card__code led">{songCode(now.track.id)}</span>
      <h1 className="title-card__title">{now.track.name}</h1>
      <p className="title-card__artist">{now.track.artists.join(', ')}</p>
      {details && <p className="title-card__details">{details}</p>}
      {picker && <p className="title-card__picker" style={{ color: picker.color }}>★ {picker.name}'s pick</p>}
    </div>
  );
}

/** Title card: from the start until 4 s before the first line (at most 15 s). */
function showTitleCard(now: NowPlaying, time: number): boolean {
  const first = now.lyrics.lines.find((line) => line.text);
  if (!first || !now.lyrics.synced) return time < 5000;
  return time < Math.min(first.time - 4000, 15_000);
}

function NextStrip({ now, frame, time }: { now: NowPlaying; frame: LyricsFrame; time: number }) {
  const next = useApp((s) => s.queue[1]);
  const playback = usePlayback();
  if (!next) return null;
  const duration = playback.duration || now.track.durationMs;
  const nearEnd = duration - (time - now.offsetMs) <= 30_000;
  const longBreak = frame.wait !== null && !frame.wait.intro && frame.wait.ms > 8000;
  if (!nearEnd && !longBreak) return null;
  const picker = now.players.find((p) => p.id === next.pickedBy);
  return (
    <div className="next-strip">
      <span className="next-strip__label">NEXT ▶</span>
      <span className="next-strip__song">{next.track.name}</span>
      <span className="next-strip__artist">{next.track.artists[0]}</span>
      {picker && <span className="next-strip__picker" style={{ color: picker.color }}>★ {picker.name}</span>}
    </div>
  );
}

function LyricsStage({ now }: { now: NowPlaying }) {
  const { frame, time } = useFrame(now);
  const titleCard = showTitleCard(now, time);
  return (
    <>
      {titleCard && <TitleCard now={now} />}
      <LyricsStack now={now} frame={frame} hidden={titleCard} />
      <NextStrip now={now} frame={frame} time={time} />
    </>
  );
}

/* ---------- Bottom bar ---------- */

function ProgressBar({ now, duration }: { now: NowPlaying; duration: number }) {
  const position = usePosition(4);
  const [dragging, setDragging] = useState<number | null>(null);
  const value = Math.min(dragging ?? position, duration);
  const percent = (value / Math.max(1, duration)) * 100;
  const commit = () => {
    if (dragging !== null) seekTo(dragging);
    setDragging(null);
  };
  return (
    <div className="progress">
      <span className="progress__title">
        <span className="led">{songCode(now.track.id)}</span>
        <strong>{now.track.name}</strong>
        <span className="muted"> · {now.track.artists.join(', ')}{!now.lyrics.synced && ' · timing estimated'}</span>
      </span>
      <span className="progress__row">
        <span className="progress__time led">{formatTime(value)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, duration)}
          step={1000}
          value={value}
          style={{ '--p': `${percent}%` } as CSSProperties}
          onChange={(e) => setDragging(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          aria-label="Song position"
        />
        <span className="progress__time led">{formatTime(duration)}</span>
      </span>
    </div>
  );
}

function Controls({ now, visible }: { now: NowPlaying; visible: boolean }) {
  const playback = usePlayback();
  const resumeCountdown = useApp((s) => s.resumeCountdown);
  const volume = useApp((s) => s.settings.volume);
  const [fullscreen, toggleFullscreen] = useFullscreen();
  const paused = playback.paused || resumeCountdown !== null;
  const offset = now.offsetMs / 1000;

  return (
    <RemoteBar className={`remote--player${visible ? '' : ' remote--hidden'}`}>
      <RemoteGroup>
        <Key icon="restart" title="Restart song (R)" onClick={restartSong} />
        <Key icon={paused ? 'play' : 'pause'} title={paused ? 'Play (Space)' : 'Pause (Space)'} onClick={togglePlay} accent big />
        <Key icon="next" title="Next song (N)" onClick={skipSong} />
      </RemoteGroup>

      <ProgressBar now={now} duration={playback.duration || now.track.durationMs} />

      <RemoteGroup>
        <div className="sync" title="Lyrics too early? Press +. Too late? Press −. ([ and ] keys)">
          <Key label="−" title="Lyrics earlier" onClick={() => nudgeSync(-SYNC_STEP_MS)} />
          <Lcd className="lcd--small">SYNC {offset > 0 ? '+' : ''}{offset.toFixed(2)}</Lcd>
          <Key label="+" title="Lyrics later" onClick={() => nudgeSync(SYNC_STEP_MS)} />
        </div>
        <Key icon="help" title="Help (?)" onClick={() => openDialog({ type: 'help' })} />
        <MoreMenu
          items={[
            { icon: 'music', label: 'Wrong lyrics?', onClick: () => openDialog({ type: 'lyrics' }) },
            { icon: fullscreen ? 'exitFullscreen' : 'fullscreen', label: fullscreen ? 'Exit fullscreen' : 'Fullscreen', onClick: toggleFullscreen },
            { icon: 'settings', label: 'Settings', onClick: () => openDialog({ type: 'settings' }) },
            { icon: 'home', label: 'End singing', onClick: confirmEndSession, danger: true },
          ]}
        >
          <label className="more__volume">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              style={{ '--p': `${volume * 100}%` } as CSSProperties}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
              aria-label="Volume"
            />
          </label>
        </MoreMenu>
      </RemoteGroup>
    </RemoteBar>
  );
}

/* ---------- Screen ---------- */

/** Hides the mouse and controls after a few seconds without movement. */
function useIdle(ms: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), ms);
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), ms);
    };
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [ms]);
  return idle;
}

export function KaraokeScreen() {
  const now = useApp((s) => s.nowPlaying);
  const dialog = useApp((s) => s.dialog);
  const resumeCountdown = useApp((s) => s.resumeCountdown);
  const photo = useApp((s) => s.featuredPhoto);
  const playback = usePlayback();
  const [, toggleFullscreen] = useFullscreen();
  const idle = useIdle(3500);
  const showControls = !idle || playback.paused;

  // N and R need a second press within 2.5 s, so a stray key doesn't skip or restart the song.
  const armed = useRef<{ key: string; at: number } | null>(null);
  const confirmKey = (key: string, message: string, action: () => void) => {
    const nowMs = Date.now();
    if (armed.current?.key === key && nowMs - armed.current.at < 2500) {
      armed.current = null;
      action();
    } else {
      armed.current = { key, at: nowMs };
      toast(message);
    }
  };

  // A single press seeks right away; holding the key collects the jumps and seeks once.
  const pendingSeek = useRef<{ target: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const seekBy = (delta: number, repeat: boolean) => {
    const base = pendingSeek.current?.target ?? playerEngine.getPosition();
    const target = Math.max(0, base + delta);
    if (!repeat && !pendingSeek.current) {
      seekTo(target);
      return;
    }
    if (pendingSeek.current) clearTimeout(pendingSeek.current.timer);
    pendingSeek.current = {
      target,
      timer: setTimeout(() => { pendingSeek.current = null; seekTo(target); }, 300),
    };
  };
  useEffect(() => () => { if (pendingSeek.current) clearTimeout(pendingSeek.current.timer); }, []);

  useKeyboard((e) => {
    switch (e.key) {
      case ' ':
        if (keyboardFocusedButton(e)) break; // a button reached with Tab gets the Space
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowLeft': seekBy(-5000, e.repeat); break;
      case 'ArrowRight': seekBy(5000, e.repeat); break;
      case '[': nudgeSync(-SYNC_STEP_MS); break;
      case ']': nudgeSync(SYNC_STEP_MS); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 'n': case 'N': confirmKey('n', 'Press N again to skip this song', skipSong); break;
      case 'r': case 'R': confirmKey('r', 'Press R again to restart the song', restartSong); break;
      case '?': openDialog({ type: 'help' }); break;
    }
  }, !dialog);

  if (!now) return null;

  return (
    <main className={`screen karaoke theme-bg${showControls ? '' : ' karaoke--idle'}`}>
      {photo && <div className="karaoke__photo" style={{ backgroundImage: `url("${photo}")` }} />}
      <div className="stage-lights" aria-hidden="true"><span /><span /><span /></div>
      <aside className="karaoke__mics">
        <Legend split={now.split} assignment={now.assignment} players={now.players} vertical />
      </aside>

      <LyricsStage now={now} />

      {resumeCountdown !== null && (
        <div className="resume-overlay"><span key={resumeCountdown} className="led">{resumeCountdown}</span></div>
      )}
      {playback.paused && playback.position > 0 && resumeCountdown === null && !dialog && (
        <div className="paused-badge"><Lcd>PAUSE · press Space to continue</Lcd></div>
      )}

      <Controls now={now} visible={showControls} />
    </main>
  );
}

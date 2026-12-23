import { useEffect, useState, type CSSProperties } from 'react';
import { Artwork } from '../components/Artwork';
import { Legend } from '../components/Legend';
import { MoreMenu } from '../components/MoreMenu';
import { Polaroid } from '../components/Photo';
import { PhotoChallenge } from '../components/PhotoChallenge';
import { Key, MicBadge, RemoteBar, RemoteGroup } from '../components/Remote';
import { keyboardFocusedButton, useKeyboard } from '../hooks/useKeyboard';
import { songCode } from '../lib/util';
import {
  assignRole, currentPrepared, retryLyrics, currentTrack, confirmEndSession, extendBreak, nextChallenge, openDialog, PHOTO_SECONDS,
  shuffleSingers, skipSong, startExtraPhotos, startSong, tickBreak, toggleBreakPause, useApp,
} from '../store/app';
import type { PlayedSong, Prepared, Session } from '../store/app';
import type { Player, Role } from '../types';

/** One role ("Lead 1", "Ad-libs"…) with the mic/player who sings it. */
function MicCard({ role, players, playerId, solo }: {
  role: Role; players: Player[]; playerId?: string; solo: boolean;
}) {
  const player = players.find((p) => p.id === playerId);
  const color = player?.color ?? '#fff';
  return (
    <div className="mic-card" style={{ '--mic': color } as CSSProperties}>
      <div className="mic-card__bar">
        <MicBadge number={player ? players.indexOf(player) + 1 : 0} color={color} />
        <span className="mic-card__role">{role.name}</span>
      </div>
      <div className="mic-card__body">
        {solo ? (
          <div className="mic-card__player">{player?.name}</div>
        ) : (
          <select
            className="mic-card__select"
            value={playerId ?? ''}
            onChange={(e) => assignRole(role.id, e.target.value)}
            aria-label={`Who sings ${role.name}?`}
          >
            {players.map((p, i) => <option key={p.id} value={p.id}>MIC {i + 1} · {p.name}</option>)}
          </select>
        )}
        {role.description && <p className="mic-card__desc">{role.description}</p>}
        {!solo && (
          <div className="mic-card__share" title="Share of the solo lines">
            <span style={{ width: `${Math.round(role.share * 100)}%` }} />
            <em>{Math.round(role.share * 100)}%</em>
          </div>
        )}
      </div>
    </div>
  );
}

function LyricsStatus({ prepared }: { prepared: Prepared | null }) {
  if (prepared?.status === 'error') {
    return (
      <div className="status status--warn status--actions">
        <span>Couldn't load the lyrics. Check the internet connection.</span>
        <button className="button button--small" onClick={retryLyrics}>Try again</button>
        <button className="button button--ghost button--small" onClick={skipSong}>Skip this song</button>
      </div>
    );
  }
  if (!prepared || prepared.status === 'loading') return <p className="status status--busy">Finding the lyrics…</p>;
  if (prepared.lyrics && !prepared.lyrics.synced) {
    return <p className="status status--warn">No timed lyrics for this song, timing is estimated.</p>;
  }
  return null;
}

/** Lines per singer in the song that was just sung, as a share of all lines sung. */
function LastSong({ song, players }: { song: PlayedSong; players: Player[] }) {
  const total = players.reduce((sum, p) => sum + (song.lines[p.id] ?? 0), 0) || 1;
  return (
    <div className="sheet last-song">
      <span className="tab">LAST SONG 採点</span>
      <p className="last-song__title">{song.track.name}</p>
      <ul className="score-list">
        {players.map((p, i) => {
          const share = Math.round(((song.lines[p.id] ?? 0) / total) * 100);
          return (
            <li key={p.id} style={{ '--mic': p.color } as CSSProperties}>
              <MicBadge number={i + 1} color={p.color} />
              <span className="score-list__name">{p.name}</span>
              <span className="score-list__bar"><span style={{ width: `${share}%` }} /></span>
              <span className="score-list__value">{share}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const TIPS = [
  'Lyrics too early or too late? Nudge them with [ and ] while singing. Polyoky remembers it per song.',
  'Wrong lyrics? Pick another version under More → "Wrong lyrics?".',
  "Don't like your part? Pick another MIC on the cards, or press Shuffle singers.",
  'Reserve more songs any time in the break with Reserve songs.',
  'Want the colour to follow every word? Choose "Word by word" in Settings.',
  'Want more time? Pause the break, or add 15 seconds.',
  'More photos adds 30 seconds to the break for every extra photo.',
];

const SHORTCUTS = [
  ['Space', 'Pause or continue'],
  ['F', 'Fullscreen'],
  ['N', 'Next song (press twice)'],
  ['R', 'Restart the song (press twice)'],
  ['← →', 'Jump 5 seconds'],
  ['?', 'Help and all shortcuts'],
];

type InfoCard = { kind: string; title: string; body: string; keys?: string };

function nextPhotoText(session: Session): string {
  const next = nextChallenge(session);
  if ('songs' in next) {
    return next.songs === 0 ? 'Right now!' : `After ${next.songs} more ${next.songs === 1 ? 'song' : 'songs'}.`;
  }
  const minutes = Math.ceil(next.ms / 60_000);
  return next.ms === 0 ? 'Right now!' : `In about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

function infoCards(session: Session, photoChallenge: boolean): InfoCard[] {
  const cards: InfoCard[] = [];
  if (photoChallenge) cards.push({ kind: 'PHOTO', title: 'Next group photo', body: nextPhotoText(session) });
  const played = session.played;
  if (played.length) {
    const minutes = Math.round(played.reduce((sum, s) => sum + s.track.durationMs, 0) / 60000);
    cards.push({ kind: 'TONIGHT', title: `${played.length} ${played.length === 1 ? 'song' : 'songs'} sung`, body: `About ${minutes} minutes of singing so far.` });
    if (session.players.length > 1) {
      const totals = session.players.map((p) => ({ p, lines: played.reduce((sum, s) => sum + (s.lines[p.id] ?? 0), 0) }));
      const top = totals.sort((a, b) => b.lines - a.lines)[0];
      if (top.lines > 0) cards.push({ kind: 'TONIGHT', title: `${top.p.name} sang the most`, body: `${top.lines} lines so far. Can anyone catch up?` });
    }
  }
  if (session.photos.length) {
    cards.push({ kind: 'TONIGHT', title: `${session.photos.length} group ${session.photos.length === 1 ? 'photo' : 'photos'}`, body: 'Saved on this computer. Find them under Photos on the home screen.' });
  }
  TIPS.forEach((body) => cards.push({ kind: 'TIP', title: 'Did you know?', body }));
  SHORTCUTS.forEach(([keys, body]) => cards.push({ kind: 'SHORTCUT', title: 'Shortcut', body, keys }));
  return cards;
}

/** Rotating cards: stats of the night, tips and shortcuts. */
function InfoCards({ session }: { session: Session }) {
  const photoChallenge = useApp((s) => s.settings.photoChallenge);
  const cards = infoCards(session, photoChallenge);
  const [index, setIndex] = useState(() => Math.floor(Math.random() * cards.length));
  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => i + 1), 6000);
    return () => clearInterval(timer);
  }, []);
  // Stats first after every song, then everything in turn.
  const card = cards[index % cards.length];
  return (
    <div className="sheet info-card">
      <span className="tab">{card.kind}</span>
      <div key={index} className="info-card__body">
        {card.keys && <kbd className="info-card__keys">{card.keys}</kbd>}
        <p className="info-card__title">{card.title}</p>
        <p className="info-card__text">{card.body}</p>
      </div>
    </div>
  );
}

export function BreakScreen() {
  const state = useApp();
  const { session, assignment, breakRemaining, breakPaused, dialog } = state;
  const track = currentTrack(state);
  const prepared = currentPrepared(state);

  useEffect(() => {
    const timer = setInterval(tickBreak, 1000);
    return () => clearInterval(timer);
  }, []);

  useKeyboard((e) => {
    // A button reached with Tab gets Space/Enter; otherwise they're shortcuts
    // (and don't also press the button that was last clicked with the mouse).
    if ((e.code === 'Space' || e.key === 'Enter') && keyboardFocusedButton(e)) return;
    if (e.code === 'Space') { e.preventDefault(); toggleBreakPause(); }
    if (e.key === 'Enter') { e.preventDefault(); void startSong(); }
    if (e.key === '?') openDialog({ type: 'help' });
  }, !dialog && !state.challenge);

  if (!session || !track) return null;
  const split = prepared?.split;
  const ready = prepared?.status === 'ready';
  const solo = session.players.length === 1;
  const songNumber = session.played.length + 1;
  const totalSongs = session.played.length + state.queue.length;
  const picker = session.players.find((p) => p.id === state.queue[0]?.pickedBy);
  const later = state.queue.slice(1);
  const lastSong = session.played.at(-1);
  const photo = state.featuredPhoto;

  return (
    <main className="screen break theme-bg">
      <div className="stage-lights" aria-hidden="true"><span /><span /><span /></div>
      <div className="break__layout">
        <section className="sheet break__song">
          <span className="tab">{songNumber === 1 ? 'FIRST SONG' : 'NEXT SONG'} 次の曲</span>
          <div className="break__code">
            <span className="song-number">{songCode(track.id)}</span>
            <span className="break__count">{songNumber} / {totalSongs}</span>
          </div>
          <div className="break__card">
            <Artwork src={track.image} size={150} />
            <div className="break__titles">
              <h1 className={`break__title${track.name.length > 36 ? ' break__title--long' : ''}`} title={track.name}>{track.name}</h1>
              <p className="break__artist">{track.artists.join(', ')}</p>
              {picker && <p className="break__picker"><span className="pick-chip" style={{ '--mic': picker.color } as CSSProperties}>★ {picker.name}'s pick</span></p>}
            </div>
          </div>
          {later.length > 0 && (
            <div className="break__later">
              <p className="break__later-head">Reserved after this 予約</p>
              <ol>
                {later.slice(0, 3).map((item) => (
                  <li key={item.key}>
                    <span className="song-number song-number--small">{songCode(item.track.id)}</span>
                    <span className="break__later-name">{item.track.name}</span>
                    <span className="muted"> · {item.track.artists[0]}</span>
                  </li>
                ))}
              </ol>
              {later.length > 3 && <p className="muted small">and {later.length - 3} more</p>}
            </div>
          )}
        </section>

        <section className="sheet break__mics">
          <span className="tab">{solo ? 'SINGER' : 'WHO SINGS WHAT'} マイク</span>
          <LyricsStatus prepared={prepared} />
          {split && (
            <>
              <div className="mic-grid">
                {split.roles.map((role) => (
                  <MicCard key={role.id} role={role} players={session.players} playerId={assignment[role.id]} solo={solo} />
                ))}
              </div>
              {!solo && <Legend split={split} assignment={assignment} players={session.players} />}
              {!solo && (
                <p className="muted small">
                  {session.mode === 'equal' ? 'Equal mode: everyone gets a fair share.' : 'Logical mode: a realistic split for this song.'}
                  {' '}Roles are shuffled before every song; pick your own above.
                </p>
              )}
            </>
          )}
        </section>
      </div>

      <div className="break__extras">
        {lastSong && <LastSong song={lastSong} players={session.players} />}
        <InfoCards session={session} />
        {photo && <Polaroid src={photo} caption={session.photos.length ? 'Tonight' : "Tonight's crew"} tilt={-3} />}
      </div>

      {state.challenge && <PhotoChallenge challenge={state.challenge} singers={session.players.length} />}

      <RemoteBar className="remote--break" locked={!!state.challenge}>
        <RemoteGroup>
          <button
            className={`start-key${breakPaused ? ' is-paused' : ''}`}
            onClick={() => void startSong()}
            disabled={!ready || !!state.challenge}
            title="Start the song now (Enter)"
          >
            <span className="start-key__label">{prepared?.status === 'error' ? 'No lyrics yet' : !ready ? 'Loading lyrics…' : breakPaused ? 'Paused' : 'Start now'}</span>
            <span className="start-key__time led">{ready ? String(breakRemaining).padStart(2, '0') : '--'}</span>
          </button>
          <Key icon={breakPaused ? 'play' : 'pause'} label={breakPaused ? 'Continue' : 'Pause'} onClick={toggleBreakPause} />
          <Key icon="plus" label="15 s" onClick={() => extendBreak(15)} title="Add 15 seconds to the break" className="key--keep-label" />
        </RemoteGroup>
        <RemoteGroup grow>
          {!solo && <Key icon="shuffle" label="Shuffle singers" onClick={shuffleSingers} disabled={!split} />}
          <Key icon="plus" label="Reserve songs" onClick={() => openDialog({ type: 'queue' })} />
          <Key icon="camera" label="More photos" onClick={startExtraPhotos} disabled={!!state.challenge} title={`Take more group photos (+${PHOTO_SECONDS} s)`} />
        </RemoteGroup>
        <RemoteGroup>
          <Key icon="skipForward" label="Skip song" onClick={skipSong} title="Skip this song" />
          <Key icon="help" title="Help (?)" onClick={() => openDialog({ type: 'help' })} />
          <MoreMenu
            items={[
              { icon: 'users', label: 'Mics & mode', onClick: () => openDialog({ type: 'session', purpose: 'edit' }) },
              { icon: 'music', label: 'Wrong lyrics?', onClick: () => openDialog({ type: 'lyrics' }), disabled: !ready },
              { icon: 'settings', label: 'Settings', onClick: () => openDialog({ type: 'settings' }) },
              { icon: 'home', label: 'End singing', onClick: confirmEndSession, danger: true },
            ]}
          />
        </RemoteGroup>
      </RemoteBar>
    </main>
  );
}

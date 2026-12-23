import { useState } from 'react';
import { useAvailability } from '../lib/lyrics/availability';
import type { Source } from '../lib/spotify/api';
import { reserve, singNow } from '../store/app';
import { Artwork } from './Artwork';
import { Icon } from './Icon';
import { TrackRow } from './TrackRow';

/**
 * The songs of a playlist, album or link. Pick songs, sing from a song,
 * or reserve them. `reserveOnly` is used in the queue popup during the break.
 */
export function CollectionView({ source, onBack, reserveOnly = false }: {
  source: Source; onBack: () => void; reserveOnly?: boolean;
}) {
  const { tracks } = source;
  const availability = useAvailability(tracks);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  let withLyrics = 0;
  let checking = 0;
  for (const t of tracks) {
    const status = availability(t.id);
    if (status === 'synced' || status === 'plain') withLyrics++;
    if (!status || status === 'checking') checking++;
  }

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const selectedTracks = tracks.filter((t) => selected.has(t.id));
  const pick = (list = tracks) => ({ ...source, tracks: list });

  return (
    <section className="collection">
      <button className="button button--ghost collection__back" onClick={onBack}>
        ← Back
      </button>
      <div className="collection__head">
        <Artwork src={source.image} size={120} />
        <div className="collection__info">
          <h2>{source.title}</h2>
          {source.subtitle && <p className="muted">{source.subtitle}</p>}
          <p className="muted small">
            {tracks.length} {tracks.length === 1 ? 'song' : 'songs'} ·{' '}
            {checking > 0
              ? `checking lyrics… (${withLyrics} found so far)`
              : `${withLyrics} with lyrics`}
          </p>
          <div className="collection__actions">
            {selected.size > 0 ? (
              <>
                {!reserveOnly && (
                  <button className="button button--primary" onClick={() => singNow(pick(selectedTracks))}>
                    <Icon name="play" size={16} /> Sing selected ({selected.size})
                  </button>
                )}
                <button className={`button${reserveOnly ? ' button--primary' : ''}`} onClick={() => { reserve(selectedTracks); setSelected(new Set()); }}>
                  <Icon name="plus" size={16} /> Reserve selected ({selected.size})
                </button>
                <button className="button button--ghost" onClick={() => setSelected(new Set())}>Clear selection</button>
              </>
            ) : (
              <>
                {!reserveOnly && (
                  <button className="button button--primary" onClick={() => singNow(pick())}>
                    <Icon name="play" size={16} /> Sing all
                  </button>
                )}
                {tracks.length > 1 || reserveOnly ? (
                  <button className={`button${reserveOnly ? ' button--primary' : ''}`} onClick={() => reserve(tracks)}>
                    <Icon name="plus" size={16} /> Reserve all
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="track-list">
        {tracks.map((track, i) => (
          <TrackRow
            key={`${track.id}-${i}`}
            track={track}
            number={i + 1}
            availability={availability(track.id)}
            selected={selected.has(track.id)}
            onToggle={tracks.length > 1 ? () => toggle(track.id) : undefined}
            actions={
              <>
                {!reserveOnly && (
                  <button className="chip-button" onClick={() => singNow(pick(tracks.slice(i)))} title="Sing this song and the ones after it">
                    {i === 0 || tracks.length === 1 ? 'Sing' : 'Sing from here'}
                  </button>
                )}
                <button className="chip-button" onClick={() => reserve([track])}>Reserve</button>
              </>
            }
          />
        ))}
      </div>
    </section>
  );
}

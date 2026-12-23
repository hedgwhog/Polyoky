import type { ReactNode } from 'react';
import type { Availability } from '../lib/lyrics/availability';
import { formatTime, songCode } from '../lib/util';
import type { Track } from '../types';
import { Artwork } from './Artwork';
import { LyricsMark } from './LyricsMark';

/** One song in a list: optional checkbox, artwork, title, lyrics mark, duration and actions. */
export function TrackRow({ track, availability, number, selected, onToggle, actions }: {
  track: Track;
  availability?: Availability;
  number?: number;
  selected?: boolean;
  onToggle?: () => void;
  actions?: ReactNode;
}) {
  const unavailable = availability === 'none';
  return (
    <div className={`track-row${unavailable ? ' track-row--unavailable' : ''}${selected ? ' is-selected' : ''}`}>
      {onToggle && (
        <input
          type="checkbox"
          className="track-row__check"
          checked={Boolean(selected)}
          disabled={unavailable}
          onChange={onToggle}
          aria-label={`Select ${track.name}`}
        />
      )}
      {number !== undefined && <span className="track-row__number">{number}</span>}
      <span className="song-code">{songCode(track.id)}</span>
      <Artwork src={track.image} size={40} />
      <span className="track-row__text">
        <span className="track-row__name">{track.name}</span>
        <span className="track-row__artist">{track.artists.join(', ')}</span>
      </span>
      <LyricsMark status={availability} />
      <span className="track-row__time">{formatTime(track.durationMs)}</span>
      {actions && <span className="track-row__actions">{actions}</span>}
    </div>
  );
}

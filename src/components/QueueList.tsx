import type { CSSProperties } from 'react';
import { moveInQueue, removeFromQueue, useApp } from '../store/app';
import { Artwork } from './Artwork';
import { Icon } from './Icon';

/** The reserved songs, with move up/down and remove. */
export function QueueList({ compact = false }: { compact?: boolean }) {
  const queue = useApp((s) => s.queue);
  const session = useApp((s) => s.session);
  const locked = session ? 1 : 0;
  const players = session?.players ?? [];

  if (!queue.length) return <p className="muted small">No songs reserved yet.</p>;

  return (
    <ol className={`queue-list${compact ? ' queue-list--compact' : ''}`}>
      {queue.map((item, i) => {
        const picker = players.find((p) => p.id === item.pickedBy);
        const isLocked = i < locked;
        return (
          <li key={item.key} className={isLocked ? 'is-next' : ''}>
            <span className="queue-list__number">{i + 1}</span>
            {!compact && <Artwork src={item.track.image} size={36} />}
            <span className="queue-list__text">
              <span className="queue-list__name">{item.track.name}</span>
              <span className="queue-list__artist">
                {item.track.artists.join(', ')}
                {picker && <> · <span className="pick-chip" style={{ '--mic': picker.color } as CSSProperties}>★ {picker.name}</span></>}
              </span>
            </span>
            {isLocked ? (
              <span className="badge">Up next</span>
            ) : (
              <span className="queue-list__actions">
                <button className="icon-button small" title="Move up" disabled={i <= locked} onClick={() => moveInQueue(item.key, -1)}>↑</button>
                <button className="icon-button small" title="Move down" disabled={i === queue.length - 1} onClick={() => moveInQueue(item.key, 1)}>↓</button>
                <button className="icon-button small" title="Remove" onClick={() => removeFromQueue(item.key)}><Icon name="close" size={14} /></button>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

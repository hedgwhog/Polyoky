import { useEffect, useState, useSyncExternalStore } from 'react';
import { playerEngine, type PlaybackSnapshot } from '../lib/spotify/player';

/** Re-renders when the player's state changes (play/pause/seek/track). */
export function usePlayback(): PlaybackSnapshot {
  return useSyncExternalStore(
    (cb) => playerEngine.subscribe(cb),
    () => playerEngine.getSnapshot(),
    () => playerEngine.getSnapshot(),
  );
}

/**
 * The playback position in ms, updated about `fps` times per second.
 * Used for lyric highlighting and the progress bar.
 */
export function usePosition(fps = 20): number {
  const [position, setPosition] = useState(() => playerEngine.getPosition());
  useEffect(() => {
    let frame = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last >= 1000 / fps) {
        last = now;
        setPosition(playerEngine.getPosition());
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [fps]);
  return position;
}

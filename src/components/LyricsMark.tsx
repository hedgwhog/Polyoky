import type { Availability } from '../lib/lyrics/availability';

const LABELS: Record<Availability, { text: string; title: string }> = {
  checking: { text: '…', title: 'Checking for lyrics' },
  synced: { text: '✓', title: 'Timed lyrics available' },
  plain: { text: '~', title: 'Lyrics without timing (timing is estimated)' },
  none: { text: '✗', title: 'No lyrics found, this song will be skipped' },
  error: { text: '?', title: "Couldn't check the lyrics" },
};

/** Small ✓ / ~ / ✗ mark showing whether a song has lyrics. */
export function LyricsMark({ status }: { status?: Availability }) {
  const label = LABELS[status ?? 'checking'];
  return (
    <span className={`lyrics-mark lyrics-mark--${status ?? 'checking'}`} title={label.title} aria-label={label.title}>
      {label.text}
    </span>
  );
}

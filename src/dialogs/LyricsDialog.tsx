import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { findLyricsVersions, type LyricsVersion } from '../lib/lyrics/lrclib';
import { loadLyricsChoice } from '../lib/storage';
import { formatTime } from '../lib/util';
import { chooseLyricsVersion, closeDialog, currentTrack, toast, useApp } from '../store/app';

/** "Wrong lyrics?": pick another version of the lyrics for the current song. */
export function LyricsDialog() {
  const track = useApp((s) => s.nowPlaying?.track ?? currentTrack(s));
  const [versions, setVersions] = useState<LyricsVersion[] | null>(null);
  const chosen = track ? loadLyricsChoice(track.id) : null;

  useEffect(() => {
    if (!track) return;
    findLyricsVersions(track)
      .then(setVersions)
      .catch(() => { setVersions([]); toast("Couldn't load other versions.", 'error'); });
  }, [track]);

  if (!track) return null;
  const pick = (id: number | null) => {
    void chooseLyricsVersion(track, id);
    closeDialog();
    toast(id === null ? 'Back to the automatic lyrics.' : 'Lyrics version changed. Polyoky remembers this for the song.');
  };

  return (
    <Modal title="Wrong lyrics?" onClose={closeDialog} wide>
      <p className="hint">
        Pick the version that matches <strong>{track.name}</strong> ({formatTime(track.durationMs)}). Versions with
        about the same length usually line up best.
      </p>
      {chosen !== null && (
        <button className="button button--small" onClick={() => pick(null)}>Use the automatic match again</button>
      )}
      {!versions && <p className="muted">Looking for versions…</p>}
      {versions && !versions.length && <p className="muted">No other versions found.</p>}
      <div className="version-list">
        {versions?.map((v) => {
          const diff = Math.round(v.durationSec - track.durationMs / 1000);
          return (
            <button key={v.id} className={`version${chosen === v.id ? ' is-selected' : ''}`} onClick={() => pick(v.id)}>
              <span className="version__title">
                {v.title} <span className="muted">· {v.artist}</span>
              </span>
              <span className="version__meta">
                {v.album || 'Unknown album'} · {formatTime(v.durationSec * 1000)}
                {diff !== 0 && ` (${diff > 0 ? '+' : ''}${diff}s)`}
                {' · '}{v.synced ? 'timed' : 'not timed'}
                {chosen === v.id && ' · current choice'}
              </span>
              {v.preview && <span className="version__preview">{v.preview}</span>}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

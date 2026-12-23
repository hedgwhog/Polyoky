import { Artwork } from '../components/Artwork';
import { Icon } from '../components/Icon';
import { Logo } from '../components/Logo';
import { photoTime, Polaroid } from '../components/Photo';
import { downloadPhoto, downloadZip } from '../lib/photos';
import { MicBadge } from '../components/Remote';
import { closeSummary, useApp } from '../store/app';

/** End of the night: songs sung, lines per singer and the group photos. */
export function SummaryScreen() {
  const summary = useApp((s) => s.summary);
  if (!summary) return null;

  const { players, played, photos } = summary;
  const totals = players
    .map((player) => ({
      player,
      lines: played.reduce((sum, song) => sum + (song.lines[player.id] ?? 0), 0),
    }))
    .sort((a, b) => b.lines - a.lines);
  const top = totals[0];
  const minutes = Math.round(played.reduce((sum, song) => sum + song.track.durationMs, 0) / 60_000);

  const close = closeSummary;

  return (
    <main className="screen summary theme-bg">
      <div className="stage-lights" aria-hidden="true"><span /><span /><span /></div>
      <div className="summary__card sheet">
        <span className="tab">RESULT 結果</span>
        <Logo size={26} />
        <h1 className="summary__title">That's a wrap!</h1>
        <div className="summary__stats">
          <span className="summary__number led">{String(played.length).padStart(2, '0')}</span>
          <span>{played.length === 1 ? 'song' : 'songs'}</span>
          <span className="summary__number led">{String(minutes).padStart(2, '0')}</span>
          <span>{minutes === 1 ? 'minute' : 'minutes'} of singing</span>
        </div>

        {photos.length > 0 && (
          <section>
            <h2 className="sheet__heading">Photos of tonight 記念写真</h2>
            <div className="photo-strip">
              {photos.map((photo, i) => (
                <div key={photo.id} className="photo-strip__item">
                  <Polaroid src={photo.url} caption={photoTime(photo)} tilt={i % 2 ? 2.5 : -2.5} />
                  <button className="button button--small" onClick={() => downloadPhoto(photo)}>
                    <Icon name="download" size={16} /> Download
                  </button>
                </div>
              ))}
            </div>
            {photos.length > 1 && (
              <button className="button button--ghost button--small" onClick={() => downloadZip(photos)}>
                <Icon name="download" size={16} /> Download all {photos.length} (zip)
              </button>
            )}
            <p className="muted small">Photos are saved on this computer. Find all of them later under Photos on the home screen.</p>
          </section>
        )}

        {players.length > 1 && (
          <section>
            <h2 className="sheet__heading">Lines sung 歌った行</h2>
            <ol className="summary__players">
              {totals.map(({ player, lines }) => (
                <li key={player.id}>
                  <MicBadge number={players.indexOf(player) + 1} color={player.color} />
                  <span className="summary__name">{player.name}</span>
                  <span className="summary__bar">
                    <span style={{ width: `${(lines / Math.max(1, top.lines)) * 100}%`, background: player.color }} />
                  </span>
                  <span className="summary__lines led">{lines}</span>
                </li>
              ))}
            </ol>
            {top.lines > 0 && (
              <p className="muted small">
                Most lines: <strong>{top.player.name}</strong>. Lines everyone sings count for everyone.
              </p>
            )}
          </section>
        )}

        <section>
          <h2 className="sheet__heading">Songs 曲</h2>
          <ol className="summary__songs">
            {played.map((song, i) => (
              <li key={`${song.track.id}-${i}`}>
                <Artwork src={song.track.image} size={36} />
                <span>
                  <strong>{song.track.name}</strong>
                  <span className="muted"> · {song.track.artists.join(', ')}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <button className="button button--primary button--large" onClick={close}>Back to the song book</button>
      </div>
    </main>
  );
}

import { useState } from 'react';
import { Artwork } from '../components/Artwork';
import { CollectionView } from '../components/CollectionView';
import { Icon } from '../components/Icon';
import { albumLoader, Card, LibraryGrid, playlistLoader } from '../components/LibraryGrid';
import { Logo } from '../components/Logo';
import { MoreMenu } from '../components/MoreMenu';
import { Key, Osd, RemoteBar, RemoteGroup } from '../components/Remote';
import { QueueList } from '../components/QueueList';
import { TrackRow } from '../components/TrackRow';
import { useSearch } from '../hooks/useSearch';
import { useAvailability } from '../lib/lyrics/availability';
import { loadSourceFromLink, type SearchResults } from '../lib/spotify/api';
import { looksLikeLink, parseSpotifyLink } from '../lib/spotify/links';
import {
  clearQueue, shuffleQueue, closeHomeView, logout, openDialog, openSource, reserve, singNow, singReserved, toast, useApp,
} from '../store/app';
import type { Track } from '../types';

/** Opens a pasted Spotify link as a song list. Returns false if it isn't one. */
function openLink(text: string): boolean {
  const link = parseSpotifyLink(text);
  if (!link) return false;
  void openSource(link.type === 'track' ? 'song' : link.type, () => loadSourceFromLink(link));
  return true;
}

const singleSource = (track: Track) => ({
  title: track.name, subtitle: track.artists.join(', '), image: track.image, tracks: [track],
});

/* ---------- Search results ---------- */

function Results({ results }: { results: SearchResults }) {
  const availability = useAvailability(results.tracks);
  const empty = !results.tracks.length && !results.albums.length && !results.playlists.length;
  if (empty) return <p className="muted center">Nothing found.</p>;
  return (
    <>
      {results.tracks.length > 0 && (
        <section>
          <h2 className="section-title">Songs</h2>
          <div className="track-list">
            {results.tracks.map((t) => (
              <TrackRow
                key={t.id}
                track={t}
                availability={availability(t.id)}
                actions={
                  <>
                    <button className="chip-button" onClick={() => singNow(singleSource(t))}>Sing</button>
                    <button className="chip-button" onClick={() => reserve([t])}>Reserve</button>
                  </>
                }
              />
            ))}
          </div>
        </section>
      )}
      {results.albums.length > 0 && (
        <section>
          <h2 className="section-title">Albums</h2>
          <div className="card-grid">
            {results.albums.map((a) => (
              <Card key={a.id} title={a.name} subtitle={a.artists} image={a.image} onClick={() => void openSource('album', albumLoader(a))} />
            ))}
          </div>
        </section>
      )}
      {results.playlists.length > 0 && (
        <section>
          <h2 className="section-title">Playlists</h2>
          <div className="card-grid">
            {results.playlists.map((p) => (
              <Card key={p.id} title={p.name} subtitle={p.owner} image={p.image} onClick={() => void openSource('playlist', playlistLoader(p))} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- Reserved songs panel ---------- */

function ReservedPanel() {
  const queue = useApp((s) => s.queue);
  return (
    <aside className="reserved panel">
      <div className="panel__bar">
        <span>RESERVED <span lang="ja">予約</span></span>
        <span className="panel__count">{queue.length}</span>
      </div>
      <div className="panel__body">
        {queue.length ? (
          <QueueList compact />
        ) : (
          <p className="muted small">
            Press <strong>Reserve</strong> on songs, albums or playlists to build your list, then start singing.
          </p>
        )}
      </div>
      {queue.length > 0 && (
        <div className="reserved__actions">
          <button className="button button--primary" onClick={singReserved}>
            <Icon name="play" size={16} /> Start singing
          </button>
          <button
            className="button button--ghost button--small"
            onClick={shuffleQueue}
            disabled={queue.length < 2}
            title="Shuffle the song order"
            aria-label="Shuffle the song order"
          >
            <Icon name="shuffle" size={16} />
          </button>
          <button className="button button--ghost button--small" onClick={clearQueue}>Clear</button>
        </div>
      )}
    </aside>
  );
}

/* ---------- Screen ---------- */

export function HomeScreen() {
  const user = useApp((s) => s.user);
  const homeView = useApp((s) => s.homeView);
  const photoCount = useApp((s) => s.photos.length);
  const [query, setQuery] = useState('');
  const { results, loading } = useSearch(query);
  const isLink = looksLikeLink(query);

  const submit = () => {
    if (!isLink) return;
    if (openLink(query)) setQuery('');
    else toast("That doesn't look like a Spotify song, album or playlist link.", 'error');
  };

  const goToSongBook = () => { setQuery(''); closeHomeView(); };

  let content;
  if (homeView) {
    content = <CollectionView source={homeView} onBack={closeHomeView} />;
  } else if (query.trim() && !isLink) {
    content = (
      <>
        <Osd en={`SEARCH: ${query.trim().toUpperCase()}`} jp="検索" />
        {loading && !results ? <p className="muted">Searching…</p> : results && <Results results={results} />}
      </>
    );
  } else {
    content = (
      <>
        <div className="page-title">
          <Osd en="SONG BOOK" jp="曲目リスト" />
          <h1 className="book-title">What are we singing?</h1>
          <p className="muted">Pick from your library, or type a song in the display below. Spotify links work too.</p>
        </div>
        <LibraryGrid onOpen={(label, load) => void openSource(label, load)} />
      </>
    );
  }

  return (
    <main className="screen home theme-bg">
      <div className="stage-lights" aria-hidden="true"><span /><span /><span /></div>
      <div className="home__layout">
        <div className="home__content">{content}</div>
        <ReservedPanel />
      </div>

      <RemoteBar>
        <RemoteGroup>
          <button className="remote__logo" onClick={goToSongBook} title="Song book"><Logo size={24} /></button>
        </RemoteGroup>
        <RemoteGroup grow>
          <label className="search-bar">
            <Icon name={isLink ? 'link' : 'search'} size={22} />
            <input
              autoFocus
              value={query}
              onChange={(e) => { setQuery(e.target.value); if (homeView) closeHomeView(); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
                if (e.key === 'Escape') setQuery('');
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text');
                if (looksLikeLink(text) && openLink(text)) { e.preventDefault(); setQuery(''); }
              }}
              placeholder="Search songs, artists or albums, or paste a Spotify link"
              spellCheck={false}
            />
            {query && (
              <button className="search-bar__clear" onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close" size={18} /></button>
            )}
          </label>
        </RemoteGroup>
        <RemoteGroup>
          <Key icon="music" label="Song book" onClick={goToSongBook} />
          <Key icon="photos" label={photoCount ? `Photos (${photoCount})` : 'Photos'} onClick={() => openDialog({ type: 'photos' })} />
          <Key icon="help" title="Help (?)" onClick={() => openDialog({ type: 'help' })} />
          <MoreMenu
            items={[
              { icon: 'settings', label: 'Settings', onClick: () => openDialog({ type: 'settings' }) },
              { icon: 'logout', label: 'Log out of Spotify', onClick: logout },
            ]}
          >
            {user && (
              <span className="more__user">
                <Artwork src={user.image} size={28} round />
                <span>{user.displayName}</span>
              </span>
            )}
          </MoreMenu>
        </RemoteGroup>
      </RemoteBar>
    </main>
  );
}

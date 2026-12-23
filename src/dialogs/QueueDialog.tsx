import { useState, type CSSProperties } from 'react';
import { CollectionView } from '../components/CollectionView';
import { Icon } from '../components/Icon';
import { LibraryGrid } from '../components/LibraryGrid';
import { Modal } from '../components/Modal';
import { QueueList } from '../components/QueueList';
import { TrackRow } from '../components/TrackRow';
import { useSearch } from '../hooks/useSearch';
import { useAvailability } from '../lib/lyrics/availability';
import { loadSourceFromLink, type SearchResults, type Source } from '../lib/spotify/api';
import { looksLikeLink, parseSpotifyLink } from '../lib/spotify/links';
import { canShuffleQueue, closeDialog, reserve, setPickedBy, shuffleQueue, toast, useApp } from '../store/app';

function SongResults({ results }: { results: SearchResults }) {
  const availability = useAvailability(results.tracks);
  if (!results.tracks.length) return <p className="muted">Nothing found.</p>;
  return (
    <div className="track-list">
      {results.tracks.map((t) => (
        <TrackRow
          key={t.id}
          track={t}
          availability={availability(t.id)}
          actions={<button className="chip-button" onClick={() => reserve([t])}>Reserve</button>}
        />
      ))}
    </div>
  );
}

/** Who is picking? Shown as mic chips; optional. */
function PickedBy() {
  const players = useApp((s) => s.session?.players ?? []);
  const pickedBy = useApp((s) => s.pickedBy);
  if (players.length < 2) return null;
  return (
    <div className="picked-by">
      <span className="muted small">Who's picking?</span>
      {players.map((p) => (
        <button
          key={p.id}
          className={`picked-by__chip${pickedBy === p.id ? ' is-selected' : ''}`}
          style={{ '--chip-color': p.color } as CSSProperties}
          onClick={() => setPickedBy(pickedBy === p.id ? null : p.id)}
        >
          {p.name}
        </button>
      ))}
    </div>
  );
}

/** Reserve songs during the break: search, browse your library, manage the list. */
export function QueueDialog() {
  const [tab, setTab] = useState<'search' | 'library' | 'queue'>('search');
  const [query, setQuery] = useState('');
  const [collection, setCollection] = useState<Source | null>(null);
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const queueLength = useApp((s) => s.queue.length);
  const canShuffle = useApp((s) => canShuffleQueue(s));
  const { results, loading } = useSearch(query, ['track']);

  const open = async (label: string, load: () => Promise<Source>) => {
    setLoadingLabel(label);
    try {
      setCollection(await load());
    } catch {
      toast(`Couldn't open that ${label}.`, 'error');
    } finally {
      setLoadingLabel(null);
    }
  };

  const openLink = (text: string) => {
    const link = parseSpotifyLink(text);
    if (!link) {
      toast("That doesn't look like a Spotify link.", 'error');
      return;
    }
    setQuery('');
    setTab('library');
    void open(link.type, () => loadSourceFromLink(link));
  };

  return (
    <Modal title="Reserve songs" onClose={closeDialog} wide>
      <PickedBy />
      <div className="tabs">
        <button className={tab === 'search' ? 'is-selected' : ''} onClick={() => setTab('search')}>
          <Icon name="search" size={16} /> Search
        </button>
        <button className={tab === 'library' ? 'is-selected' : ''} onClick={() => setTab('library')}>
          <Icon name="music" size={16} /> Your library
        </button>
        <button className={tab === 'queue' ? 'is-selected' : ''} onClick={() => setTab('queue')}>
          Reserved ({queueLength})
        </button>
      </div>

      {tab === 'search' && (
        <>
          <div className="search-box">
            <Icon name={looksLikeLink(query) ? 'link' : 'search'} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && looksLikeLink(query)) openLink(query); }}
              placeholder="Search a song, or paste a Spotify link"
            />
          </div>
          {loading && !results && <p className="muted">Searching…</p>}
          {results && <SongResults results={results} />}
        </>
      )}

      {tab === 'library' && (
        loadingLabel ? <p className="muted">Loading {loadingLabel}…</p>
          : collection ? <CollectionView source={collection} onBack={() => setCollection(null)} reserveOnly />
            : <LibraryGrid onOpen={(label, load) => void open(label, load)} />
      )}

      {tab === 'queue' && (
        <>
          {canShuffle && (
            <div className="queue-tools">
              <button className="button button--ghost button--small" onClick={shuffleQueue}>
                <Icon name="shuffle" size={16} /> Shuffle the order
              </button>
              <span className="muted small">The song that's up next stays first.</span>
            </div>
          )}
          <QueueList />
        </>
      )}
    </Modal>
  );
}

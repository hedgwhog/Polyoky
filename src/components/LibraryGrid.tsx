import { useEffect, useState } from 'react';
import {
  getAlbumWithTracks, getLikedSongs, getLikedSongsCount, getMyPlaylists, getPlaylistTracks,
  type AlbumSummary, type PlaylistSummary, type Source,
} from '../lib/spotify/api';
import { toast } from '../store/app';
import { Icon } from './Icon';

export type SourceLoader = (label: string, load: () => Promise<Source>) => void;

export function playlistLoader(playlist: PlaylistSummary) {
  return async (): Promise<Source> => ({
    title: playlist.name, subtitle: playlist.owner, image: playlist.image,
    tracks: await getPlaylistTracks(playlist.id),
  });
}

export function albumLoader(album: AlbumSummary) {
  return async (): Promise<Source> => {
    const { tracks } = await getAlbumWithTracks(album.id);
    return { title: album.name, subtitle: album.artists, image: album.image, tracks };
  };
}

export const likedLoader = async (): Promise<Source> => ({ title: 'Liked Songs', tracks: await getLikedSongs() });

export function Card({ title, subtitle, image, onClick, special }: {
  title: string; subtitle: string; image?: string; onClick: () => void; special?: boolean;
}) {
  return (
    <button className="card" onClick={onClick}>
      {special
        ? <div className="card__art card__art--liked"><Icon name="heart" size={48} /></div>
        : <div className="card__art">{image ? <img src={image} alt="" loading="lazy" /> : <Icon name="music" size={40} />}</div>}
      <span className="card__title">{title}</span>
      <span className="card__subtitle">{subtitle}</span>
    </button>
  );
}

let playlistCache: PlaylistSummary[] | null = null;
let likedCountCache: number | null = null;

/** Your Liked Songs and playlists as cards. */
export function LibraryGrid({ onOpen }: { onOpen: SourceLoader }) {
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(playlistCache);
  const [likedCount, setLikedCount] = useState<number | null>(likedCountCache);

  useEffect(() => {
    getMyPlaylists()
      .then((list) => { playlistCache = list; setPlaylists(list); })
      .catch(() => { setPlaylists((p) => p ?? []); toast("Couldn't load your playlists.", 'error'); });
    getLikedSongsCount()
      .then((n) => { likedCountCache = n; setLikedCount(n); })
      .catch(() => undefined);
  }, []);

  if (!playlists) return <p className="muted">Loading your playlists…</p>;
  return (
    <>
      <div className="card-grid">
        {likedCount !== null && likedCount > 0 && (
          <Card title="Liked Songs" subtitle={`${likedCount} songs`} onClick={() => onOpen('Liked Songs', likedLoader)} special />
        )}
        {playlists.map((p) => (
          <Card
            key={p.id}
            title={p.name}
            subtitle={[p.owner, p.trackCount ? `${p.trackCount} songs` : ''].filter(Boolean).join(' · ')}
            image={p.image}
            onClick={() => onOpen('playlist', playlistLoader(p))}
          />
        ))}
      </div>
      {!playlists.length && likedCount === 0 && (
        <p className="muted center">No playlists yet. Search for a song to get started.</p>
      )}
    </>
  );
}

/** All saved group photos: view, download (one or all as a zip), delete. */
import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { downloadPhoto, downloadZip } from '../lib/photos';
import { closeDialog, removeAllPhotos, removePhoto, useApp } from '../store/app';

function when(time: number): string {
  return new Date(time).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function PhotosDialog() {
  const photos = useApp((s) => s.photos);
  const [open, setOpen] = useState<number | null>(null);
  const current = open !== null ? photos[open] : undefined;

  // Arrow keys flip through photos in the big view.
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      // Escape closes the big view first, not the whole photo list.
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(null); return; }
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : Math.min(photos.length - 1, i + 1)));
    };
    window.addEventListener('keydown', onKey, true); // capture: runs before the popup's own Escape
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, photos.length]);

  const deleteAll = () => {
    if (window.confirm(`Delete all ${photos.length} photos from this computer? This can't be undone.`)) {
      void removeAllPhotos();
      setOpen(null);
    }
  };

  const deleteOne = () => {
    if (!current || !window.confirm('Delete this photo?')) return;
    void removePhoto(current.id);
    setOpen(photos.length > 1 ? Math.min(open ?? 0, photos.length - 2) : null);
  };

  return (
    <Modal title={`Group photos (${photos.length})`} onClose={closeDialog} wide>
      {photos.length === 0 ? (
        <p className="muted">No photos yet. They're taken in the break during a karaoke night.</p>
      ) : current ? (
        <div className="photo-view">
          <img className="photo-view__image" src={current.url} alt={`Group photo, ${when(current.takenAt)}`} />
          <div className="photo-view__bar">
            <button className="button button--small" onClick={() => setOpen(Math.max(0, (open ?? 0) - 1))} disabled={open === 0}>←</button>
            <span className="photo-view__info">{when(current.takenAt)} · {(open ?? 0) + 1} / {photos.length}</span>
            <button className="button button--small" onClick={() => setOpen(Math.min(photos.length - 1, (open ?? 0) + 1))} disabled={open === photos.length - 1}>→</button>
          </div>
          <div className="photo-view__actions">
            <button className="button button--ghost button--small" onClick={() => setOpen(null)}>← All photos</button>
            <button className="button button--small" onClick={() => downloadPhoto(current)}>
              <Icon name="download" size={16} /> Download
            </button>
            <button className="button button--small" onClick={deleteOne}>
              <Icon name="trash" size={16} /> Delete
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="photo-actions">
            <button className="button button--primary" onClick={() => downloadZip(photos)}>
              <Icon name="download" size={18} /> Download all (zip)
            </button>
            <button className="button button--ghost" onClick={deleteAll}>
              <Icon name="trash" size={18} /> Delete all
            </button>
          </div>
          <div className="photo-grid">
            {[...photos].reverse().map((photo) => {
              const index = photos.indexOf(photo);
              return (
                <button key={photo.id} className="photo-grid__item" onClick={() => setOpen(index)}>
                  <img src={photo.url} alt="" loading="lazy" />
                  <span>{when(photo.takenAt)}</span>
                </button>
              );
            })}
          </div>
          <p className="hint">Photos are saved in this browser only. Click one to see it big.</p>
        </>
      )}
    </Modal>
  );
}

/** A group photo as a polaroid. Shows nothing at all if the image can't be loaded. */
import { useState } from 'react';
import type { Photo } from '../lib/photos';

export function Polaroid({ src, caption, tilt = -3 }: { src: string; caption?: string; tilt?: number }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return null;
  return (
    <figure className="polaroid" style={{ transform: `rotate(${tilt}deg)` }}>
      <div className="polaroid__photo">
        <img src={src} alt={caption ?? 'Group photo'} onError={() => setFailedSrc(src)} />
      </div>
      {caption && <figcaption className="polaroid__caption">{caption}</figcaption>}
    </figure>
  );
}

export function photoTime(photo: Photo): string {
  return new Date(photo.takenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

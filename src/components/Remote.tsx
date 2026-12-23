/**
 * Karaoke-box building blocks: the remote-control bar along the bottom of every
 * screen (Polyoky has no header at the top), remote keys, and LCD displays.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** `locked`: shown but not usable (e.g. while the camera is open). */
export function RemoteBar({ children, className = '', locked = false }: { children: ReactNode; className?: string; locked?: boolean }) {
  return <nav className={`remote ${className}${locked ? ' remote--locked' : ''}`} inert={locked}>{children}</nav>;
}

export function RemoteGroup({ children, grow = false }: { children: ReactNode; grow?: boolean }) {
  return <div className={`remote__group${grow ? ' remote__group--grow' : ''}`}>{children}</div>;
}

export function Key({ icon, label, onClick, accent = false, disabled = false, title, big = false, className = '' }: {
  className?: string;
  icon?: IconName;
  label?: string;
  onClick: () => void;
  accent?: boolean;
  disabled?: boolean;
  title?: string;
  big?: boolean;
}) {
  return (
    <button
      className={`key${accent ? ' key--accent' : ''}${big ? ' key--big' : ''}${label ? '' : ' key--icon'}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={title ?? label}
    >
      {icon && <Icon name={icon} size={big ? 26 : 18} />}
      {label && <span className="key__label">{label}</span>}
    </button>
  );
}

/** A small LCD-style display. */
export function Lcd({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`lcd ${className}`}>{children}</div>;
}

/** On-screen-display label, e.g. "NEXT SONG 次の曲". */
export function Osd({ en, jp }: { en: string; jp?: string }) {
  return (
    <div className="osd">
      <span>{en}</span>
      {jp && <span className="osd__jp" lang="ja">{jp}</span>}
    </div>
  );
}

/** "MIC 2" badge in the player's colour. */
export function MicBadge({ number, color }: { number: number; color: string }) {
  return <span className="mic-badge" style={{ '--mic': color } as CSSProperties}>MIC {number}</span>;
}

import { Icon } from './Icon';

export function Artwork({ src, size = 56, round = false, alt = '' }: { src?: string; size?: number; round?: boolean; alt?: string }) {
  const style = { width: size, height: size, borderRadius: round ? '50%' : Math.max(6, size / 10) };
  return src
    ? <img className="artwork" src={src} alt={alt} style={style} loading="lazy" />
    : <div className="artwork artwork--empty" style={style}><Icon name="music" size={size / 2.5} /></div>;
}

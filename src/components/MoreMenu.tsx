/**
 * "⋯ More" on the bottom bar: the less-used actions, so the bar stays calm.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface MoreItem {
  icon?: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

export function MoreMenu({ items, children }: { items: MoreItem[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="more" ref={box}>
      <button
        className={`key${open ? ' is-open' : ''}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="More"
      >
        <Icon name="more" size={18} />
        <span className="key__label">More</span>
      </button>
      {open && (
        <div className="more__menu" role="menu">
          {children && <div className="more__extra">{children}</div>}
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              className={`more__item${item.danger ? ' more__item--danger' : ''}`}
              disabled={item.disabled}
              onClick={() => { setOpen(false); item.onClick(); }}
            >
              {item.icon && <Icon name={item.icon} size={18} />}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

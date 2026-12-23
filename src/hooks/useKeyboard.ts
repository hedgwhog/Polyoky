import { useEffect, useRef } from 'react';

/**
 * A button (or link) reached with the keyboard (Tab) should get Space/Enter itself.
 * After a mouse click the button keeps focus too, but then the keys are shortcuts.
 */
export function keyboardFocusedButton(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return Boolean(target?.closest('button, a') && target.matches(':focus-visible'));
}

/** Calls the handler for key presses, except while typing in a text field. */
export function useKeyboard(handler: (event: KeyboardEvent) => void, enabled = true): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (target instanceof HTMLInputElement) {
        // Sliders (song position, volume) keep the shortcuts, except the arrows they use themselves.
        if (target.type !== 'range' || event.key.startsWith('Arrow')) return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      ref.current(event);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [enabled]);
}

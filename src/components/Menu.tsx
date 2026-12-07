import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useSwipeDown } from '@/gestures.ts';

import Icon, { type IconName } from './Icon.tsx';

import './menu.css';

type MenuItem = { label: string; icon: IconName; onSelect: () => void; danger?: boolean; disabled?: string; current?: boolean };

export default function Menu({
  label,
  items,
  icon = 'dotsVertical',
  align = 'end',
  className = '',
  children,
}: {
  label: string;
  items: MenuItem[];
  icon?: 'dotsVertical' | 'dotsHorizontal';
  align?: 'start' | 'end';
  className?: string;
  children?: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const [sheet, setSheet] = useState(false);
  const open = place !== null;

  const show = () => {
    const phone = window.matchMedia('(max-width: 640px)').matches;
    setSheet(phone);
    if (phone) return setPlace({});
    const rect = trigger.current!.getBoundingClientRect();
    const compact = window.innerWidth <= 960;
    const belowSpace = window.innerHeight - rect.bottom;
    const below = belowSpace > items.length * (compact ? 44 : 32) + 24 || (compact && belowSpace >= rect.top);
    const start = align === 'start' ? window.innerWidth - rect.left >= 198 : rect.right < 198;
    setPlace({
      ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }),
      ...(start ? { left: rect.left } : { right: window.innerWidth - rect.right }),
      ...(compact && { maxHeight: Math.max(0, (below ? belowSpace : rect.top) - 14) }),
      transformOrigin: `${below ? 'top' : 'bottom'} ${start ? 'left' : 'right'}`,
    });
  };
  const close = () => {
    setPlace(null);
    trigger.current?.focus();
  };
  const grip = useSwipeDown(list, close);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const dismiss = () => setPlace(null);
    // Phone browsers resize as their address bar slides away, so only a change of width closes the menu.
    const width = window.innerWidth;
    const onResize = () => window.innerWidth !== width && dismiss();
    const onScroll = (event: Event) => {
      if (!list.current?.contains(event.target as Node)) dismiss();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !trigger.current?.contains(target)) dismiss();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return close();
    if (event.key === 'Tab') return setPlace(null);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const enabled = [...list.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
    const at = enabled.indexOf(document.activeElement as HTMLElement);
    enabled[(at + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length]?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        className={`menu-trigger ${className}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? setPlace(null) : show())}
      >
        {children ?? <Icon name={icon} size={16} />}
      </button>
      {place &&
        createPortal(
          <>
            {sheet && <div className="menu-sheet-scrim" aria-hidden="true" />}
            <div ref={list} className={`menu${sheet ? ' menu-sheet' : ''}`} role="menu" aria-label={label} style={place} onKeyDown={onKeyDown}>
              {sheet && <div className="drawer-grip" aria-hidden="true" {...grip} />}
              {items.map((item, i) => (
                <div key={item.label} className="menu-entry" title={item.disabled}>
                  {item.danger && i > 0 && !items[i - 1]?.danger && <div className="menu-separator" role="separator" />}
                  <button
                    role="menuitem"
                    className={`menu-item${item.danger ? ' menu-item-danger' : ''}`}
                    disabled={Boolean(item.disabled)}
                    aria-current={item.current ? 'page' : undefined}
                    onClick={() => {
                      close();
                      item.onSelect();
                    }}
                  >
                    <Icon name={item.icon} size={15} />
                    {sheet && item.disabled ? (
                      <span className="menu-item-text">
                        {item.label}
                        <small>{item.disabled}</small>
                      </span>
                    ) : (
                      item.label
                    )}
                    {item.current && (
                      <span className="menu-item-check">
                        <Icon name="check" size={16} />
                      </span>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </>,
          document.body
        )}
    </>
  );
}

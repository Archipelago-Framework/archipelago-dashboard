import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import Icon from '@/components/Icon.tsx';

import './analysis-info.css';

const EDGE = 12;
const GAP = 6;

type Props = { title: string; className?: string; children: ReactNode };

export default function AnalysisInfo({ title, className, children }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [popover, setPopover] = useState<{ position: CSSProperties; container: Element } | null>(null);
  const open = popover !== null;

  const toggle = () => {
    if (open) return setPopover(null);
    const button = trigger.current!;
    const rect = button.getBoundingClientRect();
    const viewportRight = document.documentElement.clientWidth - EDGE;
    const width = Math.max(0, Math.min(320, viewportRight - EDGE));
    const card = button.closest('.card')?.getBoundingClientRect();
    const cardLeft = Math.max(EDGE, card?.left ?? EDGE);
    const cardRight = Math.min(viewportRight, card?.right ?? viewportRight);
    // Open toward the card's centre. On narrow cards, use the viewport to keep the text readable.
    const preferredLeft = rect.left - cardLeft <= cardRight - rect.right ? rect.left : rect.right - width;
    const fitsCard = cardRight - cardLeft >= width;
    const [leftEdge, rightEdge] = fitsCard ? [cardLeft, cardRight] : [EDGE, viewportRight];
    const below = window.innerHeight - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const drop = below >= 240 || below >= above;
    const fullScreen = document.fullscreenElement;
    setPopover({
      position: {
        width,
        left: Math.max(leftEdge, Math.min(preferredLeft, rightEdge - width)),
        ...(drop ? { top: rect.bottom + GAP, maxHeight: below } : { bottom: window.innerHeight - rect.top + GAP, maxHeight: above }),
      },
      container: fullScreen?.contains(button) ? fullScreen : document.body,
    });
  };

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setPopover(null);
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !panel.current?.contains(target)) dismiss();
    };
    const scroll = (event: Event) => {
      if (event.target !== panel.current) dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('keydown', escape);
    document.addEventListener('fullscreenchange', dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('fullscreenchange', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className ? `analysis-info-trigger ${className}` : 'analysis-info-trigger'}
        aria-label={`About ${title}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-describedby={open ? `${id}-description` : undefined}
        onClick={toggle}
        onBlur={(event) => {
          if (event.relatedTarget && !panel.current?.contains(event.relatedTarget)) setPopover(null);
        }}
      >
        <Icon name="help" size={15} />
      </button>
      {popover &&
        createPortal(
          <div ref={panel} id={id} className="analysis-info" style={popover.position}>
            <strong>{title}</strong>
            <div className="analysis-info-copy" id={`${id}-description`}>
              {children}
            </div>
          </div>,
          popover.container
        )}
    </>
  );
}

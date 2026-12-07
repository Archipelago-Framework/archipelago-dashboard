import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import Icon, { type IconName } from '@/components/Icon.tsx';
import { useSwipeDown } from '@/gestures.ts';
import { usePhoneLayout } from '@/responsive.ts';
import { vars } from '@/style.ts';

import './sheet.css';

// A button with a panel under it. The panel closes on a click outside the pair or on Escape.
export function MenuButton({
  open,
  onOpen,
  onClose,
  button,
  label,
  className = '',
  align = 'start',
  children,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  button: ReactNode;
  label: string;
  className?: string;
  align?: 'start' | 'end';
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const phone = usePhoneLayout();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) =>
      !root.current?.contains(event.target as Node) && !(event.target as Element).closest?.('.network-sheet') && onClose();
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && (event.stopPropagation(), onClose());
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open, onClose]);
  return (
    <div ref={root} className={`network-menu ${className}`}>
      <button
        className={`network-menu-button${open ? ' network-menu-button-open' : ''}`}
        aria-expanded={open}
        aria-label={label}
        onClick={open ? onClose : onOpen}
      >
        {button}
      </button>
      {open &&
        (phone ? (
          <Sheet label={label} className="network-panel" onClose={onClose}>
            {children}
          </Sheet>
        ) : (
          <div className={`network-panel network-panel-${align}`} role="dialog" aria-label={label}>
            {children}
          </div>
        ))}
    </div>
  );
}

const MIN_NODE_SIZE = 0.5;
const MAX_NODE_SIZE = 2;

export function NodeSize({ value, onChange, resetValue = 1 }: { value: number; onChange: (value: number) => void; resetValue?: number }) {
  return (
    <label className="network-glass network-size" title="Node size">
      <Icon name="nodeSize" size={16} />
      <input
        type="range"
        aria-label="Node size"
        min={MIN_NODE_SIZE}
        max={MAX_NODE_SIZE}
        step={0.1}
        value={value}
        style={vars({ '--fill': `${((value - MIN_NODE_SIZE) / (MAX_NODE_SIZE - MIN_NODE_SIZE)) * 100}%` })}
        onChange={(event) => onChange(Number(event.target.value))}
        onDoubleClick={() => onChange(resetValue)}
      />
      <b>{value.toFixed(1)}×</b>
    </label>
  );
}

// In browser full screen only the network is drawn, so it opens inside that instead of the page.
export function Sheet({ label, className = '', onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const grip = useSwipeDown(sheet, onClose);
  return createPortal(
    <>
      <div className="menu-sheet-scrim" aria-hidden="true" onPointerDown={onClose} />
      <div ref={sheet} className={`network-sheet ${className}`.trim()} role="dialog" aria-label={label}>
        <div className="drawer-grip" aria-hidden="true" {...grip} />
        {children}
      </div>
    </>,
    document.fullscreenElement ?? document.body
  );
}

export function ToolButton({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button className="network-tool" aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  );
}

type Shortcuts = [string, string][];

function ShortcutList({ shortcuts, kind }: { shortcuts: Shortcuts; kind?: 'mouse' | 'touch' }) {
  return (
    <dl className={`network-shortcuts${kind ? ` network-shortcuts-${kind}` : ''}`}>
      {shortcuts.map(([keys, action]) => (
        <div key={keys}>
          <dt>{keys}</dt>
          <dd>{action}</dd>
        </div>
      ))}
    </dl>
  );
}

// A viewer's help: what it shows, then its shortcuts.
export function HelpPanel({
  title,
  shortcuts,
  touchShortcuts,
  children,
}: {
  title: string;
  shortcuts: Shortcuts;
  touchShortcuts?: Shortcuts;
  children: ReactNode;
}) {
  return (
    <>
      <div className="network-panel-title">{title}</div>
      {children}
      <hr />
      <div className="network-panel-title">Moving around</div>
      <ShortcutList shortcuts={shortcuts} kind={touchShortcuts && 'mouse'} />
      {touchShortcuts && <ShortcutList shortcuts={touchShortcuts} kind="touch" />}
    </>
  );
}

export function CopyHash({ hash }: { hash: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      className="network-hash monospace"
      title="Copy genome hash"
      onClick={() => navigator.clipboard?.writeText(hash).then(() => setCopied(true))}
    >
      <span>{hash}</span>
      <Icon name={copied ? 'check' : 'copy'} size={13} />
    </button>
  );
}

// Full screen for a workspace card, shared by the network and attractor tabs.
export function useFullScreen<T extends HTMLElement>() {
  const workspace = useRef<T>(null);
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const onChange = () => setFullScreen(document.fullscreenElement === workspace.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullScreen = () => (document.fullscreenElement ? document.exitFullscreen() : workspace.current?.requestFullscreen())?.catch(() => {});
  return { workspace, fullScreen, toggleFullScreen };
}

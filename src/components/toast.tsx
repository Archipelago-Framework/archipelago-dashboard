import { Toaster as SonnerToaster, toast as sonner } from 'sonner';

import { useCompactLayout } from '@/responsive.ts';

import './toast.css';

// How long a failure toast stays up; hovering the stack fans it out and pauses it.
const TOAST_MS = 8000;

// A start, rename, delete or cancel that failed, with the backend's reason when there is one.
export function toastFailure(title: string, error: unknown) {
  sonner.error(title, { description: error instanceof Error ? error.message : undefined, duration: TOAST_MS });
}

// On small screens toasts drop in at the top, clear of the thumb and the page's bottom controls, and are swiped away
// instead of closed with a button.
export function Toaster() {
  const compact = useCompactLayout();
  return (
    <SonnerToaster
      theme="dark"
      position={compact ? 'top-center' : 'bottom-right'}
      closeButton={!compact}
      visibleToasts={compact ? 3 : 4}
      gap={compact ? 8 : 10}
      mobileOffset={12}
    />
  );
}

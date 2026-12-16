import { Toaster as SonnerToaster, toast as sonner } from 'sonner';

import { useCompactLayout } from '@/responsive.ts';

import './toast.css';

// How long a failure toast stays up; hovering the stack fans it out and pauses it.
const TOAST_MS = 8000;

// A start, rename, delete or cancel that failed, with the backend's reason when there is one.
export function toastFailure(title: string, error: unknown) {
  sonner.error(title, { description: error instanceof Error ? error.message : undefined, duration: TOAST_MS });
}

export function toastNotice(title: string, description: string) {
  sonner.info(title, { description, duration: TOAST_MS });
}

export function Toaster({ signedOut }: { signedOut: boolean }) {
  const compact = useCompactLayout();
  return (
    <SonnerToaster
      theme="dark"
      position={compact ? (signedOut ? 'bottom-center' : 'top-center') : 'bottom-right'}
      closeButton={!compact}
      visibleToasts={compact ? 3 : 4}
      gap={compact ? 8 : 10}
      mobileOffset={12}
    />
  );
}

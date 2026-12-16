import type { AnchorHTMLAttributes, MouseEvent } from 'react';

import { navigate, navigateAnimated } from '@/route.ts';

// Navigates in place for plain left clicks; modified clicks keep the browser's new-tab behaviour.
export default function Link({
  href,
  animated = false,
  ...props
}: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'onClick'> & { href: string; animated?: boolean }) {
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (animated) navigateAnimated(href);
    else navigate(href);
  };
  return <a {...props} href={href} onClick={handle} />;
}

import { useState } from 'react';

import Icon from './Icon.tsx';

import './deployment-notice.css';

export default function DeploymentNotice() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside className="deployment-notice" aria-label="Deployment notice">
      <Icon name="alert" size={15} />
      <p>This deployment is temporary. Runs and results may not be kept.</p>
      <button type="button" aria-label="Dismiss" title="Dismiss" onClick={() => setOpen(false)}>
        <Icon name="x" size={14} />
      </button>
    </aside>
  );
}

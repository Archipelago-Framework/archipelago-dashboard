import { useState, type ReactNode } from 'react';

import './auth.css';

export default function AuthShell({ title, lead, footer, children }: { title: string; lead: string; footer: ReactNode; children: ReactNode }) {
  const [enter] = useState(() => !('nav' in document.documentElement.dataset));
  return (
    <div className="auth">
      <div className="auth-brand">
        <img src="/favicon.svg" alt="" width="28" height="28" />
        <span>Archipelago</span>
      </div>
      <div className={`auth-panel${enter ? ' auth-panel-enter' : ''}`}>
        <header className="auth-head">
          <div>
            <h1 className="auth-title">{title}</h1>
            <p className="auth-lead">{lead}</p>
          </div>
          <img className="auth-mark" src="/favicon.svg" alt="" width="36" height="36" />
        </header>
        {children}
        <p className="auth-switch">{footer}</p>
      </div>
    </div>
  );
}

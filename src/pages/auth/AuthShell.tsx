import type { ReactNode } from 'react';

import './auth.css';

export default function AuthShell({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-brand">
        <img src="/favicon.svg" alt="" width="28" height="28" />
        <span>Archipelago</span>
      </div>
      <div className="auth-panel auth-panel-enter">
        <header className="auth-head">
          <div>
            <h1 className="auth-title">{title}</h1>
            <p className="auth-lead">{lead}</p>
          </div>
          <img className="auth-mark" src="/favicon.svg" alt="" width="36" height="36" />
        </header>
        {children}
      </div>
    </div>
  );
}

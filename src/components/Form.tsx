import { useState, type InputHTMLAttributes, type ReactNode } from 'react';

import { PASSWORD_RULES } from '@/password.ts';

import Icon from './Icon.tsx';

import './form.css';

// A labelled input with one line under it: the error when there is one, otherwise the hint.
// The input itself is passed in, with id={id} and aria-describedby={noteId(id)}.
export function Field({
  id,
  label,
  optional = false,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  const note = error ?? hint;
  return (
    <div className={`form-field${error ? ' form-field-invalid' : ''}`}>
      <label className="form-label" htmlFor={id}>
        {label}
        {optional && <span className="form-optional">Optional</span>}
      </label>
      {children}
      {note && (
        <p id={noteId(id)} className={`form-note${error ? ' form-note-error' : ''}`} role={error ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

export const noteId = (id: string) => `${id}-note`;

// Showing the password lets people check what they typed, which NIST recommends over asking for it twice.
// Sign-up still asks twice, since there is no reset by email yet.
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password-input">
      <input {...props} className="input form-input" type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="off" />
      <button
        type="button"
        className="password-toggle"
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </div>
  );
}

// Each thing a new password needs, ticked off as it is typed.
export function PasswordRules({ password }: { password: string }) {
  return (
    <span className="password-rules">
      {PASSWORD_RULES.map(({ label, met }) => (
        <span key={label} className={`password-rule${met(password) ? ' password-rule-met' : ''}`}>
          <Icon name="check" size={11} stroke={2.5} />
          {label}
        </span>
      ))}
    </span>
  );
}

export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div className="form-alert" role="alert">
      <Icon name="alert" size={15} />
      <span>{children}</span>
    </div>
  );
}

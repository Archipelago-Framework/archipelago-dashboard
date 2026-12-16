import { useId, useState, type FormEvent } from 'react';

import { isUnauthorized } from '@/api/client.ts';
import { useLogin } from '@/api/session.ts';
import { Field, FormAlert, noteId, PasswordInput } from '@/components/Form.tsx';
import Link from '@/components/Link.tsx';
import { authHref, signupHref } from '@/route.ts';

import AuthShell from './AuthShell.tsx';
import { backendErrors, EMAIL, EMAIL_MAX, useSettledError } from './shared.ts';

export default function LoginPage({ next }: { next: string | null }) {
  const id = useId();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [attempted, setAttempted] = useState(false);

  const errors = {
    email: !email.trim() ? 'Enter your email.' : !EMAIL.test(email.trim()) ? 'Enter a valid email address.' : null,
    password: !password ? 'Enter your password.' : null,
  };

  const error = useSettledError(login);
  const backend = isUnauthorized(error)
    ? { fields: {}, form: "That email and password don't match an account." }
    : backendErrors(error, { email: 'Enter a valid email address.' });
  // Editing clears what the backend said, which was about the values before.
  const edit = (setter: (value: string) => void) => (event: { target: { value: string } }) => {
    if (login.error) login.reset();
    setter(event.target.value);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (errors.email || errors.password || login.isPending) return;
    login.mutate({ email: email.trim(), password });
  };

  return (
    <AuthShell
      title="Log in"
      lead="Welcome back. Your runs are waiting."
      footer={
        <>
          New to Archipelago?{' '}
          <Link href={authHref(signupHref, next)} animated>
            Create an account
          </Link>
        </>
      }
    >
      <form className="auth-form" noValidate onSubmit={submit}>
        {backend.form && <FormAlert>{backend.form}</FormAlert>}
        <Field id={`${id}-email`} label="Email" error={(attempted ? errors.email : null) ?? backend.fields.email ?? null}>
          <input
            id={`${id}-email`}
            className="input form-input"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@university.edu"
            maxLength={EMAIL_MAX}
            aria-describedby={noteId(`${id}-email`)}
            aria-invalid={(attempted && Boolean(errors.email)) || Boolean(backend.fields.email)}
            value={email}
            onChange={edit(setEmail)}
          />
        </Field>
        <Field id={`${id}-password`} label="Password" error={attempted ? errors.password : null}>
          <PasswordInput
            id={`${id}-password`}
            autoComplete="current-password"
            placeholder="Your password"
            aria-describedby={noteId(`${id}-password`)}
            aria-invalid={attempted && Boolean(errors.password)}
            value={password}
            onChange={edit(setPassword)}
          />
        </Field>
        <button type="submit" className="button button-primary auth-submit" disabled={login.isPending}>
          {login.isPending && <span className="button-spinner" />}
          {login.isPending ? 'Logging in' : 'Log in'}
        </button>
      </form>
    </AuthShell>
  );
}

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { bodyOf } from './test/backend.ts';
import { openApp } from './test/app.tsx';
import { SESSION } from './test/fixtures.ts';

// SHA-256 of 'archipelago:ada@example.com:tidal lantern over basalt', worked out outside the dashboard.
const DIGEST = '9e7c50c724c9166d813f042bf16d68a0e011aa2acaae0238b8c0df6c76df4372';

const signedOut = {
  'GET /auth/me': () => ({ status: 401, body: { detail: 'Authentication required' } }),
  'POST /auth/refresh': () => ({ status: 401, body: { detail: 'Invalid or expired refresh token' } }),
};

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const calls = (fetchMock: Awaited<ReturnType<typeof openApp>>, route: string) =>
  fetchMock.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${new URL(input).pathname}` === route);

describe('auth', () => {
  it('asks a signed-out visitor to log in without losing the address they opened', async () => {
    await openApp('/runs/run-1/optima', signedOut);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Log in');
    expect(window.location.pathname).toBe('/runs/run-1/optima');
  });

  it('logs in with a digest of the password, never the password itself', async () => {
    const fetchMock = await openApp('/login', { ...signedOut, 'POST /auth/login': () => ({ body: SESSION }) });

    // Mixed case and spaces: the digest must use the email as the backend stores it, or the account could never log in again.
    type('Email', ' Ada@Example.com ');
    type('Password', 'tidal lantern over basalt');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    // The digest is worked out off the main thread, so the request goes some ticks after the click.
    await waitFor(() => expect(window.location.pathname).toBe('/runs'));

    expect(bodyOf(calls(fetchMock, 'POST /auth/login')[0]!)).toEqual({ email: 'Ada@Example.com', password_digest: DIGEST });
  });

  it('shows a taken email under the email field, in plain words', async () => {
    await openApp('/signup', { ...signedOut, 'POST /auth/register': () => ({ status: 409, body: { detail: 'Email already registered' } }) });

    type('Full name', 'Ada Lovelace');
    type('Email', 'ada@example.com');
    type('Password', 'Tidal-lantern7');
    type('Confirm password', 'Tidal-lantern7');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText("There's already an account with this email.")).toBeTruthy();
    expect(screen.queryByText('Email already registered')).toBeNull();
  });

  it('refuses a weak or mistyped password at sign-up before asking the backend', async () => {
    const fetchMock = await openApp('/signup', signedOut);

    type('Full name', 'Ada Lovelace');
    type('Email', 'ada@example.com');
    type('Password', 'short');
    type('Confirm password', 'shorter');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await act(async () => {});

    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy();
    expect(screen.getByText("The passwords don't match.")).toBeTruthy();
    expect(calls(fetchMock, 'POST /auth/register')).toHaveLength(0);
  });
});

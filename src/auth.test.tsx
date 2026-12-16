import { fireEvent, screen } from '@testing-library/react';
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
    const fetchMock = await openApp('/runs', { ...signedOut, 'POST /auth/login': () => ({ body: SESSION }) });

    // Mixed case and spaces: the digest must use the email as the backend stores it, or the account could never log in again.
    type('Email', ' Ada@Example.com ');
    type('Password', 'tidal lantern over basalt');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    // The digest is worked out off the main thread, so the request goes some ticks after the click.
    expect(await screen.findByRole('heading', { name: 'Runs' })).toBeTruthy();

    expect(bodyOf(calls(fetchMock, 'POST /auth/login')[0]!)).toEqual({ email: 'Ada@Example.com', password_digest: DIGEST });
  });
});

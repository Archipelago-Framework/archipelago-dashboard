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
  it('sends a signed-out visitor to log in, then back to the page they opened', async () => {
    await openApp('/runs?status=done', { ...signedOut, 'POST /auth/login': () => ({ body: SESSION }) });
    const next = `?${new URLSearchParams({ next: '/runs?status=done' })}`;

    await waitFor(() => expect(window.location.pathname + window.location.search).toBe(`/login${next}`));
    expect(screen.queryByText('Your session has expired')).toBeNull();
    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe(`/signup${next}`);
    type('Email', 'ada@example.com');
    type('Password', 'tidal lantern over basalt');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/runs?status=done'));
  });

  it('says why when the session ends while logged in, and keeps the page to come back to', async () => {
    await openApp('/runs', {
      'GET /runs': () => ({ status: 401, body: { detail: 'Authentication required' } }),
      'POST /auth/refresh': () => ({ status: 401, body: { detail: 'Invalid or expired refresh token' } }),
    });

    expect(await screen.findByText('Your session has expired')).toBeTruthy();
    expect(window.location.pathname + window.location.search).toBe(`/login?${new URLSearchParams({ next: '/runs' })}`);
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
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
  });

  it('keeps the last error on screen while the next attempt is under way', async () => {
    const answers: ((reply: { status: number; body: unknown }) => void)[] = [];
    await openApp('/login', { ...signedOut, 'POST /auth/login': () => new Promise((resolve) => answers.push(resolve)) });
    const message = "That email and password don't match an account.";

    type('Email', 'ada@example.com');
    type('Password', 'not my password');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!({ status: 401, body: { detail: 'Invalid email or password' } });
    expect(await screen.findByText(message)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(answers).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'Logging in' })).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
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

  // The form stops at 200 characters, so this only happens if the server's limit ever changes; it must still show where.
  it("shows the server's rejection of the institution under that field", async () => {
    const institutionTooLong = { detail: [{ loc: ['body', 'institution'], msg: 'String should have at most 200 characters' }] };
    await openApp('/signup', { ...signedOut, 'POST /auth/register': () => ({ status: 422, body: institutionTooLong }) });

    type('Full name', 'Ada Lovelace');
    type('Email', 'ada@example.com');
    type(/^Institution/, 'Analytical Engine Society');
    type('Password', 'Tidal-lantern7');
    type('Confirm password', 'Tidal-lantern7');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Use at most 200 characters.')).toBeTruthy();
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

  // The check never answers here, so what shows is what a slow check looks like.
  it('keeps app pages blank while it checks who is logged in, but shows the login form at once', async () => {
    const pending = { 'GET /auth/me': () => new Promise<never>(() => {}) };

    await openApp('/runs', pending);
    expect(document.querySelector('.app-loading')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Log in' })).toBeNull();

    await openApp('/login', pending);
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy();
  });

  it("says the backend can't be reached instead of asking a logged-in user to log in, and lets them straight back in", async () => {
    let reachable = false;
    const flaky = {
      'GET /auth/me': () => {
        if (!reachable) throw new TypeError('Failed to fetch');
        return { body: SESSION };
      },
    };

    await openApp('/runs', flaky);
    expect(screen.getByRole('heading', { name: 'Lost contact with Archipelago' })).toBeTruthy();

    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Runs' })).toBeTruthy();
  });
});

import { isUnauthorized, request, setCsrfToken } from './client.ts';

type User = { id: string; email: string; full_name: string; institution: string | null; created_at: string };

export type AuthSession = { user: User; csrf_token: string; access_expires_at: string; refresh_expires_at: string };

async function digest(email: string, password: string): Promise<string> {
  // The digest is now unique to this account here, so it can't be checked in a precomputed table or reused on another site
  const salted = `archipelago:${email.trim().toLowerCase()}:${password.normalize('NFKC')}`;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function started(session: AuthSession): AuthSession {
  setCsrfToken(session.csrf_token);
  return session;
}

export async function getSession(signal?: AbortSignal): Promise<AuthSession | null> {
  try {
    return started(await request<AuthSession>('GET', '/auth/me', { signal }));
  } catch (error) {
    if (isUnauthorized(error)) return null;
    throw error;
  }
}

export async function login(email: string, password: string): Promise<AuthSession> {
  return started(await request<AuthSession>('POST', '/auth/login', { body: { email, password_digest: await digest(email, password) } }));
}

export async function register({
  password,
  ...account
}: {
  full_name: string;
  institution: string;
  email: string;
  password: string;
}): Promise<AuthSession> {
  return started(
    await request<AuthSession>('POST', '/auth/register', { body: { ...account, password_digest: await digest(account.email, password) } })
  );
}

export async function logout(): Promise<void> {
  await request<void>('POST', '/auth/logout');
  setCsrfToken(null);
}

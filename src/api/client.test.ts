import { describe, expect, it, vi } from 'vitest';

import { bodyOf, mockBackend } from '@/test/backend.ts';
import { makeRun } from '@/test/fixtures.ts';

import { isNotFound, onSessionEnded, setCsrfToken } from './client.ts';
import { getPresets } from './presets.ts';
import { cancelRun, createRun, getRun, getRunResult, getRuns } from './runs.ts';

describe('api', () => {
  it("shows FastAPI's message for an HTTPException", async () => {
    mockBackend({ 'POST /runs': () => ({ status: 502, body: { detail: 'runner unreachable' } }) });

    await expect(createRun({} as never)).rejects.toThrow('runner unreachable');
  });

  it("joins FastAPI's validation messages", async () => {
    mockBackend({ 'POST /runs': () => ({ status: 422, body: { detail: [{ msg: 'too small' }, { msg: 'not a string' }] } }) });

    await expect(createRun({} as never)).rejects.toThrow('too small; not a string');
  });

  it('falls back to the status code when the error has no detail', async () => {
    mockBackend({ 'GET /runs': () => ({ status: 500 }) });

    await expect(getRuns({})).rejects.toThrow('The server ran into an error.');
  });

  it('says the backend is unreachable when the request never gets an answer', async () => {
    mockBackend({
      'GET /runs': () => {
        throw new TypeError('Failed to fetch');
      },
    });

    await expect(getRuns({})).rejects.toThrow("Couldn't reach the server.");
  });

  it('says the request timed out when the backend never answers', async () => {
    // AbortSignal.timeout runs on a clock fake timers cannot reach, so the test fires the timeout itself.
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    mockBackend({
      'GET /runs': (_, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))),
    });

    const request = getRuns({});
    timeout.abort(new DOMException('timed out', 'TimeoutError'));

    await expect(request).rejects.toThrow('The server took too long to answer.');
  });

  // Pages tell a cancelled request from a failed one by the abort, so it must not become "unreachable".
  it("passes the caller's own abort through untouched", async () => {
    const controller = new AbortController();
    mockBackend({
      'GET /runs': () => {
        controller.abort();
        throw new DOMException('aborted', 'AbortError');
      },
    });

    await expect(getRuns({}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects a successful answer that is not JSON', async () => {
    mockBackend({ 'GET /presets': () => ({ status: 200 }) });

    await expect(getPresets()).rejects.toThrow("can't read");
  });

  it('sends only the filters that are set, and the cursor as given', async () => {
    const fetchMock = mockBackend({ 'GET /runs': () => ({ body: { runs: [], next_cursor: null } }) });

    await getRuns({});
    await getRuns({ status: 'failed', cursor: 'eyJ+/=' });

    const urls = fetchMock.mock.calls.map(([input]) => new URL(input));
    expect(urls[0]!.search).toBe('');
    expect(Object.fromEntries(urls[1]!.searchParams)).toEqual({ status: 'failed', cursor: 'eyJ+/=' });
  });

  it('posts a new run as JSON', async () => {
    const fetchMock = mockBackend({ 'POST /runs': () => ({ status: 201, body: makeRun('run-1') }) });

    await createRun({ run_name: 'x', preset: 'DE_Rastrigin', run_settings: {} as never, stream: true, clustering: {} });

    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(bodyOf(fetchMock.mock.calls[0]!)).toMatchObject({ run_name: 'x', preset: 'DE_Rastrigin' });
  });

  // The run page tells a run that does not exist from a backend that is down by this.
  it('marks only a 404 answer as not found', async () => {
    mockBackend({
      'GET /runs/run-gone': () => ({ status: 404, body: { detail: 'run not found' } }),
      'GET /runs/run-down': () => ({ status: 500 }),
      'GET /runs/run-away': () => {
        throw new TypeError('Failed to fetch');
      },
    });

    const reasons = await Promise.all(['run-gone', 'run-down', 'run-away'].map((id) => getRun(id).catch((reason: unknown) => reason)));

    expect(reasons.map(isNotFound)).toEqual([true, false, false]);
  });

  it('escapes the run id in run paths', async () => {
    const fetchMock = mockBackend({ 'GET /runs/a%2Fb%3Fc/result': () => ({ body: {} }) });

    await getRunResult('a/b?c');

    expect(new URL(fetchMock.mock.calls[0]![0]).pathname).toBe('/runs/a%2Fb%3Fc/result');
  });
});

describe('session handling', () => {
  it('refreshes an expired session once, shared by requests that fail together, and repeats them', async () => {
    let expired = true;
    const fetchMock = mockBackend({
      'GET /runs': () => (expired ? { status: 401, body: { detail: 'Authentication required' } } : { body: { runs: [], next_cursor: null } }),
      'POST /auth/refresh': () => {
        expired = false;
        return { body: { csrf_token: 'renewed' } };
      },
    });

    await expect(Promise.all([getRuns({}), getRuns({ status: 'done' })])).resolves.toHaveLength(2);

    expect(fetchMock.mock.calls.filter(([input]) => new URL(input).pathname === '/auth/refresh')).toHaveLength(1);
    expect(fetchMock.mock.calls.every(([, init]) => init?.credentials === 'include')).toBe(true);
  });

  it('ends the session when the refresh is refused too', async () => {
    mockBackend({
      'GET /runs': () => ({ status: 401, body: { detail: 'Authentication required' } }),
      'POST /auth/refresh': () => ({ status: 401, body: { detail: 'Invalid or expired refresh token' } }),
    });
    const ended = vi.fn();
    const stop = onSessionEnded(ended);

    await expect(getRuns({})).rejects.toThrow('Authentication required');

    stop();
    expect(ended).toHaveBeenCalledOnce();
  });

  it('sends the CSRF token with changes but not with reads', async () => {
    const fetchMock = mockBackend({
      'GET /runs/run-1': () => ({ body: makeRun('run-1') }),
      'POST /runs/run-1/cancel': () => ({ body: makeRun('run-1') }),
    });
    setCsrfToken('token-1');

    await getRun('run-1');
    await cancelRun('run-1');

    const header = (call: unknown[]) => ((call[1] as RequestInit).headers as Record<string, string>)['x-csrf-token'];
    expect(fetchMock.mock.calls.map(header)).toEqual([undefined, 'token-1']);
    setCsrfToken(null);
  });
});

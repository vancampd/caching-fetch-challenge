// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  initializeCache,
  preloadCachingFetch,
  serializeCache,
  useCachingFetch,
  wipeCache,
} from '../caching-fetch-library/cachingFetch';

// Unit tests for the caching fetch library, using a stubbed global fetch
// so we can count network calls and control responses.

const URL_A = 'https://example.test/a';
const URL_B = 'https://example.test/b';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

let respond: (url: string) => Response;

const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
  const url = String(input);
  // Simulate network latency so concurrent callers overlap.
  await new Promise((resolve) => setTimeout(resolve, 10));
  return respond(url);
});

// Read what useCachingFetch returns on its first render (server render /
// hydration). Effects do not run in renderToString, so this reflects the
// hook's initial state only.
const readInitialHookState = (url: string) => {
  const holder: { state?: ReturnType<typeof useCachingFetch> } = {};
  const Probe = () => {
    holder.state = useCachingFetch(url);
    return null;
  };
  renderToString(<Probe />);
  if (!holder.state) throw new Error('hook did not render');
  return holder.state;
};

beforeEach(() => {
  respond = (url) => jsonResponse({ url });
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('preloadCachingFetch', () => {
  it('makes one network request for concurrent calls to the same URL', async () => {
    await Promise.all(
      Array.from({ length: 5 }, () => preloadCachingFetch(URL_A)),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(URL_A);
  });

  it('serves later calls from the cache', async () => {
    await preloadCachingFetch(URL_A);
    await preloadCachingFetch(URL_A);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('caches different URLs separately', async () => {
    await Promise.all([preloadCachingFetch(URL_A), preloadCachingFetch(URL_B)]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(URL_A);
    expect(fetchMock).toHaveBeenCalledWith(URL_B);
  });

  it('rejects on a non-OK response, and every concurrent caller sees it', async () => {
    respond = () => jsonResponse({ message: 'boom' }, 500);

    const results = await Promise.allSettled([
      preloadCachingFetch(URL_A),
      preloadCachingFetch(URL_A),
    ]);

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures, so the next call retries', async () => {
    respond = () => jsonResponse({}, 500);
    await expect(preloadCachingFetch(URL_A)).rejects.toThrow();

    respond = (url) => jsonResponse({ url });
    await preloadCachingFetch(URL_A);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readInitialHookState(URL_A).data).toEqual({ url: URL_A });
  });
});

describe('useCachingFetch initial state', () => {
  it('is loading with no data when the URL is not cached', () => {
    expect(readInitialHookState(URL_A)).toEqual({
      isLoading: true,
      data: null,
      error: null,
    });
  });

  it('returns cached data immediately after a preload', async () => {
    await preloadCachingFetch(URL_A);

    expect(readInitialHookState(URL_A)).toEqual({
      isLoading: false,
      data: { url: URL_A },
      error: null,
    });
  });

  it('does not fetch during a server render', () => {
    readInitialHookState(URL_A);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('wipeCache', () => {
  it('clears cached data so the next call fetches again', async () => {
    await preloadCachingFetch(URL_A);
    wipeCache();

    expect(readInitialHookState(URL_A).isLoading).toBe(true);
    await preloadCachingFetch(URL_A);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('serializeCache / initializeCache', () => {
  it('round-trips the cache without another network request', async () => {
    await preloadCachingFetch(URL_A);
    const serialized = serializeCache();

    wipeCache();
    initializeCache(serialized);

    expect(readInitialHookState(URL_A).data).toEqual({ url: URL_A });
    await preloadCachingFetch(URL_A);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('serializes an empty cache', () => {
    initializeCache(serializeCache());

    expect(readInitialHookState(URL_A).isLoading).toBe(true);
  });

  // U+2028 / U+2029 end a line inside JS string literals in older engines.
  const LINE_SEPARATORS = String.fromCharCode(0x2028, 0x2029);
  const UNSAFE_IN_INLINE_SCRIPT = new RegExp(`['"<>\\\\${LINE_SEPARATORS}]`);

  it('is safe to embed in a single-quoted inline <script>', async () => {
    const hostile = {
      text:
        'O\'Brien </script><script>alert(1)</script> "quoted" \\ ' +
        LINE_SEPARATORS,
    };
    respond = () => jsonResponse(hostile);
    await preloadCachingFetch(URL_A);

    const serialized = serializeCache();
    expect(serialized).not.toMatch(UNSAFE_IN_INLINE_SCRIPT);

    wipeCache();
    initializeCache(serialized);
    expect(readInitialHookState(URL_A).data).toEqual(hostile);
  });
});

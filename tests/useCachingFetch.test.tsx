import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  initializeCache,
  preloadCachingFetch,
  useCachingFetch,
  wipeCache,
} from '../caching-fetch-library/cachingFetch';

// Edge cases for the useCachingFetch hook. fetch is stubbed with responses
// the test resolves by hand, so it controls the order requests finish in.

const URL_A = 'https://example.test/a';
const URL_B = 'https://example.test/b';

let resolvers: Map<string, (body: unknown) => void>;

const fetchMock = vi.fn(
  (input: Parameters<typeof fetch>[0]) =>
    new Promise<Response>((resolve) => {
      resolvers.set(String(input), (body) =>
        resolve(
          new Response(JSON.stringify(body), {
            headers: { 'content-type': 'application/json' },
          }),
        ),
      );
    }),
);

// Resolve the pending request for a URL and let React process the result.
const respond = async (url: string, body: unknown) => {
  const resolveRequest = resolvers.get(url);
  if (!resolveRequest) throw new Error(`no pending request for ${url}`);
  await act(async () => {
    resolveRequest(body);
  });
};

const renderUrlHook = (url: string) =>
  renderHook(({ url }) => useCachingFetch(url), { initialProps: { url } });

beforeEach(() => {
  resolvers = new Map();
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useCachingFetch edge cases', () => {
  it('switches to the new URL when the URL changes', async () => {
    const { result, rerender } = renderUrlHook(URL_A);
    await respond(URL_A, 'a');
    expect(result.current).toEqual({
      isLoading: false,
      data: 'a',
      error: null,
    });

    rerender({ url: URL_B });
    // The first render for the new URL must not show the old URL's data.
    expect(result.current).toEqual({
      isLoading: true,
      data: null,
      error: null,
    });

    await respond(URL_B, 'b');
    expect(result.current).toEqual({
      isLoading: false,
      data: 'b',
      error: null,
    });
  });

  it('ignores a slow response for a URL it no longer uses', async () => {
    const { result, rerender } = renderUrlHook(URL_A);
    rerender({ url: URL_B });

    await respond(URL_B, 'b');
    await respond(URL_A, 'a');

    expect(result.current).toEqual({
      isLoading: false,
      data: 'b',
      error: null,
    });
  });

  it('still returns the data when the cache is wiped during the request', async () => {
    const { result } = renderUrlHook(URL_A);

    wipeCache();
    await respond(URL_A, 'a');

    expect(result.current).toEqual({
      isLoading: false,
      data: 'a',
      error: null,
    });

    // The response arrived after the wipe, so it was not cached.
    void preloadCachingFetch(URL_A);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['malformed percent-encoding', '%E0%A4%A'],
    ['invalid JSON', 'not json'],
    ['JSON that is not a list of entries', '{}'],
  ])(
    'warns and fetches instead when initial data is %s',
    async (_, initialData) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      expect(() => initializeCache(initialData)).not.toThrow();
      expect(warn).toHaveBeenCalledTimes(1);

      const { result } = renderUrlHook(URL_A);
      expect(result.current.isLoading).toBe(true);

      await respond(URL_A, 'a');
      expect(result.current).toEqual({
        isLoading: false,
        data: 'a',
        error: null,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('renders cached data once, with no request or extra render', async () => {
    const preload = preloadCachingFetch(URL_A);
    await respond(URL_A, 'a');
    await preload;
    fetchMock.mockClear();

    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useCachingFetch(URL_A);
    });
    // Let the effect's cache check resolve.
    await act(async () => {});
    await waitFor(() => expect(result.current.data).toBe('a'));

    expect(result.current).toEqual({
      isLoading: false,
      data: 'a',
      error: null,
    });
    expect(renders).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

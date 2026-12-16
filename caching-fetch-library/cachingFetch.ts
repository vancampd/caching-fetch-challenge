import { useState, useEffect } from 'react';

// You may edit this file, add new files to support this file,
// and/or add new dependencies to the project as you see fit.
// However, you must not change the surface API presented from this file,
// and you should not need to change any other files in the project to complete the challenge

type RequestState = {
  isLoading: boolean;
  data: unknown;
  error: Error | null;
};
type UseCachingFetch = (url: string) => RequestState;

const pendingRequests = new Map<string, Promise<unknown>>();
let cache = new Map<string, unknown>();
let cachesCleared = 0;

/**
 * 1. Implement a caching fetch hook. The hook should return an object with the following properties:
 * - isLoading: a boolean that is true when the fetch is in progress and false otherwise
 * - data: the data returned from the fetch, or null if the fetch has not completed
 * - error: an error object if the fetch fails, or null if the fetch is successful
 *
 * This hook is called three times on the client:
 *  - 1 in App.tsx
 *  - 2 in Person.tsx
 *  - 3 in Name.tsx
 *
 * Acceptance Criteria:
 * 1. The application at /appWithoutSSRData should properly render, with JavaScript enabled, you should see a list of people.
 * 2. You should only see 1 network request in the browser's network tab when visiting the /appWithoutSSRData route.
 * 3. You have not changed any code outside of this file to achieve this.
 * 4. This file passes a type-check.
 *
 */

const getData = async (url: string) => {
  if (cache.has(url)) {
    // return false to avoid calling setCachedData. The data is set to the cache on mount
    return false;
  }

  if (pendingRequests.has(url)) {
    return pendingRequests.get(url);
  }

  const cachesAtRequestTime = cachesCleared;

  const request = (async () => {
    const request = await fetch(url);

    if (!request.ok) {
      throw new Error(
        `error fetching data for ${url} with status ${request.status}`,
      );
    }

    const data = await request.json();

    // make sure the cache wasn't cleared while request was pending
    if (cachesCleared === cachesAtRequestTime) {
      cache.set(url, data);
    }

    return data;
  })();

  pendingRequests.set(url, request);

  return request.finally(() => {
    if (cachesCleared === cachesAtRequestTime) {
      pendingRequests.delete(url);
    }
  });
};

export const useCachingFetch: UseCachingFetch = (url) => {
  const [cachedData, setCachedData] = useState<RequestState & { url: string }>({
    url,
    isLoading: !cache.has(url),
    data: cache.get(url) ?? null,
    error: null,
  });

  if (url !== cachedData.url) {
    setCachedData({
      url,
      isLoading: !cache.has(url),
      data: cache.get(url) ?? null,
      error: null,
    });
  }

  useEffect(() => {
    let active = true;

    getData(url)
      .then((res) => {
        if (!active) return;

        if (res === false) {
          // cache hit: only update if this render missed the data
          const newCache = {
            url,
            isLoading: false,
            error: null,
            data: cache.get(url),
          };
          setCachedData((prev) => (prev.isLoading ? newCache : prev));

          return;
        }

        // use the value the request returned, in case the cache was wiped since
        setCachedData({ url, isLoading: false, error: null, data: res });
      })
      .catch((error) => {
        if (!active) return;

        setCachedData({
          url,
          isLoading: false,
          data: null,
          error,
        });
      });

    return () => {
      active = false;
    };
  }, [url]);

  return {
    isLoading: cachedData.isLoading,
    data: cachedData.data,
    error: cachedData.error,
  };
};

/**
 * 2. Implement a preloading caching fetch function. The function should fetch the data.
 *
 * This function will be called once on the server before any rendering occurs.
 *
 * Any subsequent call to useCachingFetch should result in the returned data being available immediately.
 * Meaning that the page should be completely serverside rendered on /appWithSSRData
 *
 * Acceptance Criteria:
 * 1. The application at /appWithSSRData should properly render, with JavaScript disabled, you should see a list of people.
 * 2. You have not changed any code outside of this file to achieve this.
 * 3. This file passes a type-check.
 *
 */
export const preloadCachingFetch = async (url: string): Promise<void> => {
  await getData(url);
};

/**
 * 3.1 Implement a serializeCache function that serializes the cache to a string.
 * 3.2 Implement an initializeCache function that initializes the cache from a serialized cache string.
 *
 * Together, these two functions will help the framework transfer your cache to the browser.
 *
 * The framework will call `serializeCache` on the server to serialize the cache to a string and inject it into the dom.
 * The framework will then call `initializeCache` on the browser with the serialized cache string to initialize the cache.
 *
 * Acceptance Criteria:
 * 1. The application at /appWithSSRData should properly render, with JavaScript enabled, you should see a list of people.
 * 2. You should not see any network calls to the people API when visiting the /appWithSSRData route.
 * 3. You have not changed any code outside of this file to achieve this.
 * 4. This file passes a type-check.
 *
 */

// Characters that could end the framework's inline <script> or its '...' string.
const UNSAFE_IN_INLINE_SCRIPT = /[%\\'"<>\u2028\u2029]/g;

// encodeURIComponent leaves ' as is, so encode it by hand
const percentEncode = (char: string) =>
  char === "'" ? '%27' : encodeURIComponent(char);

export const serializeCache = (): string =>
  JSON.stringify(Array.from(cache.entries())).replace(
    UNSAFE_IN_INLINE_SCRIPT,
    percentEncode,
  );

export const initializeCache = (serializedCache: string): void => {
  try {
    cache = new Map(JSON.parse(decodeURIComponent(serializedCache)));
  } catch (error) {
    console.warn(
      'Could not initialize the cache from server data; fetching instead.',
      error,
    );
  }
};

export const wipeCache = (): void => {
  cache.clear();
  pendingRequests.clear();
  cachesCleared++;
};

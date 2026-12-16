// Runs before every test file (see setupFiles in vitest.config.ts).
import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { wipeCache } from '../caching-fetch-library/cachingFetch';
import { apiRequests, server } from './mocks/server';

beforeAll(() => {
  // Fail loudly if code calls an API the mock does not know about.
  server.listen({ onUnhandledRequest: 'error' });
});

beforeEach(() => {
  // The cache is module-level, so start each test empty, as the server
  // routes do before each render.
  wipeCache();
  apiRequests.count = 0;
});

afterEach(() => {
  // Drop handlers added with server.use() inside a test.
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

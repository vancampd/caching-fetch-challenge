// @vitest-environment node
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import React from 'react';
import { renderToString } from 'react-dom/server';
import renderApp from '../framework/server/renderApp';
import buildHtmlDoc from '../framework/server/buildHtmlDoc';
import {
  initializeCache,
  wipeCache,
} from '../caching-fetch-library/cachingFetch';
import App from '../application/App';
import { apiRequests } from './mocks/server';

// Integration tests: the real App, the framework's server render and the
// MSW mock API (started in setup-tests.ts), wired together the same way the
// server does it. Runs in Node, like the real server.

describe('/appWithSSRData (renderApp(true))', () => {
  it('renders the full people list on the server', async () => {
    const [html, initialData] = await renderApp(true);

    expect(html).not.toContain('Loading...');
    expect(html).toContain('Welcome to the People Directory');
    expect(html).toContain('Arturo');
    expect(html.match(/<h2>/g)?.length ?? 0).toBeGreaterThan(0);
    expect(typeof initialData).toBe('string');
  });

  it('makes exactly one API request on the server', async () => {
    await renderApp(true);

    expect(apiRequests.count).toBe(1);
  });

  it('lets the browser render identical markup without any API request', async () => {
    const [serverHtml, initialData] = await renderApp(true);
    if (!initialData) throw new Error('expected initial data');

    // Simulate the browser: fresh cache, initialised from the embedded data.
    wipeCache();
    initializeCache(initialData);
    apiRequests.count = 0;

    expect(renderToString(<App />)).toBe(serverHtml);
    expect(apiRequests.count).toBe(0);
  });

  it('embeds initial data that the browser can read back exactly', async () => {
    const rendered = await renderApp(true);
    const doc = buildHtmlDoc(rendered);

    const inlineScript = doc.match(
      /<script>(window\.__INITIAL_DATA__ = [\s\S]*?)<\/script>/,
    );
    if (!inlineScript) throw new Error('inline data script not found');

    const sandbox: { window: { __INITIAL_DATA__?: string } } = { window: {} };
    vm.runInNewContext(inlineScript[1], sandbox);
    expect(sandbox.window.__INITIAL_DATA__).toBe(rendered[1]);
  });
});

describe('/appWithoutSSRData (renderApp(false))', () => {
  it('renders the loading state and sends no initial data', async () => {
    const [html, initialData] = await renderApp(false);

    expect(html).toContain('Loading...');
    expect(initialData).toBeUndefined();
  });

  it('makes no API request on the server', async () => {
    await renderApp(false);

    expect(apiRequests.count).toBe(0);
  });
});

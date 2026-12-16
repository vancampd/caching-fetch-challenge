import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import App from '../application/App';
import {
  initializeCache,
  preloadCachingFetch,
  serializeCache,
  wipeCache,
} from '../caching-fetch-library/cachingFetch';
import { apiRequests, server } from './mocks/server';

// Browser-side tests of App.tsx with React Testing Library (jsdom), against
// the project's MSW mock API. These cover what happens after the page loads,
// which the server-render tests cannot (effects never run on the server).

const API_URL =
  'https://randomapi.com/api/6de6abfedb24f889e0b5f675edc50deb?fmt=raw&sole&seed=123';

describe('App without server data (/appWithoutSSRData)', () => {
  it('shows a loading state, then the list of people', async () => {
    render(<App />);

    expect(screen.getByText('Loading...')).toBeInTheDocument();

    const names = await screen.findAllByRole('heading', { level: 2 });
    expect(names[0]).toHaveTextContent('Arturo Harber');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Welcome to the People Directory',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
  });

  it('renders each person’s details', async () => {
    render(<App />);

    await screen.findAllByRole('heading', { level: 2 });
    expect(screen.getByText('Arturo.Harber@gwendolyn.biz')).toBeInTheDocument();
    expect(screen.getByText('4505 Bell Isle')).toBeInTheDocument();
    expect(screen.getByText('$9,632.11')).toBeInTheDocument();
    expect(screen.getByText('September 17, 2021')).toBeInTheDocument();
  });

  it('makes exactly one API request although every Person and Name uses the hook', async () => {
    render(<App />);

    const names = await screen.findAllByRole('heading', { level: 2 });
    expect(names.length).toBeGreaterThan(1);
    expect(apiRequests.count).toBe(1);
  });

  it('shows an error message when the API fails', async () => {
    server.use(
      http.get('https://randomapi.com/api/:id', () =>
        HttpResponse.json({ message: 'down' }, { status: 500 }),
      ),
    );

    render(<App />);

    expect(await screen.findByText(/^Error:/)).toBeInTheDocument();
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
  });
});

describe('App with server data (/appWithSSRData)', () => {
  it('hydrates server HTML without a mismatch or any API request', async () => {
    // Server side: preload, render and serialize, as renderApp(true) does.
    await preloadCachingFetch(API_URL);
    const serverHtml = renderToString(<App />);
    const serialized = serializeCache();

    // Browser side: fresh cache from the embedded data, then hydrate.
    wipeCache();
    initializeCache(serialized);
    apiRequests.count = 0;

    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const container = document.createElement('div');
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    render(<App />, { container, hydrate: true });

    expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(
      0,
    );
    expect(apiRequests.count).toBe(0);
    // React reports hydration mismatches through console.error.
    expect(consoleError).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });
});

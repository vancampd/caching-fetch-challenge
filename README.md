# People Directory

A small server-rendered React app that lists people from an API, built on a custom framework (Fastify server, client runtime and an MSW mock API) and a caching fetch library.

## Getting started

Requires **Node.js 22.22 or later** (jsdom, used by the tests, needs it; CI runs Node 22).

```bash
npm i
npm start
```

Then open http://localhost:3000. The API is mocked with MSW, so no network connection is needed.

- `/appWithSSRData`: data is loaded on the server and the page is fully server-rendered.
- `/appWithoutSSRData`: data is loaded in the browser.

## Scripts

| Script                 | What it does                                           |
| ---------------------- | ------------------------------------------------------ |
| `npm start`            | Builds the server and client, then starts the server   |
| `npm run build`        | Builds `dist/server.js` and `dist/client.js`           |
| `npm test`             | Runs the test suite once with Vitest                   |
| `npm run typecheck`    | Type-checks the project with `tsc` (no output emitted) |
| `npm run lint`         | Lints with ESLint                                      |
| `npm run format`       | Formats all files with Prettier                        |
| `npm run format:check` | Reports unformatted files without changing them (CI)   |

## Configuration added, and why

I focused on setup that keeps the code consistent and catches bugs early, and documented the rest under [Future work](#future-work).

### Type checking and linting

- **`typecheck` script.** `tsconfig.json` already had `strict` enabled, but nothing ran `tsc`: esbuild strips types without checking them, so type errors would never fail the build.
- **ESLint** with the recommended JavaScript and `typescript-eslint` rules, plus the React hooks rules (`rules-of-hooks` as an error, `exhaustive-deps` as a warning). The hooks rules matter here because the app is built around a custom hook.

### Formatting

- **Prettier**, pinned to an exact version as Prettier recommends, so an upgrade cannot silently reformat the codebase.
- The only option set is `singleQuote: true`. It matches the original framework and application code exactly; adopting Prettier only changed the quote style in `cachingFetch.ts` and `eslint.config.mjs`.
- No `eslint-config-prettier`: the ESLint rule sets in use contain no formatting rules, so there is nothing to conflict. Add it if a stylistic rule set is enabled later.

### Testing

**Vitest** with **React Testing Library** and **jsdom**. Vitest handles TypeScript and JSX with no extra transform config, and its API matches Jest's.

- `tests/setup-tests.ts` runs before every test file. It loads the jest-dom matchers, starts the project's MSW mock API and gives each test an empty cache.
- The test suite:
  - `cachingFetch.test.tsx` (unit, Node): request de-duplication, cache hits, error handling and retry, the hook's initial state, and that the serialized cache round-trips and is safe to embed in an inline `<script>`.
  - `useCachingFetch.test.tsx` (React Testing Library, jsdom): hook edge cases with requests resolved by hand: switching URLs, a slow response for an old URL, wiping the cache during a request, invalid initial data (warns and fetches instead), and cache hits that render once with no request.
  - `ssr.test.tsx` (integration, Node): the real server render for both routes, including that the browser's first render matches the server HTML without an API request.
  - `App.test.tsx` (React Testing Library, jsdom): loading state, the rendered list, the error state, exactly one API request for the whole page, and hydration of server HTML without a mismatch.

### Continuous integration

A GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `main`. It installs with `npm ci`, then checks formatting, lints, type-checks, runs the tests and builds. It uses read-only permissions and cancels superseded runs.

### Dependency and housekeeping changes

- **MSW service worker regenerated** (`npx msw init framework/mock-server`) so it matches the installed `msw` version.
- **esbuild 0.21 → 0.28**: Vite 8, which Vitest installs, accepts only esbuild 0.27 or later, so npm refused to install alongside 0.21.
- **`@types/node` 20 → 22**: required by Vitest, and matches the Node version the project runs on.
- **Removed the stale `mockServer` entry** from `msw.workerDirectory`.
- **Added `.gitignore`** for `node_modules`, `dist`, `.idea` and `.DS_Store`.
- **Added `typescript`** as a dev dependency. `tsconfig.json` existed, but TypeScript wasn't installed, so `tsc` couldn't run.
- **Added `package-lock.json`** so installs are reproducible and CI can use `npm ci`.

## Caching fetch library

`useCachingFetch`, `preloadCachingFetch`, `serializeCache` and `initializeCache` meet the acceptance criteria: one network request on `/appWithoutSSRData`, a fully server-rendered page on `/appWithSSRData`, and no API request when that page hydrates.

### Cache design

I used a shared promise to deduplicate requests and local hook state to update each consumer when the request completes. This keeps the implementation small and supports the required client-fetching and SSR flows.

I also considered a shared external store with subscriptions. That would be useful if the application needed background refreshes, cache invalidation, or updates that immediately propagate to all mounted consumers. Those behaviors weren’t part of the acceptance criteria, so I listed them as tradeoffs and known issues below.

#### Benefits of the chosen approach:

- One request is shared by callers that need the same URL, including while it’s in progress.
- Each hook manages its own loading and error state using familiar React patterns.
- Completed data is available synchronously for server rendering and can be serialized for hydration.
- The implementation avoids maintaining a separate subscriber registry.

#### Tradeoffs:

- A mounted component isn't notified if another part of the application later replaces or invalidates a cached value. It updates when the request it is awaiting resolves, when its URL changes, or when it remounts.
- Each hook instance keeps its own copy of loading, data, and error state, which requires care when URLs change or requests finish after an effect has cleaned up.
- Cached data never expires and can't be invalidated. A TTL or timestamp would let data refresh; how often depends on how often the people list changes.
- The cache lives in a single server process. Running several server instances would need a shared store such as Redis.

## Future work

### Security

- **Authentication.** The records include names, emails, home addresses and account balances, which is personal data. The routes should sit behind authentication before this handles real data.
- **Server hardening** with Fastify plugins: `@fastify/helmet` (security headers), `@fastify/cors` and `@fastify/compress`. Fastify already logs requests through its built-in logger.
- **Dependency upgrades.** `npm audit` still reports issues in `fastify` (and `find-my-way`) and `valibot`; fixing them needs major-version upgrades, which should be tested on their own.

### Environment and deployment

- **Environment-specific config.** The port and API URL are hard-coded, and the MSW mock starts unconditionally, including in production. These should come from environment variables, with mocks enabled only in development and tests.
- **Containerization.** A multi-stage Docker image that builds once and ships only `dist` and production dependencies.

### Developer workflow

- **A `dev` script that rebuilds and restarts on save.** The server runs from the `dist` bundles and reads `client.js` once at startup, so any change needs both bundles rebuilt and the server restarted. The plan is a small script using esbuild's watch API that restarts the server once after both rebuilds finish. Longer term, Vite in SSR mode would give hot module replacement, but that means reworking the framework.

### Build

The build works as is; these would improve it:

- Point the scripts at the real entry files (`index.ts` / `index.tsx`). esbuild currently maps the `.js` names to them silently.
- Replace `rm -rf`, `mkdir` and `cp` with a small Node build script so the build also works on Windows.
- Add source maps so production errors point at the TypeScript source.
- Keep npm packages out of the server bundle (`--packages=external`). This shrinks `dist/server.js` from 1.1 MB and speeds up the build.
- Separate building from starting: `npm start` currently rebuilds every time.

## Known issues

### Caching fetch library

- **Concurrent requests can send a page without its data.** The module-level server cache is shared across requests, and each request wipes it. When two requests overlap, the second can discard the first one's data, so that page is sent in its loading state. With JavaScript the browser recovers by fetching the data; without it the page stays on "Loading...". A production implementation should use request-scoped caches, especially for user-specific data.

### Framework

- **If MSW fails to start, the page never hydrates.** The client awaits the mock worker without catching errors, so a service-worker failure stops the app from becoming interactive.
- **MSW is bundled into the client and started in production.**
- **The server reads `client.js` once at startup**, so the client cannot be rebuilt without restarting the server.

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Browser-like DOM for React Testing Library. Server-side test files opt
    // out with a `// @vitest-environment node` comment at the top.
    environment: 'jsdom',
    // Registers global afterEach etc., which lets Testing Library unmount
    // rendered components after every test automatically. Test files still
    // import from 'vitest' explicitly, so no tsconfig change is needed.
    globals: true,
    setupFiles: ['./tests/setup-tests.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});

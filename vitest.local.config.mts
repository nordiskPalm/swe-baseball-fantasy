import { defineConfig } from 'vitest/config';

// Fills the local emulators with made-up data. Run by `npm run start:test`.
export default defineConfig({
  test: {
    include: ['tests/local/seed.ts'],
    environment: 'node',
    testTimeout: 60000,
    silent: false, // Shows how to log in.
  },
});

import { defineConfig } from 'vitest/config';

// Plays a whole made-up season in the local emulator. Run by `npm run rehearse`.
export default defineConfig({
  test: {
    include: ['tests/local/rehearsal.ts'],
    environment: 'node',
    testTimeout: 60000,
    bail: 1, // Each step builds on the one before.
    silent: false, // Shows the usage.
  },
});

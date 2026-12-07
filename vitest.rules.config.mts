import { defineConfig } from 'vitest/config';

// Firestore security rules tests. They need the emulator, so run them with `npm run test:rules`
// (not `ng test`). Files are named *.rules-test.ts so the Angular test runner skips them.
export default defineConfig({
  test: {
    include: ['tests/rules/**/*.rules-test.ts'],
    environment: 'node',
    testTimeout: 15000,
    fileParallelism: false,
  },
});

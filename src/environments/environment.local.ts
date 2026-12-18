/**
 * Test mode (`npm run start:test`). A `demo-` project has no real counterpart, so the app
 * cannot reach the live data even if the emulators are down.
 */
export const environment = {
  production: false,
  firebase: {
    apiKey: 'demo-key',
    authDomain: 'localhost',
    projectId: 'demo-fantasy-local',
    storageBucket: '',
    messagingSenderId: '',
    appId: 'demo-app',
  },
};

import { defineConfig } from 'vite';

// A packaged app (APK / IPA) runs the game room on the phone, so it needs no server.
// The browser build talks to its own server address and keeps the online rooms.
const isApp = process.env.CAPACITOR_BUILD === '1';
const appServer = '';

export default defineConfig({
  server: { port: 3000, host: '0.0.0.0' },
  // A packaged app loads the game files from the phone, so it needs no game server.
  // In the browser this is empty and the page uses its own address.
  define: {
    __NF_SERVER__: JSON.stringify(isApp ? appServer : (process.env.NF_SERVER_URL || '')),
    // App packages play the game room on the phone.
    __NF_APP__: JSON.stringify(isApp)
  },
  build: {
    target: 'es2018',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900
  }
});

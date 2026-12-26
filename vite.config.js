import { defineConfig } from 'vite';

// A packaged app (APK / IPA) can play two ways: Solo runs the game room on the
// phone, Online joins the game server for real players. The browser build is online only.
const isApp = process.env.CAPACITOR_BUILD === '1';
const appServer = process.env.NF_SERVER_URL || 'https://nightfall-house.onrender.com';

export default defineConfig({
  server: { port: 3000, host: '0.0.0.0' },
  // A packaged app loads the game files from the phone. Online play uses this address.
  // In the browser this is empty and the page uses its own address.
  define: {
    __NF_SERVER__: JSON.stringify(isApp ? appServer : (process.env.NF_SERVER_URL || '')),
    // App packages can also play solo, with the game room on the phone.
    __NF_APP__: JSON.stringify(isApp)
  },
  build: {
    target: 'es2018',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900
  }
});

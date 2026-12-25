import { defineConfig } from 'vite';

// App builds (APK / IPA) always get a server address. The repo variable NF_SERVER_URL
// wins; the live server below is the fallback so an online build never goes out empty.
const isApp = process.env.CAPACITOR_BUILD === '1';
const appServer = process.env.NF_SERVER_URL || 'https://nightfall-house.onrender.com';

export default defineConfig({
  server: { port: 3000, host: '0.0.0.0' },
  // A packaged app loads the game files from the phone, so it needs the game server address.
  // In the browser this is empty and the page uses its own address.
  define: {
    __NF_SERVER__: JSON.stringify(isApp ? appServer : (process.env.NF_SERVER_URL || '')),
    // App packages play online with the address above.
    __NF_APP__: JSON.stringify(isApp)
  },
  build: {
    target: 'es2018',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900
  }
});

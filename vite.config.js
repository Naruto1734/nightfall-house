import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 3000, host: '0.0.0.0' },
  // A packaged app loads the game files from the phone, so it needs the game server address.
  // In the browser this is empty and the page uses its own address.
  define: {
    __NF_SERVER__: JSON.stringify(process.env.NF_SERVER_URL || ''),
    // App packages play offline against bots unless a server address is set.
    __NF_APP__: JSON.stringify(process.env.CAPACITOR_BUILD === '1')
  },
  build: {
    target: 'es2018',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900
  }
});

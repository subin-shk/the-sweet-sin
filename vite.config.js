import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Keep the browser's own address on proxied requests: the server refuses changes
// (signing in, saving, ordering) that don't come from the shop's own address.
const api = { target: 'http://localhost:' + (process.env.PORT || 3001), changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': api, '/uploads': api, '/admin.webmanifest': api },
  },
});

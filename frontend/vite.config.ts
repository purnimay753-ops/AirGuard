import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development, /api requests are proxied to the backend, so the browser
// talks to one origin and no API URL or key ever appears in frontend code.
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Separate long-lived library chunks from app code for better caching.
        manualChunks: { charts: ['recharts'], react: ['react', 'react-dom', 'react-router-dom'] },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:4000',
    },
  },
});

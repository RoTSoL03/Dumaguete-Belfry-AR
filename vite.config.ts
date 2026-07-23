/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Keeps camera usage restricted to this origin (also mirrored in public/_headers
// and docs for production hosts).
const securityHeaders = {
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};

export default defineConfig(({ mode }) => ({
  // `npm run dev:https` serves over HTTPS so real phones can grant camera access.
  plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
  // Pre-bundling mind-ar (esbuild) breaks its internal TensorFlow.js
  // side-effect ordering, which hangs the target compiler — serve it as-is.
  optimizeDeps: { exclude: ['mind-ar'] },
  server: { headers: securityHeaders },
  preview: { headers: securityHeaders },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/tests/setup.ts'],
    css: false,
    restoreMocks: true,
  },
}));

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: true },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  optimizeDeps: {
    // Rapier ships its WebAssembly inlined; pre-bundling it is slow and unnecessary.
    exclude: ['@dimforge/rapier3d-compat'],
  },
});

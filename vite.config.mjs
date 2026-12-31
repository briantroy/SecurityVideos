import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The API accepts requests from this local address only
  server: { port: 3000, strictPort: true },
  build: {
    outDir: 'build', // where Amplify looks
    // Old enough to keep older iPads and iPhones working
    target: ['safari14', 'ios14', 'chrome87', 'firefox78', 'edge88'],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    mockReset: true, // each test starts with blank stand-ins
    setupFiles: './src/setupTests.jsx',
  },
});

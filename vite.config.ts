import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/shelter-sim/',
  plugins: [react()],
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});

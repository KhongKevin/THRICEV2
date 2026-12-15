import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Hash routes remain compatible with project Pages URLs. Keep every asset relative.
  base: './',
});

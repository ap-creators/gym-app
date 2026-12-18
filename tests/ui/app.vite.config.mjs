import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const file = (name) => fileURLToPath(new URL(name, import.meta.url));
export default defineConfig({
  plugins: [react()],
  base: '/',
  resolve: { alias: [
    // Both ways the app reaches the client: './lib/supabase.js' and, inside lib, './supabase.js'.
    { find: /^(?:\.\.?\/)+(?:lib\/)?supabase\.js$/, replacement: file('./app-supabase-stub.js') },
    // Silent unless the address has &sound=1, as on the workout stand.
    { find: /^(?:\.\.?\/)+lib\/restTimerSounds\.js$/, replacement: file('./stand-rest-sounds.js') },
  ] },
  server: { host: '127.0.0.1', port: 4175, strictPort: true },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { backendPlugin } from '../smoke/backend.mjs';
const file = (name) => fileURLToPath(new URL(name, import.meta.url));
// The whole app on the tester's own server (see README, «Стенд путей пользователя»).
export default defineConfig({
  plugins: [react(), backendPlugin()],
  base: '/',
  resolve: { alias: [
    { find: /^(?:\.\.?\/)+(?:lib\/)?supabase\.js$/, replacement: file('./journeys-supabase.js') },
    { find: /^(?:\.\.?\/)+lib\/restTimerSounds\.js$/, replacement: file('./stand-rest-sounds.js') },
  ] },
  server: { host: '127.0.0.1', port: 4176, strictPort: true },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const mock = fileURLToPath(new URL('./workout-mock-services.js', import.meta.url));
const restSounds = fileURLToPath(new URL('./stand-rest-sounds.js', import.meta.url));
export default defineConfig({
  plugins: [react()],
  base: '/',
  resolve: { alias: [
    { find: /^.*\/lib\/(workoutSessions|workoutSessionExperience|exerciseEquipment|exerciseLibrary|scheduledWorkoutControls|supabase)\.js$/, replacement: mock },
    // Silent unless the address has &sound=1. Only the app's own import is replaced:
    // the stand module reaches the real player through src/, which this pattern does not match.
    { find: /^(?:\.\.?\/)+lib\/restTimerSounds\.js$/, replacement: restSounds },
  ] },
  server: { host: '127.0.0.1', port: 4174, strictPort: true },
});

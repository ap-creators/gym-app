import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// What the phone keeps to open the app without a connection (#207): the page and every file the
// build made for it. The list goes into the built sw.js, so each build is a new worker that keeps
// its own files. The pictures of public/ are not in it: they are kept as they are seen.
const SHELL_LINE = "const SHELL = { build: 'dev', files: [] };";
const SHELL_EXTRAS = ['manifest.webmanifest', 'assets/app-icon.svg'];

export function appShell() {
  let outDir = 'dist';
  return {
    name: 'gym-app-shell',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    // After everything is written: the page joins the bundle last, and public/ is already copied.
    writeBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((file) => !file.endsWith('.map')).sort();
      if (!files.includes('index.html')) throw new Error('The build has no index.html to keep for use without a connection.');
      const worker = path.join(outDir, 'sw.js');
      const source = readFileSync(worker, 'utf8');
      if (!source.includes(SHELL_LINE)) throw new Error('public/sw.js has lost the line the build writes its files into.');
      const list = [...files, ...SHELL_EXTRAS];
      // A build without a commit to name it (made by hand) is named by its files.
      const build = process.env.VITE_APP_BUILD_ID || createHash('sha256').update(list.join('\n')).digest('hex').slice(0, 16);
      writeFileSync(worker, source.replace(SHELL_LINE, `const SHELL = ${JSON.stringify({ build, files: list })};`));
    },
  };
}

export default defineConfig({
  plugins: [react(), appShell()],
  base: '/gym-app/',
});

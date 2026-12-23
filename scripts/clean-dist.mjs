// Runs after `vite build`:
//  1. Removes macOS metadata files ("._*", ".DS_Store") from dist/ so they don't get uploaded.
//  2. Copies index.html to callback/index.html, so the Spotify login return address
//     (/callback) works even if the hidden .htaccess file didn't get uploaded.
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist', import.meta.url).pathname;

function clean(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name.startsWith('._') || name === '.DS_Store') rmSync(path, { force: true });
    else if (statSync(path).isDirectory()) clean(path);
  }
}

mkdirSync(join(dist, 'callback'), { recursive: true });
copyFileSync(join(dist, 'index.html'), join(dist, 'callback', 'index.html'));
clean(dist); // last, because copying on some drives creates new "._" files

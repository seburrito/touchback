// JSON fetching for the Node scripts, with a disk cache in .cache/http.
// A finished season never changes, so cached responses are kept until
// you delete the folder or pass { refresh: true }.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE_DIR = join(ROOT, '.cache', 'http');

function cachePath(url) {
  const hash = createHash('sha1').update(url).digest('hex').slice(0, 16);
  const slug = url.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '_').slice(0, 80);
  return join(CACHE_DIR, `${slug}_${hash}.json`);
}

async function fetchWithRetry(url, tries = 4) {
  let lastError;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
    lastError.message += ' (behind a proxy? run with NODE_USE_ENV_PROXY=1)';
  }
  throw lastError;
}

export function createFetchJson({ refresh = false, cache = true } = {}) {
  return async function fetchJson(url) {
    const file = cachePath(url);
    if (cache && !refresh) {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch {
        // not cached yet
      }
    }
    const data = await fetchWithRetry(url);
    if (cache) {
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(file, JSON.stringify(data));
    }
    return data;
  };
}

export { ROOT };

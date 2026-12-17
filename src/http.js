// Cached, rate limited, retrying JSON fetcher.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400_000;

export function createClient({ cacheDir, fetchImpl = fetch, gaps = {} }) {
  const next = new Map(); // host -> earliest time of the next request
  const gap = { 'api.tvmaze.com': 550, 'en.wikipedia.org': 200, 'www.wikidata.org': 200, 'v3-cinemeta.strem.io': 60, 'api.themoviedb.org': 30, ...gaps };

  return async function getJson(url, { ttlDays = 1, headers = {} } = {}) {
    const key = createHash('sha1').update(url).digest('hex');
    const file = join(cacheDir, `${key}.json`);
    let stale;
    try {
      stale = JSON.parse(await readFile(file, 'utf8'));
      if (Date.now() - stale.at < ttlDays * DAY) return stale.body;
    } catch {}

    const host = new URL(url).host;
    let lastError;
    for (let attempt = 0; attempt < 5; attempt++) {
      const at = Math.max(Date.now(), next.get(host) || 0);
      next.set(host, at + (gap[host] || 0));
      await sleep(at - Date.now());
      try {
        const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(20_000) });
        if (res.status === 404) return null;
        if (res.ok) {
          const body = await res.json();
          await mkdir(cacheDir, { recursive: true });
          await writeFile(file, JSON.stringify({ at: Date.now(), body }));
          return body;
        }
        lastError = new Error(`HTTP ${res.status} from ${host}`);
        if (res.status === 429) await sleep(Number(res.headers?.get('retry-after') || 5) * 1000);
      } catch (e) {
        lastError = e;
      }
      await sleep((gap[host] || 0) * 2 ** attempt);
    }
    if (stale) return stale.body;
    throw lastError;
  };
}

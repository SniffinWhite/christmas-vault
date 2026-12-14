import { readFileSync, existsSync } from 'node:fs';

// Minimal .env loader (no dependencies).
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

export function loadConfig(env = process.env) {
  return {
    tmdbKey: env.TMDB_API_KEY || '',
    maxShows: Number(env.MAX_SHOWS || 2500),
    minShowWeight: Number(env.MIN_SHOW_WEIGHT || 60),
    languages: (env.LANGUAGES || 'English').split(',').map((s) => s.trim()),
    baseUrl: (env.BASE_URL || 'http://127.0.0.1:7000').replace(/\/+$/, ''),
    port: Number(env.PORT || 7000),
    outDir: env.OUT_DIR || 'dist',
    cacheDir: env.CACHE_DIR || '.cache',
    today: env.TODAY || new Date().toISOString().slice(0, 10),
    minMovies: Number(env.MIN_MOVIES ?? 200),
    minEpisodes: Number(env.MIN_EPISODES ?? 300),
    from: '1980-01-01',
    to: '2026-12-31',
  };
}

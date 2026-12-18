// Collects data and writes a complete static add-on into dist/.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { createClient } from './http.js';
import { findTitles, addWikidata, movieRecord, confirm } from './movies.js';
import { pickShows, scanShow } from './tvmaze.js';
import { tmdbMovies, tmdbEpisodes, mergeSeries } from './tmdb.js';
import { loadSnapshot, snapshotMovies, snapshotSeries } from './snapshot.js';
import { CATALOGS, buildCatalog, manifest, preview } from './catalogs.js';

const PAGE = 100;

async function pool(items, size, worker) {
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) await worker(items[i], i++);
  }));
}

export function dedupe(records) {
  const seen = new Set();
  return [...records]
    .sort((a, b) => b.popularity - a.popularity || String(a.id).localeCompare(String(b.id)))
    .filter((r) => {
      const keys = [r.id, `${r.type}|${r.name.toLowerCase().replace(/[^a-z0-9]/g, '')}|${r.year}`];
      if (keys.some((k) => seen.has(k))) return false;
      keys.forEach((k) => seen.add(k));
      return true;
    });
}

export async function build(cfg = loadConfig(), { fetchImpl, gaps, log = console.log, seedFile } = {}) {
  const getJson = createClient({ cacheDir: cfg.cacheDir, fetchImpl, gaps });
  const overrides = JSON.parse(await readFile('data/overrides.json', 'utf8'));
  const rejected = [];
  const records = [];
  let errors = 0;

  log('Finding movies and specials (Wikipedia, Wikidata, Cinemeta)...');
  const titles = await addWikidata(getJson, await findTitles(getJson, log));
  await pool(titles, 4, async (t) => {
    if (overrides.movies.block.includes(t.imdb)) return;
    try {
      const r = await movieRecord(getJson, t, cfg);
      if (r) records.push({ ...r, source: 'Wikipedia' });
    } catch {
      errors++;
    }
  });
  const checked = await confirm(getJson, records.splice(0));
  records.push(...checked.confirmed);
  for (const r of checked.rejected) rejected.push({ show: 'movie', name: `${r.name} (${r.year})`, id: r.id, reason: 'listed as a Christmas title, but its text never says Christmas' });
  // Manual additions by IMDb id.
  for (const imdb of overrides.movies.allow) {
    const r = await movieRecord(getJson, { imdb, categories: [], sitelinks: 0 }, cfg);
    if (r) records.push({ ...r, source: 'override', reason: 'allowed in overrides.json' });
  }
  log(`accepted ${records.length} movies/specials`);

  log('Scanning TV series (TVmaze)...');
  const shows = await pickShows(getJson, cfg, seedFile, log);
  log(`${shows.length} series to scan (first run is slow because of TVmaze's rate limit)`);
  await pool(shows, 1, async (show, i) => {
    try {
      // Spread cache expiry so daily builds refresh only part of the list.
      const ended = show.status === 'Ended';
      const result = await scanShow(getJson, show, cfg, overrides.episodes, (ended ? 30 : 5) + (show.id % 10));
      if (result.series) records.push(result.series);
      rejected.push(...result.rejected);
    } catch {
      errors++;
    }
    if (i && i % 200 === 0) log(`  ${i}/${shows.length}`);
  });
  const tmdbKey = process.env.TMDB_API_KEY;
  if (tmdbKey) {
    log('Searching TMDB for missing Christmas movies, specials and episodes...');
    try {
      const m = await tmdbMovies(getJson, tmdbKey, cfg, log);
      records.push(...m.records);
      rejected.push(...m.rejected);
      const e = await tmdbEpisodes(getJson, tmdbKey, cfg, log);
      const merged = mergeSeries(records, e.records);
      records.push(...merged.added);
      rejected.push(...e.rejected);
      log(`TMDB added ${m.records.length} movies/specials (before de-duplication), ${merged.added.length} new series, ${merged.addedEpisodes} episodes for existing series`);
    } catch (err) {
      log(`TMDB step failed, continuing without it: ${err.message}`);
    }
  } else log('No TMDB_API_KEY set; skipping TMDB.');

  const snap = loadSnapshot();
  if (snap) {
    try {
      const movies = await snapshotMovies(getJson, snap, cfg, log);
      records.push(...movies);
      const merged = mergeSeries(records, snapshotSeries(snap));
      records.push(...merged.added);
      log(`TVDB snapshot (${snap.taken}) added ${movies.length} movies/specials before de-duplication, ${merged.added.length} new series, ${merged.addedEpisodes} episodes for existing series`);
    } catch (err) {
      log(`TVDB snapshot step failed, continuing without it: ${err.message}`);
    }
  }

  if (errors > Math.max(5, (titles.length + shows.length) * 0.03)) throw new Error(`${errors} requests failed; not publishing a partial catalog`);

  const all = dedupe(records);
  const movies = all.filter((r) => r.type === 'movie').length;
  const episodes = all.reduce((n, r) => n + (r.videos?.length || 0), 0);
  if (movies < cfg.minMovies || episodes < cfg.minEpisodes)
    throw new Error(`Only ${movies} movies/specials and ${episodes} episodes found; refusing to publish (see MIN_MOVIES / MIN_EPISODES)`);

  await write(cfg, all, rejected);
  log(`Done: ${movies} movies/specials, ${episodes} Christmas episodes from ${all.length - movies} series -> ${cfg.outDir}/`);
  return { all, rejected };
}

async function write(cfg, records, rejected) {
  await rm(cfg.outDir, { recursive: true, force: true });
  const save = async (path, data) => {
    const file = join(cfg.outDir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, typeof data === 'string' ? data : JSON.stringify(data));
  };

  const built = CATALOGS.map((def) => ({ def, ...buildCatalog(def, records) }));
  await save('manifest.json', manifest(built, cfg.baseUrl));

  for (const { def, items, filters } of built) {
    for (const [genre, list] of [[null, items], ...filters]) {
      const dir = `catalog/${def.type}/${def.id}`;
      const g = genre && `genre=${genre}`;
      await save(genre ? `${dir}/${g}.json` : `${dir}.json`, { metas: list.slice(0, PAGE).map(preview) });
      // Nuvio asks for skip=<items received so far>, including once past the end.
      const skips = new Set();
      for (let s = PAGE; s < list.length; s += PAGE) skips.add(s);
      if (list.length) skips.add(list.length);
      for (const s of skips) await save(`${dir}/${g ? `${g}&` : ''}skip=${s}.json`, { metas: list.slice(s, s + PAGE).map(preview) });
    }
  }

  for (const r of records) {
    const meta = { ...preview(r), runtime: r.runtime, released: r.date ? `${r.date}T00:00:00.000Z` : undefined };
    if (r.type === 'series') meta.videos = r.videos.map(({ sourceId, reason, ...v }) => v).sort((a, b) => a.released.localeCompare(b.released));
    await save(`meta/${r.type}/${r.id}.json`, { meta });
  }

  await save('audit.json', records.map((r) => ({
    id: r.id, type: r.type, special: !!r.special, name: r.name, year: r.year, source: r.source, sourceId: r.sourceId, reason: r.reason,
    episodes: r.videos?.map((v) => ({ id: v.sourceId, title: v.title, aired: v.released.slice(0, 10), reason: v.reason })),
  })));

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const row = (cells) => `<tr>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`;
  const style = '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{font:14px system-ui;background:#0e2b1f;color:#f6efdc;margin:24px}h1,h2,a{color:#e3b84b}td{border-bottom:1px solid #ffffff22;padding:4px 10px;vertical-align:top}</style>';
  const included = records.flatMap((r) => (r.videos
    ? r.videos.map((v) => row([r.name, v.title, v.released.slice(0, 10), v.sourceId, v.reason]))
    : [row([r.special ? 'special' : 'movie', r.name, r.date, r.sourceId, r.reason])]));
  await save('report.html', `<!doctype html>${style}<title>Christmas Vault audit</title><h1>Audit</h1><h2>Included (${included.length})</h2><table>${included.join('')}</table><h2>Rejected near-misses (${rejected.length})</h2><table>${rejected.map((r) => row([r.show, r.name, r.id, r.reason])).join('')}</table>`);
  await save('index.html', `<!doctype html>${style}<title>Holiday Vault</title><img src="assets/logo.png" width="128" alt=""><h1>Holiday Vault</h1><p>Add this URL in Nuvio:</p><p><code>${esc(cfg.baseUrl)}/manifest.json</code></p><p><a href="report.html">Audit report</a></p><p>Metadata from <a href="https://www.wikipedia.org">Wikipedia</a>, <a href="https://www.wikidata.org">Wikidata</a>, Cinemeta and <a href="https://www.tvmaze.com">TVmaze</a>.</p>`);
  await save('.nojekyll', '');
  await cp('assets', join(cfg.outDir, 'assets'), { recursive: true });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  build().catch((e) => { console.error(`Build failed: ${e.message}`); process.exit(1); });
}

// Reads data/tvdb-snapshot.json (taken once from TheTVDB while the key was valid). No key needed here.
import { readFileSync, existsSync } from 'node:fs';
import { movieRecord } from './movies.js';
import { normName } from './tmdb.js';

export function loadSnapshot(file = 'data/tvdb-snapshot.json') {
  if (process.env.NO_SNAPSHOT || !existsSync(file)) return null;
  const snap = JSON.parse(readFileSync(file, 'utf8'));
  // Extra Retro Zone-only snapshots (taken the same way) are added on top.
  for (const extra of ['data/tvdb-snapshot-retro.json']) {
    if (existsSync(extra)) snap.retro = [...snap.retro, ...JSON.parse(readFileSync(extra, 'utf8')).retro];
  }
  return snap;
}

/** Retro Zone shows in the same shape retro.js uses; skips ones already picked in that folder. */
export function snapshotRetro(snap, existing) {
  const haveImdb = new Set();
  const haveName = new Set();
  for (const { show, folder } of existing) {
    if (show.externals?.imdb) haveImdb.add(`${show.externals.imdb}|${folder}`);
    haveName.add(`${normName(show.name)}|${folder}`);
  }
  const out = [];
  for (const r of snap?.retro || []) {
    if (haveImdb.has(`${r.imdb}|${r.folder}`) || haveName.has(`${normName(r.name)}|${r.folder}`)) continue;
    out.push({
      folder: r.folder,
      show: {
        id: `tv${r.imdb}`, name: r.name, premiered: r.premiered, ended: r.ended, type: r.type,
        image: r.poster ? { original: r.poster } : undefined, summary: r.summary, genres: r.genres, externals: { imdb: r.imdb },
        rating: { average: null }, weight: r.weight || 0,
      },
    });
  }
  return out;
}

/** Christmas series records (same shape as the TMDB ones). */
export function snapshotSeries(snap) {
  return (snap?.series || []).map((s) => {
    const id = `cvstv${s.tvdb}`;
    const videos = s.videos.filter((v) => v.season != null && v.episode != null).map((v) => ({
      id: `${s.imdb || id}:${v.season}:${v.episode}`, title: v.title, season: v.season, episode: v.episode,
      released: v.released, overview: v.overview, thumbnail: v.thumbnail, sourceId: v.sourceId, reason: v.reason,
    }));
    return { id, imdb: s.imdb, type: 'series', source: 'TVDB', sourceId: s.tvdb, name: s.name, year: s.year, showType: s.showType, genres: s.genres, overview: s.overview || '', poster: s.poster, popularity: s.popularity || 0, videos };
  }).filter((s) => s.videos.length && s.poster);
}

/** Christmas movies and specials by IMDb id; poster and synopsis come from Cinemeta like everything else. */
export async function snapshotMovies(getJson, snap, cfg, log = () => {}) {
  const out = [];
  for (const m of snap?.movies || []) {
    try {
      const r = await movieRecord(getJson, { imdb: m.imdb, categories: [], sitelinks: 0 }, cfg);
      if (r) out.push({ ...r, source: 'TVDB', popularity: 0, reason: m.reason });
    } catch { /* skip */ }
  }
  log(`TVDB snapshot movies resolved: ${out.length} of ${snap?.movies?.length || 0}`);
  return out;
}

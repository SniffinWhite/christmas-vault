// Retro Zone additions from TMDB (needs the TMDB_API_KEY secret). Adds 1990-2010 kids' and cartoon
// shows that TVmaze / Wikipedia missed. Only shows with an IMDb id are added, so the user's normal
// metadata and stream add-ons can open them.
import { tmdbApi, normName } from './tmdb.js';

const IMG = 'https://image.tmdb.org/t/p';
const KIDS = 10762, ANIM = 16;
const NOT_KIDS_SHOWS = new Set([99, 10763, 10767]); // documentary, news, talk
const GENRE = { Kids: 'Children', 'Action & Adventure': 'Adventure', 'Sci-Fi & Fantasy': 'Fantasy' };
// Networks to search directly in addition to the kids / animation genres (ids that do not match are ignored).
const NETWORKS = [13, 35, 54, 56, 80, 44, 281, 2, 19];

async function pages(api, q, max) {
  const out = [];
  for (let page = 1; page <= max; page++) {
    const d = await api('/discover/tv', { ...q, page }, 3);
    out.push(...(d?.results || []));
    if (!d || page >= d.total_pages) break;
  }
  return out;
}

/**
 * existing: iterable of {show, folder} already picked. folderFor: retro.js network rules.
 * Returns [{show, folder, via}] in the same shape retro.js uses (show is TVmaze-like).
 */
export async function tmdbRetroShows(getJson, key, cfg, existing, folderFor, log = () => {}) {
  const api = tmdbApi(getJson, key);
  const range = { 'first_air_date.gte': '1985-01-01', 'first_air_date.lte': '2010-12-31', with_original_language: 'en', sort_by: 'vote_count.desc' };
  const cand = new Map();
  const add = (list) => list.forEach((s) => cand.set(s.id, s));
  add(await pages(api, { ...range, with_genres: `${KIDS}|${ANIM}` }, 250));
  add(await pages(api, { ...range, with_networks: NETWORKS.join('|') }, 250));
  log(`TMDB retro candidates: ${cand.size}`);

  const haveImdb = new Set();
  const haveName = new Set();
  for (const { show, folder } of existing) {
    if (show.externals?.imdb) haveImdb.add(`${show.externals.imdb}|${folder}`);
    haveName.add(`${normName(show.name)}|${folder}`);
  }

  const out = [];
  const stats = { noImdb: 0, noFolder: 0, dup: 0, errors: 0 };
  let next = 0;
  const list = [...cand.values()].filter((s) => !(s.genre_ids || []).some((g) => NOT_KIDS_SHOWS.has(g)));
  const worker = async () => {
    while (next < list.length) {
      const s = list[next++];
      try {
        const d = await api(`/tv/${s.id}`, { append_to_response: 'external_ids' }, 20 + (s.id % 10));
        if (!d?.first_air_date) continue;
        if (d.first_air_date < '1985-01-01' || d.first_air_date > '2010-12-31') continue;
        if (d.first_air_date < '1990-01-01' && !(d.last_air_date >= '1990-01-01')) continue;
        const imdb = /^tt\d+$/.test(d.external_ids?.imdb_id || '') ? d.external_ids.imdb_id : null;
        if (!imdb) { stats.noImdb++; continue; }
        const genreNames = (d.genres || []).map((g) => GENRE[g.name] || g.name);
        if ((d.genres || []).some((g) => NOT_KIDS_SHOWS.has(g.id))) continue;
        const animated = genreNames.includes('Animation');
        const folders = new Set();
        for (const n of d.networks || []) {
          const f = folderFor({
            network: { name: n.name, country: { code: n.origin_country } },
            genres: genreNames.includes('Children') ? ['Children'] : [],
            type: animated ? 'Animation' : 'Scripted',
          });
          if (f) folders.add(f);
        }
        if (!folders.size) { stats.noFolder++; continue; }
        for (const folder of folders) {
          if (haveImdb.has(`${imdb}|${folder}`) || haveName.has(`${normName(d.name)}|${folder}`)) { stats.dup++; continue; }
          out.push({
            folder, via: 'TMDB',
            show: {
              id: `tm${d.id}`, name: d.name, premiered: d.first_air_date, ended: d.in_production ? undefined : d.last_air_date,
              type: animated ? 'Animation' : 'Scripted',
              image: d.poster_path ? { original: `${IMG}/w500${d.poster_path}` } : undefined,
              summary: d.overview, genres: genreNames, externals: { imdb },
              rating: { average: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null },
              weight: Math.min(100, Math.round((d.vote_count || 0) / 100)),
            },
          });
        }
      } catch {
        stats.errors++;
      }
      if (next % 300 === 0) log(`  TMDB retro ${next}/${list.length}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  log(`TMDB retro: ${out.length} new show/folder pairs (skipped: ${stats.dup} already present, ${stats.noImdb} without IMDb id, ${stats.noFolder} on other networks, ${stats.errors} failed lookups)`);
  return out;
}

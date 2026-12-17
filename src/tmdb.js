// TMDB source (needs the TMDB_API_KEY secret; never hardcoded, never logged).
// Adds Christmas movies/specials and Christmas episodes that Wikipedia and TVmaze miss.
// Everything still has to pass the same strict Christmas-evidence rules as the other sources.
import { titleEvidence, textEvidence, judgeEpisode } from './filter.js';
import { movieRecord, HEADERS } from './movies.js';

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';
const GENRE = { Kids: 'Children', 'Action & Adventure': 'Adventure', 'Sci-Fi & Fantasy': 'Fantasy' };
// Bonus material, not an episode.
const EXTRA = /\b(behind the (scenes|lens)|blu-?ray|disclaimer|idents?|deleted scenes?|making of|featurette|trailer|promo|interview|recap|prequel|sing-?along)\b/i;
const strip = (s) => String(s || '').trim();
export const normName = (s) => String(s).toLowerCase().replace(/&/g, 'and').replace(/^(the|a|an) /, '').replace(/[^a-z0-9]/g, '');

export function tmdbApi(getJson, key) {
  return (path, q = {}, ttlDays = 7) => {
    const u = new URL(API + path);
    u.searchParams.set('api_key', key);
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return getJson(u.toString(), { ttlDays, headers: HEADERS });
  };
}

const KEYWORD_NAME = /^(christmas|xmas|christmas special|christmas movie|christmas episode|christmas story|christmas carol|christmas spirit|christmas miracle|santa claus)$/i;

async function christmasKeywords(api) {
  const ids = new Set(['207317']);
  for (const query of ['christmas', 'christmas special', 'christmas episode', 'christmas movie', 'xmas', 'santa claus']) {
    const r = await api('/search/keyword', { query }, 30);
    for (const k of r?.results || []) if (KEYWORD_NAME.test(k.name)) ids.add(String(k.id));
  }
  return [...ids];
}

async function pages(api, path, q, max) {
  const out = [];
  for (let page = 1; page <= max; page++) {
    const d = await api(path, { ...q, page }, 3);
    out.push(...(d?.results || []));
    if (!d || page >= d.total_pages) break;
  }
  return out;
}

/** Movies and TV specials. Returns {records, rejected}. */
export async function tmdbMovies(getJson, key, cfg, log = () => {}) {
  const api = tmdbApi(getJson, key);
  const keywords = await christmasKeywords(api);
  log(`TMDB keywords: ${keywords.join(', ')}`);
  const cand = new Map();
  const add = (list) => list.forEach((m) => cand.set(m.id, m));
  add(await pages(api, '/discover/movie', {
    with_keywords: keywords.join('|'), with_original_language: 'en', include_adult: 'false',
    'primary_release_date.lte': cfg.today, sort_by: 'popularity.desc',
  }, 200));
  for (const [query, max] of [['christmas', 40], ['xmas', 10], ['santa claus', 10], ['yuletide', 3], ['nativity', 5], ['holiday special', 10]]) {
    add((await pages(api, '/search/movie', { query, include_adult: 'false' }, max)).filter((m) => m.original_language === 'en'));
  }
  log(`TMDB movie candidates: ${cand.size}`);

  const records = [];
  const rejected = [];
  for (const m of cand.values()) {
    const date = m.release_date;
    if (!date || date < cfg.from || date > cfg.today) continue;
    const inTitle = titleEvidence(m.title) || titleEvidence(m.original_title);
    const inText = textEvidence(m.overview);
    // A bare keyword tag is not enough: films like "Little Women" carry it for one scene.
    const reason = inTitle ? `title: "${inTitle}"` : inText.length ? `TMDB synopsis: "${inText[0]}"` : null;
    if (!reason) { rejected.push({ show: 'movie', name: `${m.title} (${date.slice(0, 4)})`, id: m.id, reason: 'TMDB Christmas tag, but title and synopsis show no Christmas story' }); continue; }
    try {
      const d = await api(`/movie/${m.id}`, {}, 30);
      if (!/^tt\d+$/.test(d?.imdb_id || '')) continue;
      const r = await movieRecord(getJson, { imdb: d.imdb_id, categories: [], sitelinks: 0, date }, cfg);
      if (!r) continue;
      records.push({ ...r, source: 'TMDB', sourceId: d.imdb_id, popularity: Math.min(60, Math.round((m.vote_count || 0) / 100)), reason: `${reason} (TMDB ${m.id})` });
    } catch {
      rejected.push({ show: 'movie', name: m.title, id: m.id, reason: 'lookup failed' });
    }
  }
  log(`TMDB movies accepted: ${records.length}`);
  return { records, rejected };
}

const mapGenres = (g = []) => g.map((x) => GENRE[x.name] || x.name);

/** Turn one TMDB show (with its seasons) into a series record, or null. */
export function seriesFromTmdb(show, cfg) {
  const imdb = /^tt\d+$/.test(show.external_ids?.imdb_id || '') ? show.external_ids.imdb_id : null;
  const id = `cvst${show.id}`;
  const videos = [];
  const rejected = [];
  for (const [k, season] of Object.entries(show)) {
    if (!k.startsWith('season/')) continue;
    for (const ep of season?.episodes || []) {
      const date = ep.air_date;
      if (!date || date < cfg.from || date > cfg.to || date > cfg.today) continue;
      if (EXTRA.test(ep.name)) continue;
      const v = judgeEpisode({ title: ep.name, summary: ep.overview, airdate: date, showName: show.name });
      if (!v.ok) {
        if (/christmas|x-?mas|santa/i.test(`${ep.name} ${ep.overview}`)) rejected.push({ show: show.name, name: ep.name, id: `tmdb${ep.id}`, reason: v.reason });
        continue;
      }
      videos.push({
        id: `${imdb || id}:${ep.season_number}:${ep.episode_number}`,
        title: ep.name,
        season: ep.season_number,
        episode: ep.episode_number,
        released: `${date}T00:00:00.000Z`,
        overview: strip(ep.overview) || undefined,
        thumbnail: ep.still_path ? `${IMG}/w300${ep.still_path}` : undefined,
        sourceId: `tmdb${ep.id}`,
        reason: v.reason,
      });
    }
  }
  if (!videos.length) return { series: null, rejected };
  const genres = mapGenres(show.genres);
  return {
    rejected,
    series: {
      id, imdb, type: 'series', source: 'TMDB', sourceId: show.id, name: show.name,
      year: Number(show.first_air_date?.slice(0, 4)) || Number(videos[0].released.slice(0, 4)),
      showType: show.type === 'Reality' ? 'Reality' : show.type === 'Scripted' ? 'Scripted' : genres.includes('Animation') ? 'Animation' : show.type,
      genres, overview: strip(show.overview),
      poster: show.poster_path ? `${IMG}/w500${show.poster_path}` : undefined,
      popularity: Math.min(100, Math.round((show.vote_count || 0) / 150)),
      videos,
    },
  };
}

/** Christmas episodes from TMDB shows. Returns {records, rejected}. */
export async function tmdbEpisodes(getJson, key, cfg, log = () => {}, { maxShows = 3200 } = {}) {
  const api = tmdbApi(getJson, key);
  const keywords = await christmasKeywords(api);
  const cand = new Map();
  const add = (list) => list.forEach((s) => cand.set(s.id, s));
  add(await pages(api, '/discover/tv', { with_keywords: keywords.join('|'), with_original_language: 'en', sort_by: 'popularity.desc' }, 100));
  add((await pages(api, '/search/tv', { query: 'christmas' }, 10)).filter((s) => s.original_language === 'en'));
  add(await pages(api, '/discover/tv', { with_original_language: 'en', sort_by: 'vote_count.desc', 'vote_count.gte': 15 }, Math.ceil(maxShows / 20)));
  const shows = [...cand.values()].slice(0, maxShows + 400);
  log(`TMDB shows to scan: ${shows.length}`);

  const records = [];
  const rejected = [];
  let errors = 0;
  let next = 0;
  const worker = async () => {
    while (next < shows.length) {
      const s = shows[next++];
      try {
        const base = await api(`/tv/${s.id}`, {}, s.id % 10 + 14);
        if (!base?.seasons?.length) continue;
        const full = { ...base };
        const nums = base.seasons.map((x) => x.season_number).sort((a, b) => a - b);
        for (let i = 0; i < nums.length; i += 20) {
          const part = await api(`/tv/${s.id}`, { append_to_response: `external_ids,${nums.slice(i, i + 20).map((n) => `season/${n}`).join(',')}` }, base.status === 'Ended' ? 30 : 5 + (s.id % 10));
          if (!part) continue;
          Object.assign(full, Object.fromEntries(Object.entries(part).filter(([k]) => k.startsWith('season/') || k === 'external_ids')));
        }
        const r = seriesFromTmdb(full, cfg);
        if (r.series) records.push(r.series);
        rejected.push(...r.rejected);
      } catch {
        errors++;
      }
      if (next % 250 === 0) log(`  TMDB ${next}/${shows.length}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  log(`TMDB: ${records.length} series with Christmas episodes (${errors} failed lookups)`);
  return { records, rejected, errors, scanned: shows.length };
}

/** Merge TMDB series into existing (TVmaze) ones by IMDb id or name+year; adds only missing episodes. */
export function mergeSeries(existing, incoming) {
  const byImdb = new Map(existing.filter((r) => r.type === 'series' && r.imdb).map((r) => [r.imdb, r]));
  const byName = new Map(existing.filter((r) => r.type === 'series').map((r) => [`${normName(r.name)}|${r.year}`, r]));
  const out = [];
  let addedEpisodes = 0;
  for (const s of incoming) {
    const home = (s.imdb && byImdb.get(s.imdb)) || byName.get(`${normName(s.name)}|${s.year}`);
    if (!home) { out.push(s); continue; }
    const ids = new Set(home.videos.map((v) => v.id));
    const keys = new Set(home.videos.map((v) => `${normName(v.title)}|${v.released.slice(0, 4)}`));
    for (const v of s.videos) {
      if (ids.has(v.id) || keys.has(`${normName(v.title)}|${v.released.slice(0, 4)}`)) continue;
      home.videos.push(v);
      addedEpisodes++;
    }
  }
  return { added: out, addedEpisodes };
}

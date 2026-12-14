const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';
const TITLE_QUERIES = ['christmas', 'xmas', 'santa claus', 'santa', 'nativity', 'yuletide', 'krampus', 'grinch', 'scrooge', 'mistletoe', 'jingle'];
const NETWORKS = /\b(NBC|CBS|ABC|FOX|PBS|BBC|ITV|HBO|Disney Channel|Nickelodeon|Cartoon Network|Hallmark|Lifetime|CTV|CBC|Channel 4|Netflix)\b/i;

export function tmdbApi(getJson, key) {
  const v4 = key.length > 40;
  return (path, params = {}, ttlDays = 1) => {
    const q = new URLSearchParams(params);
    if (!v4) q.set('api_key', key);
    return getJson(`${API}${path}?${q}`, { ttlDays, headers: v4 ? { Authorization: `Bearer ${key}` } : {} });
  };
}

async function paged(api, path, params, sink) {
  for (let page = 1; page <= 500; page++) {
    const data = await api(path, { ...params, page });
    for (const m of data?.results || []) sink(m);
    if (!data || page >= data.total_pages) break;
  }
}

/** Candidate ids: everything keyword-tagged (queried per year) plus title searches. */
export async function findCandidates(api, cfg, log = () => {}) {
  const ids = new Set();
  const inRange = (m) => !m.adult && m.release_date >= cfg.from && m.release_date <= cfg.to && m.release_date <= cfg.today;
  const add = (m) => inRange(m) && ids.add(m.id);

  const keywordIds = new Set([207317]); // "christmas"
  for (const name of ['christmas', 'santa claus', 'christmas eve', 'christmas horror']) {
    const found = await api('/search/keyword', { query: name }, 30);
    for (const k of found?.results || []) if (k.name.toLowerCase() === name) keywordIds.add(k.id);
  }
  for (let year = 1980; year <= Number(cfg.today.slice(0, 4)) && year <= 2026; year++) {
    await paged(api, '/discover/movie', {
      with_keywords: [...keywordIds].join('|'), include_adult: false,
      'primary_release_date.gte': `${year}-01-01`, 'primary_release_date.lte': `${year}-12-31`,
    }, add);
  }
  log(`keyword search: ${ids.size} candidates`);
  for (const query of TITLE_QUERIES) await paged(api, '/search/movie', { query, include_adult: false }, add);
  log(`with title searches: ${ids.size} candidates`);
  return [...ids];
}

/** Full details mapped to our record shape, or null when unusable. */
export async function movieRecord(api, id, cfg) {
  const d = await api(`/movie/${id}`, { append_to_response: 'keywords,external_ids' }, 30);
  if (!d || d.adult || !d.title) return null;
  const date = d.release_date;
  if (!date || date < cfg.from || date > cfg.to || date > cfg.today) return null;
  if (!d.poster_path || !d.overview) return null; // nothing to verify or show
  const genres = (d.genres || []).map((g) => g.name);
  const imdb = d.imdb_id || d.external_ids?.imdb_id;
  const runtime = d.runtime || 0;
  return {
    id: /^tt\d+$/.test(imdb || '') ? imdb : `cvm${d.id}`,
    sourceId: d.id,
    source: 'TMDB',
    type: 'movie',
    // A short standalone programme is treated as a special, not a feature film.
    special: runtime > 0 && runtime <= 70,
    name: d.title,
    date,
    year: Number(date.slice(0, 4)),
    genres,
    keywords: (d.keywords?.keywords || []).map((k) => k.name),
    overview: d.overview,
    poster: `${IMG}/w500${d.poster_path}`,
    background: d.backdrop_path ? `${IMG}/w1280${d.backdrop_path}` : undefined,
    runtime: runtime ? `${runtime} min` : undefined,
    rating: d.vote_count >= 10 ? d.vote_average.toFixed(1) : undefined,
    votes: d.vote_count || 0,
    popularity: d.popularity || 0,
    network: (d.production_companies || []).some((c) => NETWORKS.test(c.name)),
  };
}

// Research only: how many Christmas-keyword titles TMDB knows that the live addon lacks.
// Key comes from the TMDB_API_KEY secret; never hardcoded or logged.
const KEY = process.env.TMDB_API_KEY;
if (!KEY) { console.log('RESTMDB no TMDB_API_KEY secret set'); process.exit(0); }
const norm = (s) => String(s).toLowerCase().replace(/&/g, 'and').replace(/^the /, '').replace(/[^a-z0-9]+/g, ' ').trim();
const get = async (p, q = {}) => {
  const u = new URL('https://api.themoviedb.org/3' + p);
  u.searchParams.set('api_key', KEY);
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u);
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500)); continue; }
    if (!r.ok) throw new Error(p + ' ' + r.status);
    return r.json();
  }
};
const live = await (await fetch('https://sniffinwhite.github.io/christmas-vault/audit.json')).json();
const have = new Set(live.map((r) => norm(r.name || r.title || '')));
const kw = await get('/search/keyword', { query: 'christmas' });
console.log('RESTMDB keywords:', kw.results.slice(0, 8).map((k) => `${k.id}=${k.name}`).join(' | '));
for (const type of ['movie', 'tv']) {
  const all = [];
  for (let page = 1; page <= 60; page++) {
    const d = await get(`/discover/${type}`, { with_keywords: '207317', page, sort_by: 'popularity.desc' });
    all.push(...d.results);
    if (page >= d.total_pages) break;
  }
  const missing = all.filter((x) => !have.has(norm(x.title || x.name)));
  console.log(`RESTMDB ${type}: ${all.length} with Christmas keyword, ${missing.length} not in live addon`);
  console.log(`RESTMDBMISSING ${type}: ` + missing.slice(0, 120).map((x) => `${x.title || x.name} (${(x.release_date || x.first_air_date || '').slice(0, 4)})`).join('; '));
}

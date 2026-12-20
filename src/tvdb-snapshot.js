// One-off snapshot from TheTVDB v4 (key from the TVDB_API_KEY secret; it expires, so the result is saved to
// data/tvdb-snapshot.json and the normal builds read that file and never need the key).
import { writeFileSync } from 'node:fs';
import { judgeEpisode, titleEvidence, textEvidence } from './filter.js';
import { folderFor } from './retro.js';

const KEY = process.env.TVDB_API_KEY;
if (!KEY) { console.log('TVDBSNAP no TVDB_API_KEY'); process.exit(0); }
const B = 'https://api4.thetvdb.com/v4';
const TODAY = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const body = { apikey: KEY };
if (process.env.TVDB_PIN) body.pin = process.env.TVDB_PIN;
const token = (await (await fetch(`${B}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()).data?.token;
if (!token) { console.log('TVDBSNAP login failed'); process.exit(1); }

let last = 0;
async function get(path) {
  for (let a = 0; a < 5; a++) {
    const wait = Math.max(0, last + 25 - Date.now());
    last = Date.now() + wait;
    await sleep(wait);
    try {
      const r = await fetch(B + path, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
      if (r.status === 429 || r.status >= 500) await sleep(2000 * (a + 1));
      else return null;
    } catch { await sleep(1000 * (a + 1)); }
  }
  return null;
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

// 1. Every series (500 per page).
const all = [];
for (let page = 0; page < 400; page++) {
  const r = await get(`/series?page=${page}`);
  if (!r?.data?.length) break;
  for (const s of r.data) all.push({ id: s.id, name: s.name, first: s.firstAired, last: s.lastAired, score: s.score || 0, lang: s.originalLanguage, overview: s.overview, image: s.image, status: s.status?.name });
  if (!r.links?.next) break;
}
console.log(`TVDBSNAP series in TVDB: ${all.length}`);

const country = { usa: 'US', can: 'CA', gbr: 'GB', aus: 'AU' };
const ext = async (id) => (await get(`/series/${id}/extended?short=true`))?.data;
const imdbOf = (d) => (d?.remoteIds || []).find((x) => x.sourceName === 'IMDB' && /^tt\d+$/.test(x.id))?.id || null;
const poster = (d) => (d?.image ? (d.image.startsWith('http') ? d.image : `https://artworks.thetvdb.com${d.image}`) : undefined);

// 2. Retro Zone: English-language shows 1985-2010, folder by original network.
const retroCand = all.filter((s) => s.lang === 'eng' && s.first >= '1985-01-01' && s.first <= '2010-12-31' && (s.first >= '1990-01-01' || s.last >= '1990-01-01'))
  .sort((a, b) => b.score - a.score).slice(0, Number(process.env.RETRO_CAP || 9000));
console.log(`TVDBSNAP retro candidates: ${retroCand.length}`);
const retro = [];
await pool(retroCand, 8, async (s, k) => {
  const d = await ext(s.id);
  if (!d) return;
  const imdb = imdbOf(d);
  if (!imdb) return;
  const genres = (d.genres || []).map((g) => g.name);
  if (genres.some((g) => /news|talk show|documentary|sport/i.test(g))) return;
  const animated = genres.includes('Animation');
  const nets = [d.originalNetwork, d.latestNetwork].filter(Boolean);
  const folders = new Set();
  for (const n of nets) {
    const f = folderFor({ network: { name: n.name, country: { code: country[n.country] || n.country } }, genres: genres.includes('Children') || genres.includes('Kids') ? ['Children'] : genres, type: animated ? 'Animation' : 'Scripted' });
    if (f) folders.add(f);
  }
  for (const folder of folders) retro.push({ folder, imdb, name: d.name, premiered: s.first, ended: s.status === 'Continuing' ? undefined : s.last, type: animated ? 'Animation' : 'Scripted', poster: poster(d), summary: d.overview || s.overview, genres, weight: Math.min(100, Math.round(s.score / 5000)) });
  if (k % 1000 === 0) console.log(`  retro ${k}/${retroCand.length}`);
});
console.log(`TVDBSNAP retro entries: ${retro.length}`);

const OUT = process.env.OUT_FILE || 'data/tvdb-snapshot.json';
if (process.env.ONLY_RETRO) {
  writeFileSync(OUT, JSON.stringify({ taken: TODAY, retro, series: [], movies: [] }));
  const per0 = {};
  for (const r of retro) per0[r.folder] = (per0[r.folder] || 0) + 1;
  console.log('TVDBSNAP retro per folder:', JSON.stringify(per0));
  process.exit(0);
}

// 3. Christmas episodes: scan the most popular series.
const xmasCand = all.filter((s) => s.first >= '1975-01-01' && s.first <= TODAY && (!s.lang || s.lang === 'eng')).sort((a, b) => b.score - a.score).slice(0, 6000);
const series = [];
let scanned = 0;
await pool(xmasCand, 8, async (s) => {
  const videos = [];
  for (let page = 0; page < 12; page++) {
    const r = await get(`/series/${s.id}/episodes/default?page=${page}`);
    for (const e of r?.data?.episodes || []) {
      if (!e.aired || e.aired < '1980-01-01' || e.aired > TODAY) continue;
      if (/\b(behind the (scenes|lens)|blu-?ray|disclaimer|idents?|deleted scenes?|making of|featurette|trailer|promo|interview|recap|prequel|sing-?along)\b/i.test(e.name || '')) continue;
      const v = judgeEpisode({ title: e.name || '', summary: e.overview || '', airdate: e.aired, showName: s.name });
      if (v.ok) videos.push({ season: e.seasonNumber, episode: e.number, title: e.name, released: `${e.aired}T00:00:00.000Z`, overview: e.overview || undefined, thumbnail: e.image || undefined, sourceId: `tvdb${e.id}`, reason: v.reason });
    }
    if (!r?.links?.next) break;
  }
  if (++scanned % 1000 === 0) console.log(`  xmas ${scanned}/${xmasCand.length}`);
  if (!videos.length) return;
  const d = await ext(s.id);
  const genres = (d?.genres || []).map((g) => g.name === 'Kids' ? 'Children' : g.name);
  series.push({ tvdb: s.id, imdb: imdbOf(d), name: s.name, year: Number(s.first.slice(0, 4)), genres, overview: s.overview || d?.overview, poster: poster(d) || poster(s), popularity: Math.min(100, Math.round(s.score / 5000)), showType: genres.includes('Animation') ? 'Animation' : 'Scripted', videos });
});
console.log(`TVDBSNAP series with Christmas episodes: ${series.length}, episodes: ${series.reduce((n, s) => n + s.videos.length, 0)}`);

// 4. Christmas movies/specials from TVDB lists and search.
const movieIds = new Set();
const seriesIds = new Set();
for (const q of ['christmas', 'xmas', 'holiday special', 'santa']) {
  for (let off = 0; off < 300; off += 50) {
    const r = await get(`/search?query=${encodeURIComponent(q)}&type=movie&limit=50&offset=${off}`);
    for (const m of r?.data || []) movieIds.add(Number(m.tvdb_id));
    if ((r?.data?.length || 0) < 50) break;
  }
  for (let off = 0; off < 200; off += 50) {
    const r = await get(`/search?query=${encodeURIComponent(q)}&type=list&limit=50&offset=${off}`);
    for (const l of r?.data || []) {
      if (!/christmas|xmas|holiday|santa|winter/i.test(l.name || '')) continue;
      const x = await get(`/lists/${l.tvdb_id}/extended`);
      for (const e of x?.data?.entities || []) if (e.movieId) movieIds.add(e.movieId);
    }
    if ((r?.data?.length || 0) < 50) break;
  }
}
const movies = [];
await pool([...movieIds], 8, async (id) => {
  const d = (await get(`/movies/${id}/extended?short=true`))?.data;
  const imdb = (d?.remoteIds || []).find((x) => x.sourceName === 'IMDB' && /^tt\d+$/.test(x.id))?.id;
  if (!d || !imdb) return;
  const overview = d.translations?.overviewTranslations?.find?.((t) => t.language === 'eng')?.overview || d.overview || '';
  const why = titleEvidence(d.name) ? `title: "${titleEvidence(d.name)}"` : textEvidence(overview).length ? `TVDB synopsis: "${textEvidence(overview)[0]}"` : null;
  if (why) movies.push({ imdb, name: d.name, year: d.year, reason: `${why} (TVDB ${id})` });
});
console.log(`TVDBSNAP movie candidates: ${movieIds.size}, accepted with IMDb id: ${movies.length}`);

writeFileSync('data/tvdb-snapshot.json', JSON.stringify({ taken: TODAY, retro, series, movies }));
const per = {};
for (const r of retro) per[r.folder] = (per[r.folder] || 0) + 1;
console.log('TVDBSNAP retro per folder:', JSON.stringify(per));

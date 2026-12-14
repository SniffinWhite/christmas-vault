// Full build + HTTP server against a fake sources with deliberate traps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { build } from '../src/build.js';
import { loadConfig } from '../src/config.js';
import { createAddonServer } from '../src/server.js';
import { CATALOGS } from '../src/catalogs.js';

// [wikidata id, imdb number, name, date, genres, category, extra]
const mk = (n, name, date, genres, category, extra = {}) => ({ qid: `Q${n}`, imdb: `tt${String(n).padStart(7, '0')}`, name, date, genres, category, runtime: 100, links: 40 - n / 10, ...extra });
const FILMS = 'Category:Christmas films';
const SPECIALS = 'Category:Christmas television specials';
const MOVIES = [
  mk(1, 'Home Alone', '1990-11-16', ['Comedy', 'Family'], FILMS),
  mk(2, 'Krampus', '2015-11-26', ['Horror', 'Comedy'], 'Category:Christmas horror films'),
  mk(3, 'Love at Christmas', '2012-12-01', ['Romance'], FILMS),
  mk(4, 'Violent Night', '2022-11-30', ['Action'], FILMS),
  mk(5, 'Klaus', '2019-11-08', ['Animation', 'Family'], FILMS),
  mk(6, 'A Claymation Christmas Celebration', '1987-12-21', ['Animation', 'Family', 'Music'], SPECIALS, { runtime: 24 }),
  // Traps:
  mk(94, 'Cast Adrift', '2000-12-22', ['Romance'], FILMS),
  mk(91, 'A Charlie Brown Christmas', '1965-12-09', ['Animation'], SPECIALS),
  mk(92, 'Christmas 2027', '2027-12-01', ['Comedy'], FILMS),
  mk(93, 'Winter Wolves', '2001-01-10', ['Action'], 'Category:Winter films'),
];
const SHOWS = [
  { id: 10, name: 'The Simpsons', type: 'Animation', genres: ['Comedy', 'Family'], language: 'English', premiered: '1989-12-17', weight: 99, status: 'Running', externals: { imdb: 'tt0096697' }, image: { medium: 'https://x/s.jpg' }, summary: '<p>A family.</p>' },
  { id: 11, name: 'Plain Drama', type: 'Scripted', genres: ['Drama'], language: 'English', premiered: '2000-01-01', weight: 80, status: 'Ended', externals: {}, summary: '' },
];
const EPISODES = {
  10: [
    { id: 100, name: 'Simpsons Roasting on an Open Fire', season: 1, number: 1, type: 'regular', airdate: '1989-12-17', summary: 'Homer becomes a mall Santa to buy Christmas presents.' },
    { id: 101, name: 'Bart the Genius', season: 1, number: 2, type: 'regular', airdate: '1990-01-14', summary: 'Bart cheats on a test.' },
    { id: 102, name: 'Some December Episode', season: 1, number: 3, type: 'regular', airdate: '1990-12-13', summary: 'Lisa joins a band.' },
    { id: 103, name: 'Christmas Short', season: 2, number: null, type: 'significant_special', airdate: '1991-12-20', summary: '' },
    { id: 104, name: 'Christmas Far Future', season: 40, number: 1, type: 'regular', airdate: '2027-12-12', summary: '' },
  ],
  11: [{ id: 110, name: 'Pilot', season: 1, number: 1, type: 'regular', airdate: '2000-12-01', summary: 'A lawyer starts a job.' }],
};

async function fakeFetch(url) {
  const u = new URL(url);
  const p = u.pathname;
  let body = null;
  let m;
  if (u.host === 'en.wikipedia.org' && u.searchParams.get('prop') === 'extracts') {
    body = { query: { pages: u.searchParams.get('titles').split('|').map((title) => ({ title, extract: title === 'Cast Adrift' ? 'A survival drama.' : 'A Christmas film.' })) } };
  } else if (u.host === 'en.wikipedia.org') {
    const cat = u.searchParams.get('gcmtitle');
    const pages = MOVIES.filter((x) => x.category === cat).map((x) => ({ ns: 0, title: x.name, pageprops: { wikibase_item: x.qid } }));
    // Sub-categories: one that must be followed, one unrelated one that must not be.
    if (cat === FILMS) pages.push({ ns: 14, title: 'Category:Christmas horror films' }, { ns: 14, title: 'Category:Winter films' });
    body = { query: { pages } };
  } else if (u.host === 'www.wikidata.org') {
    body = { entities: Object.fromEntries(u.searchParams.get('ids').split('|').map((q) => {
      const x = MOVIES.find((m) => m.qid === q);
      const claim = (value) => [{ mainsnak: { datavalue: { value } } }];
      return [q, { claims: { P345: claim(x.imdb), P577: claim({ time: `+${x.date}T00:00:00Z` }) }, sitelinks: Object.fromEntries(Array.from({ length: Math.round(x.links) }, (_, i) => [i, {}])) }];
    })) };
  } else if (u.host === 'v3-cinemeta.strem.io') {
    const x = MOVIES.find((v) => p.endsWith(`${v.imdb}.json`));
    body = x && { meta: { name: x.name, poster: 'https://x/p.jpg', description: 'Synopsis.', genres: x.genres, runtime: `${x.runtime} min`, imdbRating: '7.0' } };
  }
  else if (p === '/singlesearch/shows') body = SHOWS.find((s) => s.name === u.searchParams.get('q'));
  else if (p === '/search/shows') body = [];
  else if (p === '/shows') body = u.searchParams.get('page') === '0' ? SHOWS : null;
  else if ((m = p.match(/^\/shows\/(\d+)\/episodes$/))) body = EPISODES[m[1]];
  return { ok: !!body, status: body ? 200 : 404, json: async () => body, headers: new Map() };
}

test('build, serve and check every catalog', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const seedFile = join(dir, 'shows.txt');
  await writeFile(seedFile, 'The Simpsons\n');
  const cfg = loadConfig({ OUT_DIR: join(dir, 'dist'), CACHE_DIR: join(dir, 'cache'), TODAY: '2026-12-14', MIN_MOVIES: '1', MIN_EPISODES: '1' });
  await build(cfg, { fetchImpl: fakeFetch, gaps: { 'api.tvmaze.com': 0, 'en.wikipedia.org': 0, 'www.wikidata.org': 0, 'v3-cinemeta.strem.io': 0 }, log: () => {}, seedFile });

  const server = createAddonServer(cfg.outDir);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path) => {
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    return res.json();
  };
  const names = async (path) => (await get(path)).metas.map((x) => x.name);

  const manifest = await get('/manifest.json');
  assert.equal(manifest.name, 'Christmas Vault');
  assert.equal(manifest.catalogs.length, CATALOGS.length);

  const everything = [];
  for (const c of manifest.catalogs) {
    const list = await names(`/catalog/${c.type}/${c.id}.json`);
    assert.ok(list.length, `${c.id} is empty`);
    assert.equal(new Set(list).size, list.length, `${c.id} has duplicates`);
    everything.push(...list);
    // Every advertised filter must resolve, including the request Nuvio makes past the end.
    for (const g of c.extra[0].options) {
      const n = await names(`/catalog/${c.type}/${c.id}/genre=${encodeURIComponent(g)}.json`);
      assert.ok(n.length);
      assert.deepEqual(await names(`/catalog/${c.type}/${c.id}/genre=${encodeURIComponent(g)}&skip=${n.length}.json`), []);
    }
  }
  for (const bad of ['Cast Adrift', 'Charlie Brown', '2027', 'Winter Wolves', 'Plain Drama'])
    assert.ok(!everything.some((n) => n.includes(bad)), `${bad} leaked into a catalog`);

  assert.deepEqual(await names('/catalog/movie/cv-horror.json'), ['Krampus']);
  assert.deepEqual(await names('/catalog/movie/cv-specials.json'), ['A Claymation Christmas Celebration']);
  assert.ok(!(await names('/catalog/movie/cv-movies.json')).includes('A Claymation Christmas Celebration'));

  const { meta } = await get('/meta/series/cvs10.json');
  assert.deepEqual(meta.videos.map((v) => v.title), ['Simpsons Roasting on an Open Fire', 'Christmas Short']);
  assert.equal(meta.videos[0].id, 'tt0096697:1:1');
  assert.equal(meta.videos[1].season, 0);
  assert.equal((await get('/meta/movie/tt0000001.json')).meta.name, 'Home Alone');
  assert.equal((await fetch(`${base}/meta/series/tt0096697.json`)).status, 404);
  assert.equal((await fetch(`${base}/%2e%2e%2fpackage.json`)).status, 400);

  await new Promise((resolve, reject) => execFile('node', ['src/verify.js', cfg.outDir], (e, out) => (e ? reject(new Error(out + e.message)) : resolve())));
});

test('refuses to publish when the sources return nothing', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const seedFile = join(dir, 'shows.txt');
  await writeFile(seedFile, '');
  const empty = async () => ({ ok: false, status: 404, headers: new Map() });
  const cfg = loadConfig({ OUT_DIR: join(dir, 'dist'), CACHE_DIR: join(dir, 'cache') });
  await assert.rejects(build(cfg, { fetchImpl: empty, gaps: { 'api.tvmaze.com': 0, 'en.wikipedia.org': 0 }, log: () => {}, seedFile }), /refusing to publish/);
});

// Full build + HTTP server against a fake TMDB/TVmaze with deliberate traps.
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

const G = { Comedy: 35, Family: 10751, Horror: 27, Romance: 10749, Animation: 16, Action: 28, Music: 10402 };
const mk = (id, title, date, overview, genres, extra = {}) => ({
  id, title, release_date: date, overview, genres: genres.map((name) => ({ id: G[name], name })), poster_path: '/p.jpg', adult: false,
  imdb_id: `tt${String(id).padStart(7, '0')}`, runtime: 100, vote_count: 500, vote_average: 7, popularity: 50 - id / 100,
  keywords: { keywords: [{ name: 'christmas' }] }, ...extra,
});
const MOVIES = [
  mk(1, 'Home Alone', '1990-11-16', 'A boy is left behind on Christmas vacation.', ['Comedy', 'Family']),
  mk(2, 'Krampus', '2015-11-26', 'A boy who has a bad Christmas summons a demon.', ['Horror', 'Comedy']),
  mk(3, 'Love at Christmas', '2012-12-01', 'Two strangers fall in love.', ['Romance']),
  mk(4, 'Violent Night', '2022-11-30', 'Santa Claus fights mercenaries on Christmas Eve.', ['Action']),
  mk(5, 'Klaus', '2019-11-08', 'A postman and Santa Claus deliver toys.', ['Animation', 'Family']),
  mk(6, 'A Claymation Christmas Celebration', '1987-12-21', 'Dinosaurs host a Christmas variety show with musical numbers.', ['Animation', 'Family', 'Music'], { runtime: 24, production_companies: [{ name: 'CBS' }] }),
  // Traps:
  mk(90, "Harry Potter and the Philosopher's Stone", '2001-11-16', 'A boy learns he is a wizard.', ['Family']),
  mk(91, 'A Charlie Brown Christmas', '1965-12-09', 'Christmas with the Peanuts gang.', ['Animation']),
  mk(92, 'Christmas 2027', '2027-12-01', 'A future Christmas.', ['Comedy']),
  mk(93, 'Winter Wolves', '2001-01-10', 'Wolves survive a harsh winter.', ['Action'], { keywords: { keywords: [] } }),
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
  if (p === '/3/search/keyword') body = { results: [] };
  else if (p === '/3/discover/movie') {
    const year = u.searchParams.get('primary_release_date.gte').slice(0, 4);
    body = { total_pages: 1, results: MOVIES.filter((x) => x.release_date.startsWith(year) && x.id !== 93) };
  } else if (p === '/3/search/movie') body = { total_pages: 1, results: MOVIES };
  else if ((m = p.match(/^\/3\/movie\/(\d+)$/))) body = MOVIES.find((x) => x.id === +m[1]);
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
  const cfg = loadConfig({ TMDB_API_KEY: 'test', OUT_DIR: join(dir, 'dist'), CACHE_DIR: join(dir, 'cache'), TODAY: '2026-12-14', MIN_MOVIES: '1', MIN_EPISODES: '1' });
  await build(cfg, { fetchImpl: fakeFetch, gaps: { 'api.tvmaze.com': 0, 'api.themoviedb.org': 0 }, log: () => {}, seedFile });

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
  for (const bad of ['Harry Potter', 'Charlie Brown', '2027', 'Winter Wolves', 'Plain Drama'])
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

test('refuses to build without a key or with too few results', async () => {
  await assert.rejects(build(loadConfig({})), /TMDB_API_KEY/);
});

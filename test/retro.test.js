import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRetro } from '../src/retro.js';
import { loadConfig } from '../src/config.js';

const show = (id, name, net, type, premiered, extra = {}) => ({
  id, name, type, premiered, language: 'English', weight: 100 - id, genres: ['Comedy'], image: { medium: 'https://x/p.jpg' },
  externals: { imdb: `tt${id}000` }, network: { name: net, country: { code: 'US' } }, ...extra,
});
const SHOWS = [
  show(1, 'iCarly', 'Nickelodeon', 'Scripted', '2007-09-08'),
  show(2, 'Rugrats', 'Nickelodeon', 'Animation', '1991-08-11'),
  show(3, 'Kim Possible', 'Disney Channel', 'Animation', '2002-06-07'),
  show(4, 'Fries With That', 'YTV', 'Scripted', '2004-01-01', { externals: {}, network: { name: 'YTV', country: { code: 'CA' } } }),
  show(8, 'Aqua Teen Clone', 'Adult Swim', 'Animation', '2001-09-09'),
  show(9, 'Teletoon Clone', 'Teletoon', 'Animation', '2003-01-01', { network: { name: 'Teletoon', country: { code: 'CA' } } }),
  show(10, 'Fox Kids Clone', 'FOX', 'Animation', '1995-01-01', { genres: ['Children'] }),
  show(14, 'Old Runner', 'Nickelodeon', 'Animation', '1987-01-01', { ended: null, image: null, language: null }),
  show(15, 'Old Ended', 'Nickelodeon', 'Animation', '1986-01-01', { ended: '1989-06-01' }),
  show(16, 'Glee Clone', 'Family Channel', 'Scripted', '2009-01-01', { network: { name: 'Family Channel', country: { code: 'CA' } } }),
  show(12, 'Fox Adult Clone', 'FOX', 'Animation', '1995-01-01'),
  show(13, 'Tele Clone', 'Télé Toon', 'Animation', '2003-01-01', { network: { name: 'Télé Toon', country: { code: 'CA' } } }),
  show(11, 'Family Clone', 'Family Channel', 'Scripted', '2005-01-01', { genres: ['Children'], network: { name: 'Family Channel', country: { code: 'CA' } } }),
  show(5, 'Plain Clone', 'FOX', 'Animation', '1999-01-01'),
  show(6, 'Too Old', 'Nickelodeon', 'Animation', '1988-01-01', { ended: '1989-01-01' }),
  show(7, 'Too New', 'Nickelodeon', 'Animation', '2012-01-01'),
];

test('retro: folders, date range and collection file', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rr-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const body = u.pathname === '/shows' ? (u.searchParams.get('page') === '0' ? SHOWS : null) : [];
    return { ok: !!body, status: body ? 200 : 404, json: async () => body, headers: new Map() };
  };
  const cfg = loadConfig({ OUT_DIR: join(dir, 'dist'), CACHE_DIR: join(dir, 'cache') });
  const records = await buildRetro(cfg, { fetchImpl, gaps: { 'api.tvmaze.com': 0 }, log: () => {}, min: 1 });
  assert.deepEqual(records.map((r) => [r.meta.name, r.folder]).sort(), [
    ['Aqua Teen Clone', 'adult-swim'], ['Family Clone', 'disney'], ['Fox Kids Clone', 'fox-kids'], ['Fries With That', 'ytv'],
    ['Kim Possible', 'disney'], ['Old Runner', 'nickelodeon'], ['Rugrats', 'nickelodeon'], ['Tele Clone', 'teletoon'], ['Teletoon Clone', 'teletoon'], ['iCarly', 'nickelodeon'],
  ].sort());
  const read = async (p) => JSON.parse(await readFile(join(cfg.outDir, 'retro', p), 'utf8'));
  const manifest = await read('manifest.json');
  const [collection] = await read('collection.json');
  assert.deepEqual(collection.folders.map((f) => f.sources[0].catalogId), manifest.catalogs.map((c) => c.id));
  assert.equal((await read('catalog/series/nickelodeon/genre=Live Action.json')).metas.length, 1);
  assert.equal((await read('meta/series/cvr4.json')).meta.name, 'Fries With That');
});

test('retro: one show can sit in two network folders', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rr-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const chowder = show(30, 'Chowder', 'Cartoon Network', 'Animation', '2007-11-02');
  const page = (rows) => `<table class="wikitable"><tr><th>Title</th><th>Premiere date</th><th>Finale date</th></tr>${rows}</table>`;
  const html = page('<tr><td>Chowder</td><td>November 2, 2007</td><td>August 7, 2010</td></tr>');
  const fetchImpl = async (url) => {
    const u = new URL(url);
    let body = [];
    if (u.hostname === 'en.wikipedia.org') body = { parse: { title: u.searchParams.get('page'), text: u.searchParams.get('page').includes('Nickelodeon') ? '' : html } };
    else if (u.pathname === '/shows') body = u.searchParams.get('page') === '0' ? [chowder, ...SHOWS.slice(0, 3)] : null;
    else if (u.pathname === '/search/shows') body = [{ show: chowder }];
    return { ok: !!body, status: body ? 200 : 404, json: async () => body, headers: new Map() };
  };
  const cfg = loadConfig({ OUT_DIR: join(dir, 'dist'), CACHE_DIR: join(dir, 'cache') });
  const records = await buildRetro(cfg, { fetchImpl, gaps: { 'api.tvmaze.com': 0, 'en.wikipedia.org': 0 }, log: () => {}, min: 1, wiki: true, reviewDir: join(dir, 'review') });
  assert.deepEqual(records.filter((r) => r.meta.name === 'Chowder').map((r) => r.folder).sort(), ['adult-swim', 'cartoon-network', 'disney', 'fox-kids', 'kids-wb', 'saturday', 'teletoon', 'ytv']);
  assert.ok(records.some((r) => r.meta.name === 'iCarly' && r.folder === 'nickelodeon'), 'existing shows are kept when Wikipedia lists are added');
});

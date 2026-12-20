// Retro Zone: cartoons and live-action kids' shows that premiered 1990-2010 (TVmaze, no key).
import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { createClient } from './http.js';
import { loadSnapshot, snapshotRetro } from './snapshot.js';
import { tmdbRetroShows, tmdbMatchEntries } from './tmdb-retro.js';
import { SOURCES, fetchEntries, inWindow, matchShows, norm } from './wikilists.js';

const API = 'https://api.tvmaze.com';
const ADDON_ID = 'community.retrorewind';
const FROM = '1990-01-01';
const EARLIEST = '1985-01-01'; // shows that began earlier but were still on air in 1990+
const TO = '2010-12-31';

export const FOLDERS = [
  { id: 'nickelodeon', name: 'Nickelodeon', color: '#ff7a1a', line2: '' },
  { id: 'disney', name: 'Disney / Family Channel', color: '#3d7bff', line2: '' },
  { id: 'cartoon-network', name: 'Cartoon Network', color: '#19c8d8', line2: 'NETWORK' },
  { id: 'adult-swim', name: 'Adult Swim', color: '#7a7a7a', line2: 'SWIM' },
  { id: 'fox-kids', name: 'Fox Kids', color: '#ffd400', line2: 'KIDS' },
  { id: 'kids-wb', name: "Kids' WB", color: '#2a5bd7', line2: "KIDS' WB" },
  { id: 'saturday', name: 'Saturday Morning', color: '#ff4f8b', line2: 'MORNING' },
  { id: 'pbs', name: 'PBS Kids', color: '#3fcf6a', line2: 'KIDS' },
  { id: 'teletoon', name: 'Teletoon', color: '#b24cff', line2: '' },
  { id: 'ytv', name: 'YTV', color: '#ff9f1c', line2: '' },
  { id: 'treehouse', name: 'Treehouse TV', color: '#4cc16a', line2: 'TV' },
  { id: 'boomerang', name: 'Boomerang', color: '#3ac3ff', line2: '' },
];

/** Which network folder a TVmaze show belongs in, or null. Rules are checked in order. */
export function folderFor(show) {
  const net = show.network?.name || show.webChannel?.name || '';
  const country = show.network?.country?.code || show.webChannel?.country?.code;
  const kids = show.genres?.includes('Children');
  if (/^(nickelodeon|nick jr|nicktoons|teennick|the n$|nick at nite)/i.test(net)) return 'nickelodeon';
  if (/^(disney channel|disney xd|disney junior|playhouse disney|toon disney|disney)/i.test(net)) return 'disney';
  if (/^(jetix|fox kids|fox family|fox box|4kids)/i.test(net)) return 'fox-kids';
  if (/^adult swim/i.test(net)) return 'adult-swim';
  if (/^cartoon network/i.test(net)) return 'cartoon-network';
  if (/^boomerang/i.test(net)) return 'boomerang';
  if (/^(kids'? wb|the wb)/i.test(net)) return kids || show.type === 'Animation' ? 'kids-wb' : null;
  if (/^pbs/i.test(net)) return kids ? 'pbs' : null;
  if (country === 'CA') {
    if (/^t[eé]l[eé][ -]?toon/i.test(net)) return 'teletoon';
    // Family Channel also airs adult US shows (e.g. Glee), so it needs a kids/family tag.
    if (/^family( channel)?$/i.test(net)) return kids || show.type === 'Animation' || show.genres?.includes('Family') ? 'disney' : null;
    if (/^ytv$/i.test(net)) return 'ytv';
    if (/^treehouse/i.test(net)) return 'treehouse';
    return null;
  }
  // Broadcast networks also air adult shows, so require TVmaze's Children genre.
  // TVmaze files the Fox Kids / Fox Box / 4Kids TV blocks under plain "FOX".
  if (country === 'US' && /^fox$/i.test(net)) return kids ? 'fox-kids' : null;
  if (country === 'US' && /^(abc|cbs|nbc|upn|the cw|syndication)$/i.test(net)) return kids ? 'saturday' : null;
  return null;
}

const kindOf = (r) => (r.type === 'Animation' ? 'Cartoons' : 'Live Action');

const strip = (s) => (s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
const eligible = (s, cfg) => s.premiered >= EARLIEST && s.premiered <= TO && (!s.ended || s.ended >= FROM || s.premiered >= FROM)
  && (!s.language || cfg.languages.includes(s.language))
  && !['News', 'Talk Show', 'Documentary', 'Sports', 'Award Show', 'Panel Show'].includes(s.type);

export async function buildRetro(cfg = loadConfig(), { fetchImpl, gaps, log = console.log, seedFile = 'data/retro-shows.txt', min = 150, wiki = false, reviewDir = 'review' } = {}) {
  const getJson = createClient({ cacheDir: cfg.cacheDir, fetchImpl, gaps });
  const shows = [];
  for (let page = 0; page < 1000; page++) {
    const batch = await getJson(`${API}/shows?page=${page}`, { ttlDays: 7 });
    if (!batch) break;
    shows.push(...batch.filter((s) => eligible(s, cfg)));
  }
  shows.sort((a, b) => b.weight - a.weight || a.id - b.id);

  const picked = new Map();
  for (const s of shows) {
    const folder = folderFor(s);
    if (folder) picked.set(`${s.id}:${folder}`, { show: s, folder });
  }
  const seeds = (await readFile(seedFile, 'utf8')).split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  for (const line of seeds) {
    const [name, folder] = line.split('|').map((x) => x.trim());
    let show = shows.find((s) => norm(s.name) === norm(name)); // most popular match first
    if (!show) {
      // Forced-in shows may lack a poster or language on TVmaze.
      const hit = await getJson(`${API}/singlesearch/shows?q=${encodeURIComponent(name)}`, { ttlDays: 30 });
      if (hit?.premiered >= EARLIEST && hit.premiered <= TO) show = hit;
    }
    if (show && FOLDERS.some((f) => f.id === folder)) {
      for (const k of [...picked.keys()]) if (k.startsWith(`${show.id}:`)) picked.delete(k); // a seed overrides the network guess
      picked.set(`${show.id}:${folder}`, { show, folder });
    }
    else log(`seed not found: ${name}`);
  }

  // Folders rebuilt from Wikipedia lists: ignore the TVmaze network guesses and seeds for them.
  const review = [];
  if (wiki) {
    const before = new Map(); // folder -> names present before the Wikipedia lists are applied
    for (const p of picked.values()) (before.get(p.folder) || before.set(p.folder, new Set()).get(p.folder)).add(p.show.name);
    for (const [id, p] of [...picked]) if (SOURCES[p.folder] && !SOURCES[p.folder].additive) picked.delete(id);
    for (const [folder, src] of Object.entries(SOURCES)) {
      log(`Wikipedia lists for ${folder}:`);
      const entries = await fetchEntries(getJson, src.pages, log, { items: src.items });
      const wanted = entries.filter(inWindow);
      const { matched, unmatched } = await matchShows(getJson, wanted, src.net);
      for (const { show } of matched) picked.set(`${show.id}:${folder}`, { show, folder });
      if (process.env.TMDB_API_KEY) {
        try {
          const have = new Set([...picked.values()].map((p) => `${p.show.externals?.imdb || p.show.id}|${p.folder}`));
          const extra = await tmdbMatchEntries(getJson, process.env.TMDB_API_KEY, unmatched, src.net, log);
          for (const { show, entry } of extra) {
            if (have.has(`${show.externals.imdb}|${folder}`)) continue;
            picked.set(`${show.id}:${folder}`, { show, folder });
            matched.push({ show, entry });
            unmatched.splice(unmatched.indexOf(entry), 1);
          }
        } catch (e) {
          log(`TMDB match failed for ${folder}: ${e.message}`);
        }
      }
      const after = new Set([...picked.values()].filter((p) => p.folder === folder).map((p) => p.show.name));
      const was = before.get(folder) || new Set();
      const added = [...after].filter((n) => !was.has(n)).sort();
      const removed = [...was].filter((n) => !after.has(n)).sort();
      review.push({ folder, former: entries.length, inWindow: wanted.length, matched: matched.length, added, removed, unmatched: unmatched.map((e) => `${e.title} (${e.from})`) });
      log(`CHANGE ${folder}: was ${was.size}, now ${after.size}, added ${added.length}, removed ${removed.length}`);
      log(`ADDED ${folder}: ${added.join('; ')}`);
      log(`REMOVED ${folder}: ${removed.join('; ')}`);
      log(`REVIEW ${folder}: ${entries.length} former entries, ${wanted.length} in 1990-2010, ${matched.length} matched on TVmaze, ${unmatched.length} not matched`);
      log(`UNMATCHED ${folder}: ${unmatched.map((e) => `${e.title} (${e.from})`).join('; ')}`);
    }
  }

  // TMDB: kids' and cartoon shows TVmaze and Wikipedia did not have.
  if (process.env.TMDB_API_KEY) {
    try {
      const added = await tmdbRetroShows(getJson, process.env.TMDB_API_KEY, cfg, [...picked.values()], folderFor, log);
      const byFolder = new Map();
      for (const a of added) {
        picked.set(`${a.show.id}:${a.folder}`, { show: a.show, folder: a.folder });
        (byFolder.get(a.folder) || byFolder.set(a.folder, []).get(a.folder)).push(a.show.name);
      }
      for (const [f, names] of byFolder) log(`TMDB ADDED ${f} (${names.length}): ${names.sort().join('; ')}`);
    } catch (e) {
      log(`TMDB retro step failed, continuing without it: ${e.message}`);
    }
  }

  // TVDB snapshot (taken while the key was valid; no key needed now).
  const snap = loadSnapshot();
  if (snap) {
    const added = snapshotRetro(snap, [...picked.values()]);
    const byFolder = new Map();
    for (const a of added) {
      picked.set(`${a.show.id}:${a.folder}`, { show: a.show, folder: a.folder });
      (byFolder.get(a.folder) || byFolder.set(a.folder, []).get(a.folder)).push(a.show.name);
    }
    for (const [f, names] of byFolder) log(`TVDB ADDED ${f} (${names.length}): ${names.sort().join('; ')}`);
  }

  // Wrong fits to drop, one name per line in data/retro-block.txt.
  // "Name" blocks a show everywhere; "Name | folder" only in that folder.
  const blockLines = (await readFile('data/retro-block.txt', 'utf8').catch(() => '')).split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split('|').map((x) => x.trim()));
  const blocked = new Set(blockLines.filter((b) => !b[1]).map((b) => norm(b[0])));
  const blockedIn = new Set(blockLines.filter((b) => b[1]).map((b) => `${norm(b[0])}|${b[1]}`));
  for (const [id, { show, folder }] of [...picked]) if (blocked.has(norm(show.name)) || blockedIn.has(`${norm(show.name)}|${folder}`)) picked.delete(id);

  const records = [];
  const seen = new Set();
  for (const { show, folder } of [...picked.values()].sort((a, b) => b.show.weight - a.show.weight || String(a.show.id).localeCompare(String(b.show.id)))) {
    const imdb = /^tt\d+$/.test(show.externals?.imdb || '') ? show.externals.imdb : null;
    // With an IMDb id the user's usual metadata and stream add-ons handle the full series.
    const id = imdb || `cvr${show.id}`;
    if (seen.has(`${id}|${folder}`)) continue; // a show may sit in more than one network folder
    seen.add(`${id}|${folder}`);
    records.push({
      folder, tvmaze: show.id, type: show.type,
      year: Math.max(1990, Number(show.premiered.slice(0, 4))),
      meta: {
        id, type: 'series', name: show.name,
        poster: show.image?.original || show.image?.medium,
        description: strip(show.summary) || undefined,
        genres: show.genres,
        releaseInfo: show.premiered.slice(0, 4),
        imdbRating: show.rating?.average ? String(show.rating.average) : undefined,
      },
    });
  }
  if (records.length < min) throw new Error(`Only ${records.length} shows found; not publishing Retro Zone`);

  const out = join(cfg.outDir, 'retro');
  const base = `${cfg.baseUrl}/retro`;
  const save = async (path, data) => {
    await mkdir(dirname(join(out, path)), { recursive: true });
    await writeFile(join(out, path), JSON.stringify(data));
  };

  const catalogs = [];
  for (const f of FOLDERS) {
    const items = records.filter((r) => r.folder === f.id);
    if (!items.length) continue;
    const filters = [['Cartoons', items.filter((r) => kindOf(r) === 'Cartoons')], ['Live Action', items.filter((r) => kindOf(r) === 'Live Action')], ['1990s', items.filter((r) => r.year < 2000)], ['2000s', items.filter((r) => r.year >= 2000)]];
    for (const y of [...new Set(items.map((r) => r.year))].sort((a, b) => b - a)) filters.push([String(y), items.filter((r) => r.year === y)]);
    const options = filters.filter(([, list]) => list.length);
    for (const [genre, list] of [[null, items], ...options]) {
      const dir = `catalog/series/${f.id}`;
      const g = genre && `genre=${genre}`;
      await save(genre ? `${dir}/${g}.json` : `${dir}.json`, { metas: list.slice(0, 100).map((r) => r.meta) });
      const skips = new Set([list.length]);
      for (let s = 100; s < list.length; s += 100) skips.add(s);
      for (const s of skips) await save(`${dir}/${g ? `${g}&` : ''}skip=${s}.json`, { metas: list.slice(s, s + 100).map((r) => r.meta) });
    }
    catalogs.push({ type: 'series', id: f.id, name: f.name, pageSize: 100, extra: [{ name: 'genre', options: options.map(([g]) => g) }, { name: 'skip' }] });
    log(`${f.name.padEnd(26)} ${String(items.length).padStart(4)}  ${items.slice(0, 6).map((r) => r.meta.name).join(' | ')}`);
  }

  // Shows without an IMDb id need their episode list from us.
  for (const r of records.filter((x) => x.meta.id.startsWith('cvr'))) {
    const episodes = (await getJson(`${API}/shows/${r.tvmaze}/episodes`, { ttlDays: 30 })) || [];
    await save(`meta/series/${r.meta.id}.json`, {
      meta: {
        ...r.meta,
        videos: episodes.filter((e) => e.number != null && e.airdate).map((e) => ({
          id: `${r.meta.id}:${e.season}:${e.number}`, title: e.name, season: e.season, episode: e.number,
          released: `${e.airdate}T00:00:00.000Z`, overview: strip(e.summary) || undefined, thumbnail: e.image?.medium,
        })),
      },
    });
  }

  await save('manifest.json', {
    id: ADDON_ID, version: '1.0.0', name: 'Retro Zone',
    description: "The #1 addon for all your retro and festive movies, TV shows and specials. Miss feeling like a kid? Sick of hunting for festive episodes and specials? This is the addon for you! Discovery only: no streams. Cartoons and kids' shows, 1990–2010, by network. Data from TVmaze, Wikipedia, TMDB and TheTVDB.",
    logo: `${base}/art/logo.png`,
    resources: ['catalog', { name: 'meta', types: ['series'], idPrefixes: ['cvr'] }],
    types: ['series'],
    catalogs,
  });
  await save('collection.json', [{
    id: 'retro-rewind', title: 'Retro Zone', viewMode: 'TABBED_GRID', showAllTab: true,
    folders: catalogs.map((c) => ({
      id: c.id, title: c.name, coverImageUrl: `${base}/art/${c.id}.png`, tileShape: 'landscape', hideTitle: true,
      sources: [{ provider: 'addon', addonId: ADDON_ID, type: 'series', catalogId: c.id }],
    })),
  }]);
  await cp('assets/retro', join(out, 'art'), { recursive: true });
  if (wiki) {
    await mkdir(reviewDir, { recursive: true });
    await writeFile(join(reviewDir, 'retro-review.json'), JSON.stringify(review, null, 1));
  }
  log(`Retro Zone: ${records.length} shows -> ${out}/`);
  return records;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  buildRetro(loadConfig(), { wiki: true }).catch((e) => { console.error(`Build failed: ${e.message}`); process.exit(1); });
}

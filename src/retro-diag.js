// Diagnostics for Retro Rewind (run by retro-check.yml).
import { readFileSync } from 'node:fs';
const get = async (u) => (await fetch(u)).json();
const m = JSON.parse(readFileSync('dist/retro/manifest.json'));
for (const c of m.catalogs) console.log('COUNT', c.id, JSON.parse(readFileSync(`dist/retro/catalog/series/${c.id}.json`)).metas.length);
for (const q of ['Fries with That', 'X-Men', 'Wayside', 'Johnny Test', 'Totally Spies']) {
  const r = await get(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
  for (const { show: s } of r.slice(0, 2)) console.log('SHOW', q, '=>', s.name, s.premiered, s.language, s.type, s.network?.name, s.network?.country?.code, s.webChannel?.name, !!s.image, s.weight);
}
const names = new Map();
for (let p = 0; p < 300; p++) {
  const r = await fetch(`https://api.tvmaze.com/shows?page=${p}`);
  if (r.status === 404) break;
  for (const s of await r.json()) {
    const n = s.network?.name || s.webChannel?.name;
    if (n && /tele|toon|family|ytv|treehouse|fox|wb|jetix|abc kids|cbs/i.test(n) && s.premiered >= '1990' && s.premiered <= '2010-12-31') names.set(`${n}|${s.network?.country?.code}|${s.language}`, 1 + (names.get(`${n}|${s.network?.country?.code}|${s.language}`) || 0));
  }
  await new Promise((r) => setTimeout(r, 550));
}
for (const [k, v] of [...names].sort()) console.log('NET', k, v);

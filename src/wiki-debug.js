// Prints how each Wikipedia page was parsed, and where named shows appear in the raw HTML.
import { createClient } from './http.js';
import { SOURCES, textOf, parseTables, parseBullets } from './wikilists.js';
const get = createClient({ cacheDir: '.cache-debug', gaps: { 'en.wikipedia.org': 200 } });
const UA = { 'User-Agent': 'ChristmasVault/1.0 (https://github.com/SniffinWhite/christmas-vault)' };
const FIND = { 'fox-kids': ['Power Rangers', 'X-Men', 'Digimon'], 'kids-wb': ['Pokémon', 'Batman', 'Animaniacs'], saturday: ['Rugrats', 'Pepper Ann', 'Recess'],  ytv: ['Totally Spies', 'Dragon Tales', 'Real Kids'], 'cartoon-network': ['Chowder', 'Ed, Edd', 'Ben 10', 'Courage the', "Foster's"], teletoon: ['6Teen', 'Total Drama Island', 'Robotboy'], nickelodeon: ['SpongeBob', 'Salute Your'], disney: ['Lizzie McGuire', 'Naturally, Sadie'], 'adult-swim': ['Venture', 'Metalocalypse'] };
for (const [folder, src] of Object.entries(SOURCES)) {
  for (const page of src.pages) {
    const q = new URLSearchParams({ action: 'parse', format: 'json', formatversion: '2', prop: 'text', redirects: '1', page });
    const d = await get(`https://en.wikipedia.org/w/api.php?${q}`, { headers: UA });
    const html = d?.parse?.text || '';
    console.log(`DBG ${folder} ${page}: html ${html.length}, tables ${(html.match(/<table/g) || []).length}, wikitables ${(html.match(/<table[^>]*wikitable/g) || []).length}, parsed ${parseTables(html).length} table + ${parseBullets(html).length} list`);
    const tables = [...html.matchAll(/<table([^>]*)>([\s\S]*?)<\/table>/gi)];
    tables.slice(0, 40).forEach(([, attrs, body], i) => {
      const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      const head = [...(rows[0]?.[1] || '').matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => textOf(c[1]).slice(0, 18)).join(' | ');
      console.log(`DBG   T${i} ${/class="([^"]*)"/.exec(attrs)?.[1]?.slice(0, 30) || '-'} rows=${rows.length} head: ${head}`);
    });
    for (const name of FIND[folder] || []) {
      const at = html.indexOf(name);
      console.log(`DBG   FIND "${name}": ${at < 0 ? 'NOT IN PAGE' : textOf(html.slice(Math.max(0, at - 700), at + 500)).slice(-420)}`);
    }
  }
}

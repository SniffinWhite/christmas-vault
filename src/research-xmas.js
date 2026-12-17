// Research only: how many Christmas episodes/specials does Wikipedia know that the live addon lacks?
const WIKI = 'https://en.wikipedia.org/w/api.php';
const UA = { 'User-Agent': 'ChristmasVault/1.0 (https://github.com/SniffinWhite/christmas-vault)' };
const j = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return r.json(); } catch {} await new Promise((r) => setTimeout(r, 1000 * (i + 1))); } return null; };
const norm = (s) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '').replace(/^(the|a)/, '');

async function tree(root, depth = 3) {
  const pages = new Map(); const cats = new Set(); let level = [root];
  for (let d = 0; d <= depth && level.length; d++) {
    const next = [];
    for (const c of level) {
      if (cats.has(c)) continue; cats.add(c);
      let cont = {};
      do {
        const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', list: 'categorymembers', cmtitle: c, cmlimit: '500', cmtype: 'page|subcat', ...cont });
        const d2 = await j(`${WIKI}?${q}`);
        for (const m of d2?.query?.categorymembers || []) {
          if (m.ns === 14) { if (/christmas|holiday|santa/i.test(m.title) || d === 0) next.push(m.title); }
          else if (m.ns === 0) pages.set(m.title, c);
        }
        cont = d2?.continue;
      } while (cont);
    }
    level = next;
  }
  return { pages, cats };
}

const live = await (await fetch('https://sniffinwhite.github.io/christmas-vault/audit.json')).json();
const have = new Set(); const haveShows = new Set();
for (const r of live) { have.add(norm(r.name)); haveShows.add(norm(r.name)); for (const e of r.episodes || []) have.add(norm(e.title)); }
console.log(`RES live audit: ${live.length} titles, ${live.filter((r) => r.type === 'series').length} series, ${live.reduce((n, r) => n + (r.episodes?.length || 0), 0)} episodes`);

for (const root of ['Category:Christmas television episodes', 'Category:Christmas television specials', 'Category:Christmas television films', 'Category:Christmas-themed television episodes']) {
  const { pages, cats } = await tree(root);
  const titles = [...pages.keys()].filter((t) => !/^(list of|lists of)/i.test(t));
  const missing = titles.filter((t) => !have.has(norm(t)));
  console.log(`RES ${root}: ${cats.size} categories, ${titles.length} articles, ${missing.length} not in live addon`);
  console.log(`RESCATS ${root}: ${[...cats].slice(0, 60).map((c) => c.replace('Category:', '')).join(' | ')}`);
  console.log(`RESMISSING ${root}: ${missing.slice(0, 120).join('; ')}`);
}
const lists = await j(`${WIKI}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', list: 'search', srsearch: 'intitle:"Christmas" "List of" television episodes specials', srlimit: '25' })}`);
console.log(`RESLISTS ${(lists?.query?.search || []).map((s) => s.title).join(' | ')}`);

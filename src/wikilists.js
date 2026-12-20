// Show lists taken from Wikipedia "programs broadcast by ..." pages (former programming only).
const WIKI = 'https://en.wikipedia.org/w/api.php';
const TVMAZE = 'https://api.tvmaze.com';
const HEADERS = { 'User-Agent': 'ChristmasVault/1.0 (https://github.com/SniffinWhite/christmas-vault)' };

export const WINDOW = { from: 1990, to: 2010, earliest: 1985 };

// Every folder is additive: the Wikipedia lists add to the shows we already had and never remove any.
// folder id -> Wikipedia pages, and the TVmaze network names that count as a confirming match.
export const SOURCES = {
  ytv: { pages: ['List_of_programs_broadcast_by_YTV'], net: /ytv/i, additive: true },
  'cartoon-network': { pages: ['List_of_programs_broadcast_by_Cartoon_Network'], net: /cartoon network|boomerang|adult swim|toonami/i, additive: true },
  // The Télétoon article itself only lists blocks; the dedicated list page holds the shows.
  teletoon: { pages: ['Télétoon', 'List_of_programs_broadcast_by_Teletoon'], net: /t[eé]l[eé][ -]?toon/i, additive: true },
  nickelodeon: { pages: ['List_of_programs_broadcast_by_Nickelodeon'], net: /nick|the n$/i, additive: true },
  disney: { pages: ['List_of_programs_broadcast_by_Disney_Channel', 'List_of_programs_broadcast_by_Family_Channel_(Canada)'], net: /disney|family|playhouse|jetix|toon disney/i, additive: true },
  'fox-kids': { items: true, pages: ['List_of_programs_broadcast_by_Fox_Kids', 'Fox_Kids', 'Fox_Box', '4Kids_TV'], net: /fox|kids|jetix/i, additive: true },
  'kids-wb': { items: true, pages: ["List_of_programs_broadcast_by_Kids'_WB", "Kids'_WB", 'The_CW4Kids'], net: /kids.? ?wb|the wb|cw4kids|the cw|4kids/i, additive: true },
  saturday: { items: true, pages: ['Saturday-morning_cartoon', 'List_of_Saturday-morning_cartoons', 'One_Saturday_Morning', 'ABC_Kids_(TV_programming_block)', 'CBS_Kidshow', 'TNBC', 'Cookie_Jar_TV', 'Qubo', 'Discovery_Kids_on_NBC', 'NBC_Kids', 'ABC_Weekend_Special'], net: /saturday|abc|cbs|nbc|tnbc|cookie jar|qubo|4kids|cw4kids|fox|kids|disney/i, additive: true },
  'adult-swim': { pages: ['List_of_programs_broadcast_by_Adult_Swim'], net: /adult swim|toonami|cartoon network/i, additive: true },
};

export const norm = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '').replace(/^(the|disneys)/, '');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' };
const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
export const textOf = (html) => decode(html.replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))
  .replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
const cleanTitle = (s) => s.replace(/[*†‡§#^]+$/g, '').replace(/^["“]|["”]$/g, '').trim();
const years = (s) => [...s.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => Number(m[0]));
const ONGOING = /present|tba|tbd|ongoing|current/i;

/** One entry: {title, from, to, current}. `to` is null when unknown. */
function entry(title, startText, endText) {
  const ys = years(startText);
  if (!title || title.length > 90 || !ys.length) return null;
  const end = endText === undefined ? startText : endText;
  const current = ONGOING.test(end);
  const endYears = years(end);
  return { title, from: ys[0], to: current ? null : endText === undefined ? (ys.length > 1 ? ys.at(-1) : null) : (endYears.at(-1) ?? null), current };
}

export function parseTables(html) {
  const out = [];
  for (const [, table] of html.matchAll(/<table[^>]*wikitable[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<(t[dh])[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => ({ tag: c[1].toLowerCase(), text: textOf(c[2]) })));
    const hi = rows.findIndex((r) => r.length > 1 && r.every((c) => c.tag === 'th'));
    if (hi < 0) continue;
    const head = rows[hi].map((c) => c.text.toLowerCase());
    const isCurrent = head.some((h) => /current season/.test(h));
    const iEnd = head.findIndex((h) => /finale|ended|end date/.test(h));
    const iAired = head.findIndex((h) => /aired|started|year/.test(h));
    const iStart = head.findIndex((h) => /premiere|started|first/.test(h));
    if (iEnd < 0 && iAired < 0 && !isCurrent) continue; // upcoming / source-only tables
    for (const r of rows.slice(hi + 1)) {
      if (r.length < 2) continue;
      const title = cleanTitle(r[0].text);
      const e = isCurrent ? entry(title, r[iStart >= 0 ? iStart : 1]?.text || '', 'present') : iEnd >= 0 && iStart >= 0 ? entry(title, r[iStart]?.text || '', r[iEnd]?.text || '') : entry(title, r[iAired]?.text || '');
      if (e) out.push({ ...e, kind: 'table' });
    }
  }
  return out;
}

/** Bullet lists under a "Former ..." heading: "Title (Month D, YYYY)" or "Title (YYYY-YYYY)". */
export function parseBullets(html) {
  const out = [];
  const marks = [...html.matchAll(/<h([2-4])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ at: m.index, level: +m[1], text: textOf(m[2]) }));
  for (let i = 0; i < marks.length; i++) {
    // The section is "former" when its own heading or the nearest higher heading says so.
    let chain = marks[i].text;
    for (let j = i - 1, lvl = marks[i].level; j >= 0 && lvl > 2; j--) if (marks[j].level < lvl) { chain = `${marks[j].text} > ${chain}`; lvl = marks[j].level; }
    const top = chain.split('>')[0];
    const kind = /upcoming|future|planned/i.test(chain) ? null : /former|defunct|past programming/i.test(top) ? 'former' : /current/i.test(top) ? 'current' : /former|defunct/i.test(chain) ? 'former' : null;
    if (!kind) continue;
    const body = html.slice(marks[i].at, marks[i + 1]?.at ?? html.length);
    for (const [, li] of body.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
      const t = textOf(li);
      const m = t.match(/^(.*?)\s*\(([^()]*(?:19|20)\d{2}[^()]*)\)/);
      if (!m) continue;
      const e = entry(cleanTitle(m[1]), m[2]);
      if (e) out.push({ ...e, current: kind === 'current' || e.current, to: kind === 'current' ? null : e.to, kind: 'list' });
    }
  }
  return out;
}

/** Items like "Swamp Thing (1990-1991)" anywhere on the page (navboxes and plain lists); used for block articles. */
export function parseYearItems(html) {
  const out = [];
  for (const [, li] of html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    const t = textOf(li);
    const m = t.match(/^(.*?)\s*\(((?:19|20)\d{2}(?:\s*[–—-]\s*(?:(?:19|20)\d{2}|present))?)\)\s*$/);
    if (!m || /^(year|season|series) \d/i.test(m[1])) continue;
    const e = entry(cleanTitle(m[1]), m[2]);
    if (e) out.push({ ...e, kind: 'items' });
  }
  return out;
}

/** Programming that first aired from 1990 to 2010 (or earlier but still on air in 1990): former or still running. */
export function inWindow(e) {
  if (e.current) return e.from >= WINDOW.earliest && e.from <= WINDOW.to;
  if (e.from >= WINDOW.from && e.from <= WINDOW.to) return true;
  return e.from >= WINDOW.earliest && e.from < WINDOW.from && e.to != null && e.to >= WINDOW.from;
}

export async function fetchEntries(getJson, pages, log = () => {}, { items = false } = {}) {
  const all = [];
  for (const page of pages) {
    const q = new URLSearchParams({ action: 'parse', format: 'json', formatversion: '2', prop: 'text', redirects: '1', page });
    const data = await getJson(`${WIKI}?${q}`, { ttlDays: 1, headers: HEADERS });
    if (data?.error) { log(`Wikipedia page not available: ${page} (${data.error.info})`); continue; }
    const html = data?.parse?.text;
    if (!html) { log(`Wikipedia page empty: ${page}`); continue; }
    const found = [...parseTables(html), ...parseBullets(html), ...(items ? parseYearItems(html) : [])];
    log(`  ${data.parse.title}: ${found.length} former entries`);
    all.push(...found);
  }
  const seen = new Set();
  return all.filter((e) => { const k = `${norm(e.title)}|${e.from}`; return seen.has(k) ? false : (seen.add(k), true); });
}

const yearOf = (show) => Number(show.premiered.slice(0, 4));
export const SKIP_TITLE = /((?<!your )\bshorts?$|\(specials?\)|\btop 10\b|\bnews\b|\bhits\b|\brocks\b|\brec room\b|\bhit list\b)/i;

/** Name variants to try: as listed, without a "(...)" qualifier, without the channel's own name. */
export function variants(title) {
  const base = title.replace(/\s*\((?:original series|original|series|tv series|\d{4}|[^)]*(?:series|specials?|shorts?)[^)]*)\)\s*$/i, '').trim();
  const bare = base.replace(/^(nickelodeon|ytv|cartoon network|teletoon|nick jr\.?|nick)\s+/i, '');
  return [...new Set([title, base, bare])].filter(Boolean);
}

/**
 * Look each title up on TVmaze by exact name. Wikipedia's date is when it reached that channel, which can be years
 * after the real premiere, so a show may premiere up to 30 years earlier if it is a cartoon, a children's show or
 * was on the channel's own network. A show can never premiere after it aired, so the later limit is one year.
 */
export async function matchShows(getJson, entries, netRe) {
  const matched = [];
  const unmatched = [];
  for (const e of entries) {
    if (SKIP_TITLE.test(e.title)) { unmatched.push(e); continue; }
    let show = null;
    for (const name of variants(e.title)) {
      const res = (await getJson(`${TVMAZE}/search/shows?q=${encodeURIComponent(name)}`, { ttlDays: 30 })) || [];
      const same = res.map((r) => r.show).filter((x) => norm(x.name) === norm(name) && x.premiered);
      const onNet = (x) => netRe.test(x.network?.name || x.webChannel?.name || '');
      const kidsy = (x) => x.type === 'Animation' || x.genres?.includes('Children');
      const ok = same.filter((x) => {
        const d = e.from - yearOf(x);
        if (Math.abs(d) <= 1) return true;
        if (d > 1 && d <= 30) return onNet(x) || kidsy(x);
        return d < -1 && d >= -6 && onNet(x); // shorts or pilots aired before the series premiere
      });
      const exact = ok.filter((x) => Math.abs(e.from - yearOf(x)) <= 1); // a same-year match always beats a looser one
      ok.sort((p, q) => Math.abs(e.from - yearOf(p)) - Math.abs(e.from - yearOf(q)));
      show = exact.find(onNet) || exact[0] || ok.find(onNet) || ok[0];
      if (show) break;
    }
    if (show) matched.push({ show, entry: e });
    else unmatched.push(e);
  }
  return { matched, unmatched };
}

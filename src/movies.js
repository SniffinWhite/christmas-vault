// Movies and standalone specials without any API key:
//   Wikipedia categories  -> which titles are Christmas titles (human curated)
//   Wikidata              -> IMDb id, release date, original network
//   Cinemeta (Stremio)    -> poster, synopsis, genres, runtime, rating
import { titleEvidence } from './filter.js';

const WIKI = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const CINEMETA = 'https://v3-cinemeta.strem.io/meta/movie';
export const HEADERS = { 'User-Agent': 'ChristmasVault/1.0 (https://github.com/SniffinWhite/christmas-vault)' };

export const ROOTS = [
  'Category:Christmas films',
  'Category:Christmas television films',
  'Category:Christmas television specials',
];
const MAX_DEPTH = 4;
// Only follow subcategories that are themselves about Christmas titles.
const FOLLOW = /christmas|santa claus/i;
const SKIP = /\b(episodes|songs|albums|music|soundtracks|characters|books|templates|images|people)\b/i;

/** Returns Map(wikidataId -> {categories}) for every article in the Christmas category tree. */
export async function findTitles(getJson, log = () => {}) {
  const found = new Map();
  const seen = new Set();
  let level = [...ROOTS];
  for (let depth = 0; depth <= MAX_DEPTH && level.length; depth++) {
    const nextLevel = [];
    for (const category of level) {
      if (seen.has(category)) continue;
      seen.add(category);
      let cont = {};
      do {
        const q = new URLSearchParams({
          action: 'query', format: 'json', formatversion: '2', generator: 'categorymembers',
          gcmtitle: category, gcmtype: 'page|subcat', gcmlimit: '500', prop: 'pageprops', ppprop: 'wikibase_item', ...cont,
        });
        const data = await getJson(`${WIKI}?${q}`, { ttlDays: 1, headers: HEADERS });
        if (data?.error) throw new Error(`Wikipedia: ${data.error.info}`);
        for (const page of data?.query?.pages || []) {
          if (page.ns === 14) {
            if (FOLLOW.test(page.title) && !SKIP.test(page.title)) nextLevel.push(page.title);
          } else if (page.ns === 0 && page.pageprops?.wikibase_item && !/^(list of|lists of)/i.test(page.title)) {
            const qid = page.pageprops.wikibase_item;
            if (!found.has(qid)) found.set(qid, { categories: new Set(), article: page.title });
            found.get(qid).categories.add(category.replace('Category:', ''));
          }
        }
        cont = data?.continue;
      } while (cont);
    }
    level = nextLevel;
  }
  log(`${found.size} titles in ${seen.size} Wikipedia Christmas categories`);
  return found;
}

const values = (entity, prop) => (entity.claims?.[prop] || []).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);

/** Adds IMDb id, first release date, popularity and network flag. Drops titles without an IMDb id. */
export async function addWikidata(getJson, titles) {
  const out = [];
  const ids = [...titles.keys()].sort();
  for (let i = 0; i < ids.length; i += 50) {
    const q = new URLSearchParams({ action: 'wbgetentities', format: 'json', ids: ids.slice(i, i + 50).join('|'), props: 'claims|sitelinks' });
    const data = await getJson(`${WIKIDATA}?${q}`, { ttlDays: 7, headers: HEADERS });
    if (data?.error) throw new Error(`Wikidata: ${data.error.info}`);
    for (const [qid, entity] of Object.entries(data?.entities || {})) {
      const imdb = values(entity, 'P345').find((v) => /^tt\d+$/.test(v));
      if (!imdb || !titles.has(qid)) continue;
      // P577 release date, P580 start time (used by TV broadcasts).
      const dates = [...values(entity, 'P577'), ...values(entity, 'P580')]
        .map((v) => v.time?.slice(1, 11).replace(/-00/g, '-01')).filter(Boolean).sort();
      out.push({
        qid, imdb,
        article: titles.get(qid).article,
        categories: [...titles.get(qid).categories],
        date: dates[0],
        sitelinks: Object.keys(entity.sitelinks || {}).length,
        network: values(entity, 'P449').length > 0,
      });
    }
  }
  return out;
}

/** Full record, or null when it is out of range or has nothing to show. */
export async function movieRecord(getJson, t, cfg) {
  if (t.date && (t.date < cfg.from || t.date > cfg.to || t.date > cfg.today)) return null;
  const meta = (await getJson(`${CINEMETA}/${t.imdb}.json`, { ttlDays: 30, headers: HEADERS }))?.meta;
  if (!meta?.name || !meta.poster || !meta.description) return null;
  const date = t.date || meta.released?.slice(0, 10) || (/^\d{4}/.test(meta.year || '') ? `${meta.year.slice(0, 4)}-12-25` : null);
  if (!date || date < cfg.from || date > cfg.to) return null;
  if (date > cfg.today) return null; // not released yet
  const genres = meta.genres || meta.genre || [];
  const runtime = parseInt(meta.runtime, 10) || 0;
  const tvSpecial = t.categories.some((c) => /television specials/i.test(c));
  return {
    id: t.imdb,
    sourceId: t.imdb,
    type: 'movie',
    // A short standalone programme is a special, not a feature film.
    special: runtime > 0 ? runtime <= 70 : tvSpecial,
    name: meta.name,
    date,
    year: Number(date.slice(0, 4)),
    genres,
    overview: meta.description,
    poster: meta.poster,
    background: meta.background,
    runtime: runtime ? `${runtime} min` : undefined,
    rating: meta.imdbRating || undefined,
    popularity: t.sitelinks,
    network: t.network,
    categories: t.categories,
    article: t.article,
  };
}

const MENTION = /\b(christmas(?! island)|santa claus|xmas|yuletide)\b/i;

/**
 * A category listing alone is not enough: the title, synopsis or Wikipedia introduction
 * must also say so. Returns {confirmed, rejected}.
 */
export async function confirm(getJson, records) {
  const reasons = new Map();
  const unsure = [];
  for (const r of records) {
    const inTitle = titleEvidence(r.name);
    if (inTitle) reasons.set(r.id, `title: "${inTitle}"`);
    else if (MENTION.test(r.overview)) reasons.set(r.id, 'synopsis mentions Christmas');
    else unsure.push(r);
  }
  for (let i = 0; i < unsure.length; i += 20) {
    const batch = unsure.slice(i, i + 20);
    const q = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20',
      titles: batch.map((r) => r.article).join('|'),
    });
    const data = await getJson(`${WIKI}?${q}`, { ttlDays: 7, headers: HEADERS });
    if (data?.error) throw new Error(`Wikipedia: ${data.error.info}`);
    const intro = new Map((data?.query?.pages || []).map((p) => [p.title, p.extract || '']));
    for (const r of batch) if (MENTION.test(intro.get(r.article) || '')) reasons.set(r.id, 'Wikipedia introduction mentions Christmas');
  }
  return {
    confirmed: records.filter((r) => reasons.has(r.id)).map((r) => ({ ...r, reason: `${reasons.get(r.id)} + category: ${r.categories[0]}` })),
    rejected: records.filter((r) => !reasons.has(r.id)),
  };
}

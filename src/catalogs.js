// Catalog definitions: what goes in each browsing category.
const has = (r, ...g) => g.some((x) => r.genres.includes(x));
const animated = (r) => has(r, 'Animation') || r.showType === 'Animation';
const family = (r) => has(r, 'Family', 'Children') || r.showType === 'Animation' && has(r, 'Family');
const text = (r) => `${r.name} ${r.overview}`;
const film = (r) => r.type === 'movie' && !r.special;
const special = (r) => r.type === 'movie' && r.special;
const byPopularity = (a, b) => b.popularity - a.popularity || a.name.localeCompare(b.name);

export const SPECIAL_KINDS = {
  Animated: animated,
  Variety: (r) => /\b(variety|sketches|musical guests|hosts? (a|an|her|his|their) christmas)\b/i.test(text(r)),
  Musical: (r) => has(r, 'Music') || /\b(musical|concert|sings)\b/i.test(text(r)),
  Reunion: (r) => /\breunion (special|episode|movie)\b|\breunites? (the )?(original )?cast\b/i.test(text(r)),
  Kids: (r) => has(r, 'Family', 'Animation'),
  Network: (r) => r.network,
};

export const EPISODE_KINDS = {
  Sitcom: (r) => r.showType === 'Scripted' && has(r, 'Comedy'),
  Animated: animated,
  Kids: (r) => has(r, 'Children', 'Family'),
  Drama: (r) => has(r, 'Drama'),
  Comedy: (r) => has(r, 'Comedy'),
  Reality: (r) => r.showType === 'Reality',
  Competition: (r) => r.showType === 'Game Show' || /\b(compet\w+|contestants|bak(e|ing) off|championship|challenge)\b/i.test(text(r)),
};

export const CATALOGS = [
  { type: 'movie', id: 'cv-movies', name: 'Christmas Movies', pick: film },
  { type: 'movie', id: 'cv-specials', name: 'Christmas TV Specials', pick: special, kinds: SPECIAL_KINDS },
  { type: 'series', id: 'cv-episodes', name: 'Christmas TV Episodes', pick: (r) => r.type === 'series', kinds: EPISODE_KINDS },
  { type: 'movie', id: 'cv-animated', name: 'Animated Christmas', pick: (r) => r.type === 'movie' && animated(r) },
  { type: 'series', id: 'cv-animated-tv', name: 'Animated Christmas', pick: (r) => r.type === 'series' && animated(r) },
  { type: 'movie', id: 'cv-horror', name: 'Christmas Horror', pick: (r) => film(r) && has(r, 'Horror') },
  { type: 'movie', id: 'cv-comedy', name: 'Christmas Comedy', pick: (r) => film(r) && has(r, 'Comedy') },
  { type: 'movie', id: 'cv-romance', name: 'Christmas Romance', pick: (r) => film(r) && has(r, 'Romance') },
  { type: 'movie', id: 'cv-classics', name: 'Christmas Classics', pick: (r) => r.type === 'movie' && r.year <= 2009 && r.popularity >= 8 && Number(r.rating) >= 6 },
  { type: 'movie', id: 'cv-family', name: 'Christmas Family Entertainment', pick: (r) => r.type === 'movie' && family(r) },
  { type: 'series', id: 'cv-family-tv', name: 'Christmas Family Entertainment', pick: (r) => r.type === 'series' && family(r) },
  { type: 'movie', id: 'cv-action', name: 'Christmas Action & Adventure', pick: (r) => film(r) && has(r, 'Action', 'Adventure') },
];

const yearsOf = (r) => (r.type === 'series' ? [...new Set(r.videos.map((v) => Number(v.released.slice(0, 4))))] : [r.year]);

export function preview(r) {
  return {
    id: r.id, type: r.type, name: r.name, poster: r.poster, background: r.background,
    description: r.overview, genres: r.genres, imdbRating: r.rating,
    releaseInfo: r.type === 'series' ? `${r.videos.length} Christmas ep${r.videos.length > 1 ? 's' : ''}` : String(r.year),
  };
}

/** For one catalog: its items and every filter option (kind or year) with its items. */
export function buildCatalog(def, records) {
  const items = records.filter(def.pick).sort(def.sort || byPopularity);
  const filters = new Map();
  for (const [label, test] of Object.entries(def.kinds || {})) {
    const hit = items.filter(test);
    if (hit.length) filters.set(label, hit);
  }
  const years = [...new Set(items.flatMap(yearsOf))].sort((a, b) => b - a);
  for (const y of years) filters.set(String(y), items.filter((r) => yearsOf(r).includes(y)));
  return { items, filters };
}

export function manifest(built, baseUrl) {
  return {
    id: 'community.christmasvault',
    version: '1.0.0',
    name: 'Holiday Vault',
    description: 'The #1 addon for all your retro and festive movies, TV shows and specials. Miss feeling like a kid? Sick of hunting for festive episodes and specials? This is the addon for you! Discovery only: no streams. Festive movies, TV specials and episodes, 1980–2026. Data from Wikipedia, Wikidata, Cinemeta, TVmaze, TMDB and TheTVDB.',
    logo: `${baseUrl}/assets/logo.png`,
    background: `${baseUrl}/assets/background.png`,
    resources: [
      'catalog',
      { name: 'meta', types: ['movie'], idPrefixes: ['tt'] },
      { name: 'meta', types: ['series'], idPrefixes: ['cvs'] },
    ],
    types: ['movie', 'series'],
    catalogs: built.map(({ def, filters }) => ({
      type: def.type,
      id: def.id,
      name: def.name,
      pageSize: 100,
      extra: [{ name: 'genre', options: [...filters.keys()] }, { name: 'skip' }],
    })),
    behaviorHints: { configurable: false },
  };
}

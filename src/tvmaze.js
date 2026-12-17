import { readFile } from 'node:fs/promises';
import { titleEvidence, judgeEpisode } from './filter.js';

const API = 'https://api.tvmaze.com';
const strip = (s) => (s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

/** Which series to scan: your seed list, Christmas-named series, then the most popular. */
export async function pickShows(getJson, cfg, seedFile = 'data/shows.txt', log = () => {}) {
  const picked = new Map();
  const seeds = (await readFile(seedFile, 'utf8')).split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  for (const name of seeds) {
    const show = await getJson(`${API}/singlesearch/shows?q=${encodeURIComponent(name)}`, { ttlDays: 30 });
    if (show) picked.set(show.id, show);
    else log(`seed not found: ${name}`);
  }
  for (const q of ['christmas', 'xmas']) {
    const found = await getJson(`${API}/search/shows?q=${q}`, { ttlDays: 7 });
    for (const { show } of found || []) if (/christmas|x-?mas/i.test(show.name) && titleEvidence(show.name)) picked.set(show.id, show);
  }
  const popular = [];
  for (let page = 0; page < 1000; page++) {
    const shows = await getJson(`${API}/shows?page=${page}`, { ttlDays: 7 });
    if (!shows) break;
    for (const s of shows) {
      if (s.weight >= cfg.minShowWeight && cfg.languages.includes(s.language) && s.premiered && s.premiered <= cfg.to) popular.push(s);
    }
  }
  popular.sort((a, b) => b.weight - a.weight || a.id - b.id);
  for (const s of popular) {
    if (picked.size >= cfg.maxShows) break;
    picked.set(s.id, s);
  }
  return [...picked.values()];
}

/** Returns {series, rejected} for one show; series is null when it has no Christmas episode. */
export async function scanShow(getJson, show, cfg, overrides, seasonalTtl = 7) {
  const episodes = await getJson(`${API}/shows/${show.id}/episodes?specials=1`, { ttlDays: seasonalTtl });
  const videos = [];
  const rejected = [];
  for (const ep of episodes || []) {
    const date = ep.airdate;
    if (!date || date < cfg.from || date > cfg.to || date > cfg.today) continue;
    if (overrides.block.includes(ep.id)) continue;
    const verdict = overrides.allow.includes(ep.id)
      ? { ok: true, reason: 'allowed in overrides.json' }
      : judgeEpisode({ title: ep.name, summary: ep.summary, airdate: date, showName: show.name });
    if (!verdict.ok) {
      if (/christmas|x-?mas|santa/i.test(`${ep.name} ${ep.summary}`)) rejected.push({ show: show.name, name: ep.name, id: ep.id, reason: verdict.reason });
      continue;
    }
    videos.push({ ep, date, reason: verdict.reason });
  }
  if (!videos.length) return { series: null, rejected };

  const imdb = show.externals?.imdb;
  const id = `cvs${show.id}`; // private id: never replaces the full series page from other add-ons
  return {
    rejected,
    series: {
      id,
      imdb: /^tt\d+$/.test(imdb || '') ? imdb : null,
      type: 'series',
      source: 'TVMaze',
      sourceId: show.id,
      name: show.name,
      year: Number(show.premiered?.slice(0, 4)) || Number(videos[0].date.slice(0, 4)),
      showType: show.type,
      genres: show.genres || [],
      overview: strip(show.summary),
      poster: show.image?.original || show.image?.medium,
      popularity: show.weight || 0,
      url: show.url,
      videos: videos.map(({ ep, date, reason }) => {
        const regular = ep.number != null && ep.type !== 'significant_special' && ep.type !== 'insignificant_special';
        return {
          // Stream add-ons match on imdb:season:episode. Specials have no reliable number.
          id: regular && /^tt\d+$/.test(imdb || '') ? `${imdb}:${ep.season}:${ep.number}` : `${id}:0:${ep.id}`,
          title: ep.name,
          season: regular ? ep.season : 0,
          episode: regular ? ep.number : ep.id,
          released: `${date}T00:00:00.000Z`,
          overview: strip(ep.summary) || undefined,
          thumbnail: ep.image?.original || ep.image?.medium,
          sourceId: ep.id,
          reason,
        };
      }),
    },
  };
}

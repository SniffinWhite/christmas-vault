// Preview summary of dist/audit.json: what TMDB added.
import { readFileSync } from 'node:fs';
const a = JSON.parse(readFileSync('dist/audit.json', 'utf8'));
const movies = a.filter((r) => r.type === 'movie');
const series = a.filter((r) => r.type === 'series');
const eps = series.reduce((n, r) => n + r.episodes.length, 0);
const tmEps = series.reduce((n, r) => n + r.episodes.filter((e) => String(e.id).startsWith('tmdb')).length, 0);
console.log(`SUM total: ${movies.length} movies/specials, ${series.length} series, ${eps} episodes`);
console.log(`SUM from TMDB: ${movies.filter((m) => m.source === 'TMDB').length} movies/specials, ${series.filter((s) => s.source === 'TMDB').length} new series, ${tmEps} episodes`);
const pick = (l, n) => l.sort(() => 0).slice(0, n);
console.log('SUMMOV ' + pick(movies.filter((m) => m.source === 'TMDB'), 80).map((m) => `${m.name} (${m.year}) [${m.reason}]`).join('; '));
console.log('SUMEP ' + pick(series.flatMap((s) => s.episodes.filter((e) => String(e.id).startsWith('tmdb')).map((e) => `${s.name}: ${e.title} [${e.reason}]`)), 80).join('; '));

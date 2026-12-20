// Research only: which TMDB network ids are Fox Kids / Kids' WB / Saturday-morning blocks, and how many shows each has.
import { tmdbApi } from './tmdb.js';
import { createClient } from './http.js';
const key = process.env.TMDB_API_KEY;
const get = createClient({ cacheDir: '.cache-net', gaps: { 'api.themoviedb.org': 30 } });
const api = tmdbApi(get, key);
const RE = /fox|kids|wb|cw|nbc|abc|cbs|saturday|jetix|4kids|cookie|qubo|tnbc|nick|disney|cartoon|adult|teletoon|ytv|family|treehouse|boomerang|pbs|syndicat/i;
const hits = [];
let next = 1;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next <= 1500) {
    const id = next++;
    try {
      const d = await api(`/network/${id}`, {}, 30);
      if (d?.name && RE.test(d.name)) hits.push({ id, name: d.name, country: d.origin_country });
    } catch { /* missing id */ }
  }
}));
hits.sort((a, b) => a.id - b.id);
console.log('RESNET ' + hits.map((h) => `${h.id}=${h.name}(${h.country})`).join(' | '));
for (const h of hits.filter((x) => /kids|wb|cw|saturday|jetix|4kids|cookie|qubo|tnbc|nbc|abc|cbs|fox|syndicat/i.test(x.name)).slice(0, 40)) {
  const d = await api('/discover/tv', { with_networks: h.id, 'first_air_date.gte': '1985-01-01', 'first_air_date.lte': '2010-12-31', with_original_language: 'en' }, 3);
  console.log(`RESNETC ${h.id} ${h.name}: ${d?.total_results ?? 0} shows 1985-2010 (English)`);
}

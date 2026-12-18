// Research only: probes TheTVDB v4 so the real integration uses fields that exist. Key from the TVDB_API_KEY secret.
const KEY = process.env.TVDB_API_KEY;
if (!KEY) { console.log('RESTVDB no TVDB_API_KEY secret set'); process.exit(0); }
const B = 'https://api4.thetvdb.com/v4';
const body = { apikey: KEY };
if (process.env.TVDB_PIN) body.pin = process.env.TVDB_PIN;
const login = await fetch(`${B}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const lj = await login.json().catch(() => ({}));
console.log('RESTVDB login', login.status, lj.status || '', (lj.message || '').slice(0, 120));
const token = lj.data?.token;
if (!token) process.exit(0);
const get = async (p) => { const r = await fetch(B + p, { headers: { authorization: `Bearer ${token}` } }); const j = await r.json().catch(() => ({})); return { s: r.status, j }; };
const show = (label, x, n = 700) => console.log(`RESTVDB ${label} [${x.s}] ${JSON.stringify(x.j).slice(0, n)}`);
for (const p of [
  '/search?query=christmas&type=series&limit=3',
  '/search?query=&type=series&network=Nickelodeon&year=1999&limit=3',
  '/search?query=christmas&type=movie&limit=3',
  '/search?query=christmas&type=list&limit=3',
  '/series/78804/extended?meta=episodes&short=true',
  '/series/78804/episodes/default?page=0',
  '/lists?page=0',
  '/companies?page=0',
]) show(p, await get(p));
// How many results can one filtered search return?
for (const net of ['Nickelodeon', 'Cartoon Network', 'Teletoon', 'YTV', 'Disney Channel', 'Adult Swim', 'Family Channel']) {
  let n = 0;
  for (let off = 0; off < 600; off += 50) {
    const r = await get(`/search?query=&type=series&network=${encodeURIComponent(net)}&year=2003&limit=50&offset=${off}`);
    const c = r.j.data?.length || 0;
    n += c;
    if (c < 50) break;
  }
  console.log(`RESTVDB network "${net}" year 2003: ${n} series`);
}

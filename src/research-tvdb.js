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
const keys = (o) => (o && typeof o === 'object' ? Object.keys(o).join(',') : String(o));
const list = await get('/search?query=christmas&type=list&limit=50');
console.log('RESTVDB christmas lists on page 1:', list.j.data?.length, (list.j.data || []).slice(0, 30).map((l) => `${l.tvdb_id}=${l.name}`).join(' | '));
const lx = await get(`/lists/${list.j.data?.[0]?.tvdb_id || 14766}/extended`);
show('list extended keys', { s: lx.s, j: { keys: keys(lx.j.data), entityKeys: keys(lx.j.data?.entities?.[0]), n: lx.j.data?.entities?.length, sample: lx.j.data?.entities?.slice(0, 3) } }, 900);
const ser = await get('/series?page=0');
show('series page0 keys', { s: ser.s, j: { n: ser.j.data?.length, keys: keys(ser.j.data?.[0]), sample: ser.j.data?.[0], links: ser.j.links } }, 900);
const ex = await get('/series/78804/extended?short=true');
show('series extended', { s: ex.s, j: { keys: keys(ex.j.data), remoteIds: ex.j.data?.remoteIds, originalNetwork: ex.j.data?.originalNetwork, companies: (ex.j.data?.companies || []).slice(0, 3), genres: ex.j.data?.genres } }, 1200);
const ep = await get('/series/78804/episodes/default?page=0');
show('episode keys', { s: ep.s, j: { keys: keys(ep.j.data?.episodes?.[0]), sample: ep.j.data?.episodes?.[0], links: ep.j.links } }, 900);
for (const q of ['a', 'the', 'show']) {
  const r = await get(`/search?query=${q}&type=series&network=Nickelodeon&year=2003&limit=50`);
  console.log(`RESTVDB search q=${q} network=Nickelodeon year=2003: ${r.s} ${r.j.data?.length ?? r.j.message} ${(r.j.data || []).slice(0, 5).map((x) => x.name).join(' | ')}`);
}
const nets = await get('/companies?page=0');
console.log('RESTVDB companies links', JSON.stringify(nets.j.links));
const lists = await get('/search?query=nickelodeon&type=list&limit=20');
console.log('RESTVDB nick lists:', (lists.j.data || []).map((l) => `${l.tvdb_id}=${l.name}`).join(' | '));

// Checks a finished build (local dist/ or a deployed URL): node src/verify.js [dir|https://...]
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const target = (process.argv[2] || 'dist').replace(/\/(manifest\.json)?$/, '');
const remote = /^https?:/.test(target);
const get = async (path) => {
  if (!remote) return JSON.parse(await readFile(join(target, path), 'utf8'));
  const res = await fetch(`${target}/${path.split('/').map(encodeURIComponent).join('/')}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  if (res.headers.get('access-control-allow-origin') !== '*') throw new Error(`missing CORS header on ${path}`);
  return res.json();
};

const problems = [];
const manifest = await get('manifest.json');
const audit = new Map((await get('audit.json')).map((r) => [r.id, r]));
for (const c of manifest.catalogs) {
  const { metas } = await get(`catalog/${c.type}/${c.id}.json`);
  if (!metas.length) problems.push(`${c.id}: empty`);
  if (new Set(metas.map((m) => m.id)).size !== metas.length) problems.push(`${c.id}: duplicates`);
  for (const m of metas) {
    if (m.type !== c.type) problems.push(`${c.id}: ${m.name} has type ${m.type}`);
    if (!audit.get(m.id)?.reason && !audit.get(m.id)?.episodes?.every((e) => e.reason)) problems.push(`${c.id}: ${m.name} has no evidence`);
  }
  if (metas.length) {
    const { meta } = await get(`meta/${c.type}/${metas[0].id}.json`);
    const dates = meta.videos?.map((v) => v.released) || [meta.released];
    if (dates.some((d) => d < '1980' || d > '2027')) problems.push(`${meta.name}: date out of range`);
  }
  console.log(`${c.type.padEnd(6)} ${c.name.padEnd(32)} first page: ${String(metas.length).padStart(3)}  e.g. ${metas.slice(0, 3).map((m) => m.name).join(' | ')}`);
}
for (const r of audit.values()) if (r.type === 'movie' && (r.year < 1980 || r.year > 2026)) problems.push(`${r.name}: year ${r.year}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`OK: ${manifest.catalogs.length} catalogs, ${audit.size} titles`);

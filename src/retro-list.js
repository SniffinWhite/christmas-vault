// Prints every show in every Retro Zone folder (run by retro-check.yml).
import { readFileSync, readdirSync } from 'node:fs';
const dir = 'dist/retro/catalog/series';
const m = JSON.parse(readFileSync('dist/retro/manifest.json'));
for (const c of m.catalogs) {
  const names = JSON.parse(readFileSync(`${dir}/${c.id}.json`)).metas.map((x) => `${x.name} (${x.releaseInfo})`);
  for (const f of readdirSync(`${dir}/${c.id}`).filter((f) => /^skip=\d+\.json$/.test(f))) names.push(...JSON.parse(readFileSync(`${dir}/${c.id}/${f}`)).metas.map((x) => `${x.name} (${x.releaseInfo})`));
  console.log(`LIST ${c.id} ${names.length}: ${[...new Set(names)].sort().join('; ')}`);
}

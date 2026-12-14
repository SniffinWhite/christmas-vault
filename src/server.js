// Optional HTTP server for local testing or self-hosting. Serves the built dist/ folder.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';

const TYPES = { '.json': 'application/json; charset=utf-8', '.html': 'text/html; charset=utf-8', '.png': 'image/png' };

export function createAddonServer(dir) {
  const root = resolve(dir);
  return createServer(async (req, res) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' };
    const send = (status, body, type = TYPES['.json'], extra = {}) => {
      res.writeHead(status, { ...headers, 'Content-Type': type, ...extra });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method === 'OPTIONS') return send(204);
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, '{"error":"method not allowed"}');
    try {
      let path = decodeURIComponent(req.url.split('?')[0]);
      if (path === '/') path = '/index.html';
      const file = join(root, path);
      if (!file.startsWith(root + sep)) return send(400, '{"error":"bad path"}');
      send(200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream', { 'Cache-Control': 'public, max-age=3600' });
    } catch (e) {
      if (e instanceof URIError) return send(400, '{"error":"bad path"}');
      send(e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 500, '{"error":"not found"}');
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const cfg = loadConfig();
  createAddonServer(cfg.outDir).listen(cfg.port, () => console.log(`Christmas Vault: http://127.0.0.1:${cfg.port}/manifest.json`));
}

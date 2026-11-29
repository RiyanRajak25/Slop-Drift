// Development-only Vite middleware for Slop Drift Studio.
//
// The editor never writes files from the browser. It POSTs a validated semantic patch here and this
// server component writes `content/editor-patches/maps/<map>.json` atomically. The plugin is
// `apply: 'serve'`, so production and CrazyGames builds contain neither the middleware nor the path.

import fs from 'node:fs/promises';
import path from 'node:path';
import { validatePatch } from '../../src/content/PatchSchema.js';

const MAP_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MAX_BODY = 2 * 1024 * 1024;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function isLoopback(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1' || address === 'localhost';
}

/**
 * The dev server can be bound to the LAN (`server.host`), but the editor's file-writing endpoint
 * must stay local. Reject any request whose socket is not loopback, and any browser request whose
 * Origin is not a loopback host. That also blocks a cross-site page from POSTing here.
 */
function isLocalRequest(req) {
  if (!isLoopback(req.socket?.remoteAddress)) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (!LOOPBACK_HOSTS.has(new URL(origin).hostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Patch body is too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readPatch(file) {
  try {
    const text = await fs.readFile(file, 'utf8');
    return JSON.parse(text);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function editorPatchPlugin() {
  let root = process.cwd();

  return {
    name: 'slop-drift-editor-patches',
    apply: 'serve',
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        let url;
        try {
          url = new URL(req.url, 'http://localhost');
        } catch {
          next();
          return;
        }
        if (url.pathname !== '/__editor/patch') {
          next();
          return;
        }
        if (!isLocalRequest(req)) {
          sendJson(res, 403, { ok: false, error: 'The editor patch endpoint is available only on this machine' });
          return;
        }

        const mapId = url.searchParams.get('map') ?? '';
        if (!MAP_ID.test(mapId)) {
          sendJson(res, 400, { ok: false, error: 'A valid ?map= id is required' });
          return;
        }

        const dir = path.join(root, 'content', 'editor-patches', 'maps');
        const file = path.join(dir, `${mapId}.json`);
        const relative = path.relative(root, file).replaceAll('\\', '/');

        try {
          if (req.method === 'GET') {
            const raw = await readPatch(file);
            if (!raw) {
              sendJson(res, 200, { patch: null, path: relative });
              return;
            }
            const result = validatePatch(raw, { mapId });
            if (!result.ok) {
              server.config.logger.warn(`[editor] ${relative} is invalid: ${result.errors.join('; ')}`);
              sendJson(res, 200, { patch: null, errors: result.errors, path: relative });
              return;
            }
            sendJson(res, 200, { patch: result.patch, path: relative });
            return;
          }

          if (req.method === 'POST') {
            if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
              sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json' });
              return;
            }
            const body = await readBody(req);
            let parsed;
            try {
              parsed = JSON.parse(body);
            } catch {
              sendJson(res, 400, { ok: false, error: 'Request body is not JSON' });
              return;
            }
            const result = validatePatch(parsed?.patch ?? parsed, { mapId });
            if (!result.ok) {
              sendJson(res, 422, { ok: false, error: result.errors.join('; '), errors: result.errors });
              return;
            }
            await fs.mkdir(dir, { recursive: true });
            const text = `${JSON.stringify(result.patch, null, 2)}\n`;
            const tmp = `${file}.${process.pid}.tmp`;
            await fs.writeFile(tmp, text, 'utf8');
            await fs.rename(tmp, file);
            server.config.logger.info(`[editor] saved ${relative} (${Buffer.byteLength(text)} bytes)`);
            sendJson(res, 200, { ok: true, path: relative, bytes: Buffer.byteLength(text) });
            return;
          }

          res.statusCode = 405;
          res.setHeader('allow', 'GET, POST');
          res.end('Method Not Allowed');
        } catch (error) {
          server.config.logger.error(`[editor] ${req.method} ${url.pathname} failed: ${error.message}`);
          sendJson(res, 500, { ok: false, error: error.message });
        }
      });
    },
  };
}

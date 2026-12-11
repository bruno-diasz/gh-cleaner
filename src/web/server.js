import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import {
  ACTIONS,
  cancelDeviceLogin,
  checkGhStatus,
  executeBulkAction,
  getDeviceLoginState,
  listRepos,
  loginWithToken,
  logoutGh,
  resetDemoStore,
  startDeviceLogin,
} from '../gh.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  const maxBytes = 1024 * 1024;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new Error('Payload muito grande.');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('JSON inválido na requisição.');
  }
}

export function createWebServer({ demo = false } = {}) {
  let demoMode = Boolean(demo);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname;

      if (pathname === '/api/status' && req.method === 'GET') {
        const status = await checkGhStatus({ demo: demoMode });
        return sendJson(res, 200, status);
      }

      if (pathname === '/api/repos' && req.method === 'GET') {
        const repos = await listRepos({ demo: demoMode });
        return sendJson(res, 200, { repos, demo: demoMode });
      }

      if (pathname === '/api/action' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const { actionId, repos, dryRun = false, confirmationText = '' } = body;

        if (!ACTIONS[actionId]) {
          return sendJson(res, 400, { error: `Ação inválida: ${String(actionId)}` });
        }
        if (!Array.isArray(repos) || repos.length === 0) {
          return sendJson(res, 400, { error: 'Nenhum repositório selecionado.' });
        }

        if (actionId === 'delete' && !dryRun) {
          const normalized = String(confirmationText).trim().toUpperCase();
          if (normalized !== 'APAGAR' && normalized !== 'DELETE') {
            return sendJson(res, 400, {
              error: 'Confirmação de segurança obrigatória: digite APAGAR para confirmar a exclusão.',
            });
          }
        }

        const report = await executeBulkAction({
          actionId,
          repos,
          dryRun: Boolean(dryRun),
          demo: demoMode,
        });
        return sendJson(res, 200, report);
      }

      if (pathname === '/api/action/stream' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const { actionId, repos, dryRun = false, confirmationText = '' } = body;

        if (!ACTIONS[actionId]) {
          return sendJson(res, 400, { error: `Ação inválida: ${String(actionId)}` });
        }
        if (!Array.isArray(repos) || repos.length === 0) {
          return sendJson(res, 400, { error: 'Nenhum repositório selecionado.' });
        }

        if (actionId === 'delete' && !dryRun) {
          const normalized = String(confirmationText).trim().toUpperCase();
          if (normalized !== 'APAGAR' && normalized !== 'DELETE') {
            return sendJson(res, 400, {
              error: 'Confirmação de segurança obrigatória: digite APAGAR para confirmar a exclusão.',
            });
          }
        }

        res.writeHead(200, {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        });

        const report = await executeBulkAction({
          actionId,
          repos,
          dryRun: Boolean(dryRun),
          demo: demoMode,
          onProgress: (entry, index, total) => {
            res.write(`${JSON.stringify({ type: 'progress', index, total, entry })}\n`);
          },
        });

        res.write(`${JSON.stringify({ type: 'done', report })}\n`);
        res.end();
        return;
      }

      if (pathname === '/api/demo/toggle' && req.method === 'POST') {
        const body = await readJsonBody(req);
        demoMode = Boolean(body.enabled);
        if (demoMode) {
          resetDemoStore();
        }
        return sendJson(res, 200, { ok: true, demo: demoMode });
      }

      if (pathname === '/api/demo/reset' && req.method === 'POST') {
        if (!demoMode) {
          return sendJson(res, 400, { error: 'Disponível apenas no modo demonstração.' });
        }
        resetDemoStore();
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/auth/device/start' && req.method === 'POST') {
        if (demoMode) {
          return sendJson(res, 400, { error: 'Login não é necessário no modo demonstração.' });
        }
        const status = await checkGhStatus({ demo: false });
        const state = await startDeviceLogin({
          scopes: ['delete_repo'],
          refresh: Boolean(status.authenticated),
        });
        return sendJson(res, 200, state);
      }

      if (pathname === '/api/auth/device/status' && req.method === 'GET') {
        return sendJson(res, 200, getDeviceLoginState());
      }

      if (pathname === '/api/auth/device/cancel' && req.method === 'POST') {
        return sendJson(res, 200, cancelDeviceLogin());
      }

      if (pathname === '/api/auth/token' && req.method === 'POST') {
        if (demoMode) {
          return sendJson(res, 400, { error: 'Login não é necessário no modo demonstração.' });
        }
        const body = await readJsonBody(req);
        try {
          await loginWithToken(body.token);
          const status = await checkGhStatus({ demo: false });
          return sendJson(res, 200, { ok: true, status });
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        const result = await logoutGh({ demo: demoMode });
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      // Static assets
      if (req.method === 'GET') {
        const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const resolved = path.resolve(PUBLIC_DIR, relativePath);
        if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
          res.writeHead(403);
          return res.end('Forbidden');
        }

        try {
          const data = await fs.readFile(resolved);
          const ext = path.extname(resolved);
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
          });
          return res.end(data);
        } catch {
          res.writeHead(404);
          return res.end('Not found');
        }
      }

      sendJson(res, 404, { error: 'Rota não encontrada.' });
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Erro interno no servidor.' });
    }
  });
}

function openUrlInBrowser(url) {
  const platform = process.platform;
  if (platform === 'win32') {
    exec(`start "" "${url}"`);
  } else if (platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

export async function startWebServer({
  host = process.env.HOST || '127.0.0.1',
  port = 3847,
  demo = false,
  openBrowser = true,
} = {}) {
  const server = createWebServer({ demo });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const displayHost = host === '0.0.0.0' ? 'localhost' : host;
  const url = `http://${displayHost}:${actualPort}`;

  console.log('');
  console.log(`  GH Cleaner (Interface Web) rodando em: ${url} (bind ${host}:${actualPort})`);
  if (demo) {
    console.log('  Modo DEMO ativo: usando repositórios fictícios.');
  }
  console.log('  Pressione Ctrl+C para encerrar.');
  console.log('');

  if (openBrowser) {
    openUrlInBrowser(url);
  }

  return { server, url, port: actualPort, host };
}

import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import askHandler from '../api/ai/ask.js';
import loginHandler from '../api/auth/login.js';
import logoutHandler from '../api/auth/logout.js';
import sessionHandler from '../api/auth/session.js';
import loadEntriesHandler from '../api/entries/load.js';
import saveEntriesHandler from '../api/entries/save.js';
import pruneEntriesHandler from '../api/entries/prune.js';

const MAX_BODY_BYTES = 1024 * 1024;

function loadEnvFiles() {
  // Загружаем .env и .env.local (.env.local имеет приоритет как в Vercel CLI)
  const fileValues = {};
  for (const filename of ['.env', '.env.local']) {
    const filePath = resolve(process.cwd(), filename);
    if (!existsSync(filePath)) continue;

    const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;

      const separatorIndex = line.indexOf('=');
      if (separatorIndex <= 0) continue;

      const key = line.slice(0, separatorIndex).trim();
      const value = line.slice(separatorIndex + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
      if (key) {
        fileValues[key] = value;
      }
    }
  }

  for (const [key, value] of Object.entries(fileValues)) {
    // Локальные файлы .env / .env.local имеют приоритет при непустом значении
    if (value) {
      process.env[key] = value;
    }
  }
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', chunk => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        rejectBody(createHttpError(413, 'Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        rejectBody(createHttpError(400, 'Invalid JSON body'));
      }
    });

    req.on('error', rejectBody);
  });
}

function enhanceResponse(res) {
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.json = payload => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

const ROUTES = {
  '/api/auth/login': loginHandler,
  '/api/auth/logout': logoutHandler,
  '/api/auth/session': sessionHandler,
  '/api/ai/ask': askHandler,
  '/api/entries/load': loadEntriesHandler,
  '/api/entries/save': saveEntriesHandler,
  '/api/entries/prune': pruneEntriesHandler
};

loadEnvFiles();
process.env.LOCAL_API = '1';

const port = Number(process.env.LOCAL_API_PORT || 3001);
const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const handler = ROUTES[url.pathname];
  const wrappedRes = enhanceResponse(res);

  if (!handler) {
    return wrappedRes.status(404).json({ error: 'API route not found' });
  }

  req.query = Object.fromEntries(url.searchParams.entries());
  try {
    req.body = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
      ? await readJsonBody(req)
      : {};
    await handler(req, wrappedRes);
  } catch (error) {
    if (!wrappedRes.headersSent) {
      const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
      const message = statusCode >= 500 ? 'Internal server error' : error.message;
      wrappedRes.status(statusCode).json({ error: message });
    }
  }
});

server.on('error', error => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`[Local API] Порт ${port} уже занят. Остановите предыдущий процесс или задайте другой LOCAL_API_PORT.`);
  } else {
    console.error('[Local API] Ошибка запуска сервера:', error);
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[Local API] Сервер авторизации и журналов слушает http://127.0.0.1:${port}`);
  if (process.env.GEMINI_API_KEY) {
    console.log('[Local API] GEMINI_API_KEY загружен из .env/.env.local.');
  } else {
    console.warn('[Local API] GEMINI_API_KEY не задан: авторизация вернёт 503. Укажите ключ в .env или .env.local.');
  }
  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) {
    console.warn('[Local API] KV_REST_API_URL/KV_REST_API_TOKEN не заданы: синхронизация журналов будет откатываться на localStorage.');
  }
});

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createTodoStore } from './todo-store.mjs';

const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
const MAX_BODY_BYTES = 16 * 1024;

const STATIC_FILES = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/todo-actions.mjs', ['todo-actions.mjs', 'text/javascript; charset=utf-8']],
]);

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

function methodNotAllowed(res, allow) {
  sendJson(res, 405, { error: '方法不允许' }, { Allow: allow });
}

function sendError(res, error) {
  if (res.headersSent) {
    res.end();
    return;
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  const message = status === 500 ? '服务器内部错误' : error.message;
  if (status >= 500) console.error(error);
  sendJson(res, status, { error: message });
}

function isJsonRequest(req) {
  const header = req.headers['content-type'] || '';
  return header.split(';', 1)[0].trim().toLowerCase() === 'application/json';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(httpError(413, '请求体过大'));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(httpError(400, '请求体不是有效 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value, keys) {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function parseTitle(value) {
  if (!plainObject(value) || !exactKeys(value, ['title']) || typeof value.title !== 'string') {
    throw httpError(400, '请求体必须只包含 title 字符串');
  }
  const title = value.title.trim();
  if (title.length < 1 || title.length > 200) {
    throw httpError(400, 'title 长度必须为 1 到 200 个字符');
  }
  return title;
}

function parseCompleted(value) {
  if (!plainObject(value) || !exactKeys(value, ['completed']) || typeof value.completed !== 'boolean') {
    throw httpError(400, '请求体必须只包含 completed 布尔值');
  }
  return value.completed;
}

async function serveStatic(res, pathname) {
  const entry = STATIC_FILES.get(pathname);
  if (!entry) {
    sendError(res, httpError(404, '未找到资源'));
    return;
  }
  try {
    const [name, contentType] = entry;
    const body = await readFile(join(PUBLIC_DIR, name));
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length });
    res.end(body);
  } catch (error) {
    if (error.code === 'ENOENT') {
      sendError(res, httpError(404, '未找到资源'));
      return;
    }
    throw error;
  }
}

export function createServer({ dataFile } = {}) {
  const store = createTodoStore(dataFile === undefined ? {} : { dataFile });

  return http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      const match = pathname.match(/^\/api\/todos\/([^/]+)$/);

      if (pathname === '/api/todos') {
        if (req.method === 'GET') {
          sendJson(res, 200, await store.list());
          return;
        }
        if (req.method === 'POST') {
          if (!isJsonRequest(req)) throw httpError(415, '需要 application/json');
          const title = parseTitle(await readBody(req));
          const todo = { id: randomUUID(), title, completed: false };
          sendJson(res, 201, await store.add(todo));
          return;
        }
        methodNotAllowed(res, 'GET, POST');
        return;
      }

      if (match) {
        if (req.method !== 'PATCH' && req.method !== 'DELETE') {
          methodNotAllowed(res, 'PATCH, DELETE');
          return;
        }
        let id;
        try {
          id = decodeURIComponent(match[1]);
        } catch {
          throw httpError(400, '待办 ID 编码无效');
        }
        if (req.method === 'PATCH') {
          if (!isJsonRequest(req)) throw httpError(415, '需要 application/json');
          const completed = parseCompleted(await readBody(req));
          const todo = await store.setCompleted(id, completed);
          if (!todo) throw httpError(404, '未找到待办');
          sendJson(res, 200, todo);
          return;
        }
        if (req.method === 'DELETE') {
          if (!(await store.remove(id))) throw httpError(404, '未找到待办');
          res.writeHead(204);
          res.end();
          return;
        }
      }

      if (pathname.startsWith('/api/')) {
        sendError(res, httpError(404, '未找到接口'));
        return;
      }

      if (!STATIC_FILES.has(pathname)) {
        sendError(res, httpError(404, '未找到资源'));
        return;
      }

      if (req.method !== 'GET') {
        methodNotAllowed(res, 'GET');
        return;
      }

      await serveStatic(res, pathname);
    } catch (error) {
      sendError(res, error);
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = createServer();
  server.listen(3000, '127.0.0.1', () => {
    console.log('Todo API 已启动: http://127.0.0.1:3000/');
  });
}

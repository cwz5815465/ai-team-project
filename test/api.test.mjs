import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.mjs';
import { createTodoStore } from '../src/todo-store.mjs';

// 每个用例使用独立临时目录与随机端口（listen(0)），不占固定端口、
// 不读写默认 data/todos.json，结束后清理。
async function withServer(fn, { dataFile } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'todo-api-test-'));
  const file = dataFile || join(dir, 'nested', 'todos.json');
  const server = createServer({ dataFile: file });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn({ base, server, dataFile: file });
  } finally {
    server.close();
    await once(server, 'close');
    await rm(dir, { recursive: true, force: true });
  }
}

function json(body, headers = {}) {
  return { headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) };
}

// 用原始 HTTP 请求发送 fetch 会自动编码的非法百分号路径。
function raw(port, method, path, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method, path,
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {},
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('空列表、创建与标题裁剪、UUID 与默认完成态', async () => {
  await withServer(async ({ base }) => {
    let res = await fetch(`${base}/api/todos`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);

    res = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: '  买牛奶  ' }) });
    assert.equal(res.status, 201);
    const created = await res.json();
    assert.equal(created.title, '买牛奶');
    assert.equal(created.completed, false);
    assert.match(created.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });
});

test('完成、取消完成与未知 ID 返回 404', async () => {
  await withServer(async ({ base }) => {
    const created = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: '任务' }) }).then((r) => r.json());
    let res = await fetch(`${base}/api/todos/${created.id}`, { method: 'PATCH', ...json({ completed: true }) });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).completed, true);
    res = await fetch(`${base}/api/todos/${created.id}`, { method: 'PATCH', ...json({ completed: false }) });
    assert.equal((await res.json()).completed, false);
    res = await fetch(`${base}/api/todos/00000000-0000-0000-0000-000000000000`, { method: 'PATCH', ...json({ completed: true }) });
    assert.equal(res.status, 404);
  });
});

test('删除返回 204 空响应体', async () => {
  await withServer(async ({ base }) => {
    const created = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: '删我' }) }).then((r) => r.json());
    const res = await fetch(`${base}/api/todos/${created.id}`, { method: 'DELETE' });
    assert.equal(res.status, 204);
    assert.equal(await res.text(), '');
    assert.deepEqual(await fetch(`${base}/api/todos`).then((r) => r.json()), []);
  });
});

test('输入校验：非法 JSON、字段、媒体类型与体积限制', async () => {
  await withServer(async ({ base }) => {
    let res = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: 'a'.repeat(201) }) });
    assert.equal(res.status, 400);
    res = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: 'x', extra: 1 }) });
    assert.equal(res.status, 400);
    res = await fetch(`${base}/api/todos`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(res.status, 415);
    res = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: 'y'.repeat(17000) }) });
    assert.equal(res.status, 413);
    res = await fetch(`${base}/api/todos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    assert.equal(res.status, 400);
    res = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ completed: true }) });
    assert.equal(res.status, 400);
  });
});

test('405 返回 JSON 错误体并保留 Allow；未知路径返回 404', async () => {
  await withServer(async ({ base }) => {
    let res = await fetch(`${base}/api/todos`, { method: 'DELETE' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(res.headers.get('allow'), 'GET, POST');
    assert.deepEqual(Object.keys(await res.json()), ['error']);

    res = await fetch(`${base}/api/todos/00000000-0000-0000-0000-000000000000`, { method: 'GET' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'PATCH, DELETE');
    assert.deepEqual(Object.keys(await res.json()), ['error']);

    res = await fetch(`${base}/api/unknown`);
    assert.equal(res.status, 404);
    res = await fetch(`${base}/unknown`, { method: 'POST' });
    assert.equal(res.status, 404);
    res = await fetch(`${base}/`, { method: 'POST' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'GET');
  });
});

test('非法百分号编码：先判方法，再安全解码', async () => {
  await withServer(async ({ server }) => {
    const port = server.address().port;
    const body = JSON.stringify({ completed: true });
    let r = await raw(port, 'GET', '/api/todos/%');
    assert.equal(r.status, 405);
    assert.equal(r.headers.allow, 'PATCH, DELETE');
    r = await raw(port, 'PATCH', '/api/todos/%', body);
    assert.equal(r.status, 400);
    assert.equal(r.headers['content-type'], 'application/json; charset=utf-8');
    assert.ok(JSON.parse(r.text).error);
    r = await raw(port, 'DELETE', '/api/todos/%');
    assert.equal(r.status, 400);
    r = await raw(port, 'PATCH', '/api/todos/%E0%A4%A', body);
    assert.equal(r.status, 400);
  });
});

test('并发创建无丢失，重启后状态一致', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'todo-persist-test-'));
  const dataFile = join(dir, 'todos.json');
  const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));
  let server = null;
  try {
    server = createServer({ dataFile });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    let base = `http://127.0.0.1:${server.address().port}`;
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) =>
      fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: `并发-${i}` }) })));
    assert.ok(results.every((r) => r.status === 201));
    const created = await Promise.all(results.map((r) => r.json()));
    const expectedTitles = Array.from({ length: 20 }, (_, i) => `并发-${i}`);
    assert.deepEqual(
      created.map((t) => t.title).sort(),
      [...expectedTitles].sort(),
      '20 条创建的标题必须完整'
    );
    assert.equal(new Set(created.map((t) => t.id)).size, 20, '20 条创建的 ID 必须唯一');
    assert.ok(created.every((t) => t.completed === false));

    // 并发写入的落盘顺序不确定，按 ID 排序后比较完整记录，避免顺序误判。
    const before = await fetch(`${base}/api/todos`).then((r) => r.json());
    assert.deepEqual(byId(before), byId(created), '创建后列表应包含全部 20 条完整记录');
    server.close();
    await once(server, 'close');
    server = null;

    server = createServer({ dataFile });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}`;
    const after = await fetch(`${base}/api/todos`).then((r) => r.json());
    // 重启不改变存储顺序，因此完整列表（ID/标题/完成态/顺序）必须逐项一致。
    assert.deepEqual(after, before, '重启前后完整列表（ID/标题/完成态/顺序）必须一致');
  } finally {
    if (server && server.listening) {
      server.close();
      await once(server, 'close');
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test('损坏或内容不合法的数据返回 500 且原文件逐字节保留', async () => {
  const badCases = [
    ['非法 JSON', '{broken'],
    ['非法 id', JSON.stringify([{ id: 'invalid', title: 'x', completed: false }])],
    ['空白标题', JSON.stringify([{ id: '11111111-1111-1111-1111-111111111111', title: ' ', completed: false }])],
    ['重复 id', JSON.stringify([
      { id: '11111111-1111-1111-1111-111111111111', title: 'a', completed: false },
      { id: '11111111-1111-1111-1111-111111111111', title: 'b', completed: false },
    ])],
    ['重复 id（仅大小写）', JSON.stringify([
      { id: 'f81d4fae-7dec-41d0-a765-00a0c91e6bf6', title: 'a', completed: false },
      { id: 'F81D4FAE-7DEC-41D0-A765-00A0C91E6BF6', title: 'b', completed: false },
    ])],
    ['额外字段', JSON.stringify([{ id: '11111111-1111-1111-1111-111111111111', title: 'a', completed: false, extra: 1 }])],
    ['completed 非布尔', JSON.stringify([{ id: '11111111-1111-1111-1111-111111111111', title: 'a', completed: 'false' }])],
  ];
  for (const [label, rawData] of badCases) {
    await withServer(async ({ base, dataFile }) => {
      await mkdir(dirname(dataFile), { recursive: true });
      await writeFile(dataFile, rawData, 'utf8');
      const before = await readFile(dataFile, 'utf8');
      let res = await fetch(`${base}/api/todos`);
      assert.equal(res.status, 500, label);
      res = await fetch(`${base}/api/todos`, { method: 'POST', ...json({ title: '合法写入' }) });
      assert.equal(res.status, 500, label);
      assert.equal(await readFile(dataFile, 'utf8'), before, `${label} 原文件被改写`);
    });
  }
});

test('存储层直接校验：合法数据可读，损坏数据抛错', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'todo-store-test-'));
  const dataFile = join(dir, 'todos.json');
  try {
    const store = createTodoStore({ dataFile });
    await writeFile(dataFile, JSON.stringify([
      { id: '11111111-1111-1111-1111-111111111111', title: '合法', completed: false },
    ]), 'utf8');
    assert.equal((await store.list()).length, 1);
    await writeFile(dataFile, JSON.stringify([
      { id: '11111111-1111-1111-1111-111111111111', title: 'a', completed: false },
      { id: '11111111-1111-1111-1111-111111111111', title: 'b', completed: false },
    ]), 'utf8');
    await assert.rejects(() => store.list(), /存储数据损坏/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('静态资源映射：已合入的前端文件可访问', async () => {
  await withServer(async ({ base }) => {
    let res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(await res.text(), /<!doctype html>/i);
    for (const path of ['/styles.css', '/app.mjs', '/todo-actions.mjs']) {
      res = await fetch(`${base}${path}`);
      assert.equal(res.status, 200, path);
    }
  });
});

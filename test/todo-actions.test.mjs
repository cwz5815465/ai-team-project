import test from 'node:test';
import assert from 'node:assert/strict';
import { createTodoActions } from '../src/public/todo-actions.mjs';

// 注入模拟请求：断言四类动作的方法、路径、请求体与响应处理。
// 测试对象即页面事件实际导入的同一模块 src/public/todo-actions.mjs。
function ok(body, init = { status: 200 }) {
  return {
    ok: init.ok ?? (init.status >= 200 && init.status < 300),
    status: init.status,
    statusText: init.statusText || '',
    json: async () => body,
  };
}

test('Node 环境导入模块无 DOM 副作用', () => {
  assert.equal(typeof globalThis.document, 'undefined');
  assert.equal(typeof createTodoActions, 'function');
});

test('load 使用相对路径 GET 并返回列表', async () => {
  let seen;
  const actions = createTodoActions({ fetchImpl: async (url, opts) => {
    seen = { url, opts };
    return ok([{ id: 'a', title: '甲', completed: false }]);
  } });
  const list = await actions.load();
  assert.deepEqual(list, [{ id: 'a', title: '甲', completed: false }]);
  assert.equal(seen.url, '/api/todos');
  assert.equal(seen.opts.method, 'GET');
});

test('load 遇到非数组响应时报错', async () => {
  const actions = createTodoActions({ fetchImpl: async () => ok({ nope: true }) });
  await assert.rejects(() => actions.load(), /格式无效/);
});

test('add 裁剪标题并 POST 正确请求体', async () => {
  let seen;
  const actions = createTodoActions({ fetchImpl: async (url, opts) => {
    seen = { url, opts };
    return ok({ id: 'b', title: '牛奶', completed: false }, { status: 201 });
  } });
  const created = await actions.add('  牛奶  ');
  assert.deepEqual(created, { id: 'b', title: '牛奶', completed: false });
  assert.equal(seen.url, '/api/todos');
  assert.equal(seen.opts.method, 'POST');
  assert.equal(seen.opts.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(seen.opts.body), { title: '牛奶' });
});

test('add 对空白与超限标题本地拒绝，不发请求', async () => {
  let called = 0;
  const actions = createTodoActions({ fetchImpl: async () => { called++; return ok([]); } });
  await assert.rejects(() => actions.add('   '), /标题不能为空/);
  await assert.rejects(() => actions.add('x'.repeat(201)), /200/);
  await assert.rejects(() => actions.add(123), /标题必须是字符串/);
  assert.equal(called, 0);
});

test('setCompleted 发送 PATCH 正确路径与请求体，支持取消完成', async () => {
  let seen;
  const actions = createTodoActions({ fetchImpl: async (url, opts) => {
    seen = { url, opts };
    return ok({ id: 'a b', title: '甲', completed: false });
  } });
  const updated = await actions.setCompleted('a b', false);
  assert.equal(updated.completed, false);
  assert.equal(seen.url, '/api/todos/a%20b');
  assert.equal(seen.opts.method, 'PATCH');
  assert.deepEqual(JSON.parse(seen.opts.body), { completed: false });
});

test('setCompleted 校验 id 与完成状态类型', async () => {
  let called = 0;
  const actions = createTodoActions({ fetchImpl: async () => { called++; return ok({}); } });
  await assert.rejects(() => actions.setCompleted('', true), /ID 无效/);
  await assert.rejects(() => actions.setCompleted('a', 'yes'), /布尔值/);
  assert.equal(called, 0);
});

test('remove 对 204 不读 JSON 并返回 undefined', async () => {
  let jsonCalled = 0;
  let seen;
  const actions = createTodoActions({ fetchImpl: async (url, opts) => {
    seen = { url, opts };
    return { ok: true, status: 204, statusText: 'No Content', json: async () => { jsonCalled++; return null; } };
  } });
  const result = await actions.remove('a/b');
  assert.equal(result, undefined);
  assert.equal(jsonCalled, 0);
  assert.equal(seen.url, '/api/todos/a%2Fb');
  assert.equal(seen.opts.method, 'DELETE');
});

test('错误响应提取服务端 error 消息', async () => {
  const actions = createTodoActions({ fetchImpl: async () => ok({ error: '标题长度必须为 1 到 200 个字符' }, { status: 400 }) });
  await assert.rejects(() => actions.add('x'), /标题长度必须为 1 到 200 个字符/);
});

test('非 JSON 错误体回退到状态文本', async () => {
  const actions = createTodoActions({ fetchImpl: async () => ({
    ok: false, status: 503, statusText: 'Service Unavailable',
    json: async () => { throw new Error('not json'); },
  }) });
  await assert.rejects(() => actions.load(), /503/);
});

test('网络失败提供可读错误', async () => {
  const actions = createTodoActions({ fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  await assert.rejects(() => actions.load(), /ECONNREFUSED/);
});

test('缺少 fetch 实现时给出明确错误', async () => {
  // 必须在构造前移除全局 fetch：createTodoActions 在构造时绑定 fetch 实现。
  const saved = globalThis.fetch;
  try {
    delete globalThis.fetch;
    const actions = createTodoActions({ fetchImpl: null });
    await assert.rejects(() => actions.load(), /未提供可用的 fetch/);
  } finally {
    globalThis.fetch = saved;
  }
});

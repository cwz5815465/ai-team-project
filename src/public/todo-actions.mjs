const PATH = '/api/todos';
const MAX_TITLE_LENGTH = 200;

function normalizeTitle(value) {
  if (typeof value !== 'string') {
    throw new Error('标题必须是字符串');
  }
  const title = value.trim();
  if (title.length < 1) {
    throw new Error('标题不能为空');
  }
  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(`标题长度不能超过 ${MAX_TITLE_LENGTH} 个字符`);
  }
  return title;
}

function checkId(id) {
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('待办 ID 无效');
  }
}

async function readError(res) {
  let detail = '';
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string' && body.error) detail = body.error;
  } catch {
    // 非 JSON 错误体时使用状态文本
  }
  return detail || `请求失败（${res.status} ${res.statusText || '未知错误'}）`;
}

async function request(fetchImpl, url, options, label) {
  let res;
  try {
    res = await fetchImpl(url, options);
  } catch (error) {
    throw new Error(`${label}失败：${error && error.message ? error.message : '网络错误'}`);
  }
  if (!res.ok) {
    throw new Error(`${label}失败：${await readError(res)}`);
  }
  return res;
}

export function createTodoActions({ fetchImpl } = {}) {
  const doFetch = fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);

  function requireFetch() {
    if (typeof doFetch !== 'function') {
      throw new Error('未提供可用的 fetch 实现');
    }
    return doFetch;
  }

  return {
    async load() {
      const res = await request(requireFetch(), PATH, { method: 'GET' }, '加载待办');
      const data = await res.json();
      if (!Array.isArray(data)) {
        throw new Error('加载待办失败：服务端返回格式无效');
      }
      return data;
    },

    async add(title) {
      const clean = normalizeTitle(title);
      const res = await request(requireFetch(), PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean }),
      }, '添加待办');
      return res.json();
    },

    async setCompleted(id, completed) {
      checkId(id);
      if (typeof completed !== 'boolean') {
        throw new Error('完成状态必须是布尔值');
      }
      const res = await request(requireFetch(), `${PATH}/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed }),
      }, '更新待办');
      return res.json();
    },

    async remove(id) {
      checkId(id);
      await request(requireFetch(), `${PATH}/${encodeURIComponent(id)}`, { method: 'DELETE' }, '删除待办');
      return undefined;
    },
  };
}

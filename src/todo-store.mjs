import { readFile, writeFile, rename, unlink, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DATA_FILE = fileURLToPath(new URL('../data/todos.json', import.meta.url));

function missing(error) {
  return error && error.code === 'ENOENT';
}

function validTodo(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.id === 'string' && typeof value.title === 'string' &&
    typeof value.completed === 'boolean';
}

async function readTodos(dataFile) {
  let raw;
  try {
    raw = await readFile(dataFile, 'utf8');
  } catch (error) {
    if (missing(error)) return [];
    throw error;
  }

  let items;
  try {
    items = JSON.parse(raw);
  } catch {
    throw new Error('存储数据损坏');
  }
  if (!Array.isArray(items) || !items.every(validTodo)) {
    throw new Error('存储数据损坏');
  }
  return items;
}

async function writeTodos(dataFile, items) {
  const dir = dirname(dataFile);
  await mkdir(dir, { recursive: true });
  const temp = `${dataFile}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(items, null, 2), 'utf8');
    await rename(temp, dataFile);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

export function createTodoStore({ dataFile = DEFAULT_DATA_FILE } = {}) {
  let tail = Promise.resolve();

  function serialize(task) {
    const result = tail.then(task, task);
    tail = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    list() {
      return serialize(() => readTodos(dataFile));
    },

    add(todo) {
      return serialize(async () => {
        const items = await readTodos(dataFile);
        items.push(todo);
        await writeTodos(dataFile, items);
        return todo;
      });
    },

    setCompleted(id, completed) {
      return serialize(async () => {
        const items = await readTodos(dataFile);
        const item = items.find((entry) => entry.id === id);
        if (!item) return null;
        item.completed = completed;
        await writeTodos(dataFile, items);
        return item;
      });
    },

    remove(id) {
      return serialize(async () => {
        const items = await readTodos(dataFile);
        const index = items.findIndex((entry) => entry.id === id);
        if (index === -1) return false;
        items.splice(index, 1);
        await writeTodos(dataFile, items);
        return true;
      });
    },
  };
}

import { createTodoActions } from './todo-actions.mjs';

const actions = createTodoActions();

const form = document.getElementById('todo-form');
const input = document.getElementById('todo-input');
const submit = document.getElementById('todo-submit');
const list = document.getElementById('todo-list');
const statusEl = document.getElementById('status');
const errorEl = document.getElementById('error');
const retry = document.getElementById('retry');

let todos = [];
let busy = false;
let loadEpoch = 0;

function setBusy(value) {
  busy = value;
  submit.disabled = value;
  input.disabled = value;
  retry.disabled = value;
  for (const control of list.querySelectorAll('input, button')) {
    control.disabled = value;
  }
}

function beginWrite() {
  loadEpoch++;
  setBusy(true);
}

function showError(message) {
  errorEl.textContent = message || '';
  errorEl.hidden = !message;
}

function setStatus(message) {
  statusEl.textContent = message || '';
  statusEl.hidden = !message;
}

function render() {
  list.replaceChildren();

  if (todos.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'status';
    empty.textContent = '暂无待办，添加一条开始吧。';
    list.append(empty);
    return;
  }

  for (const todo of todos) {
    const item = document.createElement('li');
    item.className = todo.completed ? 'todo-item is-done' : 'todo-item';

    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(todo.completed);
    checkbox.dataset.action = 'toggle';
    checkbox.dataset.id = todo.id;

    const title = document.createElement('span');
    title.className = 'todo-title';
    title.textContent = todo.title;

    label.append(checkbox, title);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-button';
    remove.textContent = '删除';
    remove.dataset.action = 'remove';
    remove.dataset.id = todo.id;

    item.append(label, remove);
    list.append(item);
  }
  setBusy(busy);
}

async function load() {
  const epoch = ++loadEpoch;
  showError('');
  setStatus('正在加载待办…');
  retry.hidden = true;
  setBusy(true);
  try {
    const loaded = await actions.load();
    if (epoch !== loadEpoch) return;
    todos = loaded;
    render();
    setStatus('');
  } catch (error) {
    if (epoch !== loadEpoch) return;
    setStatus('');
    showError(error.message);
    retry.hidden = false;
  } finally {
    if (epoch === loadEpoch) setBusy(false);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;

  const title = input.value;
  showError('');
  beginWrite();
  try {
    const created = await actions.add(title);
    todos.push(created);
    input.value = '';
    render();
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
    render();
    input.focus();
  }
});

list.addEventListener('change', async (event) => {
  const target = event.target;
  if (busy || !(target instanceof HTMLInputElement) || target.dataset.action !== 'toggle') return;

  const id = target.dataset.id;
  const item = todos.find((entry) => entry.id === id);
  if (!item) return;
  const next = target.checked;

  showError('');
  beginWrite();
  try {
    const updated = await actions.setCompleted(id, next);
    const index = todos.findIndex((entry) => entry.id === id);
    if (index !== -1) todos[index] = updated;
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
    render();
  }
});

list.addEventListener('click', async (event) => {
  const target = event.target;
  if (busy || !(target instanceof HTMLButtonElement) || target.dataset.action !== 'remove') return;

  const id = target.dataset.id;
  showError('');
  beginWrite();
  try {
    await actions.remove(id);
    todos = todos.filter((entry) => entry.id !== id);
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
    render();
  }
});

retry.addEventListener('click', load);

load();

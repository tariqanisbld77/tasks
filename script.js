/* script.js
   Task manager: vanilla JS, one state object, one render() function */

// ---------- Constants ----------
const STORAGE_KEY = 'tasksApp.v1';
const THEME_KEY = 'tasksApp.theme';
const UNDO_DELAY = 5000;
const MAX_TITLE_LENGTH = 120;
const FILTERS = ['all', 'active', 'completed'];
const SORTS = ['newest', 'due', 'priority'];
const PRIORITIES = ['low', 'medium', 'high'];
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

// ---------- State ----------
const state = {
  tasks: [],
  filter: 'all',
  sort: 'newest',
  search: '',
  theme: 'light',
  editingId: null,
  pendingDelete: null,   // { tasks: [...], timerId }
  justAddedId: null,
  focusRequest: null,    // { id?, selector } applied after the next render
  storageAvailable: true
};

// ---------- DOM refs ----------
const $ = (id) => document.getElementById(id);
const addForm           = $('add-form');
const titleInput        = $('task-title');
const dueInput          = $('task-due');
const priorityInput     = $('task-priority');
const formError         = $('form-error');
const taskList          = $('task-list');
const counterEl         = $('counter');
const searchInput       = $('search-input');
const sortSelect        = $('sort-select');
const themeToggle       = $('theme-toggle');
const clearCompletedBtn = $('clear-completed-btn');
const clearFilterBtn    = $('clear-filter-btn');
const emptyState        = $('empty-state');
const emptyFilterState  = $('empty-filter-state');
const emptyFilterText   = $('empty-filter-text');
const undoToast         = $('undo-toast');
const undoToastText     = $('undo-toast-text');
const undoBtn           = $('undo-btn');
const noticeEl          = $('notice');

// ---------- Init ----------
init();

function init() {
  loadState();
  applyTheme(state.theme, false);
  bindEvents();
  syncToolbarUI();
  render();
}

// ---------- Helpers ----------
function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function systemTheme() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function showNotice(title, text) {
  $('notice-title').textContent = title;
  $('notice-text').textContent = text;
  noticeEl.hidden = false;
}

// ---------- Storage ----------
function testStorage() {
  try {
    const k = '__storage_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch (e) {
    return false;
  }
}

// Clean up one saved task. Returns null if it is unusable.
function normalizeTask(t) {
  if (!t || typeof t.id !== 'string' || typeof t.title !== 'string') return null;
  const title = t.title.trim().slice(0, MAX_TITLE_LENGTH);
  if (!title) return null;
  return {
    id: t.id,
    title,
    done: t.done === true,
    due: typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : null,
    priority: PRIORITIES.includes(t.priority) ? t.priority : 'medium',
    createdAt: Number.isFinite(t.createdAt) ? t.createdAt : Date.now()
  };
}

function loadState() {
  state.theme = systemTheme(); // default, also used when storage is unavailable
  state.storageAvailable = testStorage();

  if (!state.storageAvailable) {
    showNotice('Storage unavailable.', "Your tasks won't be saved after you close this page.");
    return;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data.tasks)) state.tasks = data.tasks.map(normalizeTask).filter(Boolean);
      if (FILTERS.includes(data.filter)) state.filter = data.filter;
      if (SORTS.includes(data.sort)) state.sort = data.sort;
    }
  } catch (err) {
    state.tasks = [];
    showNotice('Saved data could not be read.', 'Starting with an empty list.');
  }

  try {
    const theme = localStorage.getItem(THEME_KEY);
    if (theme === 'light' || theme === 'dark') state.theme = theme;
  } catch (err) { /* keep the system theme */ }
}

function saveState() {
  if (!state.storageAvailable) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      tasks: state.tasks,
      filter: state.filter,
      sort: state.sort
    }));
  } catch (err) { /* quota exceeded or blocked: keep working */ }
}

function saveTheme() {
  if (!state.storageAvailable) return;
  try { localStorage.setItem(THEME_KEY, state.theme); } catch (err) { /* ignore */ }
}

// ---------- Theme ----------
function applyTheme(theme, persist) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  const icon = themeToggle.querySelector('.theme-icon');
  const dark = theme === 'dark';
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  icon.textContent = dark ? '☀️' : '🌙';
  if (persist) saveTheme();
}

// ---------- Events ----------
function bindEvents() {
  addForm.addEventListener('submit', handleAdd);

  // Event delegation: one listener per event type for the whole list
  taskList.addEventListener('click', handleListClick);
  taskList.addEventListener('change', handleListChange);
  taskList.addEventListener('submit', handleEditSubmit);

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => setFilter(btn.dataset.filter));
  });

  searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    render();
  });
  sortSelect.addEventListener('change', (e) => setSort(e.target.value));
  themeToggle.addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark', true));
  clearCompletedBtn.addEventListener('click', clearCompleted);
  clearFilterBtn.addEventListener('click', clearFilterAndSearch);
  undoBtn.addEventListener('click', undoDelete);

  // Esc cancels editing
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.editingId) cancelEdit();
  });
}

// ---------- Add ----------
function handleAdd(e) {
  e.preventDefault();
  const title = titleInput.value.trim();

  if (!title) {
    showFormError('Please enter a task title.', 'Type what you need to do, then press Add or Enter.');
    titleInput.focus();
    return;
  }
  if (title.length > MAX_TITLE_LENGTH) {
    showFormError(`The title is too long (${title.length}/${MAX_TITLE_LENGTH}).`, `Shorten it to ${MAX_TITLE_LENGTH} characters or fewer.`);
    titleInput.focus();
    return;
  }

  addTask({ title, due: dueInput.value || null, priority: priorityInput.value });

  titleInput.value = '';
  dueInput.value = '';
  priorityInput.value = 'medium';
  clearFormError();
  titleInput.focus();
}

function addTask({ title, due, priority }) {
  const task = { id: generateId(), title, due, priority, done: false, createdAt: Date.now() };
  state.tasks.unshift(task);
  state.justAddedId = task.id;
  saveState();
  render();
  state.justAddedId = null; // the enter animation only plays on this render
}

function showFormError(message, hint) {
  formError.textContent = `${message} ${hint}`;
  formError.hidden = false;
}

function clearFormError() {
  formError.hidden = true;
  formError.textContent = '';
}

// ---------- List events ----------
function handleListClick(e) {
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;
  const item = actionEl.closest('.task-item');
  if (!item) return;

  const action = actionEl.dataset.action;
  if (action === 'edit') startEdit(item.dataset.id);
  else if (action === 'cancel') cancelEdit();
  else if (action === 'delete') removeTasks([item.dataset.id], 'Task deleted.');
}

function handleListChange(e) {
  const checkbox = e.target.closest('.task-checkbox input');
  if (!checkbox) return;
  const item = checkbox.closest('.task-item');
  if (item) toggleTask(item.dataset.id, checkbox.checked);
}

function handleEditSubmit(e) {
  e.preventDefault();
  const form = e.target.closest('.task-edit');
  if (!form) return;

  const id = form.closest('.task-item').dataset.id;
  const titleEl = form.querySelector('.edit-title');
  const title = titleEl.value.trim();
  const errEl = form.querySelector('.edit-error');

  if (!title || title.length > MAX_TITLE_LENGTH) {
    errEl.textContent = !title
      ? 'The title cannot be empty. Type a title or press Cancel.'
      : `The title is too long. Keep it to ${MAX_TITLE_LENGTH} characters or fewer.`;
    errEl.hidden = false;
    titleEl.focus();
    return;
  }

  updateTask(id, {
    title,
    due: form.querySelector('.edit-due').value || null,
    priority: form.querySelector('.edit-priority').value
  });
}

// ---------- Task operations ----------
function updateTask(id, updates) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;
  Object.assign(task, updates);
  state.editingId = null;
  state.focusRequest = { id, selector: '[data-action="edit"]' };
  saveState();
  render();
}

function toggleTask(id, done) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;
  task.done = done;
  // Keep keyboard focus on the same checkbox after the list is rebuilt
  state.focusRequest = { id, selector: '.task-checkbox input' };
  saveState();
  render();
}

function startEdit(id) {
  state.editingId = id;
  state.focusRequest = { id, selector: '.edit-title' };
  render();
}

function cancelEdit() {
  const id = state.editingId;
  state.editingId = null;
  state.focusRequest = { id, selector: '[data-action="edit"]' };
  render();
}

// Remove one or more tasks, with an Undo message for a few seconds
function removeTasks(ids, message) {
  const removed = state.tasks.filter((t) => ids.includes(t.id));
  if (removed.length === 0) return;

  state.tasks = state.tasks.filter((t) => !ids.includes(t.id));
  state.editingId = null;

  // An earlier deletion that is still undoable becomes permanent
  if (state.pendingDelete) clearTimeout(state.pendingDelete.timerId);
  state.pendingDelete = { tasks: removed, timerId: setTimeout(dismissUndo, UNDO_DELAY) };

  saveState();
  undoToastText.textContent = message;
  undoToast.hidden = false;
  state.focusRequest = { selector: '#undo-btn' }; // lets keyboard users undo right away
  render();
}

function undoDelete() {
  if (!state.pendingDelete) return;
  clearTimeout(state.pendingDelete.timerId);
  const restored = state.pendingDelete.tasks;
  state.pendingDelete = null;
  state.tasks.push(...restored);
  hideUndoToast();
  state.focusRequest = { id: restored[0].id, selector: '.task-checkbox input' };
  saveState();
  render();
}

function dismissUndo() {
  state.pendingDelete = null;
  hideUndoToast();
}

function hideUndoToast() {
  // Do not strand keyboard focus on a button that is about to disappear
  if (document.activeElement === undoBtn) {
    const fallback = document.querySelector('.filter-btn.active');
    if (fallback) fallback.focus();
  }
  undoToast.hidden = true;
}

function clearCompleted() {
  const ids = state.tasks.filter((t) => t.done).map((t) => t.id);
  if (ids.length === 0) return;
  removeTasks(ids, ids.length === 1 ? '1 completed task cleared.' : `${ids.length} completed tasks cleared.`);
}

// ---------- Filter / sort / search ----------
function setFilter(filter) {
  state.filter = filter;
  saveState();
  syncToolbarUI();
  render();
}

function setSort(sort) {
  state.sort = sort;
  saveState();
  render();
}

function clearFilterAndSearch() {
  state.filter = 'all';
  state.search = '';
  searchInput.value = '';
  saveState();
  syncToolbarUI();
  render();
  searchInput.focus();
}

function syncToolbarUI() {
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    const active = btn.dataset.filter === state.filter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  sortSelect.value = state.sort;
}

// ---------- Derived data ----------
function getVisibleTasks() {
  let list = state.tasks.slice();

  if (state.filter === 'active') list = list.filter((t) => !t.done);
  else if (state.filter === 'completed') list = list.filter((t) => t.done);

  const q = state.search.trim().toLowerCase();
  if (q) list = list.filter((t) => t.title.toLowerCase().includes(q));

  const newestFirst = (a, b) => b.createdAt - a.createdAt;
  if (state.sort === 'newest') {
    list.sort(newestFirst);
  } else if (state.sort === 'due') {
    list.sort((a, b) => {
      if (a.due && b.due) return a.due.localeCompare(b.due) || newestFirst(a, b);
      if (a.due) return -1;
      if (b.due) return 1;
      return newestFirst(a, b);
    });
  } else {
    list.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || newestFirst(a, b));
  }
  return list;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function isOverdue(task) {
  if (task.done || !task.due) return false;
  return new Date(task.due + 'T00:00:00') < startOfToday();
}

function formatDue(isoDate) {
  const d = new Date(isoDate + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return isoDate;
  const days = Math.round((d - startOfToday()) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ---------- Render ----------
function render() {
  const visible = getVisibleTasks();
  const activeCount = state.tasks.filter((t) => !t.done).length;
  const hasAny = state.tasks.length > 0;
  const isFiltering = state.filter !== 'all' || state.search.trim() !== '';

  counterEl.textContent = `${activeCount} ${activeCount === 1 ? 'task' : 'tasks'} left`;
  clearCompletedBtn.disabled = !state.tasks.some((t) => t.done);

  emptyState.hidden = hasAny;
  emptyFilterState.hidden = !hasAny || visible.length > 0 || !isFiltering;

  if (!emptyFilterState.hidden) {
    if (state.search.trim()) emptyFilterText.textContent = `No tasks match "${state.search.trim()}".`;
    else if (state.filter === 'active') emptyFilterText.textContent = 'No active tasks. Everything is done!';
    else emptyFilterText.textContent = 'No completed tasks yet.';
  }

  taskList.textContent = '';
  visible.forEach((task) => taskList.appendChild(buildTaskItem(task)));

  applyFocusRequest();
}

// Rebuilding the list removes the focused element, so we put focus back.
function applyFocusRequest() {
  const req = state.focusRequest;
  if (!req) return;
  state.focusRequest = null;

  let target = null;
  if (req.id) {
    const li = Array.from(taskList.children).find((el) => el.dataset.id === req.id);
    if (li) target = li.querySelector(req.selector);
  } else {
    target = document.querySelector(req.selector);
  }
  if (!target) target = document.querySelector('.filter-btn.active');
  if (!target) return;

  target.focus();
  if (target.classList.contains('edit-title')) target.select();
}

function buildTaskItem(task) {
  const li = document.createElement('li');
  li.className = 'task-item';
  li.dataset.id = task.id;

  const overdue = isOverdue(task);
  if (task.done) li.classList.add('task-item--done');
  if (overdue) li.classList.add('task-item--overdue');
  if (state.justAddedId === task.id) li.classList.add('task-item--enter');

  if (state.editingId === task.id) {
    li.appendChild(buildEditForm(task));
    return li;
  }

  // Checkbox
  const checkboxWrap = document.createElement('label');
  checkboxWrap.className = 'task-checkbox';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = task.done;
  checkbox.setAttribute('aria-label', `${task.title}: mark as ${task.done ? 'not done' : 'done'}`);
  const checkmark = document.createElement('span');
  checkmark.className = 'checkmark';
  checkmark.setAttribute('aria-hidden', 'true');
  checkboxWrap.append(checkbox, checkmark);

  // Content
  const content = document.createElement('div');
  content.className = 'task-content';

  const titleEl = document.createElement('div');
  titleEl.className = 'task-title';
  titleEl.textContent = task.title;

  const meta = document.createElement('div');
  meta.className = 'task-meta';

  if (task.due) {
    const dueEl = document.createElement('span');
    dueEl.className = 'task-due';
    dueEl.textContent = formatDue(task.due);
    meta.appendChild(dueEl);
  }

  const priorityEl = document.createElement('span');
  priorityEl.className = `priority-label priority-label--${task.priority}`;
  priorityEl.textContent = task.priority;
  meta.appendChild(priorityEl);

  if (overdue) {
    const badge = document.createElement('span');
    badge.className = 'overdue-badge';
    badge.textContent = 'Overdue';
    meta.appendChild(badge);
  }

  content.append(titleEl, meta);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'icon-btn-sm';
  editBtn.dataset.action = 'edit';
  editBtn.setAttribute('aria-label', `Edit task: ${task.title}`);
  editBtn.textContent = '✎';

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'icon-btn-sm icon-btn-sm--danger';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.setAttribute('aria-label', `Delete task: ${task.title}`);
  deleteBtn.textContent = '✕';

  actions.append(editBtn, deleteBtn);
  li.append(checkboxWrap, content, actions);
  return li;
}

function buildEditForm(task) {
  const form = document.createElement('form');
  form.className = 'task-edit';
  form.setAttribute('aria-label', 'Edit task');
  form.noValidate = true;

  // Title
  const row1 = document.createElement('div');
  row1.className = 'task-edit-row';
  const titleLabel = document.createElement('label');
  titleLabel.className = 'sr-only';
  titleLabel.textContent = 'Task title';
  titleLabel.htmlFor = `edit-title-${task.id}`;
  const titleEl = document.createElement('input');
  titleEl.type = 'text';
  titleEl.className = 'input input--title edit-title';
  titleEl.id = `edit-title-${task.id}`;
  titleEl.value = task.title;
  titleEl.maxLength = MAX_TITLE_LENGTH;
  row1.append(titleLabel, titleEl);

  // Due date and priority
  const row2 = document.createElement('div');
  row2.className = 'task-edit-row';

  const dueLabel = document.createElement('label');
  dueLabel.className = 'field-label';
  dueLabel.textContent = 'Due';
  dueLabel.htmlFor = `edit-due-${task.id}`;
  const dueEl = document.createElement('input');
  dueEl.type = 'date';
  dueEl.className = 'input input--date edit-due';
  dueEl.id = `edit-due-${task.id}`;
  dueEl.value = task.due || '';

  const priorityLabel = document.createElement('label');
  priorityLabel.className = 'field-label';
  priorityLabel.textContent = 'Priority';
  priorityLabel.htmlFor = `edit-priority-${task.id}`;
  const prioritySelect = document.createElement('select');
  prioritySelect.className = 'input input--select edit-priority';
  prioritySelect.id = `edit-priority-${task.id}`;
  PRIORITIES.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p;
    opt.textContent = p.charAt(0).toUpperCase() + p.slice(1);
    opt.selected = p === task.priority;
    prioritySelect.appendChild(opt);
  });

  row2.append(dueLabel, dueEl, priorityLabel, prioritySelect);

  // Inline error
  const err = document.createElement('div');
  err.className = 'form-error edit-error';
  err.setAttribute('role', 'alert');
  err.hidden = true;

  // Buttons
  const actions = document.createElement('div');
  actions.className = 'task-edit-actions';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn-ghost btn-sm';
  cancelBtn.dataset.action = 'cancel';
  cancelBtn.textContent = 'Cancel';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'btn btn-primary btn-sm';
  saveBtn.textContent = 'Save';
  actions.append(cancelBtn, saveBtn);

  form.append(row1, row2, err, actions);
  return form;
}

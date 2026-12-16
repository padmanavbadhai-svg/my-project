import { TodoStore, getLocalTodayISO, isTaskOverdue } from './store.js';
import { loadTasks, saveTasks, loadTheme, saveTheme } from './storage.js';

const PRIORITY_LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const store = new TodoStore(loadTasks());

const elements = {
  themeToggle: document.getElementById('theme-toggle'),
  themeIcon: document.getElementById('theme-icon'),
  exportBtn: document.getElementById('export-btn'),
  importInput: document.getElementById('import-input'),

  statTotal: document.getElementById('stat-total'),
  statActive: document.getElementById('stat-active'),
  statCompleted: document.getElementById('stat-completed'),
  statOverdue: document.getElementById('stat-overdue'),
  progressFill: document.getElementById('progress-fill'),
  progressText: document.getElementById('progress-text'),

  taskForm: document.getElementById('task-form'),
  taskTitle: document.getElementById('task-title'),
  taskPriority: document.getElementById('task-priority'),
  taskDue: document.getElementById('task-due'),
  taskTags: document.getElementById('task-tags'),
  taskNotes: document.getElementById('task-notes'),
  formError: document.getElementById('form-error'),

  searchInput: document.getElementById('search-input'),
  filterPills: document.querySelectorAll('.filter-pills .pill'),
  priorityFilter: document.getElementById('priority-filter'),
  tagFilter: document.getElementById('tag-filter'),
  sortSelect: document.getElementById('sort-select'),

  resultsCount: document.getElementById('results-count'),
  toggleAllBtn: document.getElementById('toggle-all-btn'),
  clearCompletedBtn: document.getElementById('clear-completed-btn'),

  taskList: document.getElementById('task-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDescription: document.getElementById('empty-description'),

  editDialog: document.getElementById('edit-dialog'),
  editForm: document.getElementById('edit-form'),
  editId: document.getElementById('edit-id'),
  editTitle: document.getElementById('edit-title'),
  editPriority: document.getElementById('edit-priority'),
  editDue: document.getElementById('edit-due'),
  editTags: document.getElementById('edit-tags'),
  editNotes: document.getElementById('edit-notes'),
  editError: document.getElementById('edit-error'),
  editCancelBtn: document.getElementById('edit-cancel-btn'),
  editCancelX: document.getElementById('edit-cancel-x'),

  toast: document.getElementById('toast'),
  toastMessage: document.getElementById('toast-message'),
  toastUndoBtn: document.getElementById('toast-undo-btn'),
};

let toastTimer = null;
let draggedTaskId = null;

/**
 * Resolves initial theme from storage or system preference.
 * @returns {'light' | 'dark'}
 */
function resolveInitialTheme() {
  const saved = loadTheme();
  if (saved) return saved;
  const prefersDark = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
}

/**
 * Applies and optionally persists the active color theme.
 * @param {'light' | 'dark'} theme
 * @param {boolean} [persist]
 */
function applyTheme(theme, persist = false) {
  document.documentElement.setAttribute('data-theme', theme);
  elements.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
  if (persist) {
    saveTheme(theme);
  }
}

/**
 * Displays a temporary notification toast with optional Undo action.
 * @param {string} message
 * @param {{ showUndo?: boolean }} [options]
 */
function showToast(message, { showUndo = false } = {}) {
  clearTimeout(toastTimer);
  elements.toastMessage.textContent = message;
  elements.toastUndoBtn.hidden = !showUndo;
  elements.toast.hidden = false;

  toastTimer = setTimeout(() => {
    elements.toast.hidden = true;
  }, 5000);
}

/**
 * Formats a YYYY-MM-DD date string for display.
 * @param {string} isoDate
 * @returns {string}
 */
function formatDueDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Updates the tag filter dropdown to reflect all tags present in the store.
 */
function syncTagFilterOptions() {
  const tags = store.getAllTags();
  const current = store.filters.tag;
  elements.tagFilter.replaceChildren();

  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = 'All tags';
  elements.tagFilter.appendChild(allOption);

  for (const tag of tags) {
    const option = document.createElement('option');
    option.value = tag;
    option.textContent = `#${tag}`;
    elements.tagFilter.appendChild(option);
  }

  if (current !== 'all' && !tags.includes(current)) {
    store.setFilters({ tag: 'all' });
  }
  elements.tagFilter.value = store.filters.tag;
}

/**
 * Builds a single task list item element safely using DOM APIs.
 * @param {object} task
 * @param {number} index
 * @param {number} totalVisible
 * @param {string} todayISO
 * @param {boolean} canReorder
 * @returns {HTMLLIElement}
 */
function createTaskElement(task, index, totalVisible, todayISO, canReorder) {
  const li = document.createElement('li');
  li.className = 'task-item';
  li.dataset.id = task.id;
  if (task.completed) li.classList.add('is-completed');
  if (canReorder) li.draggable = true;

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'task-checkbox';
  checkbox.checked = task.completed;
  checkbox.setAttribute('aria-label', `Mark "${task.title}" as ${task.completed ? 'active' : 'completed'}`);
  checkbox.dataset.action = 'toggle';

  const content = document.createElement('div');
  content.className = 'task-content';

  const header = document.createElement('div');
  header.className = 'task-header';

  const title = document.createElement('h3');
  title.className = 'task-title';
  title.textContent = task.title;
  header.appendChild(title);
  content.appendChild(header);

  if (task.notes) {
    const notes = document.createElement('p');
    notes.className = 'task-notes';
    notes.textContent = task.notes;
    content.appendChild(notes);
  }

  const badges = document.createElement('div');
  badges.className = 'task-badges';

  const priorityBadge = document.createElement('span');
  priorityBadge.className = `badge badge-priority-${task.priority}`;
  priorityBadge.textContent = `${PRIORITY_LABELS[task.priority]} priority`;
  badges.appendChild(priorityBadge);

  if (task.dueDate) {
    const overdue = isTaskOverdue(task, todayISO);
    const dueBadge = document.createElement('span');
    dueBadge.className = `badge ${overdue ? 'badge-overdue' : 'badge-due'}`;
    dueBadge.textContent = overdue
      ? `Overdue · ${formatDueDate(task.dueDate)}`
      : `Due ${formatDueDate(task.dueDate)}`;
    badges.appendChild(dueBadge);
  }

  for (const tag of task.tags) {
    const tagBadge = document.createElement('span');
    tagBadge.className = 'badge badge-tag';
    tagBadge.textContent = `#${tag}`;
    badges.appendChild(tagBadge);
  }

  content.appendChild(badges);

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  if (canReorder) {
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'icon-btn';
    upBtn.textContent = '↑';
    upBtn.title = 'Move up';
    upBtn.setAttribute('aria-label', `Move "${task.title}" up`);
    upBtn.dataset.action = 'move-up';
    upBtn.disabled = index === 0;

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'icon-btn';
    downBtn.textContent = '↓';
    downBtn.title = 'Move down';
    downBtn.setAttribute('aria-label', `Move "${task.title}" down`);
    downBtn.dataset.action = 'move-down';
    downBtn.disabled = index === totalVisible - 1;

    actions.append(upBtn, downBtn);
  }

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'icon-btn';
  editBtn.textContent = 'Edit';
  editBtn.setAttribute('aria-label', `Edit "${task.title}"`);
  editBtn.dataset.action = 'edit';

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'icon-btn icon-btn-danger';
  deleteBtn.textContent = 'Delete';
  deleteBtn.setAttribute('aria-label', `Delete "${task.title}"`);
  deleteBtn.dataset.action = 'delete';

  actions.append(editBtn, deleteBtn);
  li.append(checkbox, content, actions);
  return li;
}

/**
 * Persists state and re-renders the entire UI.
 */
function commitAndRender() {
  saveTasks(store.tasks);
  render();
}

/**
 * Renders stats, filters, task list, and empty state.
 */
function render() {
  const todayISO = getLocalTodayISO();
  const stats = store.getStats(todayISO);

  elements.statTotal.textContent = String(stats.total);
  elements.statActive.textContent = String(stats.active);
  elements.statCompleted.textContent = String(stats.completed);
  elements.statOverdue.textContent = String(stats.overdue);
  elements.progressFill.style.width = `${stats.completionRate}%`;
  elements.progressText.textContent = `${stats.completionRate}% complete`;

  syncTagFilterOptions();

  const visibleTasks = store.getVisibleTasks();
  const noun = visibleTasks.length === 1 ? 'task' : 'tasks';
  elements.resultsCount.textContent = `Showing ${visibleTasks.length} ${noun}`;

  elements.toggleAllBtn.disabled = stats.total === 0;
  elements.clearCompletedBtn.disabled = stats.completed === 0;

  const canReorder =
    store.filters.sort === 'manual' &&
    store.filters.status === 'all' &&
    store.filters.priority === 'all' &&
    store.filters.tag === 'all' &&
    !store.filters.search.trim();

  elements.taskList.replaceChildren();

  if (visibleTasks.length === 0) {
    elements.emptyState.hidden = false;
    if (stats.total === 0) {
      elements.emptyTitle.textContent = 'No tasks yet';
      elements.emptyDescription.textContent = 'Add your first task above to get started.';
    } else {
      elements.emptyTitle.textContent = 'No matching tasks';
      elements.emptyDescription.textContent = 'Try adjusting your search or active filters.';
    }
    return;
  }

  elements.emptyState.hidden = true;
  const fragment = document.createDocumentFragment();
  visibleTasks.forEach((task, index) => {
    fragment.appendChild(createTaskElement(task, index, visibleTasks.length, todayISO, canReorder));
  });
  elements.taskList.appendChild(fragment);
}

/**
 * Opens the edit modal populated with a task's current data.
 * @param {string} id
 */
function openEditDialog(id) {
  const task = store.tasks.find((item) => item.id === id);
  if (!task) return;

  elements.editId.value = task.id;
  elements.editTitle.value = task.title;
  elements.editPriority.value = task.priority;
  elements.editDue.value = task.dueDate;
  elements.editTags.value = task.tags.join(', ');
  elements.editNotes.value = task.notes;
  elements.editError.hidden = true;

  elements.editDialog.showModal();
  elements.editTitle.focus();
}

function closeEditDialog() {
  if (elements.editDialog.open) {
    elements.editDialog.close();
  }
}

// Event Listeners

elements.themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark', true);
});

elements.taskForm.addEventListener('submit', (event) => {
  event.preventDefault();
  elements.formError.hidden = true;

  try {
    store.addTask({
      title: elements.taskTitle.value,
      priority: elements.taskPriority.value,
      dueDate: elements.taskDue.value,
      tags: elements.taskTags.value,
      notes: elements.taskNotes.value,
    });

    elements.taskForm.reset();
    elements.taskPriority.value = 'medium';
    elements.taskTitle.focus();
    commitAndRender();
  } catch (err) {
    elements.formError.textContent = err.message;
    elements.formError.hidden = false;
    elements.taskTitle.focus();
  }
});

elements.searchInput.addEventListener('input', (event) => {
  store.setFilters({ search: event.target.value });
  render();
});

for (const pill of elements.filterPills) {
  pill.addEventListener('click', () => {
    for (const item of elements.filterPills) {
      item.classList.remove('active');
    }
    pill.classList.add('active');
    store.setFilters({ status: pill.dataset.filter || 'all' });
    render();
  });
}

elements.priorityFilter.addEventListener('change', (event) => {
  store.setFilters({ priority: event.target.value });
  render();
});

elements.tagFilter.addEventListener('change', (event) => {
  store.setFilters({ tag: event.target.value });
  render();
});

elements.sortSelect.addEventListener('change', (event) => {
  store.setFilters({ sort: event.target.value });
  render();
});

elements.toggleAllBtn.addEventListener('click', () => {
  const allCompleted = store.toggleAll();
  commitAndRender();
  showToast(allCompleted ? 'Marked all tasks as completed.' : 'Marked all tasks as active.');
});

elements.clearCompletedBtn.addEventListener('click', () => {
  const removed = store.clearCompleted();
  if (removed > 0) {
    commitAndRender();
    showToast(`Cleared ${removed} completed ${removed === 1 ? 'task' : 'tasks'}.`, { showUndo: true });
  }
});

elements.taskList.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  const item = target.closest('.task-item');
  if (!item) return;

  const id = item.dataset.id;
  const action = target.dataset.action;

  if (action === 'toggle') {
    store.toggleTask(id);
    commitAndRender();
  } else if (action === 'edit') {
    openEditDialog(id);
  } else if (action === 'delete') {
    const removed = store.deleteTask(id);
    if (removed) {
      commitAndRender();
      showToast(`Deleted "${removed.title}".`, { showUndo: true });
    }
  } else if (action === 'move-up') {
    if (store.moveTask(id, 'up')) commitAndRender();
  } else if (action === 'move-down') {
    if (store.moveTask(id, 'down')) commitAndRender();
  }
});

// Drag-and-drop reordering
elements.taskList.addEventListener('dragstart', (event) => {
  const item = event.target.closest('.task-item');
  if (!item || !item.draggable) return;
  draggedTaskId = item.dataset.id;
  item.classList.add('is-dragging');
  event.dataTransfer.effectAllowed = 'move';
});

elements.taskList.addEventListener('dragover', (event) => {
  if (!draggedTaskId) return;
  event.preventDefault();
  const item = event.target.closest('.task-item');
  for (const el of elements.taskList.querySelectorAll('.is-drop-target')) {
    el.classList.remove('is-drop-target');
  }
  if (item && item.dataset.id !== draggedTaskId) {
    item.classList.add('is-drop-target');
  }
});

elements.taskList.addEventListener('drop', (event) => {
  if (!draggedTaskId) return;
  event.preventDefault();
  const item = event.target.closest('.task-item');
  if (item && item.dataset.id !== draggedTaskId) {
    if (store.reorderTasks(draggedTaskId, item.dataset.id)) {
      commitAndRender();
    }
  }
});

elements.taskList.addEventListener('dragend', () => {
  draggedTaskId = null;
  for (const el of elements.taskList.querySelectorAll('.task-item')) {
    el.classList.remove('is-dragging', 'is-drop-target');
  }
});

// Edit Dialog
elements.editForm.addEventListener('submit', (event) => {
  event.preventDefault();
  elements.editError.hidden = true;

  try {
    store.updateTask(elements.editId.value, {
      title: elements.editTitle.value,
      priority: elements.editPriority.value,
      dueDate: elements.editDue.value,
      tags: elements.editTags.value,
      notes: elements.editNotes.value,
    });
    closeEditDialog();
    commitAndRender();
    showToast('Task updated.');
  } catch (err) {
    elements.editError.textContent = err.message;
    elements.editError.hidden = false;
  }
});

elements.editCancelBtn.addEventListener('click', closeEditDialog);
elements.editCancelX.addEventListener('click', closeEditDialog);

// Undo Toast
elements.toastUndoBtn.addEventListener('click', () => {
  if (store.undo()) {
    elements.toast.hidden = true;
    commitAndRender();
    showToast('Action undone.');
  }
});

// Export / Import JSON
elements.exportBtn.addEventListener('click', () => {
  const json = store.exportJSON();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `taskflow-backup-${getLocalTodayISO()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast('Tasks exported as JSON.');
});

elements.importInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const count = store.importJSON(text, 'replace');
    commitAndRender();
    showToast(`Imported ${count} ${count === 1 ? 'task' : 'tasks'}.`, { showUndo: true });
  } catch (err) {
    showToast(`Import failed: ${err.message}`);
  }
});

// Keyboard shortcuts
document.addEventListener('keydown', (event) => {
  const activeTag = document.activeElement?.tagName;
  const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

  if (event.key === 'Escape') {
    if (elements.editDialog.open) {
      closeEditDialog();
    } else if (document.activeElement === elements.searchInput && elements.searchInput.value) {
      elements.searchInput.value = '';
      store.setFilters({ search: '' });
      render();
    }
    return;
  }

  if (isTyping || event.ctrlKey || event.metaKey || event.altKey) return;

  if (event.key === '/') {
    event.preventDefault();
    elements.searchInput.focus();
  } else if (event.key.toLowerCase() === 'n') {
    event.preventDefault();
    elements.taskTitle.focus();
  }
});

// Initialize
applyTheme(resolveInitialTheme());
render();

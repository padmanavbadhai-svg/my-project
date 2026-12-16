const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Generates a unique identifier for tasks.
 * @returns {string}
 */
export function createId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Parses a comma-separated tag string or array into a deduplicated, normalized array of tags.
 * @param {string | string[]} rawTags
 * @returns {string[]}
 */
export function normalizeTags(rawTags) {
  const list = Array.isArray(rawTags) ? rawTags : String(rawTags || '').split(',');
  const seen = new Set();
  const normalized = [];

  for (const item of list) {
    const tag = String(item).trim().toLowerCase();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      normalized.push(tag);
    }
  }
  return normalized;
}

/**
 * Returns today's date as YYYY-MM-DD in local time.
 * @param {Date} [now]
 * @returns {string}
 */
export function getLocalTodayISO(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Checks whether a task is overdue relative to today's YYYY-MM-DD date.
 * Completed tasks are never considered overdue.
 * @param {{ completed: boolean, dueDate: string }} task
 * @param {string} [todayISO]
 * @returns {boolean}
 */
export function isTaskOverdue(task, todayISO = getLocalTodayISO()) {
  if (task.completed || !task.dueDate || !DATE_REGEX.test(task.dueDate)) {
    return false;
  }
  return task.dueDate < todayISO;
}

/**
 * Validates and normalizes a task input payload.
 * @param {object} input
 * @returns {{ title: string, notes: string, priority: 'low'|'medium'|'high', dueDate: string, tags: string[] }}
 */
function normalizeTaskInput(input) {
  const title = String(input?.title ?? '').trim();
  if (!title) {
    throw new Error('Task title cannot be empty.');
  }

  const priority = VALID_PRIORITIES.has(input?.priority) ? input.priority : 'medium';
  const rawDue = String(input?.dueDate ?? '').trim();
  const dueDate = rawDue && DATE_REGEX.test(rawDue) ? rawDue : '';
  const notes = String(input?.notes ?? '').trim();
  const tags = normalizeTags(input?.tags ?? []);

  return { title, notes, priority, dueDate, tags };
}

/**
 * Validates and sanitizes an imported task object.
 * @param {unknown} raw
 * @returns {object | null}
 */
function sanitizeImportedTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').trim();
  if (!title) return null;

  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createId(),
    title,
    notes: String(raw.notes ?? '').trim(),
    priority: VALID_PRIORITIES.has(raw.priority) ? raw.priority : 'medium',
    dueDate: typeof raw.dueDate === 'string' && DATE_REGEX.test(raw.dueDate) ? raw.dueDate : '',
    tags: normalizeTags(raw.tags ?? []),
    completed: Boolean(raw.completed),
    createdAt,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt,
  };
}

/**
 * Pure state manager for tasks, filters, sorting, and undo history.
 */
export class TodoStore {
  /**
   * @param {object[]} [initialTasks]
   */
  constructor(initialTasks = []) {
    this.tasks = initialTasks.map(sanitizeImportedTask).filter(Boolean);
    this.filters = {
      status: 'all', // 'all' | 'active' | 'completed'
      priority: 'all', // 'all' | 'low' | 'medium' | 'high'
      tag: 'all',
      search: '',
      sort: 'manual', // 'manual' | 'created-desc' | 'due-asc' | 'priority-desc' | 'alpha-asc'
    };
    this.undoSnapshot = null;
  }

  /**
   * Saves a deep copy of current tasks before destructive operations.
   */
  #saveUndoSnapshot() {
    this.undoSnapshot = this.tasks.map((task) => ({ ...task, tags: [...task.tags] }));
  }

  /**
   * Adds a new task to the top of the list.
   * @param {object} input
   * @returns {object}
   */
  addTask(input) {
    const normalized = normalizeTaskInput(input);
    const now = Date.now();
    const task = {
      id: createId(),
      ...normalized,
      completed: false,
      createdAt: now,
      updatedAt: now,
    };
    this.tasks.unshift(task);
    return task;
  }

  /**
   * Updates an existing task's fields by ID.
   * @param {string} id
   * @param {object} updates
   * @returns {object}
   */
  updateTask(id, updates) {
    const index = this.tasks.findIndex((task) => task.id === id);
    if (index === -1) {
      throw new Error(`Task not found: ${id}`);
    }

    const current = this.tasks[index];
    const normalized = normalizeTaskInput({
      title: updates.title !== undefined ? updates.title : current.title,
      notes: updates.notes !== undefined ? updates.notes : current.notes,
      priority: updates.priority !== undefined ? updates.priority : current.priority,
      dueDate: updates.dueDate !== undefined ? updates.dueDate : current.dueDate,
      tags: updates.tags !== undefined ? updates.tags : current.tags,
    });

    const updated = {
      ...current,
      ...normalized,
      completed: updates.completed !== undefined ? Boolean(updates.completed) : current.completed,
      updatedAt: Date.now(),
    };
    this.tasks[index] = updated;
    return updated;
  }

  /**
   * Toggles a task's completion status.
   * @param {string} id
   * @returns {object}
   */
  toggleTask(id) {
    const task = this.tasks.find((item) => item.id === id);
    if (!task) {
      throw new Error(`Task not found: ${id}`);
    }
    task.completed = !task.completed;
    task.updatedAt = Date.now();
    return task;
  }

  /**
   * Deletes a task by ID and records an undo snapshot.
   * @param {string} id
   * @returns {object | null}
   */
  deleteTask(id) {
    const index = this.tasks.findIndex((task) => task.id === id);
    if (index === -1) return null;

    this.#saveUndoSnapshot();
    const [removed] = this.tasks.splice(index, 1);
    return removed;
  }

  /**
   * Toggles all tasks to completed (if any are active) or all to active (if all are completed).
   * @returns {boolean} The new completed state applied to all tasks.
   */
  toggleAll() {
    if (this.tasks.length === 0) return false;
    const targetCompleted = this.tasks.some((task) => !task.completed);
    const now = Date.now();
    for (const task of this.tasks) {
      task.completed = targetCompleted;
      task.updatedAt = now;
    }
    return targetCompleted;
  }

  /**
   * Removes all completed tasks and records an undo snapshot.
   * @returns {number} Number of tasks removed.
   */
  clearCompleted() {
    const completedCount = this.tasks.filter((task) => task.completed).length;
    if (completedCount === 0) return 0;

    this.#saveUndoSnapshot();
    this.tasks = this.tasks.filter((task) => !task.completed);
    return completedCount;
  }

  /**
   * Restores the previous task list snapshot if available.
   * @returns {boolean}
   */
  undo() {
    if (!this.undoSnapshot) return false;
    this.tasks = this.undoSnapshot;
    this.undoSnapshot = null;
    return true;
  }

  /**
   * Moves a task from one position to another by task IDs.
   * @param {string} sourceId
   * @param {string} targetId
   * @returns {boolean}
   */
  reorderTasks(sourceId, targetId) {
    if (sourceId === targetId) return false;
    const fromIndex = this.tasks.findIndex((task) => task.id === sourceId);
    const toIndex = this.tasks.findIndex((task) => task.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return false;

    const [moved] = this.tasks.splice(fromIndex, 1);
    this.tasks.splice(toIndex, 0, moved);
    return true;
  }

  /**
   * Moves a task up or down by one step in the underlying task array.
   * @param {string} id
   * @param {'up' | 'down'} direction
   * @returns {boolean}
   */
  moveTask(id, direction) {
    const index = this.tasks.findIndex((task) => task.id === id);
    if (index === -1) return false;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= this.tasks.length) return false;

    const [moved] = this.tasks.splice(index, 1);
    this.tasks.splice(targetIndex, 0, moved);
    return true;
  }

  /**
   * Updates active filter/sort state.
   * @param {Partial<typeof this.filters>} nextFilters
   */
  setFilters(nextFilters) {
    this.filters = { ...this.filters, ...nextFilters };
  }

  /**
   * Returns all unique tags across all tasks, sorted alphabetically.
   * @returns {string[]}
   */
  getAllTags() {
    const tagSet = new Set();
    for (const task of this.tasks) {
      for (const tag of task.tags) {
        tagSet.add(tag);
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }

  /**
   * Computes summary statistics across all tasks.
   * @param {string} [todayISO]
   * @returns {{ total: number, active: number, completed: number, overdue: number, completionRate: number }}
   */
  getStats(todayISO = getLocalTodayISO()) {
    const total = this.tasks.length;
    let completed = 0;
    let overdue = 0;

    for (const task of this.tasks) {
      if (task.completed) {
        completed += 1;
      } else if (isTaskOverdue(task, todayISO)) {
        overdue += 1;
      }
    }

    const active = total - completed;
    const completionRate = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, active, completed, overdue, completionRate };
  }

  /**
   * Returns tasks matching the active filters and sort order.
   * @returns {object[]}
   */
  getVisibleTasks() {
    const { status, priority, tag, search, sort } = this.filters;
    const query = search.trim().toLowerCase();

    const filtered = this.tasks.filter((task) => {
      if (status === 'active' && task.completed) return false;
      if (status === 'completed' && !task.completed) return false;
      if (priority !== 'all' && task.priority !== priority) return false;
      if (tag !== 'all' && !task.tags.includes(tag)) return false;

      if (query) {
        const haystack = [task.title, task.notes, ...task.tags].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    if (sort === 'manual') {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      if (sort === 'created-desc') {
        return b.createdAt - a.createdAt;
      }
      if (sort === 'due-asc') {
        if (!a.dueDate && !b.dueDate) return b.createdAt - a.createdAt;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (sort === 'priority-desc') {
        const diff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        return diff !== 0 ? diff : b.createdAt - a.createdAt;
      }
      if (sort === 'alpha-asc') {
        return a.title.localeCompare(b.title);
      }
      return 0;
    });
  }

  /**
   * Serializes tasks to a versioned JSON payload for backup export.
   * @returns {string}
   */
  exportJSON() {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        tasks: this.tasks,
      },
      null,
      2
    );
  }

  /**
   * Imports tasks from a JSON string, either replacing or merging with existing tasks.
   * @param {string} jsonText
   * @param {'replace' | 'merge'} [mode]
   * @returns {number} Number of valid tasks imported.
   */
  importJSON(jsonText, mode = 'replace') {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('Invalid JSON file.');
    }

    const rawList = Array.isArray(parsed) ? parsed : parsed?.tasks;
    if (!Array.isArray(rawList)) {
      throw new Error('JSON must contain a tasks array.');
    }

    const validTasks = rawList.map(sanitizeImportedTask).filter(Boolean);
    if (validTasks.length === 0 && rawList.length > 0) {
      throw new Error('No valid tasks found in the imported file.');
    }

    this.#saveUndoSnapshot();

    if (mode === 'merge') {
      const existingIds = new Set(this.tasks.map((t) => t.id));
      for (const task of validTasks) {
        const candidate = existingIds.has(task.id) ? { ...task, id: createId() } : task;
        existingIds.add(candidate.id);
        this.tasks.push(candidate);
      }
    } else {
      this.tasks = validTasks;
    }

    return validTasks.length;
  }
}

const TASKS_STORAGE_KEY = 'taskflow.tasks.v1';
const THEME_STORAGE_KEY = 'taskflow.theme.v1';

/**
 * Resolves a Storage-compatible object or returns null when unavailable.
 * @param {Storage | null} [customStorage]
 * @returns {Storage | null}
 */
function resolveStorage(customStorage) {
  if (customStorage !== undefined) return customStorage;
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Loads saved tasks from storage, returning an empty array on parse/access errors.
 * @param {Storage | null} [customStorage]
 * @returns {object[]}
 */
export function loadTasks(customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage) return [];

  try {
    const raw = storage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Persists tasks to storage safely.
 * @param {object[]} tasks
 * @param {Storage | null} [customStorage]
 * @returns {boolean}
 */
export function saveTasks(tasks, customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage) return false;

  try {
    storage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads saved theme preference ('light' | 'dark' | null).
 * @param {Storage | null} [customStorage]
 * @returns {'light' | 'dark' | null}
 */
export function loadTheme(customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage) return null;

  try {
    const value = storage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Persists theme preference ('light' | 'dark').
 * @param {'light' | 'dark'} theme
 * @param {Storage | null} [customStorage]
 * @returns {boolean}
 */
export function saveTheme(theme, customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage) return false;

  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

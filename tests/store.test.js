import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { TodoStore, normalizeTags, isTaskOverdue } from '../src/store.js';
import { loadTasks, saveTasks, loadTheme, saveTheme } from '../src/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

describe('normalizeTags', () => {
  it('trims, lowercases, and deduplicates comma-separated tags', () => {
    assert.deepEqual(normalizeTags(' Work, urgent , work, , Personal '), [
      'work',
      'urgent',
      'personal',
    ]);
  });

  it('handles array input safely', () => {
    assert.deepEqual(normalizeTags(['Alpha', 'alpha', 'Beta ']), ['alpha', 'beta']);
  });
});

describe('isTaskOverdue', () => {
  it('marks incomplete past-due tasks as overdue and ignores completed tasks', () => {
    assert.equal(isTaskOverdue({ completed: false, dueDate: '2026-12-10' }, '2026-12-16'), true);
    assert.equal(isTaskOverdue({ completed: false, dueDate: '2026-12-16' }, '2026-12-16'), false);
    assert.equal(isTaskOverdue({ completed: true, dueDate: '2026-12-10' }, '2026-12-16'), false);
    assert.equal(isTaskOverdue({ completed: false, dueDate: '' }, '2026-12-16'), false);
  });
});

describe('TodoStore CRUD and state transitions', () => {
  it('adds tasks to the front of the list with normalized fields', () => {
    const store = new TodoStore();
    const first = store.addTask({
      title: '  Write tests  ',
      priority: 'high',
      dueDate: '2026-12-20',
      tags: 'Dev, QA, dev',
      notes: '  Cover edge cases ',
    });
    const second = store.addTask({ title: 'Second task' });

    assert.equal(store.tasks.length, 2);
    assert.equal(store.tasks[0].id, second.id);
    assert.equal(first.title, 'Write tests');
    assert.equal(first.priority, 'high');
    assert.equal(first.dueDate, '2026-12-20');
    assert.deepEqual(first.tags, ['dev', 'qa']);
    assert.equal(first.notes, 'Cover edge cases');
    assert.equal(first.completed, false);
  });

  it('rejects empty task titles on add and update', () => {
    const store = new TodoStore();
    assert.throws(() => store.addTask({ title: '   ' }), /empty/i);
    const task = store.addTask({ title: 'Valid task' });
    assert.throws(() => store.updateTask(task.id, { title: '' }), /empty/i);
  });

  it('updates, toggles, deletes, and undoes deletions', () => {
    const store = new TodoStore();
    const task = store.addTask({ title: 'Original', priority: 'low' });

    const updated = store.updateTask(task.id, {
      title: 'Updated',
      priority: 'high',
      tags: 'focus',
    });
    assert.equal(updated.title, 'Updated');
    assert.equal(updated.priority, 'high');
    assert.deepEqual(updated.tags, ['focus']);

    store.toggleTask(task.id);
    assert.equal(store.tasks[0].completed, true);

    const removed = store.deleteTask(task.id);
    assert.equal(removed.id, task.id);
    assert.equal(store.tasks.length, 0);

    assert.equal(store.undo(), true);
    assert.equal(store.tasks.length, 1);
    assert.equal(store.tasks[0].title, 'Updated');
    assert.equal(store.undo(), false);
  });

  it('toggles all tasks and clears completed tasks with undo support', () => {
    const store = new TodoStore();
    const t1 = store.addTask({ title: 'One' });
    store.addTask({ title: 'Two' });
    store.toggleTask(t1.id);

    // Since one is active, toggleAll marks all completed
    assert.equal(store.toggleAll(), true);
    assert.equal(store.tasks.every((t) => t.completed), true);

    // Since all are completed, toggleAll marks all active
    assert.equal(store.toggleAll(), false);
    assert.equal(store.tasks.every((t) => !t.completed), true);

    store.toggleTask(t1.id);
    assert.equal(store.clearCompleted(), 1);
    assert.equal(store.tasks.length, 1);

    assert.equal(store.undo(), true);
    assert.equal(store.tasks.length, 2);
  });
});

describe('TodoStore filtering, sorting, reordering, and stats', () => {
  it('filters by status, priority, tag, and search query', () => {
    const store = new TodoStore();
    const t1 = store.addTask({
      title: 'Prepare presentation',
      priority: 'high',
      tags: 'work, slides',
      notes: 'Q4 metrics',
    });
    store.addTask({
      title: 'Buy groceries',
      priority: 'low',
      tags: 'personal',
      notes: 'Milk and coffee',
    });
    store.toggleTask(t1.id);

    store.setFilters({ status: 'completed' });
    assert.equal(store.getVisibleTasks().length, 1);

    store.setFilters({ status: 'all', priority: 'low' });
    assert.equal(store.getVisibleTasks().length, 1);
    assert.equal(store.getVisibleTasks()[0].title, 'Buy groceries');

    store.setFilters({ priority: 'all', tag: 'slides', search: 'metrics' });
    assert.equal(store.getVisibleTasks().length, 1);
    assert.equal(store.getVisibleTasks()[0].title, 'Prepare presentation');
  });

  it('sorts by due date, priority, and title', () => {
    const store = new TodoStore();
    store.addTask({ title: 'Charlie', priority: 'low', dueDate: '2026-12-25' });
    store.addTask({ title: 'Alpha', priority: 'high', dueDate: '2026-12-18' });
    store.addTask({ title: 'Bravo', priority: 'medium', dueDate: '' });

    store.setFilters({ sort: 'due-asc' });
    assert.deepEqual(
      store.getVisibleTasks().map((t) => t.title),
      ['Alpha', 'Charlie', 'Bravo']
    );

    store.setFilters({ sort: 'priority-desc' });
    assert.deepEqual(
      store.getVisibleTasks().map((t) => t.title),
      ['Alpha', 'Bravo', 'Charlie']
    );

    store.setFilters({ sort: 'alpha-asc' });
    assert.deepEqual(
      store.getVisibleTasks().map((t) => t.title),
      ['Alpha', 'Bravo', 'Charlie']
    );
  });

  it('reorders and moves tasks in manual order', () => {
    const store = new TodoStore();
    const c = store.addTask({ title: 'C' });
    const b = store.addTask({ title: 'B' });
    const a = store.addTask({ title: 'A' });
    // Order is [A, B, C]
    assert.equal(store.moveTask(a.id, 'down'), true);
    assert.deepEqual(
      store.tasks.map((t) => t.title),
      ['B', 'A', 'C']
    );

    assert.equal(store.reorderTasks(c.id, b.id), true);
    assert.deepEqual(
      store.tasks.map((t) => t.title),
      ['C', 'B', 'A']
    );
  });

  it('computes accurate summary stats', () => {
    const store = new TodoStore();
    const done = store.addTask({ title: 'Done', dueDate: '2026-12-01' });
    store.toggleTask(done.id);
    store.addTask({ title: 'Late', dueDate: '2026-12-10' });
    store.addTask({ title: 'Upcoming', dueDate: '2026-12-20' });

    const stats = store.getStats('2026-12-16');
    assert.deepEqual(stats, {
      total: 3,
      active: 2,
      completed: 1,
      overdue: 1,
      completionRate: 33,
    });
  });
});

describe('TodoStore export/import and storage adapter', () => {
  it('exports and imports valid JSON backups', () => {
    const store = new TodoStore();
    store.addTask({ title: 'Task 1', priority: 'high', tags: 'a,b' });
    store.addTask({ title: 'Task 2', dueDate: '2026-12-30' });

    const json = store.exportJSON();

    const targetStore = new TodoStore();
    const importedCount = targetStore.importJSON(json, 'replace');
    assert.equal(importedCount, 2);
    assert.equal(targetStore.tasks.length, 2);
    assert.equal(targetStore.tasks[1].title, 'Task 1');
  });

  it('rejects malformed JSON on import', () => {
    const store = new TodoStore();
    assert.throws(() => store.importJSON('{bad json'), /Invalid JSON/);
    assert.throws(() => store.importJSON('{"tasks": "not-array"}'), /tasks array/);
  });

  it('persists and loads tasks and theme via storage adapter', () => {
    const storage = createMemoryStorage();
    const tasks = [{ id: '1', title: 'Stored task', completed: false }];

    assert.equal(saveTasks(tasks, storage), true);
    assert.deepEqual(loadTasks(storage), tasks);

    assert.equal(saveTheme('dark', storage), true);
    assert.equal(loadTheme(storage), 'dark');
  });
});

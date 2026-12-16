# Taskflow — To-Do App

A clean, responsive, zero-dependency To-Do application built with semantic HTML, modern CSS, and modular ES Modules.

## Features

- **Task management**: Create, edit, toggle completion, delete, and reorder tasks (up/down buttons and drag-and-drop).
- **Rich metadata**: Priority levels (`low`, `medium`, `high`), due dates with automatic overdue detection, comma-separated tags, and optional notes.
- **Search, filter & sort**: Live search across titles, notes, and tags; filter by status (`All`, `Active`, `Completed`), priority, or tag; sort by manual order, newest, due date, priority, or title.
- **Summary dashboard**: Live counts for total, active, completed, and overdue tasks with a completion progress bar.
- **Undo & backups**: Undo toast for single deletions, clearing completed tasks, and JSON imports; export/import tasks as JSON.
- **Theme & keyboard shortcuts**: Light/dark theme toggle (persisted in `localStorage`), `/` to focus search, `n` to focus the new-task input, and `Escape` to close modals or clear search.

## Project Structure

- `index.html` — Application shell and accessible markup
- `styles/main.css` — Light/dark theme variables, layout, and responsive styling
- `src/store.js` — Pure state management (`TodoStore`), filtering, sorting, stats, and JSON import/export
- `src/storage.js` — Safe `localStorage` persistence adapter
- `src/app.js` — DOM rendering, event handling, drag-and-drop, and keyboard shortcuts
- `server.js` — Lightweight Node.js static file server
- `tests/store.test.js` — Unit tests using `node:test`

## Getting Started

Run the application locally:

```bash
npm start
```

Then open `http://127.0.0.1:3000` in your browser.

## Running Tests

```bash
npm test
```

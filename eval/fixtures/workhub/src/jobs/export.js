const db = require('../db');
const taskQuery = require('../lib/taskQuery');

const COLUMNS = ['id', 'project_id', 'title', 'body', 'status', 'priority', 'assignee_id', 'due_at', 'created_at'];

const cell = value => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

module.exports = async ({ exportId, workspaceId, viewId }) => {
  const view = viewId ? await db.get('SELECT * FROM views WHERE id = ? AND workspace_id = ?', viewId, workspaceId) : null;
  const { sql, args } = taskQuery.where(view ? JSON.parse(view.filters) : []);
  const rows = await db.all(
    `SELECT ${COLUMNS.join(', ')} FROM tasks WHERE workspace_id = ?${sql} ${taskQuery.orderBy(view?.sort)}`, workspaceId, ...args);
  const csv = [COLUMNS, ...rows.map(r => COLUMNS.map(c => r[c]))].map(line => line.map(cell).join(',')).join('\n');
  await db.run("UPDATE exports SET status = 'ready', content = ? WHERE id = ?", csv, exportId);
};

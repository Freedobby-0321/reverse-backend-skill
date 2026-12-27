const db = require('../../db');
const events = require('../../lib/events');
const serialize = require('../../lib/serialize');
const taskQuery = require('../../lib/taskQuery');
const { badRequest } = require('../../lib/errors');

const assignments = patch => Object.keys(patch).map(k => `${k} = ?`).join(', ');

async function assertAssignee(ctx, patch) {
  if (!patch.assignee_id) return;
  const member = await db.get('SELECT 1 FROM memberships WHERE workspace_id = ? AND user_id = ?', ctx.workspace.id, patch.assignee_id);
  if (!member) throw badRequest('assignee is not a member of this workspace');
}

function list(project, { sort, status, limit, offset }) {
  const filter = status ? ' AND status = ?' : '';
  return db.all(`SELECT * FROM tasks WHERE project_id = ?${filter} ${taskQuery.orderBy(sort)} LIMIT ? OFFSET ?`,
    project.id, ...(status ? [String(status)] : []), limit, offset);
}

async function create(ctx, project, input) {
  await assertAssignee(ctx, input);
  const row = { status: 'open', priority: 3, body: null, ...input, workspace_id: ctx.workspace.id, project_id: project.id, created_by: ctx.actorId, created_at: Date.now() };
  const keys = Object.keys(row);
  const { id } = await db.run(`INSERT INTO tasks (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(row));
  events.emit('task.created', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: project.id, taskId: id, subject: input.title });
  return serialize.task({ ...row, id });
}

async function update(ctx, task, patch) {
  await assertAssignee(ctx, patch);
  await db.run(`UPDATE tasks SET ${assignments(patch)} WHERE id = ?`, ...Object.values(patch), task.id);
  events.emit('task.updated', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: task.project_id, taskId: task.id, subject: patch.title ?? task.title });
  return serialize.task({ ...task, ...patch });
}

async function bulkUpdate(ctx, { ids, patch }) {
  await assertAssignee(ctx, patch);
  const scope = `id IN (${ids.map(() => '?').join(', ')}) AND workspace_id = ?`;
  await db.run(`UPDATE tasks SET ${assignments(patch)} WHERE ${scope}`, ...Object.values(patch), ...ids, ctx.workspace.id);
  const rows = await db.all(`SELECT * FROM tasks WHERE ${scope}`, ...ids, ctx.workspace.id);
  rows.forEach(row => events.emit('task.updated', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: row.project_id, taskId: row.id, subject: row.title }));
  return rows.map(serialize.task);
}

async function remove(ctx, task) {
  await db.run('DELETE FROM comments WHERE task_id = ?', task.id);
  await db.run('DELETE FROM attachments WHERE task_id = ?', task.id);
  await db.run('DELETE FROM tasks WHERE id = ?', task.id);
  events.emit('task.deleted', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: task.project_id, taskId: task.id, subject: task.title });
}

module.exports = { list, create, update, bulkUpdate, remove };

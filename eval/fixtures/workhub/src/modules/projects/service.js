const db = require('../../db');
const events = require('../../lib/events');
const serialize = require('../../lib/serialize');
const access = require('../../services/access');
const entitlements = require('../../services/entitlements');
const { notFound } = require('../../lib/errors');

async function list(ctx) {
  const rows = await db.all('SELECT * FROM projects WHERE workspace_id = ? AND archived_at IS NULL ORDER BY name', ctx.workspace.id);
  const visible = await Promise.all(rows.map(row => access.canSeeProject(ctx, row)));
  return rows.filter((_, i) => visible[i]).map(serialize.project);
}

async function create(ctx, input) {
  await entitlements.assertCapacity(ctx.workspace, 'projects');
  const row = { workspace_id: ctx.workspace.id, name: input.name, description: input.description ?? null, visibility: input.visibility, created_by: ctx.actorId, created_at: Date.now() };
  const { id } = await db.run('INSERT INTO projects (workspace_id, name, description, visibility, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)', ...Object.values(row));
  await db.run('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', id, ctx.actorId);
  events.emit('project.created', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: id, subject: input.name });
  return serialize.project({ ...row, id, archived_at: null });
}

async function update(ctx, project, patch) {
  const keys = Object.keys(patch);
  await db.run(`UPDATE projects SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map(k => patch[k]), project.id);
  events.emit('project.updated', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: project.id, subject: patch.name ?? project.name });
  return serialize.project({ ...project, ...patch });
}

async function archive(ctx, project) {
  await db.run('UPDATE projects SET archived_at = ? WHERE id = ?', Date.now(), project.id);
  events.emit('project.archived', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, projectId: project.id, subject: project.name });
}

async function addMember(ctx, project, userId) {
  const member = await db.get('SELECT 1 FROM memberships WHERE workspace_id = ? AND user_id = ?', ctx.workspace.id, userId || 0);
  if (!member) throw notFound('member');
  await db.run('INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)', project.id, userId);
}

module.exports = { list, create, update, archive, addMember };

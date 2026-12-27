const db = require('../../db');
const events = require('../../lib/events');
const serialize = require('../../lib/serialize');
const permissions = require('../../services/permissions');
const { conflict, forbidden, notFound } = require('../../lib/errors');

async function find(ctx, userId) {
  const row = await db.get(`SELECT u.id, u.email, u.name, m.role FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.workspace_id = ? AND m.user_id = ?`, ctx.workspace.id, userId || 0);
  if (!row) throw notFound('member');
  return row;
}

async function assertNotLastOwner(ctx, member) {
  if (member.role !== 'owner') return;
  const { n } = await db.get("SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ? AND role = 'owner'", ctx.workspace.id);
  if (n <= 1) throw conflict('workspace needs an owner');
}

async function list(ctx) {
  const rows = await db.all(`SELECT u.id, u.email, u.name, m.role FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.workspace_id = ? ORDER BY u.name`, ctx.workspace.id);
  return rows.map(serialize.member);
}

async function setRole(ctx, userId, role) {
  const member = await find(ctx, userId);
  if (!permissions.outranks(ctx, member.role) || !permissions.canGrant(ctx, role)) throw forbidden();
  await assertNotLastOwner(ctx, member);
  await db.run('UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?', role, ctx.workspace.id, userId);
  permissions.forget(userId);
  events.emit('member.updated', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, subject: member.email });
  return serialize.member({ ...member, role });
}

async function remove(ctx, userId) {
  const member = await find(ctx, userId);
  if (!permissions.outranks(ctx, member.role)) throw forbidden();
  await assertNotLastOwner(ctx, member);
  await db.run('DELETE FROM project_members WHERE user_id = ? AND project_id IN (SELECT id FROM projects WHERE workspace_id = ?)', userId, ctx.workspace.id);
  await db.run('DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?', ctx.workspace.id, userId);
  permissions.forget(userId);
  events.emit('member.removed', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, subject: member.email });
}

module.exports = { list, setRole, remove };

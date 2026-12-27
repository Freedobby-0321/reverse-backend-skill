const db = require('../../db');
const mailer = require('../../services/mailer');
const permissions = require('../../services/permissions');
const entitlements = require('../../services/entitlements');
const { sha256, randomToken } = require('../../lib/hash');
const { badRequest, forbidden, notFound } = require('../../lib/errors');

const DAY = 24 * 60 * 60 * 1000;
const present = row => ({ id: row.id, email: row.email, role: row.role, expiresAt: row.expires_at });

async function find(ctx, id) {
  const row = await db.get('SELECT * FROM invitations WHERE id = ? AND workspace_id = ? AND accepted_at IS NULL', id || 0, ctx.workspace.id);
  if (!row) throw notFound('invitation');
  return row;
}

async function list(ctx) {
  const rows = await db.all('SELECT * FROM invitations WHERE workspace_id = ? AND accepted_at IS NULL', ctx.workspace.id);
  return rows.map(present);
}

async function create(ctx, { email, role }) {
  if (!permissions.canGrant(ctx, role)) throw forbidden();
  await entitlements.assertCapacity(ctx.workspace, 'seats');
  const token = randomToken();
  const expiresAt = Date.now() + 7 * DAY;
  const { id } = await db.run('INSERT INTO invitations (workspace_id, email, role, token_hash, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    ctx.workspace.id, email, role, sha256(token), ctx.actorId, expiresAt);
  mailer.send(email, 'invitation', { workspace: ctx.workspace.name, token }).catch(err => console.error('mail', err.message));
  return present({ id, email, role, expires_at: expiresAt });
}

async function update(ctx, id, { role, extendDays }) {
  const invitation = await find(ctx, id);
  const next = {
    ...invitation,
    role: role ?? invitation.role,
    expires_at: extendDays ? Date.now() + extendDays * DAY : invitation.expires_at,
  };
  await db.run('UPDATE invitations SET role = ?, expires_at = ? WHERE id = ?', next.role, next.expires_at, invitation.id);
  return present(next);
}

async function revoke(ctx, id) {
  const invitation = await find(ctx, id);
  await db.run('DELETE FROM invitations WHERE id = ?', invitation.id);
}

async function accept(user, token) {
  const invitation = await db.get('SELECT * FROM invitations WHERE token_hash = ? AND accepted_at IS NULL AND expires_at > ?', sha256(token), Date.now());
  if (!invitation || invitation.email !== user.email) throw badRequest('invalid or expired invitation');
  await db.run('INSERT OR IGNORE INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
    invitation.workspace_id, user.id, invitation.role, Date.now());
  await db.run('UPDATE invitations SET accepted_at = ? WHERE id = ?', Date.now(), invitation.id);
  return { workspaceId: invitation.workspace_id, role: invitation.role };
}

module.exports = { list, create, update, revoke, accept };

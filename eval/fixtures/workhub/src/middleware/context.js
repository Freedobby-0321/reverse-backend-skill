const db = require('../db');
const { handler } = require('../lib/http');
const { forbidden, notFound } = require('../lib/errors');

module.exports = handler(async (req, res, next) => {
  const { user = null, apiKey = null } = req;
  req.ctx = { user, apiKey, actorId: user?.id ?? apiKey?.created_by ?? null, workspace: null, role: null };

  const workspaceId = apiKey ? apiKey.workspace_id : Number(req.get('x-workspace-id'));
  if (!workspaceId) return next();

  const workspace = await db.get('SELECT * FROM workspaces WHERE id = ? AND deleted_at IS NULL', workspaceId);
  if (!workspace) throw notFound('workspace');
  req.ctx.workspace = { ...workspace, settings: JSON.parse(workspace.settings) };

  if (apiKey) req.ctx.role = apiKey.role;
  if (user) {
    const membership = await db.get('SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?', workspace.id, user.id);
    if (!membership) throw forbidden();
    req.ctx.role = membership.role;
  }
  next();
});

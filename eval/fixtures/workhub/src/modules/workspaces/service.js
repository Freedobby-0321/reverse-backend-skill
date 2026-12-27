const db = require('../../db');
const events = require('../../lib/events');
const merge = require('../../lib/merge');
const entitlements = require('../../services/entitlements');
const { forbidden } = require('../../lib/errors');

const present = workspace => ({
  id: workspace.id, name: workspace.name, slug: workspace.slug, plan: workspace.plan, settings: workspace.settings,
  entitlements: entitlements.forWorkspace(workspace),
});

async function update(ctx, patch) {
  const name = patch.name ?? ctx.workspace.name;
  const settings = merge(ctx.workspace.settings, patch.settings);
  await db.run('UPDATE workspaces SET name = ?, settings = ? WHERE id = ?', name, JSON.stringify(settings), ctx.workspace.id);
  return present({ ...ctx.workspace, name, settings });
}

async function remove(ctx) {
  if (ctx.role !== 'owner' || !ctx.user) throw forbidden();
  await db.run('UPDATE workspaces SET deleted_at = ? WHERE id = ?', Date.now(), ctx.workspace.id);
  events.emit('workspace.deleted', { workspaceId: ctx.workspace.id, actorId: ctx.actorId });
}

module.exports = { present, update, remove };

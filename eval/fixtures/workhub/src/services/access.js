const db = require('../db');

const isAdmin = ctx => ctx.role === 'admin' || ctx.role === 'owner';

async function canSeeProject(ctx, project) {
  if (project.visibility === 'workspace' || isAdmin(ctx)) return true;
  return Boolean(await db.get('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?', project.id, ctx.actorId));
}

const canSeeDocument = (ctx, document) => document.visibility === 'workspace' || document.owner_id === ctx.actorId;

module.exports = { isAdmin, canSeeProject, canSeeDocument };

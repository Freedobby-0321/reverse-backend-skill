const db = require('../db');
const access = require('../services/access');
const { notFound } = require('../lib/errors');

const param = load => (req, res, next, value) => load(req, Number(value)).then(() => next(), next);

const project = param(async (req, id) => {
  const row = await db.get('SELECT * FROM projects WHERE id = ? AND workspace_id = ?', id || 0, req.ctx.workspace.id);
  if (!row || !(await access.canSeeProject(req.ctx, row))) throw notFound('project');
  req.project = row;
});

const task = param(async (req, id) => {
  const row = await db.get('SELECT * FROM tasks WHERE id = ? AND project_id = ?', id || 0, req.project.id);
  if (!row) throw notFound('task');
  req.task = row;
});

const document = param(async (req, id) => {
  const row = await db.get('SELECT * FROM documents WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL', id || 0, req.ctx.workspace.id);
  if (!row || !access.canSeeDocument(req.ctx, row)) throw notFound('document');
  req.document = row;
});

module.exports = { project, task, document };

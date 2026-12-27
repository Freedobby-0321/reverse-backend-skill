const { Router } = require('express');
const db = require('../../db');
const queue = require('../../lib/queue');
const { handler, body } = require('../../lib/http');
const { can, requireFeature } = require('../../middleware/authorize');
const { notFound } = require('../../lib/errors');
const schema = require('./schema');

const router = Router();
router.use(can('export:create'), requireFeature('exports'));

router.post('/', body(schema.create), handler(async (req, res) => {
  const { id } = await db.run("INSERT INTO exports (workspace_id, requested_by, status, created_at) VALUES (?, ?, 'pending', ?)",
    req.ctx.workspace.id, req.ctx.actorId, Date.now());
  await queue.add('export', { exportId: id, workspaceId: req.ctx.workspace.id, ...req.body });
  res.status(202).json({ id, status: 'pending' });
}));

router.get('/:id', handler(async (req, res) => {
  const row = await db.get('SELECT * FROM exports WHERE id = ? AND workspace_id = ? AND requested_by = ?', Number(req.params.id) || 0, req.ctx.workspace.id, req.ctx.actorId);
  if (!row) throw notFound('export');
  if (row.status !== 'ready') return res.json({ id: row.id, status: row.status });
  res.type('text/csv').attachment(`export-${row.id}.csv`).send(row.content);
}));

module.exports = router;

const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const { handler, body } = require('../../lib/http');
const { notFound } = require('../../lib/errors');

const router = Router();

router.get('/workspaces/:id', handler(async (req, res) => {
  const row = await db.get('SELECT id, slug, name, plan, deleted_at FROM workspaces WHERE id = ?', Number(req.params.id) || 0);
  if (!row) throw notFound('workspace');
  res.json(row);
}));

router.put('/workspaces/:id/plan', body(z.object({ plan: z.enum(['free', 'team', 'enterprise']) }).strict()), handler(async (req, res) => {
  const { changes } = await db.run('UPDATE workspaces SET plan = ? WHERE id = ?', req.body.plan, Number(req.params.id) || 0);
  if (!changes) throw notFound('workspace');
  res.status(204).end();
}));

module.exports = router;

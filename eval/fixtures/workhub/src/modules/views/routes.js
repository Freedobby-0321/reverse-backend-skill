const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const { OPERATORS } = require('../../lib/taskQuery');
const { notFound } = require('../../lib/errors');

const filter = z.object({
  field: z.string().min(1).max(120),
  op: z.enum(Object.keys(OPERATORS)),
  value: z.union([z.string().max(200), z.number()]),
}).strict();
const schema = z.object({ name: z.string().min(1).max(100), filters: z.array(filter).max(10).default([]), sort: z.string().max(40).default('created') }).strict();

const router = Router();
const present = row => ({ id: row.id, name: row.name, filters: JSON.parse(row.filters), sort: row.sort });

router.get('/', can('task:read'), handler(async (req, res) => {
  const rows = await db.all('SELECT * FROM views WHERE workspace_id = ? AND owner_id = ?', req.ctx.workspace.id, req.ctx.actorId);
  res.json(rows.map(present));
}));

router.post('/', can('view:write'), body(schema), handler(async (req, res) => {
  const { name, filters, sort } = req.body;
  const { id } = await db.run('INSERT INTO views (workspace_id, owner_id, name, filters, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    req.ctx.workspace.id, req.ctx.actorId, name, JSON.stringify(filters), sort, Date.now());
  res.status(201).json({ id, name, filters, sort });
}));

router.delete('/:id', can('view:write'), handler(async (req, res) => {
  const { changes } = await db.run('DELETE FROM views WHERE id = ? AND workspace_id = ? AND owner_id = ?', Number(req.params.id) || 0, req.ctx.workspace.id, req.ctx.actorId);
  if (!changes) throw notFound('view');
  res.status(204).end();
}));

module.exports = router;

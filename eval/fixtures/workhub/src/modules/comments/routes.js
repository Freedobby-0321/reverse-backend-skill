const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const serialize = require('../../lib/serialize');
const permissions = require('../../services/permissions');
const { handler, body, page } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const { forbidden, notFound } = require('../../lib/errors');

const router = Router({ mergeParams: true });

router.get('/', handler(async (req, res) => {
  const { limit, offset } = page(req);
  const rows = await db.all('SELECT * FROM comments WHERE task_id = ? ORDER BY id LIMIT ? OFFSET ?', req.task.id, limit, offset);
  res.json(rows.map(serialize.comment));
}));

router.post('/', can('task:write'), body(z.object({ body: z.string().min(1).max(5000) }).strict()), handler(async (req, res) => {
  const row = { task_id: req.task.id, author_id: req.ctx.actorId, body: req.body.body, created_at: Date.now() };
  const { id } = await db.run('INSERT INTO comments (task_id, author_id, body, created_at) VALUES (?, ?, ?, ?)', ...Object.values(row));
  res.status(201).json(serialize.comment({ ...row, id }));
}));

router.delete('/:commentId', can('task:write'), handler(async (req, res) => {
  const comment = await db.get('SELECT * FROM comments WHERE id = ? AND task_id = ?', Number(req.params.commentId) || 0, req.task.id);
  if (!comment) throw notFound('comment');
  if (comment.author_id !== req.ctx.actorId && !(await permissions.has(req.ctx, 'project:manage'))) throw forbidden();
  await db.run('DELETE FROM comments WHERE id = ?', comment.id);
  res.status(204).end();
}));

module.exports = router;

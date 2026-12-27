const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const permissions = require('../../services/permissions');
const { handler, body } = require('../../lib/http');
const { sha256, randomToken } = require('../../lib/hash');
const { can } = require('../../middleware/authorize');
const { forbidden, notFound } = require('../../lib/errors');

const router = Router();
router.use(can('apikey:manage'));

const present = row => ({ id: row.id, name: row.name, role: row.role, createdBy: row.created_by, lastUsedAt: row.last_used_at });

router.get('/', handler(async (req, res) => {
  const rows = await db.all('SELECT * FROM api_keys WHERE workspace_id = ? AND revoked_at IS NULL', req.ctx.workspace.id);
  res.json(rows.map(present));
}));

const schema = z.object({ name: z.string().min(1).max(100), role: z.enum(permissions.ROLE_NAMES).default('viewer') }).strict();
router.post('/', body(schema), handler(async (req, res) => {
  const { name, role } = req.body;
  if (!permissions.canGrant(req.ctx, role)) throw forbidden();
  const key = `whk_${randomToken()}`;
  const { id } = await db.run('INSERT INTO api_keys (workspace_id, name, role, key_hash, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    req.ctx.workspace.id, name, role, sha256(key), req.ctx.actorId, Date.now());
  res.status(201).json({ ...present({ id, name, role, created_by: req.ctx.actorId }), key });
}));

router.delete('/:id', handler(async (req, res) => {
  const { changes } = await db.run('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL',
    Date.now(), Number(req.params.id) || 0, req.ctx.workspace.id);
  if (!changes) throw notFound('api key');
  res.status(204).end();
}));

module.exports = router;

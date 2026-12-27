const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const serialize = require('../../lib/serialize');
const { handler, body } = require('../../lib/http');
const { hashPassword, verifyPassword } = require('../../lib/hash');
const { forbidden, unauthorized } = require('../../lib/errors');

const router = Router();
router.use((req, res, next) => next(req.ctx.user ? undefined : forbidden()));

router.get('/', (req, res) => res.json(serialize.user(req.ctx.user)));

router.patch('/', body(z.object({ name: z.string().min(1).max(100) }).strict()), handler(async (req, res) => {
  await db.run('UPDATE users SET name = ? WHERE id = ?', req.body.name, req.ctx.user.id);
  res.json(serialize.user({ ...req.ctx.user, name: req.body.name }));
}));

const passwordSchema = z.object({ current: z.string().max(200), next: z.string().min(10).max(200) }).strict();
router.put('/password', body(passwordSchema), handler(async (req, res) => {
  if (!(await verifyPassword(req.body.current, req.ctx.user.password_hash))) throw unauthorized();
  await db.run('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?', await hashPassword(req.body.next), req.ctx.user.id);
  res.status(204).end();
}));

module.exports = router;

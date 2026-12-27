const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const { handler, body } = require('../../lib/http');
const { conflict, forbidden } = require('../../lib/errors');
const invitations = require('../invitations/service');

const router = Router();
router.use((req, res, next) => next(req.ctx.user ? undefined : forbidden()));

router.get('/', handler(async (req, res) => {
  res.json(await db.all(`SELECT w.id, w.slug, w.name, w.plan, m.role FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
    WHERE m.user_id = ? AND w.deleted_at IS NULL`, req.ctx.user.id));
}));

const schema = z.object({ name: z.string().min(1).max(100), slug: z.string().regex(/^[a-z0-9-]{3,40}$/) }).strict();
router.post('/', body(schema), handler(async (req, res) => {
  const { name, slug } = req.body;
  if (await db.get('SELECT 1 FROM workspaces WHERE slug = ?', slug)) throw conflict('slug is taken');
  const { id } = await db.run('INSERT INTO workspaces (name, slug, created_at) VALUES (?, ?, ?)', name, slug, Date.now());
  await db.run("INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)", id, req.ctx.user.id, Date.now());
  res.status(201).json({ id, name, slug, plan: 'free', role: 'owner' });
}));

router.post('/join', body(z.object({ token: z.string().min(20) }).strict()), handler(async (req, res) => {
  res.json(await invitations.accept(req.ctx.user, req.body.token));
}));

module.exports = router;

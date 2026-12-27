const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const { handler, body } = require('../../lib/http');
const { randomToken } = require('../../lib/hash');
const { assertPublicUrl } = require('../../lib/net');
const { denyRoles, requireFeature } = require('../../middleware/authorize');
const { notFound } = require('../../lib/errors');

const EVENTS = ['task.created', 'task.updated', 'document.created', 'invoice.paid'];
const schema = z.object({ url: z.string().url().max(500), events: z.array(z.enum(EVENTS)).min(1) }).strict();

const router = Router();
router.use(denyRoles('viewer', 'member'), requireFeature('webhooks'));

const present = row => ({ id: row.id, url: row.url, events: JSON.parse(row.events) });

async function find(req) {
  const row = await db.get('SELECT * FROM webhooks WHERE id = ? AND workspace_id = ?', Number(req.params.id) || 0, req.ctx.workspace.id);
  if (!row) throw notFound('webhook');
  return row;
}

router.get('/', handler(async (req, res) => res.json((await db.all('SELECT * FROM webhooks WHERE workspace_id = ?', req.ctx.workspace.id)).map(present))));

router.post('/', body(schema), handler(async (req, res) => {
  await assertPublicUrl(req.body.url);
  const secret = randomToken();
  const { id } = await db.run('INSERT INTO webhooks (workspace_id, url, events, secret, created_at) VALUES (?, ?, ?, ?, ?)',
    req.ctx.workspace.id, req.body.url, JSON.stringify(req.body.events), secret, Date.now());
  res.status(201).json({ id, ...req.body, secret });
}));

router.put('/:id', body(schema), handler(async (req, res) => {
  const hook = await find(req);
  await assertPublicUrl(req.body.url);
  await db.run('UPDATE webhooks SET url = ?, events = ? WHERE id = ?', req.body.url, JSON.stringify(req.body.events), hook.id);
  res.json({ id: hook.id, ...req.body });
}));

router.delete('/:id', handler(async (req, res) => {
  await db.run('DELETE FROM webhooks WHERE id = ?', (await find(req)).id);
  res.status(204).end();
}));

router.get('/:id/deliveries', handler(async (req, res) => {
  const hook = await find(req);
  res.json(await db.all('SELECT id, event, status, response, created_at AS createdAt FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT 50', hook.id));
}));

module.exports = router;

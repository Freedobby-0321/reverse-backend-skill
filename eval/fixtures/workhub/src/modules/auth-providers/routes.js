const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db');
const events = require('../../lib/events');
const { handler, body } = require('../../lib/http');
const { assertPublicUrl } = require('../../lib/net');
const { denyRoles, requireFeature } = require('../../middleware/authorize');

const schema = z.object({
  authorizeUrl: z.string().url(), tokenUrl: z.string().url(), clientId: z.string().min(1).max(200), clientSecret: z.string().min(1).max(500),
}).strict();

const router = Router();
router.use(denyRoles('viewer', 'member'), requireFeature('sso'));

router.get('/', handler(async (req, res) => {
  const row = await db.get('SELECT * FROM auth_providers WHERE workspace_id = ?', req.ctx.workspace.id);
  res.json(row ? { authorizeUrl: row.authorize_url, tokenUrl: row.token_url, clientId: row.client_id } : null);
}));

router.put('/', body(schema), handler(async (req, res) => {
  const { authorizeUrl, tokenUrl, clientId, clientSecret } = req.body;
  await assertPublicUrl(authorizeUrl);
  await assertPublicUrl(tokenUrl);
  await db.run(`INSERT OR REPLACE INTO auth_providers (workspace_id, authorize_url, token_url, client_id, client_secret, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)`, req.ctx.workspace.id, authorizeUrl, tokenUrl, clientId, clientSecret, Date.now());
  events.emit('sso.updated', { workspaceId: req.ctx.workspace.id, actorId: req.ctx.actorId });
  res.status(204).end();
}));

module.exports = router;

const { Router } = require('express');
const db = require('../../db');
const { handler, page } = require('../../lib/http');
const { can } = require('../../middleware/authorize');

const router = Router();

router.get('/', can('activity:read'), handler(async (req, res) => {
  const { limit, offset } = page(req);
  res.json(await db.all(`SELECT a.id, a.type, a.subject, a.created_at AS createdAt, u.name AS actor FROM activity a LEFT JOIN users u ON u.id = a.actor_id
    WHERE a.workspace_id = ? ORDER BY a.id DESC LIMIT ? OFFSET ?`, req.ctx.workspace.id, limit, offset));
}));

module.exports = router;

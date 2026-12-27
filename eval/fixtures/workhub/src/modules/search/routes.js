const { Router } = require('express');
const db = require('../../db');
const { handler } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const { badRequest } = require('../../lib/errors');

const SNIPPET = 200;
const router = Router();

router.get('/', can('search:read'), handler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) throw badRequest('q must have at least 2 characters');
  const like = `%${q.replace(/[\\%_]/g, c => `\\${c}`)}%`;
  const rows = await db.all(`SELECT document_id, title, body FROM search_index
    WHERE workspace_id = ? AND (visibility = 'workspace' OR owner_id = ?) AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\') LIMIT 20`,
  req.ctx.workspace.id, req.ctx.actorId, like, like);
  res.json(rows.map(r => ({ documentId: r.document_id, title: r.title, snippet: r.body.slice(0, SNIPPET) })));
}));

module.exports = router;

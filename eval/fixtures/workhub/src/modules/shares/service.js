const config = require('../../config');
const db = require('../../db');
const tokens = require('../../lib/tokens');
const { forbidden, notFound } = require('../../lib/errors');

async function create(ctx, document) {
  if (!ctx.user) throw forbidden();
  const row = { document_id: document.id, created_by: ctx.user.id, created_at: Date.now() };
  const { id } = await db.run('INSERT INTO shares (document_id, created_by, created_at) VALUES (?, ?, ?)', ...Object.values(row));
  return { id, url: `${config.publicUrl}/api/v1/shared/${tokens.issueShare(ctx.user, { ...row, id })}` };
}

async function revoke(document, id) {
  const { changes } = await db.run('UPDATE shares SET revoked_at = ? WHERE id = ? AND document_id = ? AND revoked_at IS NULL', Date.now(), id || 0, document.id);
  if (!changes) throw notFound('share');
}

async function open(token) {
  let claims;
  try { claims = tokens.verify(token); } catch { throw notFound('share'); }
  const row = await db.get(`SELECT d.title, d.body, d.updated_at FROM shares s JOIN documents d ON d.id = s.document_id
    WHERE s.id = ? AND s.document_id = ? AND s.revoked_at IS NULL AND d.deleted_at IS NULL`, claims.share ?? 0, claims.doc ?? 0);
  if (!row) throw notFound('share');
  return { title: row.title, body: row.body, updatedAt: row.updated_at };
}

module.exports = { create, revoke, open };

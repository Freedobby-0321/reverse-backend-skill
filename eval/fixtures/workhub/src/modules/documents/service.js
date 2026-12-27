const db = require('../../db');
const events = require('../../lib/events');
const serialize = require('../../lib/serialize');
const permissions = require('../../services/permissions');
const { forbidden } = require('../../lib/errors');

const emit = (type, ctx, document, extra) => events.emit(type, {
  workspaceId: ctx.workspace.id, actorId: ctx.actorId, documentId: document.id, subject: document.title, ...extra,
});

const list = ctx => db.all(`SELECT * FROM documents WHERE workspace_id = ? AND deleted_at IS NULL
  AND (visibility = 'workspace' OR owner_id = ?) ORDER BY updated_at DESC`, ctx.workspace.id, ctx.actorId);

async function create(ctx, input) {
  const row = { workspace_id: ctx.workspace.id, title: input.title, body: input.body ?? '', visibility: input.visibility ?? 'workspace', owner_id: ctx.actorId, updated_at: Date.now() };
  const { id } = await db.run('INSERT INTO documents (workspace_id, title, body, visibility, owner_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)', ...Object.values(row));
  emit('document.created', ctx, { ...row, id });
  return serialize.document({ ...row, id });
}

async function update(ctx, document, patch) {
  if (patch.visibility && document.owner_id !== ctx.actorId) throw forbidden();
  const next = { ...document, ...patch, updated_at: Date.now() };
  await db.run('UPDATE documents SET title = ?, body = ?, visibility = ?, updated_at = ? WHERE id = ?',
    next.title, next.body, next.visibility, next.updated_at, document.id);
  emit('document.updated', ctx, next, { changes: Object.keys(patch) });
  return serialize.document(next);
}

async function remove(ctx, document) {
  if (document.owner_id !== ctx.actorId && !permissions.has(ctx, 'document:manage')) throw forbidden();
  await db.run('UPDATE documents SET deleted_at = ? WHERE id = ?', Date.now(), document.id);
  emit('document.deleted', ctx, document);
}

module.exports = { list, create, update, remove };

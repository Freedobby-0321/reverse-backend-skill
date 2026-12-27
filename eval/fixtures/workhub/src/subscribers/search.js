const db = require('../db');
const events = require('../lib/events');

const INDEXED = ['title', 'body'];

async function index(id) {
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', id);
  await db.run('INSERT OR REPLACE INTO search_index (document_id, workspace_id, title, body, visibility, owner_id) VALUES (?, ?, ?, ?, ?, ?)',
    doc.id, doc.workspace_id, doc.title, doc.body, doc.visibility, doc.owner_id);
}

async function handle(event) {
  if (event.type === 'document.created') await index(event.documentId);
  if (event.type === 'document.updated' && event.changes.some(c => INDEXED.includes(c))) await index(event.documentId);
  if (event.type === 'document.deleted') await db.run('DELETE FROM search_index WHERE document_id = ?', event.documentId);
}

events.subscribe(event => handle(event).catch(err => console.error('search', err)));

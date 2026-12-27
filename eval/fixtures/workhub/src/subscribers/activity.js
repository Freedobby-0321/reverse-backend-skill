const db = require('../db');
const events = require('../lib/events');

events.subscribe(event => {
  if (!event.workspaceId) return;
  db.run('INSERT INTO activity (workspace_id, actor_id, type, subject, created_at) VALUES (?, ?, ?, ?, ?)',
    event.workspaceId, event.actorId ?? null, event.type, event.subject ?? null, Date.now()).catch(err => console.error('activity', err));
});

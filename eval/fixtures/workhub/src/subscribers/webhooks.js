const db = require('../db');
const events = require('../lib/events');
const queue = require('../lib/queue');

const PUBLISHED = new Set(['task.created', 'task.updated', 'document.created', 'invoice.paid']);

async function handle(event) {
  if (!PUBLISHED.has(event.type)) return;
  const hooks = await db.all('SELECT id, events FROM webhooks WHERE workspace_id = ?', event.workspaceId);
  for (const hook of hooks) {
    if (JSON.parse(hook.events).includes(event.type)) await queue.add('webhook', { webhookId: hook.id, event });
  }
}

events.subscribe(event => handle(event).catch(err => console.error('webhooks', err)));

const db = require('../db');
const { mac } = require('../lib/signing');

const MAX_RESPONSE = 2000;

module.exports = async ({ webhookId, event }) => {
  const hook = await db.get('SELECT * FROM webhooks WHERE id = ?', webhookId);
  if (!hook) return;
  const payload = JSON.stringify({ type: event.type, subject: event.subject, at: Date.now() });
  let status = null;
  let response;
  try {
    const res = await fetch(hook.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-workhub-signature': mac(hook.secret, payload) },
      body: payload,
      signal: AbortSignal.timeout(5000),
    });
    status = res.status;
    response = (await res.text()).slice(0, MAX_RESPONSE);
  } catch (err) {
    response = err.message;
  }
  await db.run('INSERT INTO webhook_deliveries (webhook_id, event, status, response, created_at) VALUES (?, ?, ?, ?, ?)',
    hook.id, event.type, status, response, Date.now());
};

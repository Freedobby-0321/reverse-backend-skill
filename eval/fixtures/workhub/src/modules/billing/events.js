const config = require('../../config');
const db = require('../../db');
const { handler } = require('../../lib/http');
const { mac, safeEqual } = require('../../lib/signing');
const { unauthorized } = require('../../lib/errors');
const service = require('./service');

const TOLERANCE_SECONDS = 300;

module.exports = handler(async (req, res) => {
  const timestamp = req.get('x-billing-timestamp') || '';
  const expected = mac(config.billing.eventSecret, `${timestamp}.${req.body}`);
  if (!safeEqual(req.get('x-billing-signature') || '', expected)) throw unauthorized();
  if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) < TOLERANCE_SECONDS)) throw unauthorized();

  const event = JSON.parse(req.body.toString('utf8'));
  const { changes } = await db.run('INSERT OR IGNORE INTO billing_events (id, type, received_at) VALUES (?, ?, ?)', event.id, event.type, Date.now());
  if (changes) await service.applyEvent(event);
  res.status(200).json({ received: true });
});

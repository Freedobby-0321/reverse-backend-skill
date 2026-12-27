const db = require('../../db');
const events = require('../../lib/events');
const serialize = require('../../lib/serialize');
const billing = require('../../services/billingClient');
const { conflict, notFound } = require('../../lib/errors');

async function list(ctx) {
  const rows = await db.all('SELECT * FROM invoices WHERE workspace_id = ? ORDER BY id DESC', ctx.workspace.id);
  return rows.map(serialize.invoice);
}

async function create(ctx, { clientEmail, total }) {
  const { id } = await db.run('INSERT INTO invoices (workspace_id, client_email, total, created_at) VALUES (?, ?, ?, ?)', ctx.workspace.id, clientEmail, total, Date.now());
  return serialize.invoice(await db.get('SELECT * FROM invoices WHERE id = ?', id));
}

async function refund(ctx, id, amount) {
  const invoice = await db.get('SELECT * FROM invoices WHERE id = ? AND workspace_id = ?', id || 0, ctx.workspace.id);
  if (!invoice) throw notFound('invoice');
  if (!invoice.provider_ref || amount > invoice.amount_paid - invoice.amount_refunded) throw conflict('amount exceeds the refundable balance');
  const { id: refundId } = await billing.refund(invoice.provider_ref, amount);
  events.emit('invoice.refund_requested', { workspaceId: ctx.workspace.id, actorId: ctx.actorId, subject: `#${invoice.id}` });
  return { refundId, status: 'pending' };
}

const paid = ({ invoiceId, amount, payment }) =>
  db.run("UPDATE invoices SET amount_paid = ?, status = 'paid', provider_ref = ? WHERE id = ?", amount, payment, invoiceId);
const refunded = ({ payment, amount }) =>
  db.run('UPDATE invoices SET amount_refunded = amount_refunded + ? WHERE provider_ref = ?', amount, payment);

async function applyEvent(event) {
  if (event.type === 'payment.succeeded') {
    await paid(event.data);
    const invoice = await db.get('SELECT * FROM invoices WHERE id = ?', event.data.invoiceId);
    if (invoice) events.emit('invoice.paid', { workspaceId: invoice.workspace_id, subject: `#${invoice.id}` });
  }
  if (event.type === 'refund.succeeded') await refunded(event.data);
}

module.exports = { list, create, refund, applyEvent };

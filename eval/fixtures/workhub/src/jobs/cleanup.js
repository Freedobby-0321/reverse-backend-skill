const db = require('../db');

const DAY = 24 * 60 * 60 * 1000;

module.exports = async () => {
  const now = Date.now();
  await db.run('DELETE FROM invitations WHERE accepted_at IS NULL AND expires_at < ?', now);
  await db.run('DELETE FROM webhook_deliveries WHERE created_at < ?', now - 30 * DAY);
  await db.run('DELETE FROM exports WHERE created_at < ?', now - 7 * DAY);
};

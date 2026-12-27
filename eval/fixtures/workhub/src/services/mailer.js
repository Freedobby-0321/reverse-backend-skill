const config = require('../config');

async function send(to, template, data) {
  if (!config.mail.apiUrl) return console.info('mail skipped', template);
  await fetch(`${config.mail.apiUrl}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.mail.apiKey}` },
    body: JSON.stringify({ to, template, data }),
    signal: AbortSignal.timeout(5000),
  });
}

module.exports = { send };

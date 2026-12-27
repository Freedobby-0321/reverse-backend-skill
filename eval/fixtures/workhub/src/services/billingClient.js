const config = require('../config');

async function refund(providerRef, amount) {
  const res = await fetch(`${config.billing.apiUrl}/refunds`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.billing.apiKey}` },
    body: JSON.stringify({ payment: providerRef, amount }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`refund failed with ${res.status}`);
  return res.json();
}

module.exports = { refund };

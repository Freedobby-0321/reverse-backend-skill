const db = require('../db');
const tokens = require('../lib/tokens');
const { sha256 } = require('../lib/hash');
const { handler } = require('../lib/http');
const { unauthorized } = require('../lib/errors');

const PUBLIC = ['/api/v1/auth', '/api/v1/shared', '/api/v1/files'];

async function fromApiKey(raw) {
  const key = await db.get('SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL', sha256(raw));
  if (!key) throw unauthorized();
  await db.run('UPDATE api_keys SET last_used_at = ? WHERE id = ?', Date.now(), key.id);
  return key;
}

async function fromSession(raw) {
  let claims;
  try { claims = tokens.verify(raw); } catch { throw unauthorized(); }
  const user = await db.get('SELECT * FROM users WHERE id = ?', Number(claims.sub));
  if (!user || user.disabled_at || user.session_version !== claims.sv) throw unauthorized();
  return user;
}

module.exports = handler(async (req, res, next) => {
  if (PUBLIC.some(prefix => req.path.startsWith(prefix))) return next();
  const [scheme, credential] = (req.get('authorization') || '').split(' ');
  if (scheme === 'Key' && credential) req.apiKey = await fromApiKey(credential);
  else if (scheme === 'Bearer' && credential) req.user = await fromSession(credential);
  else throw unauthorized();
  next();
});

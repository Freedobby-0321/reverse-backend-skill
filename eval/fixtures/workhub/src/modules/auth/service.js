const db = require('../../db');
const tokens = require('../../lib/tokens');
const mailer = require('../../services/mailer');
const serialize = require('../../lib/serialize');
const { sha256, randomToken, hashPassword, verifyPassword } = require('../../lib/hash');
const { badRequest, conflict, unauthorized } = require('../../lib/errors');

const RESET_TTL_MS = 30 * 60 * 1000;

async function register({ email, password, name }) {
  if (await db.get('SELECT 1 FROM users WHERE email = ?', email)) throw conflict('email is already registered');
  const { id } = await db.run('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)',
    email, name, await hashPassword(password), Date.now());
  return serialize.user({ id, email, name });
}

async function login({ email, password }) {
  const user = await db.get('SELECT * FROM users WHERE email = ?', email);
  const valid = await verifyPassword(password, user?.password_hash);
  if (!valid || user.disabled_at) throw unauthorized();
  return { token: tokens.issueSession(user), user: serialize.user(user) };
}

async function forgotPassword(email) {
  const user = await db.get('SELECT * FROM users WHERE email = ? AND disabled_at IS NULL', email);
  if (!user) return;
  const token = randomToken();
  await db.run('UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?', sha256(token), Date.now() + RESET_TTL_MS, user.id);
  mailer.send(user.email, 'reset-password', { token }).catch(err => console.error('mail', err.message));
}

async function resetPassword({ token, password }) {
  const user = await db.get('SELECT * FROM users WHERE reset_token_hash = ? AND reset_expires_at > ?', sha256(token), Date.now());
  if (!user) throw badRequest('invalid or expired token');
  await db.run('UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, session_version = session_version + 1 WHERE id = ?',
    await hashPassword(password), user.id);
}

module.exports = { register, login, forgotPassword, resetPassword };

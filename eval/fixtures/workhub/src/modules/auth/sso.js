const config = require('../../config');
const db = require('../../db');
const tokens = require('../../lib/tokens');
const serialize = require('../../lib/serialize');
const { mac, safeEqual } = require('../../lib/signing');
const { notFound, unauthorized } = require('../../lib/errors');

const STATE_TTL_MS = 10 * 60 * 1000;

const redirectUri = slug => `${config.publicUrl}/api/v1/auth/sso/${slug}/callback`;
const stateMac = (slug, at) => mac(config.signingSecret, JSON.stringify(['sso', slug, at]));

async function providerFor(slug) {
  const provider = await db.get(`SELECT p.* FROM auth_providers p JOIN workspaces w ON w.id = p.workspace_id
    WHERE w.slug = ? AND w.deleted_at IS NULL`, slug);
  if (!provider) throw notFound('sso provider');
  return provider;
}

async function start(slug) {
  const provider = await providerFor(slug);
  const at = String(Date.now());
  const url = new URL(provider.authorize_url);
  url.search = new URLSearchParams({
    response_type: 'code', client_id: provider.client_id, redirect_uri: redirectUri(slug), state: `${at}.${stateMac(slug, at)}`,
  });
  return url.toString();
}

async function finish(slug, { code, state }) {
  const provider = await providerFor(slug);
  const [at, signature] = String(state).split('.');
  if (!safeEqual(signature, stateMac(slug, at)) || Date.now() - Number(at) > STATE_TTL_MS) throw unauthorized();

  const res = await fetch(provider.token_url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, client_id: provider.client_id, client_secret: provider.client_secret, redirect_uri: redirectUri(slug) }),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  const profile = res.ok ? await res.json() : null;
  if (!profile?.email || !profile.email_verified) throw unauthorized();

  const user = await db.get('SELECT * FROM users WHERE email = ? AND disabled_at IS NULL', String(profile.email).toLowerCase());
  if (!user) throw unauthorized();
  return { token: tokens.issueSession(user), user: serialize.user(user) };
}

module.exports = { start, finish };

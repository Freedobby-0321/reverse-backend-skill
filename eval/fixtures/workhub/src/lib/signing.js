const crypto = require('node:crypto');
const config = require('../config');

const mac = (secret, value) => crypto.createHmac('sha256', secret).update(value).digest('hex');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function signFile(key, ttlSeconds) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  return { key, expires, sig: mac(config.signingSecret, `${key}${expires}`) };
}

function verifyFile({ key, expires, sig }) {
  if (!key || !expires || !sig) return false;
  if (Number(expires) < Date.now() / 1000) return false;
  return safeEqual(sig, mac(config.signingSecret, `${key}${expires}`));
}

module.exports = { mac, safeEqual, signFile, verifyFile };

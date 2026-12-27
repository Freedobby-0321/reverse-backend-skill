const { HttpError } = require('../lib/errors');

function limiter({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, res, next) => {
    const count = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, count);
    next(count > max ? new HttpError(429, 'too_many_requests') : undefined);
  };
}

module.exports = { loginLimiter: limiter({ windowMs: 15 * 60 * 1000, max: 10 }) };

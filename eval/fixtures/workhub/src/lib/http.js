const { badRequest } = require('./errors');

const handler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const body = schema => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) return next(badRequest(result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')));
  req.body = result.data;
  next();
};

const page = req => ({
  limit: Math.min(Math.max(Number(req.query.limit) || 50, 1), 100),
  offset: Math.max(Number(req.query.offset) || 0, 0),
});

module.exports = { handler, body, page };

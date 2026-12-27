module.exports = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) console.error(req.id, err);
  res.status(status).json({ error: status >= 500 ? 'internal_error' : err.code || 'bad_request', detail: status >= 500 ? undefined : err.message, requestId: req.id });
};

const { Router } = require('express');
const storage = require('../../services/storage');
const { verifyFile } = require('../../lib/signing');
const { handler } = require('../../lib/http');
const { forbidden, notFound } = require('../../lib/errors');

const router = Router();

router.get('/', handler(async (req, res) => {
  const { key, expires, sig } = req.query;
  if (!verifyFile({ key, expires, sig })) throw forbidden();
  const data = await storage.get(String(key)).catch(() => { throw notFound('file'); });
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff' }).send(data);
}));

module.exports = router;

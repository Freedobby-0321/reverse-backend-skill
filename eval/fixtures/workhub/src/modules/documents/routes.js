const { Router } = require('express');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const params = require('../../middleware/params');
const serialize = require('../../lib/serialize');
const expand = require('../../lib/expand');
const schema = require('./schema');
const service = require('./service');
const shares = require('../shares/service');

const router = Router();
router.param('documentId', params.document);

router.get('/', can('document:read'), handler(async (req, res) => {
  const rows = await expand('documents', await service.list(req.ctx), req.query.include);
  res.json(rows.map(serialize.document));
}));
router.post('/', can('document:write'), body(schema.create), handler(async (req, res) => res.status(201).json(await service.create(req.ctx, req.body))));
router.get('/:documentId', (req, res) => res.json(serialize.document(req.document)));
router.patch('/:documentId', can('document:write'), body(schema.update), handler(async (req, res) => res.json(await service.update(req.ctx, req.document, req.body))));
router.delete('/:documentId', can('document:write'), handler(async (req, res) => {
  await service.remove(req.ctx, req.document);
  res.status(204).end();
}));
router.post('/:documentId/shares', can('document:write'), handler(async (req, res) => res.status(201).json(await shares.create(req.ctx, req.document))));
router.delete('/:documentId/shares/:shareId', can('document:write'), handler(async (req, res) => {
  await shares.revoke(req.document, Number(req.params.shareId));
  res.status(204).end();
}));

module.exports = router;

const { Router } = require('express');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const schema = require('./schema');
const service = require('./service');

const router = Router();
router.use(can('member:invite'));

router.get('/', handler(async (req, res) => res.json(await service.list(req.ctx))));
router.post('/', body(schema.create), handler(async (req, res) => res.status(201).json(await service.create(req.ctx, req.body))));
router.patch('/:id', body(schema.update), handler(async (req, res) => res.json(await service.update(req.ctx, Number(req.params.id), req.body))));
router.delete('/:id', handler(async (req, res) => {
  await service.revoke(req.ctx, Number(req.params.id));
  res.status(204).end();
}));

module.exports = router;

const { Router } = require('express');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const schema = require('./schema');
const service = require('./service');

const router = Router();

router.get('/', (req, res) => res.json(service.present(req.ctx.workspace)));
router.patch('/', can('workspace:update'), body(schema.update), handler(async (req, res) => res.json(await service.update(req.ctx, req.body))));
router.delete('/', handler(async (req, res) => {
  await service.remove(req.ctx);
  res.status(204).end();
}));

module.exports = router;

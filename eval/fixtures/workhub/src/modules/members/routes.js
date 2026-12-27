const { Router } = require('express');
const { z } = require('zod');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const { ROLE_NAMES } = require('../../services/permissions');
const service = require('./service');

const router = Router();

router.get('/', can('member:read'), handler(async (req, res) => res.json(await service.list(req.ctx))));
router.patch('/:userId', can('member:manage'), body(z.object({ role: z.enum(ROLE_NAMES) }).strict()), handler(async (req, res) => {
  res.json(await service.setRole(req.ctx, Number(req.params.userId), req.body.role));
}));
router.delete('/:userId', can('member:manage'), handler(async (req, res) => {
  await service.remove(req.ctx, Number(req.params.userId));
  res.status(204).end();
}));

module.exports = router;

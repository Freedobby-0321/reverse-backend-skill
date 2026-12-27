const { Router } = require('express');
const { z } = require('zod');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const service = require('./service');

const router = Router();
const cents = z.number().int().positive().max(100000000);

router.get('/', can('invoice:read'), handler(async (req, res) => res.json(await service.list(req.ctx))));
router.post('/', can('invoice:write'), body(z.object({ clientEmail: z.string().email(), total: cents }).strict()), handler(async (req, res) => {
  res.status(201).json(await service.create(req.ctx, req.body));
}));
router.post('/:id/refunds', can('invoice:refund'), body(z.object({ amount: cents }).strict()), handler(async (req, res) => {
  res.status(202).json(await service.refund(req.ctx, Number(req.params.id), req.body.amount));
}));

module.exports = router;

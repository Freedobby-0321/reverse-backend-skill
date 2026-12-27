const { Router } = require('express');
const { handler } = require('../../lib/http');
const service = require('./service');

const router = Router();
router.get('/:token', handler(async (req, res) => res.json(await service.open(req.params.token))));

module.exports = router;

const { Router } = require('express');
const { handler, body } = require('../../lib/http');
const schema = require('./schema');
const service = require('./service');
const sso = require('./sso');

const router = Router();

router.post('/register', body(schema.register), handler(async (req, res) => res.status(201).json(await service.register(req.body))));
router.post('/login', body(schema.login), handler(async (req, res) => res.json(await service.login(req.body))));
router.post('/forgot-password', body(schema.forgot), handler(async (req, res) => {
  await service.forgotPassword(req.body.email);
  res.status(204).end();
}));
router.post('/reset-password', body(schema.reset), handler(async (req, res) => {
  await service.resetPassword(req.body);
  res.status(204).end();
}));
router.get('/sso/:slug', handler(async (req, res) => res.redirect(await sso.start(req.params.slug))));
router.get('/sso/:slug/callback', handler(async (req, res) => res.json(await sso.finish(req.params.slug, req.query))));

module.exports = router;

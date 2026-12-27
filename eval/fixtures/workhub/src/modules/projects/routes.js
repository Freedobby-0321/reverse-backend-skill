const { Router } = require('express');
const { handler, body } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const params = require('../../middleware/params');
const serialize = require('../../lib/serialize');
const schema = require('./schema');
const service = require('./service');
const stream = require('./stream');

const router = Router();
router.param('projectId', params.project);
router.use(can('project:read'));

router.get('/', handler(async (req, res) => res.json(await service.list(req.ctx))));
router.post('/', can('project:write'), body(schema.create), handler(async (req, res) => res.status(201).json(await service.create(req.ctx, req.body))));
router.get('/:projectId', (req, res) => res.json(serialize.project(req.project)));
router.patch('/:projectId', can('project:write'), body(schema.update), handler(async (req, res) => res.json(await service.update(req.ctx, req.project, req.body))));
router.delete('/:projectId', can('project:manage'), handler(async (req, res) => {
  await service.archive(req.ctx, req.project);
  res.status(204).end();
}));
router.put('/:projectId/members/:userId', can('project:manage'), handler(async (req, res) => {
  await service.addMember(req.ctx, req.project, Number(req.params.userId));
  res.status(204).end();
}));
router.get('/:projectId/stream', stream);
router.use('/:projectId/tasks', require('../tasks/routes'));

module.exports = router;

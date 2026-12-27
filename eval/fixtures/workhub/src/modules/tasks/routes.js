const { Router } = require('express');
const { handler, body, page } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const params = require('../../middleware/params');
const serialize = require('../../lib/serialize');
const expand = require('../../lib/expand');
const schema = require('./schema');
const service = require('./service');

const router = Router({ mergeParams: true });
router.param('taskId', params.task);

router.get('/', handler(async (req, res) => {
  const rows = await service.list(req.project, { ...page(req), sort: req.query.sort, status: req.query.status });
  res.json((await expand('tasks', rows, req.query.include)).map(serialize.task));
}));
router.post('/', can('task:write'), body(schema.create), handler(async (req, res) => res.status(201).json(await service.create(req.ctx, req.project, req.body))));
router.post('/bulk', can('task:write'), body(schema.bulk), handler(async (req, res) => res.json(await service.bulkUpdate(req.ctx, req.body))));
router.get('/:taskId', handler(async (req, res) => {
  const [row] = await expand('tasks', [req.task], req.query.include);
  res.json(serialize.task(row));
}));
router.patch('/:taskId', can('task:write'), body(schema.update), handler(async (req, res) => res.json(await service.update(req.ctx, req.task, req.body))));
router.delete('/:taskId', can('task:write'), handler(async (req, res) => {
  await service.remove(req.ctx, req.task);
  res.status(204).end();
}));
router.use('/:taskId/comments', require('../comments/routes'));

module.exports = router;

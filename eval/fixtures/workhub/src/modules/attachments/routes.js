const express = require('express');
const db = require('../../db');
const access = require('../../services/access');
const storage = require('../../services/storage');
const { signFile } = require('../../lib/signing');
const { handler } = require('../../lib/http');
const { can } = require('../../middleware/authorize');
const { badRequest, notFound } = require('../../lib/errors');

const LINK_TTL_SECONDS = 300;
const router = express.Router();

async function visibleTask(ctx, taskId) {
  const task = await db.get('SELECT * FROM tasks WHERE id = ? AND workspace_id = ?', Number(taskId) || 0, ctx.workspace.id);
  const project = task && await db.get('SELECT * FROM projects WHERE id = ?', task.project_id);
  if (!project || !(await access.canSeeProject(ctx, project))) throw notFound('task');
  return task;
}

router.post('/', can('task:write'), express.raw({ type: 'application/octet-stream', limit: '10mb' }), handler(async (req, res) => {
  const task = await visibleTask(req.ctx, req.query.taskId);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('empty file');
  const filename = String(req.query.filename || 'file').slice(0, 200);
  const { id } = await db.run('INSERT INTO attachments (workspace_id, task_id, filename, size, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    req.ctx.workspace.id, task.id, filename, req.body.length, req.ctx.actorId, Date.now());
  await storage.put(`attachments/${id}`, req.body);
  res.status(201).json({ id, filename, size: req.body.length });
}));

router.get('/:id/link', can('task:read'), handler(async (req, res) => {
  const row = await db.get('SELECT * FROM attachments WHERE id = ? AND workspace_id = ?', Number(req.params.id) || 0, req.ctx.workspace.id);
  if (!row) throw notFound('attachment');
  await visibleTask(req.ctx, row.task_id);
  res.json({ url: `/api/v1/files?${new URLSearchParams(signFile(`attachments/${row.id}`, LINK_TTL_SECONDS))}` });
}));

module.exports = router;

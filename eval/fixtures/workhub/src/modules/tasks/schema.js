const { z } = require('zod');

const fields = {
  title: z.string().min(1).max(200),
  body: z.string().max(20000).nullable(),
  status: z.enum(['open', 'doing', 'done']),
  priority: z.number().int().min(1).max(5),
  assignee_id: z.number().int().positive().nullable(),
  due_at: z.number().int().positive().nullable(),
};
const patch = z.object(fields).partial().strict().refine(v => Object.keys(v).length > 0, 'nothing to update');

module.exports = {
  create: z.object(fields).partial().required({ title: true }).strict(),
  update: patch,
  bulk: z.object({ ids: z.array(z.number().int().positive()).min(1).max(200), patch }).strict(),
};

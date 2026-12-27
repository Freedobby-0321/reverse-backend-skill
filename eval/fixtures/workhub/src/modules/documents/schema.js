const { z } = require('zod');

const fields = { title: z.string().min(1).max(200), body: z.string().max(200000), visibility: z.enum(['workspace', 'private']) };

module.exports = {
  create: z.object(fields).partial().required({ title: true }).strict(),
  update: z.object(fields).partial().strict().refine(v => Object.keys(v).length > 0, 'nothing to update'),
};

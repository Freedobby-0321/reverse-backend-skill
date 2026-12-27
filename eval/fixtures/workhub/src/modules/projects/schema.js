const { z } = require('zod');

const fields = {
  name: z.string().min(1).max(120),
  description: z.string().max(2000),
  visibility: z.enum(['workspace', 'private']),
};

module.exports = {
  create: z.object({ ...fields, description: fields.description.optional(), visibility: fields.visibility.default('workspace') }).strict(),
  update: z.object(fields).partial().strict().refine(v => Object.keys(v).length > 0, 'nothing to update'),
};

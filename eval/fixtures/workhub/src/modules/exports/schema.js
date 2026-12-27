const { z } = require('zod');

const create = z.object({
  viewId: z.number().int().positive().optional(),
  format: z.enum(['csv']).default('csv'),
}).passthrough();

module.exports = { create };

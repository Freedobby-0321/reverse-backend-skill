const { z } = require('zod');

const update = z.object({
  name: z.string().min(1).max(100).optional(),
  settings: z.object({
    timezone: z.string().max(60).optional(),
    weekStart: z.enum(['monday', 'sunday']).optional(),
    branding: z.object({ color: z.string().max(20), logoUrl: z.string().url() }).partial().optional(),
  }).catchall(z.unknown()).optional(),
}).strict();

module.exports = { update };

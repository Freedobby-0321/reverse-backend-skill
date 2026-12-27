const { z } = require('zod');
const { ROLE_NAMES } = require('../../services/permissions');

const role = z.enum(ROLE_NAMES);

module.exports = {
  create: z.object({ email: z.string().email().max(200).transform(v => v.toLowerCase()), role: role.default('member') }).strict(),
  update: z.object({ role: role.optional(), extendDays: z.number().int().min(1).max(30).optional() }).strict(),
};

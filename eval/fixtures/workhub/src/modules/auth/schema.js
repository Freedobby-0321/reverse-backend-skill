const { z } = require('zod');

const password = z.string().min(10).max(200);
const email = z.string().email().max(200).transform(v => v.toLowerCase());

module.exports = {
  register: z.object({ email, password, name: z.string().min(1).max(100) }).strict(),
  login: z.object({ email, password: z.string().max(200) }).strict(),
  forgot: z.object({ email }).strict(),
  reset: z.object({ token: z.string().min(20), password }).strict(),
};

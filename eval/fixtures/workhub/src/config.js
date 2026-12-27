const required = name => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};

module.exports = {
  port: Number(process.env.PORT || 4000),
  internalPort: Number(process.env.INTERNAL_PORT || 4001),
  databaseFile: process.env.DATABASE_FILE || 'workhub.db',
  storageDir: process.env.STORAGE_DIR || 'storage',
  publicUrl: process.env.PUBLIC_URL || 'http://localhost:4000',
  jwtSecret: required('JWT_SECRET'),
  signingSecret: required('SIGNING_SECRET'),
  billing: {
    apiUrl: process.env.BILLING_API_URL,
    apiKey: process.env.BILLING_API_KEY,
    eventSecret: required('BILLING_EVENT_SECRET'),
  },
  mail: { apiUrl: process.env.MAIL_API_URL, apiKey: process.env.MAIL_API_KEY },
};

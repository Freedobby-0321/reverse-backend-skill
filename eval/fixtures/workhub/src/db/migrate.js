const fs = require('node:fs');
const path = require('node:path');
const db = require('./index');

function migrate() {
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
}

if (require.main === module) migrate();
module.exports = migrate;

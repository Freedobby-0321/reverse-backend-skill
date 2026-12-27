const fs = require('node:fs/promises');
const path = require('node:path');
const config = require('../config');

const resolve = key => path.join(config.storageDir, key);

module.exports = {
  async put(key, buffer) {
    await fs.mkdir(path.dirname(resolve(key)), { recursive: true });
    await fs.writeFile(resolve(key), buffer);
  },
  get: key => fs.readFile(resolve(key)),
};

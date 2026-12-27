const queue = require('./lib/queue');
const handlers = require('./jobs');
const cleanup = require('./jobs/cleanup');
require('./subscribers');

const POLL_MS = 1000;
const CLEANUP_MS = 60 * 60 * 1000;

async function tick() {
  while (await queue.runNext(handlers));
}

if (require.main === module) {
  setInterval(() => tick().catch(err => console.error('worker', err)), POLL_MS);
  setInterval(() => cleanup().catch(err => console.error('cleanup', err)), CLEANUP_MS);
}

module.exports = { tick };

const db = require('../db');

async function add(type, payload) {
  const { id } = await db.run('INSERT INTO jobs (type, payload, created_at) VALUES (?, ?, ?)', type, JSON.stringify(payload), Date.now());
  return id;
}

async function runNext(handlers) {
  const job = await db.get("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1");
  if (!job) return false;
  await db.run("UPDATE jobs SET status = 'running' WHERE id = ?", job.id);
  try {
    await handlers[job.type](JSON.parse(job.payload));
    await db.run("UPDATE jobs SET status = 'done' WHERE id = ?", job.id);
  } catch (err) {
    await db.run("UPDATE jobs SET status = 'failed', error = ? WHERE id = ?", err.message, job.id);
  }
  return true;
}

module.exports = { add, runNext };

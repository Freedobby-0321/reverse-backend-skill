const events = require('../../lib/events');

const HEARTBEAT_MS = 25000;

module.exports = (req, res) => {
  const projectId = req.project.id;
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  res.flushHeaders();
  const unsubscribe = events.subscribe(event => {
    if (event.projectId === projectId) res.write(`event: ${event.type}\ndata: ${JSON.stringify({ taskId: event.taskId, subject: event.subject })}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  req.on('close', () => { clearInterval(heartbeat); unsubscribe(); });
};

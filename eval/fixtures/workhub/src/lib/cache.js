const store = new Map();

async function wrap(key, ttlSeconds, load) {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await load();
  store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  return value;
}

const del = key => store.delete(key);
const keyFor = (name, ctx) => `${name}:${ctx.actorId}`;

module.exports = { wrap, del, keyFor };

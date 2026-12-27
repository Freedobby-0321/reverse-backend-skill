const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function merge(base, patch) {
  const out = { ...base };
  for (const [key, value] of Object.entries(patch || {})) {
    if (UNSAFE.has(key)) continue;
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : value;
  }
  return out;
}

module.exports = merge;

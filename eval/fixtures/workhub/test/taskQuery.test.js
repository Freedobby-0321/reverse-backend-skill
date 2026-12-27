const test = require('node:test');
const assert = require('node:assert');
const { orderBy, where } = require('../src/lib/taskQuery');

test('orderBy falls back to created_at', () => {
  assert.equal(orderBy('-due'), 'ORDER BY due_at DESC');
  assert.equal(orderBy('nope'), 'ORDER BY created_at ASC');
});

test('where builds clauses', () => {
  assert.deepEqual(where([{ field: 'status', op: 'eq', value: 'open' }]), { sql: ' AND status = ?', args: ['open'] });
});

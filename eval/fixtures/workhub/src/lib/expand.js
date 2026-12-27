const db = require('../db');

const RELATIONS = {
  tasks: {
    project: { table: 'projects', key: 'project_id' },
    assignee: { table: 'users', key: 'assignee_id' },
    reporter: { table: 'users', key: 'created_by' },
  },
  documents: {
    owner: { table: 'users', key: 'owner_id' },
  },
};

async function expand(type, rows, include) {
  const names = String(include || '').split(',').filter(name => Object.hasOwn(RELATIONS[type], name));
  for (const name of names) {
    const { table, key } = RELATIONS[type][name];
    const ids = [...new Set(rows.map(r => r[key]).filter(Boolean))];
    if (!ids.length) continue;
    const related = await db.all(`SELECT * FROM ${table} WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
    const byId = new Map(related.map(r => [r.id, r]));
    rows.forEach(r => { r.expanded = { ...r.expanded, [name]: byId.get(r[key]) || null }; });
  }
  return rows;
}

module.exports = expand;

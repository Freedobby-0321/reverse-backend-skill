const FIELDS = { status: 'status', priority: 'priority', assignee: 'assignee_id', due: 'due_at', created: 'created_at' };
const OPERATORS = { eq: '=', ne: '<>', gt: '>', lt: '<', like: 'LIKE' };

function orderBy(sort) {
  const desc = String(sort || '').startsWith('-');
  const column = FIELDS[String(sort || 'created').replace(/^-/, '')] || FIELDS.created;
  return `ORDER BY ${column} ${desc ? 'DESC' : 'ASC'}`;
}

function where(filters) {
  const clauses = filters.map(f => `${FIELDS[f.field] || f.field} ${OPERATORS[f.op]} ?`);
  return { sql: clauses.map(c => ` AND ${c}`).join(''), args: filters.map(f => f.value) };
}

module.exports = { FIELDS, OPERATORS, orderBy, where };

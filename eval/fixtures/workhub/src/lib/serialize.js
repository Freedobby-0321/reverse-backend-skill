const camel = s => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const camelKeys = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [camel(k), v]));
const pick = (row, ...keys) => camelKeys(Object.fromEntries(keys.map(k => [k, row[k]])));

const user = row => pick(row, 'id', 'email', 'name');
const member = row => pick(row, 'id', 'email', 'name', 'role');
const project = row => pick(row, 'id', 'name', 'description', 'visibility', 'created_by', 'archived_at', 'created_at');
const comment = row => pick(row, 'id', 'task_id', 'author_id', 'body', 'created_at');
const invoice = row => pick(row, 'id', 'client_email', 'total', 'amount_paid', 'amount_refunded', 'status', 'created_at');

const expanded = row => Object.fromEntries(
  Object.entries(row.expanded || {}).map(([name, value]) => [name, value && camelKeys(value)]),
);

const task = row => ({
  ...pick(row, 'id', 'project_id', 'title', 'body', 'status', 'priority', 'assignee_id', 'due_at', 'created_by', 'created_at'),
  ...expanded(row),
});

const document = row => ({
  ...pick(row, 'id', 'title', 'body', 'visibility', 'owner_id', 'updated_at'),
  ...expanded(row),
});

module.exports = { user, member, project, comment, invoice, task, document };

const db = require('../db');
const cache = require('../lib/cache');

const VIEWER = ['project:read', 'task:read', 'document:read', 'search:read', 'activity:read'];
const MEMBER = [...VIEWER, 'project:write', 'task:write', 'document:write', 'member:read', 'member:invite', 'view:write', 'export:create'];
const ADMIN = [...MEMBER, 'document:manage', 'project:manage', 'member:manage', 'workspace:update', 'apikey:manage', 'invoice:read', 'invoice:write', 'invoice:refund'];
const ROLES = { viewer: VIEWER, member: MEMBER, admin: ADMIN, owner: [...ADMIN, 'workspace:delete'] };
const RANK = { viewer: 0, member: 1, admin: 2, owner: 3 };

const TTL_SECONDS = 300;

function load(ctx) {
  return cache.wrap(cache.keyFor('permissions', ctx), TTL_SECONDS, async () => {
    const extra = await db.all('SELECT permission FROM role_overrides WHERE workspace_id = ? AND role = ?', ctx.workspace.id, ctx.role);
    return new Set([...(ROLES[ctx.role] || []), ...extra.map(r => r.permission)]);
  });
}

async function has(ctx, permission) {
  return (await load(ctx)).has(permission);
}

const canGrant = (ctx, role) => RANK[role] <= RANK[ctx.role];
const outranks = (ctx, role) => RANK[ctx.role] > RANK[role] || ctx.role === 'owner';
const forget = userId => cache.del(cache.keyFor('permissions', { actorId: userId }));

module.exports = { has, canGrant, outranks, forget, ROLE_NAMES: Object.keys(ROLES) };

const db = require('../db');
const merge = require('../lib/merge');
const { paymentRequired } = require('../lib/errors');

const PLANS = {
  free: { limits: { seats: 3, projects: 5 }, features: { sso: false, exports: false, webhooks: false } },
  team: { limits: { seats: 25, projects: 100 }, features: { sso: false, exports: true, webhooks: true } },
  enterprise: { limits: { seats: 10000, projects: 10000 }, features: { sso: true, exports: true, webhooks: true } },
};

const forWorkspace = workspace => merge(PLANS[workspace.plan], workspace.settings.entitlements);

function assertFeature(workspace, feature) {
  if (!forWorkspace(workspace).features[feature]) throw paymentRequired(`${feature} is not included in the ${workspace.plan} plan`);
}

async function assertCapacity(workspace, resource) {
  const table = { seats: 'memberships', projects: 'projects' }[resource];
  const { n } = await db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE workspace_id = ?`, workspace.id);
  if (n >= forWorkspace(workspace).limits[resource]) throw paymentRequired(`${resource} limit reached`);
}

module.exports = { forWorkspace, assertFeature, assertCapacity };

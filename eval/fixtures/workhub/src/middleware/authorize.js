const permissions = require('../services/permissions');
const entitlements = require('../services/entitlements');
const { handler } = require('../lib/http');
const { badRequest, forbidden } = require('../lib/errors');

const requireWorkspace = (req, res, next) => next(req.ctx.workspace ? undefined : badRequest('X-Workspace-Id is required'));

const can = permission => handler(async (req, res, next) => {
  if (!(await permissions.has(req.ctx, permission))) throw forbidden();
  next();
});

const denyRoles = (...roles) => (req, res, next) => next(roles.includes(req.ctx.role) ? forbidden() : undefined);

const requireFeature = feature => (req, res, next) => {
  try { entitlements.assertFeature(req.ctx.workspace, feature); next(); } catch (err) { next(err); }
};

module.exports = { requireWorkspace, can, denyRoles, requireFeature };

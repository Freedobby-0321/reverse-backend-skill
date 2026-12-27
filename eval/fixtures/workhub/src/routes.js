const { Router } = require('express');
const { requireWorkspace } = require('./middleware/authorize');
const { loginLimiter } = require('./middleware/rateLimit');

const router = Router();

router.use('/auth/login', loginLimiter);
router.use('/auth/forgot-password', loginLimiter);
router.use('/auth', require('./modules/auth/routes'));
router.use('/shared', require('./modules/shares/public'));
router.use('/files', require('./modules/attachments/download'));
router.use('/me', require('./modules/users/routes'));
router.use('/workspaces', require('./modules/workspaces/collection'));

router.use(requireWorkspace);
router.use('/workspace', require('./modules/workspaces/routes'));
router.use('/auth-providers', require('./modules/auth-providers/routes'));
router.use('/members', require('./modules/members/routes'));
router.use('/invitations', require('./modules/invitations/routes'));
router.use('/api-keys', require('./modules/api-keys/routes'));
router.use('/projects', require('./modules/projects/routes'));
router.use('/documents', require('./modules/documents/routes'));
router.use('/attachments', require('./modules/attachments/routes'));
router.use('/views', require('./modules/views/routes'));
router.use('/exports', require('./modules/exports/routes'));
router.use('/webhooks', require('./modules/webhooks/routes'));
router.use('/invoices', require('./modules/billing/routes'));
router.use('/search', require('./modules/search/routes'));
router.use('/activity', require('./modules/activity/routes'));

module.exports = router;

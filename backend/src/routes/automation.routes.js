const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  listFeatureFlags,
  updateFeatureFlag,
  listAutomationRules,
  createAutomationRule,
  toggleAutomationRule,
  listAutomationRuns,
} = require('../controllers/automation.controller');

router.use(authenticate, withScope);

router.get('/flags', listFeatureFlags);
router.put('/flags/:key', internalOnly, atLeast(2), updateFeatureFlag);

router.get('/rules', internalOnly, atLeast(5), listAutomationRules);
router.post('/rules', internalOnly, atLeast(5), createAutomationRule);
router.patch('/rules/:id', internalOnly, atLeast(5), toggleAutomationRule);
router.get('/runs', internalOnly, atLeast(5), listAutomationRuns);

module.exports = router;

const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  listTestCases,
  createTestCase,
  recordTestExecution,
  getTraceabilityMatrix,
  listSecurityChecks,
  createSecurityCheck,
  updateSecurityCheck,
} = require('../controllers/quality.controller');

const fenixaOnly = async (req, res, next) => {
  try {
    const { scope } = req;
    if (!scope || scope.isClient) {
      return res.status(403).json({ success: false, message: 'Quality & DevSecOps suite is only available for Fenixa Solutions' });
    }
    if (scope.global) return next();
    if (!scope.ventureId) {
      return res.status(403).json({ success: false, message: 'Quality & DevSecOps suite is only available for Fenixa Solutions' });
    }
    const [rows] = await pool.query('SELECT slug FROM ventures WHERE id = $1', [scope.ventureId]);
    if (!rows[0] || rows[0].slug !== 'fenixa') {
      return res.status(403).json({ success: false, message: 'Quality & DevSecOps suite is only available for Fenixa Solutions' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

router.use(authenticate, withScope, internalOnly, fenixaOnly);

router.get('/test-cases', listTestCases);
router.post('/test-cases', atLeast(7), createTestCase);
router.post('/test-cases/:id/executions', atLeast(8), recordTestExecution);
router.get('/projects/:id/traceability', getTraceabilityMatrix);
router.get('/security-checks', listSecurityChecks);
router.post('/security-checks', atLeast(7), createSecurityCheck);
router.patch('/security-checks/:id', atLeast(5), updateSecurityCheck);

module.exports = router;

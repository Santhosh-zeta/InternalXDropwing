const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  listMethodologies,
  getProjectMethodology,
  configureProjectMethodology,
  updateProjectPhase,
} = require('../controllers/sdlc.controller');

const fenixaOnly = async (req, res, next) => {
  try {
    const { scope } = req;
    if (!scope || scope.isClient) {
      return res.status(403).json({ success: false, message: 'SDLC engine is only available for Fenixa Solutions' });
    }
    if (scope.global) return next();
    if (!scope.ventureId) {
      return res.status(403).json({ success: false, message: 'SDLC engine is only available for Fenixa Solutions' });
    }
    const [rows] = await pool.query('SELECT slug FROM ventures WHERE id = $1', [scope.ventureId]);
    if (!rows[0] || rows[0].slug !== 'fenixa') {
      return res.status(403).json({ success: false, message: 'SDLC engine is only available for Fenixa Solutions' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

router.use(authenticate, withScope, internalOnly, fenixaOnly);

router.get('/templates', listMethodologies);
router.get('/projects/:projectId', getProjectMethodology);
router.put('/projects/:projectId', atLeast(5), configureProjectMethodology);
router.put('/projects/:projectId/phases/:phaseId', atLeast(5), updateProjectPhase);

module.exports = router;

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  listWorkReports,
  upsertWorkReport,
  reviewWorkReport,
  getMissingReports,
  exportWorkReportsCsv,
} = require('../controllers/work_report.controller');

router.use(authenticate, withScope, internalOnly);

router.get('/', listWorkReports);
router.get('/missing', atLeast(5), getMissingReports);
router.get('/export.csv', exportWorkReportsCsv);
router.post('/', upsertWorkReport);
router.post('/:id/review', atLeast(5), reviewWorkReport);

module.exports = router;

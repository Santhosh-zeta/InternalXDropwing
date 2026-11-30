const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  getProjectWbs,
  updateTaskSchedule,
  listBaselines,
  createBaseline,
  listCalendars,
  createCalendar,
  addHoliday,
  getProjectCapacity,
  upsertAllocation,
  getPortfolioRoadmap,
} = require('../controllers/planning.controller');

router.use(authenticate, withScope, internalOnly);

router.get('/portfolio', getPortfolioRoadmap);
router.get('/projects/:id/wbs', getProjectWbs);
router.patch('/tasks/:id/schedule', atLeast(5), updateTaskSchedule);
router.get('/projects/:id/baselines', listBaselines);
router.post('/projects/:id/baselines', atLeast(5), createBaseline);
router.get('/calendars', listCalendars);
router.post('/calendars', atLeast(5), createCalendar);
router.post('/calendars/:id/holidays', atLeast(5), addHoliday);
router.get('/projects/:id/capacity', getProjectCapacity);
router.post('/allocations', atLeast(5), upsertAllocation);

module.exports = router;

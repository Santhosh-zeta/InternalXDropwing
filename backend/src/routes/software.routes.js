const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  getEpics, createEpic, updateEpic, deleteEpic,
  getSprints, createSprint, updateSprint, getSprintRetros, createSprintRetro,
  getReleases, createRelease, updateRelease,
  getSoftwareIssues, createSoftwareIssue, updateSoftwareIssue, deleteSoftwareIssue,
  getIssueComments, addIssueComment,
  getIssueLinks, addIssueLink, deleteIssueLink,
  getIssueSubtasks, createIssueSubtask,
  getIssueWatchers, addIssueWatcher, removeIssueWatcher,
  getIssueActivity,
  getSoftwareMetrics
} = require('../controllers/software.controller');

/**
 * Software Studio is exclusive to Fenixa Solutions (slug = 'fenixa').
 * Global roles (L1/L2) may access it to oversee Fenixa; other ventures and
 * external clients are rejected with 403.
 */
const fenixaOnly = async (req, res, next) => {
  try {
    const { scope } = req;
    if (!scope || scope.isClient) {
      return res.status(403).json({ success: false, message: 'Software Studio is only available for Fenixa Solutions' });
    }
    if (scope.global) return next();
    if (!scope.ventureId) {
      return res.status(403).json({ success: false, message: 'Software Studio is only available for Fenixa Solutions' });
    }
    const [rows] = await pool.query('SELECT slug FROM ventures WHERE id = $1', [scope.ventureId]);
    if (!rows[0] || rows[0].slug !== 'fenixa') {
      return res.status(403).json({ success: false, message: 'Software Studio is only available for Fenixa Solutions' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

router.use(authenticate, withScope, internalOnly, fenixaOnly);

// Epics (Requirements & PRDs)
router.get('/epics', getEpics);
router.post('/epics', atLeast(7), createEpic);
router.put('/epics/:id', atLeast(7), updateEpic);
router.delete('/epics/:id', atLeast(5), deleteEpic);

// Sprints & Retrospectives
router.get('/sprints', getSprints);
router.post('/sprints', atLeast(7), createSprint);
router.put('/sprints/:id', atLeast(7), updateSprint);
router.get('/sprints/:id/retro', getSprintRetros);
router.post('/sprints/:id/retro', atLeast(8), createSprintRetro);

// Releases & Versions
router.get('/releases', getReleases);
router.post('/releases', atLeast(7), createRelease);
router.put('/releases/:id', atLeast(7), updateRelease);

// Software Issues (Stories, Bugs, Tasks)
router.get('/issues', getSoftwareIssues);
router.post('/issues', atLeast(7), createSoftwareIssue);
router.put('/issues/:id', atLeast(7), updateSoftwareIssue);
router.delete('/issues/:id', atLeast(5), deleteSoftwareIssue);

// Comments, Links & Subtasks
router.get('/issues/:id/comments', getIssueComments);
router.post('/issues/:id/comments', atLeast(8), addIssueComment);
router.get('/issues/:id/links', getIssueLinks);
router.post('/issues/:id/links', atLeast(7), addIssueLink);
router.delete('/issues/:id/links/:linkId', atLeast(7), deleteIssueLink);
router.get('/issues/:id/subtasks', getIssueSubtasks);
router.post('/issues/:id/subtasks', atLeast(7), createIssueSubtask);
router.get('/issues/:id/watchers', getIssueWatchers);
router.post('/issues/:id/watchers', atLeast(8), addIssueWatcher);
router.delete('/issues/:id/watchers/:userId', atLeast(8), removeIssueWatcher);
router.get('/issues/:id/activity', getIssueActivity);

// Analytics
router.get('/metrics', getSoftwareMetrics);

module.exports = router;

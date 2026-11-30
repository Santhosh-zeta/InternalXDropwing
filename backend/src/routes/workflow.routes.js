const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const {
  listWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  assignWorkflowToProject,
  transitionTask,
  listPendingApprovals,
  decideApproval,
} = require('../controllers/workflow.controller');

router.use(authenticate, withScope, internalOnly);

router.get('/', listWorkflows);
router.get('/approvals/pending', listPendingApprovals);
router.post('/approvals/:id/decide', decideApproval);
router.get('/:id', getWorkflow);
router.post('/', atLeast(5), createWorkflow);
router.put('/:id', atLeast(5), updateWorkflow);
router.post('/:id/assign', atLeast(5), assignWorkflowToProject);
router.post('/tasks/:taskId/transition', transitionTask);

module.exports = router;

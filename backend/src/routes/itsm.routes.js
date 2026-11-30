const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, internalOnly, atLeast } = require('../utils/scope');
const { listTickets, createTicket, updateTicket } = require('../controllers/itsm.controller');

router.use(authenticate, withScope);

router.get('/tickets', listTickets);
router.post('/tickets', createTicket);
router.patch('/tickets/:id', internalOnly, atLeast(5), updateTicket);

module.exports = router;

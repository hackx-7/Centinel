const express = require('express');
const router = express.Router();
const { processCommand } = require('../controllers/commandController');
const { protect } = require('../middleware/authMiddleware');

// POST /api/v1/command
// Requires auth — we need to know who is sending so the system can resolve recipients
router.post('/', protect, processCommand);

module.exports = router;

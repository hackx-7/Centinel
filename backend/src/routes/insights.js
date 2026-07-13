const express = require('express');
const router = express.Router();
const insightsController = require('../controllers/insightsController');
const { protect } = require('../middleware/authMiddleware');

router.get('/', protect, insightsController.getInsights);

module.exports = router;
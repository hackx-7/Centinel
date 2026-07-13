const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

// public routes
router.post('/register', authController.register);
router.post('/login', authController.login)

//pvt routes
router.get('/me', protect, (req, res) => {
    res.status(200).json({
        message: 'Here is your profile',
        user: req.user
    });
})

module.exports = router;
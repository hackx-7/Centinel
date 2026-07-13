const express = require('express');
const router = express.Router();
const walletController = require('../controllers/walletController');
const { protect } = require('../middleware/authMiddleware');

router.post('/fund', protect, walletController.fundWallet);
router.post('/create-razorpay-order', protect, walletController.createRazorpayOrder);
router.get('/', protect, walletController.getWallet);
router.post('/transfer', protect, walletController.transferFunds);
router.post('/verify-payment', protect, walletController.verifyRazorpayPayment);

module.exports = router;
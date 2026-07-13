const db = require('../db');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Razorpay = require('razorpay');
const { evaluateTransferRisk } = require('../services/fraudService');

const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
});

const fundWallet = async (req, res) => {
    // req.user comes from (authMiddleware)!
    const userId = req.user.userId;
    const { amount } = req.body;

    // 1. Validation: No negative deposits!
    if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Amount must be greater than 0' });
    }

    try {
        await db.query('BEGIN');

        // Check if the user already has a wallet. If not, create one safely handling concurrency.
        const walletResult = await db.query(
            'INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING *',
            [userId]
        );
        const wallet = walletResult.rows[0];

        // write to the transactions table
        const txnResult = await db.query(
            `INSERT INTO transactions (type, status, amount) 
             VALUES ('FUND', 'COMPLETED', $1) RETURNING id`,
            [amount]
        );
        const transactionId = txnResult.rows[0].id;

        // write to the ledger_entries table (actual movement of money - CREDIT)
        await db.query(
            `INSERT INTO ledger_entries (transaction_id, wallet_id, direction, amount) 
             VALUES ($1, $2, 'CREDIT', $3)`,
            [transactionId, wallet.id, amount]
        );

        // Update wallets table balance
        const updatedWallet = await db.query(
            `UPDATE wallets SET balance = balance + $1 WHERE id = $2 RETURNING balance`,
            [amount, wallet.id]
        );

        await db.query('COMMIT');

        // update user with new balance
        res.status(200).json({
            message: 'Wallet funded successfully',
            newBalance: updatedWallet.rows[0].balance,
            transactionId: transactionId
        });

    } catch (error) {
        await db.query('ROLLBACK');
        console.error('Funding error:', error);
        res.status(500).json({ error: 'Failed to fund wallet' });
    }
};

const getWallet = async (req, res) => {
    try {
        const result = await db.query('SELECT balance, currency FROM wallets WHERE user_id = $1', [req.user.userId]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Wallet not found' });
        res.status(200).json(result.rows[0]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch wallet' });
    }
};

// --- TRANSFER FUNDS ---
const transferFunds = async (req, res) => {
    const senderUserId = req.user.userId; 
    const { receiverUserId, amount, otpCode, note } = req.body; 

    if (!amount || amount <= 0) return res.status(400).json({ error: 'Amount must be greater than 0' });
    if (senderUserId === receiverUserId) return res.status(400).json({ error: 'Cannot send money to yourself' });

    // THE FRAUD CHECK 
    // Only check fraud if they haven't provided an OTP yet
    if (!otpCode) {
        const riskLevel = await evaluateTransferRisk(senderUserId, amount);
        
        if (riskLevel === 'HIGH') {
            // Block the transfer and demand Step-Up Verification!
            return res.status(403).json({ 
                error: 'STEP_UP_REQUIRED', 
                message: 'This transfer looks unusual. Please enter your 4-digit PIN to confirm.' 
            });
        }
    } else {
        // Verify PIN against the stored hash
        const userResult = await db.query('SELECT pin_hash FROM users WHERE id = $1', [senderUserId]);
        if (userResult.rows.length === 0 || !userResult.rows[0].pin_hash) {
            return res.status(401).json({ error: 'No PIN configured. Please contact support.' });
        }
        const isValidPin = await bcrypt.compare(otpCode, userResult.rows[0].pin_hash);
        if (!isValidPin) {
            return res.status(401).json({ error: 'Invalid PIN code' });
        }
    }
    try {
        await db.query('BEGIN');

        // 1. Find both wallets
        const senderRes = await db.query('SELECT id FROM wallets WHERE user_id = $1', [senderUserId]);
        if (senderRes.rows.length === 0) throw new Error('Sender wallet not found');
        const receiverRes = await db.query(
            'INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id',
            [receiverUserId]
        );
        const receiverWalletId = receiverRes.rows[0].id;

        const senderWalletId = senderRes.rows[0].id;

        // 2. DEADLOCK PREVENTION: Sort the wallet IDs alphabetically
        // We always lock the "smaller" ID first, no matter who is sending to whom.
        const firstLock = senderWalletId < receiverWalletId ? senderWalletId : receiverWalletId;
        const secondLock = senderWalletId < receiverWalletId ? receiverWalletId : senderWalletId;

        // 3. DOUBLE-SPEND PREVENTION: Lock the rows using FOR UPDATE
        await db.query('SELECT balance FROM wallets WHERE id = $1 FOR UPDATE', [firstLock]);
        await db.query('SELECT balance FROM wallets WHERE id = $1 FOR UPDATE', [secondLock]);

        // 4. Check if sender has enough money (We must check THIS after the lock!)
        const checkBalance = await db.query('SELECT balance FROM wallets WHERE id = $1', [senderWalletId]);
        if (checkBalance.rows[0].balance < amount) {
            await db.query('ROLLBACK'); // Cancel everything
            return res.status(422).json({ error: 'INSUFFICIENT_FUNDS' }); // Standard error for this
        }

        // 5. Write the Receipt Header
        const txnResult = await db.query(
            `INSERT INTO transactions (type, status, amount, note) VALUES ('TRANSFER', 'COMPLETED', $1, $2) RETURNING id`,
            [amount, note || null]
        );
        const transactionId = txnResult.rows[0].id;

        // 6. Write the Double-Entry Ledger (Debit sender, Credit receiver)
        await db.query(
            `INSERT INTO ledger_entries (transaction_id, wallet_id, direction, amount) VALUES ($1, $2, 'DEBIT', $3)`,
            [transactionId, senderWalletId, amount]
        );
        await db.query(
            `INSERT INTO ledger_entries (transaction_id, wallet_id, direction, amount) VALUES ($1, $2, 'CREDIT', $3)`,
            [transactionId, receiverWalletId, amount]
        );

        // 7. Update the Balances
        await db.query('UPDATE wallets SET balance = balance - $1 WHERE id = $2', [amount, senderWalletId]);
        await db.query('UPDATE wallets SET balance = balance + $1 WHERE id = $2', [amount, receiverWalletId]);

        await db.query('COMMIT');

        res.status(201).json({ message: 'Transfer successful', transactionId });
    } catch (error) {
        await db.query('ROLLBACK');
        console.error('Transfer error:', error.message);
        res.status(500).json({ error: error.message || 'Transfer failed' });
    }
};

// --- RAZORPAY: STEP 1 - CREATE ORDER ---
const createRazorpayOrder = async (req, res) => {
    // 1. Get the amount from the user
    const { amount } = req.body;

    if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Amount must be greater than 0' });
    }

    try {
        // 2. Tell Razorpay to create a secure order
        const options = {
            amount: amount,
            currency: "INR",
            receipt: `receipt_${req.user.userId.substring(0, 8)}_${Date.now()}`,
        };

        const order = await razorpay.orders.create(options);

        // 3. Store the order server-side so /verify-payment can verify the real amount
        await db.query(
            `INSERT INTO razorpay_orders (order_id, user_id, amount, status) VALUES ($1, $2, $3, 'CREATED')`,
            [order.id, req.user.userId, amount]
        );

        // 4. Send the official order ID back to the frontend
        res.status(200).json({
            id: order.id,
            currency: order.currency,
            amount: order.amount
        });

    } catch (error) {
        console.error('Razorpay Order Error:', error);
        res.status(500).json({ error: 'Failed to create Razorpay order' });
    }
};


const verifyRazorpayPayment = async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    const userId = req.user.userId;

    // 1. Look up the stored order (amount comes from DB, not client)
    const orderRes = await db.query(
        `SELECT * FROM razorpay_orders WHERE order_id = $1 AND status = $2`,
        [razorpay_order_id, 'CREATED']
    );
    if (orderRes.rows.length === 0) {
        return res.status(400).json({ error: 'Order not found or already processed' });
    }
    const storedOrder = orderRes.rows[0];

    // 2. The Cryptographic Check: Did Razorpay actually send this?
    const generatedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(razorpay_order_id + "|" + razorpay_payment_id)
        .digest('hex');

    if (generatedSignature !== razorpay_signature) {
        return res.status(400).json({ error: 'Fake payment detected!' });
    }

    // 3. Signature is real, open Vault and add money using the stored amount.
    try {
        await db.query('BEGIN');

        // Find or create wallet
        let walletRes = await db.query('SELECT * FROM wallets WHERE user_id = $1', [userId]);
        let wallet;
        if (walletRes.rows.length === 0) {
            const newWallet = await db.query('INSERT INTO wallets (user_id) VALUES ($1) RETURNING *', [userId]);
            wallet = newWallet.rows[0];
        } else {
            wallet = walletRes.rows[0];
        }

        // Add to Ledger and Transactions
        const txnRes = await db.query(
            `INSERT INTO transactions (type, status, amount) VALUES ('FUND', 'COMPLETED', $1) RETURNING id`,
            [storedOrder.amount]
        );
        const transactionId = txnRes.rows[0].id;

        await db.query(
            `INSERT INTO ledger_entries (transaction_id, wallet_id, direction, amount) VALUES ($1, $2, 'CREDIT', $3)`,
            [transactionId, wallet.id, storedOrder.amount]
        );

        await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2`, [storedOrder.amount, wallet.id]);

        // Mark order as paid (prevents replay with same order_id)
        await db.query(
            `UPDATE razorpay_orders SET status = 'PAID' WHERE order_id = $1`,
            [razorpay_order_id]
        );

        await db.query('COMMIT');
        res.status(200).json({ message: 'Payment verified and vault funded!' });

    } catch (error) {
        await db.query('ROLLBACK');
        console.error('Verification DB Error:', error);
        res.status(500).json({ error: 'Failed to update vault' });
    }
};

module.exports = {
    fundWallet, getWallet,
    transferFunds, createRazorpayOrder, verifyRazorpayPayment
};

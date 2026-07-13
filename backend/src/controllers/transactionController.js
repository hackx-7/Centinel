const db = require('../db');

const getHistory = async (req, res) => {
    //Get the user 
    const userId = req.user.userId;

    try {
        // find this user's specific wallet id
        const walletRes = await db.query('SELECT id FROM wallets WHERE user_id = $1', [userId]);
        
        if (walletRes.rows.length === 0) {
            return res.status(404).json({ error: 'Wallet not found' });
        }
        
        const walletId = walletRes.rows[0].id;

        // Join the Ledger and the Transactions together, and fetch counterparty user id for transfers
        const historyQuery = `
            SELECT 
                t.id AS transaction_id,
                t.type,
                t.status,
                l.direction,
                l.amount,
                t.created_at,
                u.id AS counterparty_user_id,
                u.name AS counterparty_name
            FROM ledger_entries l
            JOIN transactions t ON l.transaction_id = t.id
            LEFT JOIN ledger_entries le2 ON le2.transaction_id = t.id AND le2.wallet_id != l.wallet_id
            LEFT JOIN wallets w2 ON le2.wallet_id = w2.id
            LEFT JOIN users u ON w2.user_id = u.id
            WHERE l.wallet_id = $1
            ORDER BY t.created_at DESC
            LIMIT 20;
        `;

        const history = await db.query(historyQuery, [walletId]);

        res.status(200).json({
            count: history.rows.length,
            transactions: history.rows
        });

    } catch (error) {
        console.error('History fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch transaction history' });
    }
};

module.exports = {
    getHistory
};
const db = require('../db');
const { generateContent } = require('../services/aiProvider');

const getInsights = async (req, res) => {
    const userId = req.user.userId;

    try {
        const walletRes = await db.query('SELECT id FROM wallets WHERE user_id = $1', [userId]);
        if (walletRes.rows.length === 0) return res.status(404).json({ error: 'Wallet not found' });
        const walletId = walletRes.rows[0].id;

        // Fetch the last 20 transactions
        const query = `
            SELECT t.type, t.status, l.direction, l.amount, t.created_at, t.note
            FROM ledger_entries l
            JOIN transactions t ON l.transaction_id = t.id
            WHERE l.wallet_id = $1
            ORDER BY t.created_at DESC
            LIMIT 20;
        `;
        const txRes = await db.query(query, [walletId]);

        if (txRes.rows.length === 0) {
            return res.status(200).json({ 
                summary: "You have no transactions yet! Fund your wallet to get started.",
                categories: [] 
            });
        }

        //PII SCRUBBER: Strip identities, format amounts into normal Rupees
        const cleanData = txRes.rows.map(tx => ({
            action: tx.type,
            flow: tx.direction,
            amountInRupees: tx.amount / 100, 
            date: new Date(tx.created_at).toISOString().split('T')[0],
            note: tx.note || null
        }));

        const prompt = `
            You are an elite AI Financial Advisor for a digital wallet called Centinel.
            Analyze this anonymous user's recent transaction history:
            ${JSON.stringify(cleanData)}

            Return ONLY a valid JSON object (no markdown fences, no extra text) with this exact schema:
            {
                "summary": "A friendly 2-3 sentence financial assessment of their habits (in INR/Rupees). Be encouraging!",
                "healthScore": "A word like 'Excellent', 'Good', or 'Building'",
                "advice": "One actionable tip for them."
            }
        `;

        // Multi-provider AI call (Groq → DeepSeek → Gemini) with 5s timeout
        const response = await generateContent(prompt, { timeout: 5000, purpose: 'insights' });
        const aiData = JSON.parse(response.text);

        res.status(200).json(aiData);

    } catch (error) {
        console.error('AI Insights Error:', error);
        res.status(200).json({ 
            summary: "AI Advisor is currently taking a coffee break. Check back in a moment!",
            healthScore: "Unknown",
            advice: "Keep tracking your transactions!"
        });
    }
};

module.exports = { getInsights };
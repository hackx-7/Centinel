const db = require('../db');
const { generateContent } = require('./aiProvider');

const evaluateTransferRisk = async (userId, amountInPaise) => {
    try {
        // Get the user's recent transfer history to establish a "baseline"
        const walletRes = await db.query('SELECT id FROM wallets WHERE user_id = $1', [userId]);
        if (walletRes.rows.length === 0) return 'LOW'; 
        
        const historyRes = await db.query(
            `SELECT t.amount 
             FROM transactions t
             JOIN ledger_entries l ON t.id = l.transaction_id
             WHERE t.type = 'TRANSFER' AND t.status = 'COMPLETED' AND l.wallet_id = $1
             ORDER BY t.created_at DESC LIMIT 5`,
            [walletRes.rows[0].id]
        );

        // If they have no history, a large transfer is slightly risky, but we'll default to deterministic rules
        const recentAmounts = historyRes.rows.map(row => row.amount / 100);
        const attemptedAmount = amountInPaise / 100;

        // DETERMINISTIC RULE (Fallback): If it's over ₹10,000, always step-up.
        if (attemptedAmount > 10000) {
            console.log(`[Fraud] ⏱ Amount ₹${attemptedAmount} exceeds ₹10,000 threshold — HIGH`);
            return 'HIGH';
        }

        console.log(`[Fraud] ⏱ Analyzing pattern for ₹${attemptedAmount} across providers...`);

        // AI RULE: Evaluate the pattern via multi-provider fallback (Groq → DeepSeek → Gemini)
        const prompt = `
            You are a bank fraud detection AI. 
            User's recent transfer amounts (in INR): ${JSON.stringify(recentAmounts)}
            User is now attempting to transfer: ${attemptedAmount} INR.

            Is this new amount highly anomalous compared to their history? 
            Return ONLY a JSON object with this schema: { "risk_level": "LOW" | "HIGH" }
        `;

        const response = await generateContent(prompt, { timeout: 3000, purpose: 'fraud' });
        const aiDecision = JSON.parse(response.text);

        const riskLevel = aiDecision.risk_level === 'HIGH' ? 'HIGH' : 'LOW';
        console.log(`[Fraud] ✅ AI analysis complete — risk level: ${riskLevel}`);
        return riskLevel;

    } catch (error) {
        console.error(`[Fraud] ⚠️ AI unavailable (safe mode): ${error.message}`);
        return 'LOW'; 
    }
};

module.exports = { evaluateTransferRisk };
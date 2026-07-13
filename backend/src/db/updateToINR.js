const db = require('./index');

const updateCurrency = async () => {
    try {
        console.log('🔄 Switching vault currency to INR...');
        
        await db.query('BEGIN');

        await db.query(`ALTER TABLE wallets ALTER COLUMN currency SET DEFAULT 'INR'`);
        
        await db.query(`UPDATE wallets SET currency = 'INR'`);
        
        await db.query('COMMIT');
        console.log('✅ Currency successfully updated to INR!');
    } catch (err) {
        await db.query('ROLLBACK');
        console.error('❌ Error updating currency:', err);
    } finally {
        process.exit();
    }
};

updateCurrency();
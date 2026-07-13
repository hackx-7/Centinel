const db = require('./index');

const createLedgerTables = async () => {
    const query = `
        -- 1. The Wallet
        CREATE TABLE IF NOT EXISTS wallets (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID UNIQUE REFERENCES users(id),
            balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0), -- BigInt because we store pennies/cents, not decimals!
            currency CHAR(3) NOT NULL DEFAULT 'USD',
            created_at TIMESTAMPTZ DEFAULT NOW()
        );

        -- 2. The Transaction (The Receipt Header)
        CREATE TABLE IF NOT EXISTS transactions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            type TEXT CHECK (type IN ('FUND', 'TRANSFER')),
            status TEXT CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED')),
            amount BIGINT NOT NULL CHECK (amount > 0),
            note TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );

        -- 3. The Ledger Entries (The actual movement of money)
        CREATE TABLE IF NOT EXISTS ledger_entries (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            transaction_id UUID REFERENCES transactions(id),
            wallet_id UUID REFERENCES wallets(id),
            direction TEXT CHECK (direction IN ('DEBIT', 'CREDIT')),
            amount BIGINT NOT NULL CHECK (amount > 0),
            created_at TIMESTAMPTZ DEFAULT NOW()
        );

        -- 4. Razorpay Orders (server-side amount storage to prevent tampering)
        CREATE TABLE IF NOT EXISTS razorpay_orders (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            order_id TEXT UNIQUE NOT NULL,
            user_id UUID REFERENCES users(id),
            amount BIGINT NOT NULL CHECK (amount > 0),
            status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PAID', 'FAILED')),
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `;

    try {
        console.log('🏦 Building the bank vault (Ledger Tables)...');
        await db.query(query);

        // Migration: add note column to existing transactions table
        await db.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS note TEXT;`);

        // Migration: create razorpay_orders table for existing databases
        await db.query(`CREATE TABLE IF NOT EXISTS razorpay_orders (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            order_id TEXT UNIQUE NOT NULL,
            user_id UUID REFERENCES users(id),
            amount BIGINT NOT NULL CHECK (amount > 0),
            status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PAID', 'FAILED')),
            created_at TIMESTAMPTZ DEFAULT NOW()
        );`);

        console.log('✅ Vault built successfully!');
    } catch (err) {
        console.error('❌ Error building vault:', err);
    } finally {
        process.exit();
    }
};

createLedgerTables();
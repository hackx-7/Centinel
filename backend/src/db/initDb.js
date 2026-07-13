const db = require('./index');

const createTables = async () => {
    const createUsersTableQuery = `
        CREATE TABLE IF NOT EXISTS users (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            email VARCHAR(255) UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            pin_hash TEXT,
            name VARCHAR(255),
            status TEXT NOT NULL DEFAULT 'ACTIVE',
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `;

    try {
        console.log('🔨 Building tables...');
        await db.query(createUsersTableQuery);
        // Migration: add name and pin_hash columns to existing users table
        await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(255);`);
        await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT;`);
        console.log('✅ Users table ready (with name column)!');
    } catch (err) {
        console.error('❌ Error creating tables:', err);
    } finally {
        process.exit(); 
    }
};

createTables();
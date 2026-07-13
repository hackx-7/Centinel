const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

const testConnection = async () => {
    try {
        const client = await pool.connect();
        console.log("✅ Neon PGSQL connected successfully");
        client.release();
    } catch (error) {
        console.error("❌ Database connection failed:", error.stack);
    }
}

module.exports = {
    query: (text, params) => pool.query(text, params),
    testConnection
};
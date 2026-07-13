const express = require('express');
const cors = require('cors');
require('dotenv').config();
const db = require('./db');
const authRoutes = require('./routes/auth');
const walletRoutes = require('./routes/wallet');
const transactionRoutes = require('./routes/transactions');
const insightsRoutes = require('./routes/insights');
const commandRoutes = require('./routes/command');

const app = express();

// parse JSON 
app.use(express.json());
app.use(cors());

// Health check endpoint
app.get('/api/v1/healthz', (req, res) => {
    res.status(200).json({ status: 'OK', message: 'Wallet API is running' });
});

// connecting routes to server
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/wallet', walletRoutes);
app.use('/api/v1/transactions', transactionRoutes);
app.use('/api/v1/insights', insightsRoutes);
app.use('/api/v1/command', commandRoutes);

const PORT = process.env.PORT;
app.listen(PORT, async () => {
    console.log(`Server running on port ${PORT}`);
    // testing db when server starts
    await db.testConnection();
});
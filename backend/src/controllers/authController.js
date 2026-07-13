const bcrypt = require('bcryptjs');
const db = require('../db');
const jwt = require('jsonwebtoken');

const register = async (req, res) => {
    try {
        const { email, password, firstName, lastName, pin } = req.body;

        if (!email || !password || !firstName || !lastName || !pin) {
            return res.status(400).json({ error: 'First name, last name, email, password, and PIN are all required' });
        }

        if (!/^\d{4}$/.test(pin)) {
            return res.status(400).json({ error: 'PIN must be exactly 4 digits' });
        }

        // Does this email already exist?
        const existingUser = await db.query('SELECT * FROM users WHERE email = $1', [email]);
        if (existingUser.rows.length > 0) {
            return res.status(409).json({ error: 'EMAIL_TAKEN' });
        }

        const name = `${firstName} ${lastName}`;

        // Hash password (cost 12, preventing brute force)
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(password, salt);
        const pinHash = await bcrypt.hash(pin, salt);

        const insertQuery = `
            INSERT INTO users (email, password_hash, pin_hash, name) 
            VALUES ($1, $2, $3, $4)
            RETURNING id, email, name, status
        `;
        const newUser = await db.query(insertQuery, [email, passwordHash, pinHash, name]);

        const token = jwt.sign(
            { userId: newUser.rows[0].id, email: newUser.rows[0].email },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        res.status(201).json({
            message: 'User registered successfully',
            token,
            user: newUser.rows[0]
        });

    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Something went wrong on the server' });
    }
};

const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        // Check the db for this email
        const userResult = await db.query('SELECT * FROM users WHERE email = $1', [email]);

        // if no user is found 
        if (userResult.rows.length === 0) {
            // invalid credentials but not "email not found" to prevent hackers guessing
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const user = userResult.rows[0];

        // Does the password match the hash?
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign(
            { userId: user.id, email: user.email }, 
            process.env.JWT_SECRET,                 
            { expiresIn: '1h' }                     
        );

        res.status(200).json({
            message: 'Login successful',
            token: token,
            user: { name: user.name }
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Something went wrong on the server' });
    }
};

module.exports = {
    register,
    login
};
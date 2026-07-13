const jwt = require('jsonwebtoken');
require('dotenv').config();

const protect = (req, res, next) => {
    // look for token in HTTP headers
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Not authorized, no token found' });
    }

    // cut off "Bearer " to get just the token
    const token = authHeader.split(' ')[1];

    try {
        // verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        // The token is valid! Attach user's ID and email to the request
        req.user = decoded;
        next();

    } catch (error) {
        console.error('jwt error:', error.message);
        return res.status(401).json({ error: 'Not authorized, fake or expired token' });
    }
};

module.exports = { protect };
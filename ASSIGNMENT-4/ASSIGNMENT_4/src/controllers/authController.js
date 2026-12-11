const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getDb, generateId } = require('../config/db');
const appEvents = require('../events/appEvents');

const ALLOWED_ROLES = new Set(['user', 'admin']);

/**
 * Registers a new user with a bcrypt-hashed password.
 */
async function signup(req, res, next) {
  try {
    const { username, email, password, role } = req.body || {};

    if (!username || !email || !password) {
      return res.status(400).json({ message: 'username, email, and password are required' });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const assignedRole = role || 'user';
    if (!ALLOWED_ROLES.has(assignedRole)) {
      return res.status(400).json({ message: 'Invalid role specified' });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM users WHERE email = ? OR username = ?')
      .get(email.trim().toLowerCase(), username.trim());

    if (existing) {
      return res.status(409).json({ message: 'Username or email already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const id = generateId();
    const now = new Date().toISOString();
    const normalizedEmail = email.trim().toLowerCase();
    const trimmedUsername = username.trim();

    db.prepare(
      'INSERT INTO users (id, username, email, password, role, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, trimmedUsername, normalizedEmail, hashedPassword, assignedRole, now, now);

    appEvents.emit('user:registered', {
      id,
      username: trimmedUsername,
      role: assignedRole,
    });

    return res.status(201).json({
      message: 'User registered',
      id,
      username: trimmedUsername,
      email: normalizedEmail,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Authenticates a user and issues a signed JWT (via JSON and HTTP-only cookie).
 */
async function login(req, res, next) {
  try {
    const { email, username, password } = req.body || {};
    const identifier = email ? email.trim().toLowerCase() : username ? username.trim() : '';

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Email (or username) and password are required' });
    }

    const db = getDb();
    const user = email
      ? db.prepare('SELECT * FROM users WHERE email = ?').get(identifier)
      : db.prepare('SELECT * FROM users WHERE username = ?').get(identifier);

    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const payload = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    });

    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    appEvents.emit('user:login', { id: user.id, username: user.username });

    return res.status(200).json({
      message: 'Login successful',
      token,
      user: payload,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Clears the authentication cookie.
 */
function logout(req, res) {
  res.clearCookie('token');
  return res.status(200).json({ message: 'Logged out successfully' });
}

/**
 * Returns the currently authenticated user's profile.
 */
function getMe(req, res) {
  const db = getDb();
  const user = db
    .prepare('SELECT id, username, email, role, createdAt, updatedAt FROM users WHERE id = ?')
    .get(req.user.id);

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  return res.status(200).json(user);
}

module.exports = {
  signup,
  login,
  logout,
  getMe,
};

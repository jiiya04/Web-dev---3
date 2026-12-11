const jwt = require('jsonwebtoken');

/**
 * Extracts a JWT from Authorization Bearer header or Cookie header (`token=...`).
 */
function extractTokenFromHeaders(headers = {}) {
  const authHeader = headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieHeader = headers.cookie;
  if (typeof cookieHeader === 'string' && cookieHeader.length > 0) {
    const cookies = cookieHeader.split(';');
    for (const entry of cookies) {
      const idx = entry.indexOf('=');
      if (idx === -1) continue;
      const key = entry.slice(0, idx).trim();
      const val = entry.slice(idx + 1).trim();
      if (key === 'token' && val) {
        return decodeURIComponent(val);
      }
    }
  }

  return null;
}

/**
 * Verifies the JWT on incoming HTTP requests and attaches `req.user`.
 */
function authenticateToken(req, res, next) {
  const token = extractTokenFromHeaders(req.headers);
  if (!token) {
    return res.status(403).json({ message: 'No token provided' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

/**
 * Role-based access control (RBAC) middleware.
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied: insufficient permissions' });
    }
    return next();
  };
}

module.exports = {
  extractTokenFromHeaders,
  authenticateToken,
  authorizeRoles,
};

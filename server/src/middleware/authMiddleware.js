// =============================================================================
// authMiddleware.js — JWT Authentication & Role-Based Access Control
// =============================================================================
// This file exports two middleware functions:
//
//   1. authenticateJWT  — Verifies the JWT on every protected route.
//                         If valid, it attaches the decoded user info to
//                         req.user so controllers can read it (e.g. req.user.id).
//
//   2. authorizeRoles   — A "role guard" that you wrap around a route to say
//                         "only these roles are allowed to use this endpoint."
//                         Must be used AFTER authenticateJWT.
//
// Usage in a route file:
//   const { authenticateJWT, authorizeRoles } = require('../middleware/authMiddleware');
//   const { ROLES } = require('../constants');
//
//   // Only admins can access this:
//   router.get('/', authenticateJWT, authorizeRoles(ROLES.ADMIN), controller.getAll);
// =============================================================================

// Import jsonwebtoken so we can verify the token signature
const jwt = require('jsonwebtoken');

// Import database pool and shared constants to verify live user status and ward assignment
const db = require('../config/db');
const { ROLES, USER_STATUS } = require('../constants');

// =============================================================================
// MIDDLEWARE 1: authenticateJWT
// =============================================================================
// This function runs before any protected controller.
// It verifies the Bearer token, then checks the live user record in MySQL so
// deactivated users or changed roles/wards take effect immediately.
// =============================================================================
const authenticateJWT = async (req, res, next) => {
  // Read the Authorization header — it should look like: "Bearer <token>"
  const authorizationHeader = req.headers['authorization'];

  // If no Authorization header was sent at all, reject the request
  if (!authorizationHeader) {
    return res.status(401).json({
      message: 'Access denied. No authorization token was provided.'
    });
  }

  // The header format is "Bearer <token>", so we split by space to get just the token
  const parts = authorizationHeader.split(' ');
  const token = parts[1];

  // If the format is wrong (missing the word "Bearer" or the token itself), reject
  if (!token || parts[0] !== 'Bearer') {
    return res.status(401).json({
      message: 'Access denied. Token format must be: Bearer <token>'
    });
  }

  // Step 1: Verify JWT signature and expiration
  let decodedPayload;
  try {
    decodedPayload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({
      message: 'Access denied. Your token is invalid or has expired. Please log in again.'
    });
  }

  // Step 2: Load current account status, role, and ward assignment from MySQL
  try {
    const sql = `
      SELECT 
        u.id,
        u.fullName,
        u.email,
        u.role,
        u.status,
        uwa.wardId AS assignedWardId,
        w.wardName AS assignedWardName
      FROM users u
      LEFT JOIN user_ward_assignments uwa ON u.id = uwa.userId
      LEFT JOIN ward w ON uwa.wardId = w.id
      WHERE u.id = ?
      LIMIT 1
    `;
    const [rows] = await db.query(sql, [decodedPayload.id]);

    if (rows.length === 0) {
      return res.status(401).json({
        message: 'Access denied. User account no longer exists.'
      });
    }

    const userRecord = rows[0];

    if (userRecord.status !== USER_STATUS.ACTIVE) {
      return res.status(403).json({
        message: 'Your account has been deactivated. Please contact an administrator.'
      });
    }

    // Attach fresh user profile info to req.user for downstream guards and controllers
    req.user = {
      id: userRecord.id,
      fullName: userRecord.fullName,
      email: userRecord.email,
      role: userRecord.role,
      assignedWardId: userRecord.assignedWardId || null,
      assignedWardName: userRecord.assignedWardName || null
    };

    return next();
  } catch (dbError) {
    console.error('Auth middleware database lookup error:', dbError);
    return res.status(500).json({
      message: 'Internal authentication error while verifying user session.'
    });
  }
};

// =============================================================================
// MIDDLEWARE 2: authorizeRoles
// =============================================================================
// This is a "middleware factory" — it RETURNS a middleware function.
// You call it with the roles that are allowed: authorizeRoles(ROLES.ADMIN, ROLES.WARD_ADMIN)
// It returns a function that checks if the logged-in user's role is in that list.
//
// IMPORTANT: Always use authenticateJWT BEFORE authorizeRoles, because
//            authorizeRoles reads from req.user which authenticateJWT populates.
// =============================================================================
const authorizeRoles = (...allowedRoles) => {
  // Return the actual middleware function
  return (req, res, next) => {
    // req.user was set by authenticateJWT — it contains the role from the JWT
    const userRole = req.user.role;

    // Check if the user's role is included in the list of allowed roles
    const isAllowed = allowedRoles.includes(userRole);

    if (!isAllowed) {
      // The user is authenticated but does not have the right role for this route
      return res.status(403).json({
        message: `Access forbidden. Your role ('${userRole}') does not have permission to access this resource.`
      });
    }

    // Role is valid — allow the request to continue to the controller
    next();
  };
};

// Export both middleware functions for use in route files
module.exports = {
  authenticateJWT,
  authorizeRoles
};

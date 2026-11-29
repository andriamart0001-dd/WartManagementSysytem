// =============================================================================
// usersModel.js — Database Queries for Users
// =============================================================================
// This file ONLY talks to the database. No HTTP, no business rules.
// =============================================================================

const db = require('../../config/db');

// Find all users (with their assigned ward ID and name if any)
const findAllUsers = async () => {
  // Join ward assignment and ward name so UI and tests get complete ward context
  const sql = `
    SELECT u.*, uwa.wardId AS assignedWardId, w.wardName AS assignedWardName
    FROM users u
    LEFT JOIN user_ward_assignments uwa ON u.id = uwa.userId
    LEFT JOIN ward w ON uwa.wardId = w.id
    ORDER BY u.createdAt DESC
  `;
  const [rows] = await db.query(sql);
  return rows;
};

// Find user by ID (with assigned ward ID and name)
const findUserById = async (userId) => {
  // Fetch a single user with ward assignment details
  const sql = `
    SELECT u.*, uwa.wardId AS assignedWardId, w.wardName AS assignedWardName
    FROM users u
    LEFT JOIN user_ward_assignments uwa ON u.id = uwa.userId
    LEFT JOIN ward w ON uwa.wardId = w.id
    WHERE u.id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [userId]);
  return rows.length > 0 ? rows[0] : null;
};

// Find ward by ID to verify assignedWardId before persisting
const findWardById = async (wardId) => {
  const sql = 'SELECT id, wardName, status FROM ward WHERE id = ? LIMIT 1';
  const [rows] = await db.query(sql, [wardId]);
  return rows.length > 0 ? rows[0] : null;
};

// Find user by email
const findUserByEmail = async (email) => {
  const sql = 'SELECT id FROM users WHERE email = ? LIMIT 1';
  const [rows] = await db.query(sql, [email]);
  return rows.length > 0 ? rows[0] : null;
};

// Insert a new user
const insertUser = async (insertValues) => {
  const sql = `
    INSERT INTO users (fullName, email, passwordHash, role, contactNumber, status, isTemporaryPassword, createdBy, updatedBy)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const [result] = await db.query(sql, insertValues);
  return result.insertId;
};

// Assign ward to user
const assignWardToUser = async (userId, wardId) => {
  const sql = `INSERT INTO user_ward_assignments (userId, wardId) VALUES (?, ?)`;
  await db.query(sql, [userId, wardId]);
};

// Delete user's ward assignment
const deleteUserWardAssignment = async (userId) => {
  const sql = 'DELETE FROM user_ward_assignments WHERE userId = ?';
  await db.query(sql, [userId]);
};

// Atomically insert a user and optional ward assignment inside one transaction
const transactionCreateUser = async (insertValues, assignedWardId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Step 1: Create the new staff account
    const insertUserSql = `
      INSERT INTO users (fullName, email, passwordHash, role, contactNumber, status, isTemporaryPassword, createdBy, updatedBy)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const [result] = await connection.query(insertUserSql, insertValues);
    const newUserId = result.insertId;

    // Step 2: Link user to their assigned ward if applicable
    if (assignedWardId) {
      const assignSql = 'INSERT INTO user_ward_assignments (userId, wardId) VALUES (?, ?)';
      await connection.query(assignSql, [newUserId, assignedWardId]);
    }

    await connection.commit();
    return newUserId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Atomically update user fields and ward assignment inside one transaction
const transactionUpdateUser = async (targetUserId, updateSql, updateValues, wardChange) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    if (updateSql) {
      await connection.query(updateSql, updateValues);
    }

    if (wardChange && wardChange.shouldUpdateWard) {
      await connection.query('DELETE FROM user_ward_assignments WHERE userId = ?', [targetUserId]);
      if (wardChange.wardId) {
        await connection.query('INSERT INTO user_ward_assignments (userId, wardId) VALUES (?, ?)', [
          targetUserId,
          wardChange.wardId
        ]);
      }
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Update existing user details
const updateUser = async (updateSql, updateValues) => {
  await db.query(updateSql, updateValues);
};

// Get minimal user status info
const findUserStatus = async (userId) => {
  const sql = 'SELECT id, status FROM users WHERE id = ? LIMIT 1';
  const [rows] = await db.query(sql, [userId]);
  return rows.length > 0 ? rows[0] : null;
};

// Deactivate user
const deactivateUserStatus = async (userId, status, updatedBy) => {
  const sql = `
    UPDATE users
    SET status = ?, updatedBy = ?
    WHERE id = ?
  `;
  await db.query(sql, [status, updatedBy, userId]);
};

// Reset a user's password to a new temporary password (Admin only)
// Sets isTemporaryPassword = true so the user is forced to change it on next login
const resetUserPassword = async (userId, newHashedPassword, adminId) => {
  const sql = `
    UPDATE users
    SET passwordHash = ?, isTemporaryPassword = true, updatedBy = ?
    WHERE id = ?
  `;
  await db.query(sql, [newHashedPassword, adminId, userId]);
};

module.exports = {
  findAllUsers,
  findUserById,
  findWardById,
  findUserByEmail,
  insertUser,
  assignWardToUser,
  deleteUserWardAssignment,
  transactionCreateUser,
  transactionUpdateUser,
  updateUser,
  findUserStatus,
  deactivateUserStatus,
  resetUserPassword
};

// =============================================================================
// usersService.js — Business Logic for Users
// =============================================================================
// This file contains the rules: "what should happen and in what order?"
// It calls the Model for database access. It does NOT touch req/res.
// =============================================================================

const bcrypt = require('bcryptjs');
const usersModel = require('./usersModel');
const { USER_STATUS, ROLES } = require('../../constants');

// List of roles whose operations are scoped to a single assigned ward
const WARD_SCOPED_ROLES = [ROLES.NURSE, ROLES.WARD_ADMIN];

// Helper to remove passwordHash from user object
const sanitizeUser = (userRecord) => {
  const { passwordHash, ...safeUserData } = userRecord;
  return safeUserData;
};

// Retrieve all users without sensitive password hashes
const getAllUsers = async () => {
  const users = await usersModel.findAllUsers();
  return users.map(sanitizeUser);
};

// Retrieve one user by ID without sensitive password hash
const getUserById = async (userId) => {
  const user = await usersModel.findUserById(userId);
  if (!user) throw new Error('User not found');
  return sanitizeUser(user);
};

// Create a new user account and optional ward assignment atomically
const createUser = async (userData, adminUserId) => {
  if (!userData || typeof userData !== 'object') {
    throw new Error('Please provide fullName, email, password, and role');
  }

  const { fullName, email, password, role, contactNumber, assignedWardId } = userData;

  // Validate required string types and values
  if (
    typeof fullName !== 'string' ||
    !fullName.trim() ||
    typeof email !== 'string' ||
    !email.trim() ||
    typeof password !== 'string' ||
    !password ||
    typeof role !== 'string' ||
    !role
  ) {
    throw new Error('Please provide fullName, email, password, and role');
  }

  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }

  if (contactNumber !== undefined && contactNumber !== null && typeof contactNumber !== 'string') {
    throw new Error('Invalid contactNumber format');
  }

  // Validate role against allowed staff roles
  if (!Object.values(ROLES).includes(role)) {
    throw new Error(`Invalid role specified. Allowed roles are: ${Object.values(ROLES).join(', ')}`);
  }

  const cleanEmail = email.trim();
  const cleanFullName = fullName.trim();

  // Ward assignment validation for ward-scoped roles
  let wardIdToAssign = null;
  if (WARD_SCOPED_ROLES.includes(role)) {
    if (!assignedWardId) {
      throw new Error(`Role ${role} requires an assignedWardId`);
    }
    const targetWard = await usersModel.findWardById(assignedWardId);
    if (!targetWard) {
      throw new Error('Ward not found');
    }
    wardIdToAssign = targetWard.id;
  }

  // Check email uniqueness
  const existingUser = await usersModel.findUserByEmail(cleanEmail);
  if (existingUser) {
    throw new Error('A user with this email address already exists');
  }

  // Hash password
  const saltRounds = 10;
  const hashedPassword = await bcrypt.hash(password, saltRounds);

  // Atomically insert user and ward assignment
  const insertValues = [
    cleanFullName,
    cleanEmail,
    hashedPassword,
    role,
    contactNumber && contactNumber.trim() ? contactNumber.trim() : null,
    USER_STATUS.ACTIVE,
    true, // isTemporaryPassword
    adminUserId,
    adminUserId
  ];

  const newUserId = await usersModel.transactionCreateUser(insertValues, wardIdToAssign);

  // Fetch newly created user
  const newUser = await usersModel.findUserById(newUserId);
  return sanitizeUser(newUser);
};

// Update an existing user's details, role, status, or ward assignment atomically
const updateUser = async (targetUserId, updateData, adminUserId) => {
  if (!updateData || typeof updateData !== 'object') {
    throw new Error('No update fields were provided in the request body');
  }

  const { fullName, email, password, role, contactNumber, status, assignedWardId } = updateData;

  // Confirm user exists
  const existingUser = await usersModel.findUserById(targetUserId);
  if (!existingUser) {
    throw new Error('User not found');
  }

  const fieldsToUpdate = [];
  const updateValues = [];

  if (fullName !== undefined) {
    if (typeof fullName !== 'string' || !fullName.trim()) {
      throw new Error('Invalid fullName: cannot be empty');
    }
    fieldsToUpdate.push('fullName = ?');
    updateValues.push(fullName.trim());
  }

  if (email !== undefined) {
    if (typeof email !== 'string' || !email.trim()) {
      throw new Error('Invalid email: cannot be empty');
    }
    const cleanEmail = email.trim();
    const emailOwner = await usersModel.findUserByEmail(cleanEmail);
    if (emailOwner && Number(emailOwner.id) !== Number(targetUserId)) {
      throw new Error('A user with this email address already exists');
    }
    fieldsToUpdate.push('email = ?');
    updateValues.push(cleanEmail);
  }

  let effectiveRole = existingUser.role;
  if (role !== undefined) {
    if (typeof role !== 'string' || !Object.values(ROLES).includes(role)) {
      throw new Error(`Invalid role specified. Allowed roles are: ${Object.values(ROLES).join(', ')}`);
    }
    effectiveRole = role;
    fieldsToUpdate.push('role = ?');
    updateValues.push(role);
  }

  if (contactNumber !== undefined) {
    if (contactNumber !== null && typeof contactNumber !== 'string') {
      throw new Error('Invalid contactNumber format');
    }
    fieldsToUpdate.push('contactNumber = ?');
    updateValues.push(contactNumber && contactNumber.trim() ? contactNumber.trim() : null);
  }

  if (status !== undefined) {
    if (typeof status !== 'string' || !Object.values(USER_STATUS).includes(status)) {
      throw new Error(`Invalid status specified. Allowed statuses are: ${Object.values(USER_STATUS).join(', ')}`);
    }
    if (parseInt(targetUserId, 10) === parseInt(adminUserId, 10) && status === USER_STATUS.INACTIVE) {
      throw new Error('You cannot deactivate your own account');
    }
    fieldsToUpdate.push('status = ?');
    updateValues.push(status);
  }

  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }
    const saltRounds = 10;
    const newHashedPassword = await bcrypt.hash(password, saltRounds);
    fieldsToUpdate.push('passwordHash = ?');
    updateValues.push(newHashedPassword);
    fieldsToUpdate.push('isTemporaryPassword = ?');
    updateValues.push(true);
  }

  // Validate ward assignment rules for the resulting role
  const wardChange = {
    shouldUpdateWard: false,
    wardId: existingUser.assignedWardId || null
  };

  if (assignedWardId !== undefined) {
    wardChange.shouldUpdateWard = true;
    if (assignedWardId === null || assignedWardId === '') {
      if (WARD_SCOPED_ROLES.includes(effectiveRole)) {
        throw new Error(`Role ${effectiveRole} requires an assignedWardId`);
      }
      wardChange.wardId = null;
    } else if (WARD_SCOPED_ROLES.includes(effectiveRole)) {
      const targetWard = await usersModel.findWardById(assignedWardId);
      if (!targetWard) {
        throw new Error('Ward not found');
      }
      wardChange.wardId = targetWard.id;
    } else {
      // Non-ward-scoped roles should not keep stale ward assignments
      wardChange.wardId = null;
    }
  } else if (role !== undefined && !WARD_SCOPED_ROLES.includes(effectiveRole) && existingUser.assignedWardId) {
    // Clear old ward assignment when switching away from nurse/wardAdmin
    wardChange.shouldUpdateWard = true;
    wardChange.wardId = null;
  }

  if (WARD_SCOPED_ROLES.includes(effectiveRole) && !wardChange.wardId) {
    throw new Error(`Role ${effectiveRole} requires an assignedWardId`);
  }

  if (fieldsToUpdate.length === 0 && assignedWardId === undefined) {
    throw new Error('No update fields were provided in the request body');
  }

  let updateSql = null;
  if (fieldsToUpdate.length > 0) {
    fieldsToUpdate.push('updatedBy = ?');
    updateValues.push(adminUserId);
    updateSql = `UPDATE users SET ${fieldsToUpdate.join(', ')} WHERE id = ?`;
    updateValues.push(targetUserId);
  }

  await usersModel.transactionUpdateUser(targetUserId, updateSql, updateValues, wardChange);

  const updatedUser = await usersModel.findUserById(targetUserId);
  return sanitizeUser(updatedUser);
};

const deactivateUser = async (targetUserId, adminUserId) => {
  if (parseInt(targetUserId) === parseInt(adminUserId)) {
    throw new Error('You cannot deactivate your own account');
  }

  const existingUser = await usersModel.findUserStatus(targetUserId);
  if (!existingUser) {
    throw new Error('User not found');
  }

  if (existingUser.status === USER_STATUS.INACTIVE) {
    throw new Error('This user is already inactive');
  }

  await usersModel.deactivateUserStatus(targetUserId, USER_STATUS.INACTIVE, adminUserId);
};

const resetPassword = async (targetUserId, temporaryPassword, adminUserId) => {
  // Confirm user exists
  const existingUser = await usersModel.findUserById(targetUserId);
  if (!existingUser) {
    throw new Error('User not found');
  }

  // Hash the temporary password
  const saltRounds = 10;
  const newHashedPassword = await bcrypt.hash(temporaryPassword, saltRounds);

  // Update password in DB
  await usersModel.resetUserPassword(targetUserId, newHashedPassword, adminUserId);
  
  return sanitizeUser(existingUser);
};

module.exports = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deactivateUser,
  resetPassword
};

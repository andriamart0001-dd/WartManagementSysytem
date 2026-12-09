// =============================================================================
// constants.js — Project-Wide Shared Constants
// =============================================================================
// This file stores all "magic strings" used across the project.
// Instead of typing 'admin' or 'wardAdmin' directly in every file (which is
// easy to mis-type), we import from here.
//
// Rule from GEMINI.md: "No Magic Numbers or Strings" — use constants instead.
// =============================================================================

// The four staff roles that exist in the system.
// These match the ENUM values in the `users` table in the database.
const ROLES = {
  ADMIN: 'admin',                 // Full system access — manages users, wards, departments
  WARD_ADMIN: 'wardAdmin',        // Manages a specific ward — beds, equipment, admissions
  ADMISSION_DOCTOR: 'admissionDoctor', // Can admit patients
  NURSE: 'nurse',                 // Manages beds, vitals, transfers, equipment
  DOCTOR: 'doctor'                // Can view and discharge patients, log vitals
};

// User account status values from the `status` column in the `users` table
const USER_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive'
};

// Ward constants
const WARD_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive'
};

const WARD_TYPES = ['General', 'ICU', 'Maternity', 'Pediatric', 'Surgical', 'Emergency'];

// Bed status constants
const BED_STATUS = {
  AVAILABLE: 'available',
  OCCUPIED: 'occupied',
  MAINTENANCE: 'maintenance'
};

// Bed creation limits (matching database schema VARCHAR(20))
const MAX_BULK_BEDS = 100;
const MAX_BED_NUMBER_LENGTH = 20;

// Patient admission status constants
const ADMISSION_STATUS = {
  ADMITTED: 'admitted',
  DISCHARGED: 'discharged',
  TRANSFERRED_OUT: 'transferredOut'
};

const GENDER = ['male', 'female', 'other'];

// Blood group ENUM values matching schema.sql
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

// Equipment status constants
const EQUIPMENT_STATUS = {
  AVAILABLE: 'available',
  IN_USE: 'inUse',
  MAINTENANCE: 'maintenance'
};

// Alert type constants for shortage logs
const ALERT_TYPES = {
  BED_SHORTAGE: 'bedShortage',
  EQUIPMENT_SHORTAGE: 'equipmentShortage'
};

// Clinical request status constants
const REQUEST_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected'
};

// Clinical request type constants
const REQUEST_TYPE = {
  DISCHARGE: 'discharge'
};

// Export so other files can import these constants
module.exports = {
  ROLES,
  USER_STATUS,
  WARD_STATUS,
  WARD_TYPES,
  BED_STATUS,
  MAX_BULK_BEDS,
  MAX_BED_NUMBER_LENGTH,
  ADMISSION_STATUS,
  GENDER,
  BLOOD_GROUPS,
  EQUIPMENT_STATUS,
  ALERT_TYPES,
  REQUEST_STATUS,
  REQUEST_TYPE
};

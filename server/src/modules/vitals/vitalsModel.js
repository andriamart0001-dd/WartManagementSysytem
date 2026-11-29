// =============================================================================
// vitalsModel.js — Database Queries for Vitals
// =============================================================================

const db = require('../../config/db');

// Look up an admission record by ID along with its ward and current status
const findAdmissionById = async (admissionId) => {
  // Fetch core admission status and ward so vitals checks and scoping can verify it
  const sql = 'SELECT id, status, wardId FROM patientAdmission WHERE id = ?';
  const [rows] = await db.query(sql, [admissionId]);
  return rows[0] || null;
};

// Legacy boolean helper preserved for callers that only need existence
const checkAdmissionExists = async (admissionId) => {
  const admission = await findAdmissionById(admissionId);
  return Boolean(admission);
};

// Insert a new vital signs record linked to a patient admission
const insertVitals = async (insertValues) => {
  // Store recorded temperature, blood pressure, pulse, and audit columns
  const sql = `
    INSERT INTO patientVitals (
      admissionId, temperature, bloodPressure, pulse, recordedBy, recordedAt, createdBy, updatedBy
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  await db.query(sql, insertValues);
};

// Retrieve all recorded vitals for a given admission ordered newest first
const findVitalsByAdmissionId = async (admissionId) => {
  // Join the user table to include the recording staff member's display name
  const sql = `
    SELECT v.*, u.fullName as recordedByName
    FROM patientVitals v
    JOIN users u ON v.recordedBy = u.id
    WHERE v.admissionId = ?
    ORDER BY v.recordedAt DESC
  `;
  const [rows] = await db.query(sql, [admissionId]);
  return rows;
};

module.exports = {
  findAdmissionById,
  checkAdmissionExists,
  insertVitals,
  findVitalsByAdmissionId
};

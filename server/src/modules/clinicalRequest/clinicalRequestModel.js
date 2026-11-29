// =============================================================================
// clinicalRequestModel.js — Database Queries for Clinical Requests
// =============================================================================
// This file executes raw parameterized MySQL queries on the "clinicalRequest"
// table. It links admissions, requesting doctors, and reviewing staff/admins.
// =============================================================================

const db = require('../../config/db');
const { REQUEST_STATUS, ADMISSION_STATUS, BED_STATUS, REQUEST_TYPE } = require('../../constants');

// This function queries all clinical requests with optional filters
// Joins patientAdmission, ward, bed, and user tables to return rich data
const findAllRequests = async ({ status, requestedBy, wardId } = {}) => {
  // Query to select clinical requests with patient and user details
  let sql = `
    SELECT 
      cr.id,
      cr.admissionId,
      cr.requestType,
      cr.requestStatus,
      cr.requestedBy,
      cr.requestNotes,
      cr.reviewedBy,
      cr.reviewedAt,
      cr.reviewNotes,
      cr.createdAt,
      cr.updatedAt,
      p.fullName AS patientName,
      p.patientNIC,
      pa.wardId,
      pa.bedId,
      pa.status AS admissionStatus,
      w.wardName,
      b.bedNumber,
      uReq.fullName AS requestedByName,
      uRev.fullName AS reviewedByName
    FROM clinicalRequest cr
    JOIN patientAdmission pa ON cr.admissionId = pa.id
    JOIN patient p ON pa.patientId = p.id
    JOIN ward w ON pa.wardId = w.id
    LEFT JOIN bed b ON pa.bedId = b.id
    JOIN users uReq ON cr.requestedBy = uReq.id
    LEFT JOIN users uRev ON cr.reviewedBy = uRev.id
    WHERE 1=1
  `;
  const queryParams = [];

  // Filter by status (e.g., 'pending', 'approved', 'rejected')
  if (status) {
    sql += ' AND cr.requestStatus = ?';
    queryParams.push(status);
  }

  // Filter by doctor who made the request
  if (requestedBy) {
    sql += ' AND cr.requestedBy = ?';
    queryParams.push(requestedBy);
  }

  // Filter by ward
  if (wardId) {
    sql += ' AND pa.wardId = ?';
    queryParams.push(wardId);
  }

  // Order latest first
  sql += ' ORDER BY cr.createdAt DESC';

  const [rows] = await db.query(sql, queryParams);
  return rows;
};

// This function retrieves a single clinical request by ID
const findRequestById = async (id) => {
  // Query to get a single clinical request with joined names
  const sql = `
    SELECT 
      cr.id,
      cr.admissionId,
      cr.requestType,
      cr.requestStatus,
      cr.requestedBy,
      cr.requestNotes,
      cr.reviewedBy,
      cr.reviewedAt,
      cr.reviewNotes,
      cr.createdAt,
      cr.updatedAt,
      p.fullName AS patientName,
      p.patientNIC,
      pa.wardId,
      pa.bedId,
      pa.status AS admissionStatus,
      w.wardName,
      b.bedNumber,
      uReq.fullName AS requestedByName,
      uRev.fullName AS reviewedByName
    FROM clinicalRequest cr
    JOIN patientAdmission pa ON cr.admissionId = pa.id
    JOIN patient p ON pa.patientId = p.id
    JOIN ward w ON pa.wardId = w.id
    LEFT JOIN bed b ON pa.bedId = b.id
    JOIN users uReq ON cr.requestedBy = uReq.id
    LEFT JOIN users uRev ON cr.reviewedBy = uRev.id
    WHERE cr.id = ?
    LIMIT 1
  `;

  const [rows] = await db.query(sql, [id]);
  if (rows.length > 0) {
    return rows[0];
  }
  return null;
};

// This function checks if an admission already has an open pending request
const findPendingRequestByAdmissionId = async (admissionId) => {
  // Query to find existing pending request for an admission
  const sql = `
    SELECT id, requestType, requestStatus 
    FROM clinicalRequest 
    WHERE admissionId = ? AND requestStatus = 'pending' 
    LIMIT 1
  `;

  const [rows] = await db.query(sql, [admissionId]);
  if (rows.length > 0) {
    return rows[0];
  }
  return null;
};

// This function counts pending requests, optionally filtered to one ward
const countPendingRequests = async (wardId = null) => {
  // Join patientAdmission so Ward Admins and Nurses receive only their ward's count
  let sql = `
    SELECT COUNT(*) AS total
    FROM clinicalRequest cr
    JOIN patientAdmission pa ON cr.admissionId = pa.id
    WHERE cr.requestStatus = 'pending'
  `;
  const params = [];

  if (wardId) {
    sql += ' AND pa.wardId = ?';
    params.push(wardId);
  }

  const [rows] = await db.query(sql, params);
  return rows[0].total;
};

// This function inserts a new clinical request
const createRequest = async (admissionId, requestType, requestedBy, requestNotes, userId) => {
  // Query to insert a new clinical request record
  const sql = `
    INSERT INTO clinicalRequest (
      admissionId,
      requestType,
      requestStatus,
      requestedBy,
      requestNotes,
      createdBy,
      updatedBy
    )
    VALUES (?, ?, 'pending', ?, ?, ?, ?)
  `;

  const [result] = await db.query(sql, [
    admissionId,
    requestType,
    requestedBy,
    requestNotes || null,
    userId,
    userId
  ]);

  return result.insertId;
};

// This function updates the status of a request to 'approved' or 'rejected'
const updateRequestStatus = async (id, requestStatus, reviewedBy, reviewNotes, userId) => {
  // Query to update request status, reviewer, and review notes
  const sql = `
    UPDATE clinicalRequest
    SET 
      requestStatus = ?,
      reviewedBy = ?,
      reviewedAt = NOW(),
      reviewNotes = ?,
      updatedBy = ?
    WHERE id = ?
  `;

  const [result] = await db.query(sql, [
    requestStatus,
    reviewedBy,
    reviewNotes || null,
    userId,
    id
  ]);

  return result.affectedRows;
};

// This function retrieves all clinical requests for a specific patient across all their admissions
const findRequestsByPatientId = async (patientId) => {
  // Query to get all clinical requests linked to admissions for this patient
  const sql = `
    SELECT 
      cr.id,
      cr.admissionId,
      cr.requestType,
      cr.requestStatus,
      cr.requestedBy,
      cr.requestNotes,
      cr.reviewedBy,
      cr.reviewedAt,
      cr.reviewNotes,
      cr.createdAt,
      cr.updatedAt,
      p.fullName AS patientName,
      p.patientNIC,
      pa.wardId,
      pa.bedId,
      pa.status AS admissionStatus,
      w.wardName,
      b.bedNumber,
      uReq.fullName AS requestedByName,
      uRev.fullName AS reviewedByName
    FROM clinicalRequest cr
    JOIN patientAdmission pa ON cr.admissionId = pa.id
    JOIN patient p ON pa.patientId = p.id
    JOIN ward w ON pa.wardId = w.id
    LEFT JOIN bed b ON pa.bedId = b.id
    JOIN users uReq ON cr.requestedBy = uReq.id
    LEFT JOIN users uRev ON cr.reviewedBy = uRev.id
    WHERE pa.patientId = ?
    ORDER BY cr.createdAt DESC
  `;

  const [rows] = await db.query(sql, [patientId]);
  return rows;
};

// Create a discharge request inside a transaction with row locking to prevent duplicates
const transactionCreateRequest = async (admissionId, requestType, requestedBy, requestNotes, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Lock the admission row and verify the patient is currently admitted
    const [admissionRows] = await connection.query(
      'SELECT id, status FROM patientAdmission WHERE id = ? FOR UPDATE',
      [admissionId]
    );
    if (admissionRows.length === 0) {
      throw new Error('Admission record not found');
    }
    if (admissionRows[0].status !== ADMISSION_STATUS.ADMITTED) {
      throw new Error(`Cannot request discharge: Patient status is '${admissionRows[0].status}'`);
    }

    // Lock and verify no pending request already exists for this admission
    const [pendingRows] = await connection.query(
      'SELECT id FROM clinicalRequest WHERE admissionId = ? AND requestStatus = ? FOR UPDATE',
      [admissionId, REQUEST_STATUS.PENDING]
    );
    if (pendingRows.length > 0) {
      throw new Error('A pending discharge request already exists for this patient');
    }

    const insertSql = `
      INSERT INTO clinicalRequest (
        admissionId, requestType, requestStatus, requestedBy, requestNotes, createdBy, updatedBy
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const [result] = await connection.query(insertSql, [
      admissionId,
      requestType,
      REQUEST_STATUS.PENDING,
      requestedBy,
      requestNotes || null,
      userId,
      userId
    ]);

    await connection.commit();
    return result.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Approve a request atomically: lock request + admission, discharge patient, free bed, and update request status
const transactionApproveRequest = async (requestId, reviewNotes, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Step 1: Lock the clinical request row
    const [requestRows] = await connection.query(
      'SELECT * FROM clinicalRequest WHERE id = ? FOR UPDATE',
      [requestId]
    );
    if (requestRows.length === 0) {
      throw new Error('Clinical request not found');
    }
    const requestRow = requestRows[0];

    if (requestRow.requestStatus !== REQUEST_STATUS.PENDING) {
      throw new Error(`This request has already been ${requestRow.requestStatus}`);
    }

    // Step 2: Lock and validate the admission row, then discharge if applicable
    if (requestRow.requestType === REQUEST_TYPE.DISCHARGE) {
      const [admissionRows] = await connection.query(
        'SELECT id, bedId, status FROM patientAdmission WHERE id = ? FOR UPDATE',
        [requestRow.admissionId]
      );
      if (admissionRows.length === 0) {
        throw new Error('Admission record not found');
      }
      const admission = admissionRows[0];
      if (admission.status !== ADMISSION_STATUS.ADMITTED) {
        throw new Error(`Cannot approve discharge: Patient status is already '${admission.status}'`);
      }

      const combinedNotes = reviewNotes
        ? `Approved: ${reviewNotes} | Doctor Notes: ${requestRow.requestNotes || 'None'}`
        : (requestRow.requestNotes || 'Discharged upon doctor request');

      await connection.query(
        `UPDATE patientAdmission
         SET status = ?, dischargeDate = NOW(), dischargeNotes = ?, bedId = NULL, updatedBy = ?
         WHERE id = ?`,
        [ADMISSION_STATUS.DISCHARGED, combinedNotes, userId, requestRow.admissionId]
      );

      // Free the assigned bed if one was linked
      if (admission.bedId) {
        await connection.query(
          'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?',
          [BED_STATUS.AVAILABLE, userId, admission.bedId]
        );
      }
    }

    // Step 3: Mark clinical request as approved in the same transaction
    await connection.query(
      `UPDATE clinicalRequest
       SET requestStatus = ?, reviewedBy = ?, reviewedAt = NOW(), reviewNotes = ?, updatedBy = ?
       WHERE id = ?`,
      [REQUEST_STATUS.APPROVED, userId, reviewNotes || null, userId, requestId]
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Reject a pending clinical request atomically with row lock
const transactionRejectRequest = async (requestId, reviewNotes, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [requestRows] = await connection.query(
      'SELECT requestStatus FROM clinicalRequest WHERE id = ? FOR UPDATE',
      [requestId]
    );
    if (requestRows.length === 0) {
      throw new Error('Clinical request not found');
    }
    if (requestRows[0].requestStatus !== REQUEST_STATUS.PENDING) {
      throw new Error(`This request has already been ${requestRows[0].requestStatus}`);
    }

    await connection.query(
      `UPDATE clinicalRequest
       SET requestStatus = ?, reviewedBy = ?, reviewedAt = NOW(), reviewNotes = ?, updatedBy = ?
       WHERE id = ?`,
      [REQUEST_STATUS.REJECTED, userId, reviewNotes || null, userId, requestId]
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = {
  findAllRequests,
  findRequestById,
  findPendingRequestByAdmissionId,
  countPendingRequests,
  createRequest,
  updateRequestStatus,
  findRequestsByPatientId,
  transactionCreateRequest,
  transactionApproveRequest,
  transactionRejectRequest
};

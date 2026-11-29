// =============================================================================
// admissionModel.js — Database Queries for Patient Admissions
// =============================================================================
// This model manages all database operations for patient admissions.
// It joins the `patient` master table so that patient demographic and identity
// fields (fullName, NIC, DOB, blood group, guardian details) are always populated.
// =============================================================================

const db = require('../../config/db');
const { ADMISSION_STATUS, BED_STATUS, WARD_STATUS } = require('../../constants');

// Retrieve all admissions matching a specific status (with optional ward scoping)
const findAllAdmissionsByStatus = async (status, wardId = null) => {
  let sql = `
    SELECT 
      a.*,
      p.fullName AS patientName,
      p.patientNIC,
      p.dateOfBirth,
      p.gender,
      p.isMinor,
      p.guardianName,
      p.guardianNIC,
      p.contactNumber,
      p.bloodGroup,
      w.wardName,
      b.bedNumber 
    FROM patientAdmission a
    JOIN patient p ON a.patientId = p.id
    JOIN ward w ON a.wardId = w.id
    LEFT JOIN bed b ON a.bedId = b.id
    WHERE a.status = ?
  `;
  const params = [status];

  if (wardId) {
    sql += ' AND a.wardId = ?';
    params.push(wardId);
  }

  sql += ' ORDER BY a.admissionDate DESC';
  const [rows] = await db.query(sql, params);
  return rows;
};

// Retrieve a single admission record by ID with full patient, ward, bed, and staff info
const findAdmissionById = async (id) => {
  const sql = `
    SELECT 
      a.*,
      p.fullName AS patientName,
      p.patientNIC,
      p.dateOfBirth,
      p.gender,
      p.isMinor,
      p.guardianName,
      p.guardianNIC,
      p.contactNumber,
      p.address,
      p.bloodGroup,
      w.wardName,
      b.bedNumber,
      u.fullName AS admittedByName
    FROM patientAdmission a
    JOIN patient p ON a.patientId = p.id
    JOIN ward w ON a.wardId = w.id
    LEFT JOIN bed b ON a.bedId = b.id
    LEFT JOIN users u ON a.admittedBy = u.id
    WHERE a.id = ? 
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [id]);
  return rows.length > 0 ? rows[0] : null;
};

// Create a new admission row and lock/update the bed status to 'occupied'
const transactionCreateAdmission = async (admissionData, userId) => {
  const { 
    patientId,
    wardId,
    bedId,
    admissionDate,
    status,
    admissionNotes,
    emergencyContactName,
    emergencyContactNumber
  } = admissionData;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Step 1: Verify target ward exists and is currently active
    const [wardRows] = await connection.query(
      'SELECT id, status FROM ward WHERE id = ? FOR UPDATE',
      [wardId]
    );
    if (wardRows.length === 0) {
      throw new Error('Ward not found');
    }
    if (wardRows[0].status !== WARD_STATUS.ACTIVE) {
      throw new Error('Cannot admit to an inactive ward');
    }

    // Step 2: Prevent concurrent duplicate active or transferred-out admissions for this patient
    const [existingActive] = await connection.query(
      'SELECT id, status FROM patientAdmission WHERE patientId = ? AND status IN (?, ?) FOR UPDATE',
      [patientId, ADMISSION_STATUS.ADMITTED, ADMISSION_STATUS.TRANSFERRED_OUT]
    );
    if (existingActive.length > 0) {
      throw new Error('Patient is currently already admitted or transferred out. Please resolve existing stay first.');
    }

    // Step 3: If a bed is selected, lock the bed row, verify it belongs to this ward, and verify it is available
    if (bedId) {
      const [bedRows] = await connection.query(
        'SELECT bedStatus, wardId FROM bed WHERE id = ? FOR UPDATE',
        [bedId]
      );
      if (bedRows.length === 0) {
        throw new Error('Bed not found');
      }
      if (parseInt(bedRows[0].wardId, 10) !== parseInt(wardId, 10)) {
        throw new Error('The selected bed does not belong to the specified ward');
      }
      if (bedRows[0].bedStatus !== BED_STATUS.AVAILABLE) {
        throw new Error('The selected bed is not available');
      }
    }

    const insertSql = `
      INSERT INTO patientAdmission (
        patientId,
        wardId,
        bedId,
        admittedBy,
        admissionDate,
        status,
        isTransfer,
        admissionNotes,
        emergencyContactName,
        emergencyContactNumber,
        qrCodeData,
        createdBy,
        updatedBy
      ) VALUES (?, ?, ?, ?, ?, ?, FALSE, ?, ?, ?, 'pending', ?, ?)
    `;
    
    const insertValues = [
      patientId,
      wardId,
      bedId || null,
      userId,
      admissionDate,
      status,
      admissionNotes || null,
      emergencyContactName || null,
      emergencyContactNumber || null,
      userId,
      userId
    ];

    const [result] = await connection.query(insertSql, insertValues);
    const admissionId = result.insertId;

    // Mark the bed as occupied
    if (bedId) {
      await connection.query(
        'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?', 
        [BED_STATUS.OCCUPIED, userId, bedId]
      );
    }

    await connection.commit();
    return admissionId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Update the admission record with the generated QR code Data URL
const updateAdmissionQR = async (admissionId, qrCodeDataUrl, userId = null) => {
  const sql = 'UPDATE patientAdmission SET qrCodeData = ?, updatedBy = ? WHERE id = ?';
  await db.query(sql, [qrCodeDataUrl, userId, admissionId]);
};

// Discharge a patient: verify currently admitted, update status to 'discharged', and free up the bed
const transactionDischargePatient = async (id, dischargeNotes, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [admissionRows] = await connection.query(
      'SELECT bedId, status FROM patientAdmission WHERE id = ? FOR UPDATE',
      [id]
    );
    if (admissionRows.length === 0) {
      throw new Error('Admission record not found');
    }

    const admission = admissionRows[0];
    if (admission.status === ADMISSION_STATUS.DISCHARGED) {
      throw new Error('Patient is already discharged');
    }
    if (admission.status !== ADMISSION_STATUS.ADMITTED) {
      throw new Error(`Cannot discharge patient because admission status is '${admission.status}'`);
    }

    const dischargeDate = new Date();
    const updateSql = `
      UPDATE patientAdmission 
      SET status = ?, dischargeDate = ?, dischargeNotes = ?, bedId = NULL, updatedBy = ? 
      WHERE id = ?
    `;
    await connection.query(updateSql, [
      ADMISSION_STATUS.DISCHARGED, dischargeDate, dischargeNotes || null, userId, id
    ]);

    // Free up the bed if one was assigned
    if (admission.bedId) {
      await connection.query(
        'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?',
        [BED_STATUS.AVAILABLE, userId, admission.bedId]
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Search admissions history with optional status and patient name/NIC/Guardian NIC filter
const searchAdmissions = async (status, search) => {
  let sql = `
    SELECT 
      a.*,
      p.fullName AS patientName,
      p.patientNIC,
      p.isMinor,
      p.guardianNIC,
      p.contactNumber,
      p.dateOfBirth,
      p.gender,
      p.bloodGroup,
      w.wardName,
      b.bedNumber 
    FROM patientAdmission a
    JOIN patient p ON a.patientId = p.id
    JOIN ward w ON a.wardId = w.id
    LEFT JOIN bed b ON a.bedId = b.id
    WHERE 1=1
  `;
  const values = [];

  if (status) {
    sql += ' AND a.status = ?';
    values.push(status);
  }

  if (search && search.trim()) {
    sql += ' AND (p.fullName LIKE ? OR p.patientNIC LIKE ? OR p.guardianNIC LIKE ?)';
    const wildcard = `%${search.trim()}%`;
    values.push(wildcard, wildcard, wildcard);
  }

  sql += ' ORDER BY a.admissionDate DESC';
  const [rows] = await db.query(sql, values);
  return rows;
};

// Retrieve a single admission record joined with basic patient details
const findSimpleAdmissionById = async (id) => {
  const sql = `
    SELECT 
      a.*,
      p.fullName AS patientName,
      p.patientNIC,
      p.gender,
      p.dateOfBirth,
      p.bloodGroup
    FROM patientAdmission a
    JOIN patient p ON a.patientId = p.id
    WHERE a.id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [id]);
  return rows.length > 0 ? rows[0] : null;
};

module.exports = {
  findAllAdmissionsByStatus,
  findAdmissionById,
  transactionCreateAdmission,
  updateAdmissionQR,
  transactionDischargePatient,
  searchAdmissions,
  findSimpleAdmissionById
};

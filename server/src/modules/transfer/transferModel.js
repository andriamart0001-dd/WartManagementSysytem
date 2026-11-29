// =============================================================================
// transferModel.js — Database Queries for Transfers
// =============================================================================

const db = require('../../config/db');
const { ADMISSION_STATUS, BED_STATUS, WARD_STATUS } = require('../../constants');

const transactionInternalTransfer = async (admissionId, toWardId, toBedId, transferReason, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Lock the admission row and confirm the patient is currently admitted
    const [admissionRows] = await connection.query(
      'SELECT wardId as fromWardId, bedId as fromBedId, status FROM patientAdmission WHERE id = ? FOR UPDATE', 
      [admissionId]
    );

    if (admissionRows.length === 0) throw new Error('Admission record not found');
    const admission = admissionRows[0];

    if (admission.status !== ADMISSION_STATUS.ADMITTED) {
      throw new Error('Can only transfer currently admitted patients');
    }

    // Verify target ward exists and is currently active
    const [targetWardRows] = await connection.query(
      'SELECT id, status FROM ward WHERE id = ? LIMIT 1',
      [toWardId]
    );
    if (targetWardRows.length === 0) {
      throw new Error('Target ward not found');
    }
    if (targetWardRows[0].status !== WARD_STATUS.ACTIVE) {
      throw new Error('Target ward is currently inactive');
    }

    // Only verify and lock a target bed when one was selected
    if (toBedId) {
      const [targetBedRows] = await connection.query(
        'SELECT bedStatus, wardId FROM bed WHERE id = ? FOR UPDATE', 
        [toBedId]
      );

      if (targetBedRows.length === 0 || targetBedRows[0].bedStatus !== BED_STATUS.AVAILABLE) {
        throw new Error('Target bed is not available');
      }

      if (parseInt(targetBedRows[0].wardId, 10) !== parseInt(toWardId, 10)) {
        throw new Error('Target bed does not belong to the specified ward');
      }
    }

    const transferDate = new Date();
    // Log the internal transfer (fromBedId and toBedId can be NULL if unassigned)
    const insertTransferSql = `
      INSERT INTO wardTransfer (
        admissionId, fromWardId, toWardId, fromBedId, toBedId, 
        transferReason, transferredBy, transferDate, createdBy, updatedBy
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await connection.query(insertTransferSql, [
      admissionId,
      admission.fromWardId,
      toWardId,
      admission.fromBedId || null,
      toBedId || null,
      transferReason || null,
      userId,
      transferDate,
      userId,
      userId
    ]);

    // Move admission to the target ward and optional target bed
    await connection.query(
      'UPDATE patientAdmission SET wardId = ?, bedId = ?, updatedBy = ? WHERE id = ?',
      [toWardId, toBedId || null, userId, admissionId]
    );

    // Free the patient's previous bed if they had one assigned
    if (admission.fromBedId) {
      await connection.query(
        'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?',
        [BED_STATUS.AVAILABLE, userId, admission.fromBedId]
      );
    }

    // Mark the newly assigned bed as occupied when provided
    if (toBedId) {
      await connection.query(
        'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?',
        [BED_STATUS.OCCUPIED, userId, toBedId]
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

const transactionExternalTransfer = async (admissionId, hospitalId, transferReason, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Verify destination hospital exists before creating the transfer record
    const [hospitalRows] = await connection.query(
      'SELECT id FROM hospital WHERE id = ? LIMIT 1',
      [hospitalId]
    );
    if (hospitalRows.length === 0) {
      throw new Error('External hospital not found');
    }

    const [admissionRows] = await connection.query(
      'SELECT bedId, status, isTransfer FROM patientAdmission WHERE id = ? FOR UPDATE', 
      [admissionId]
    );

    if (admissionRows.length === 0) throw new Error('Admission record not found');
    const admission = admissionRows[0];

    if (admission.status !== ADMISSION_STATUS.ADMITTED || admission.isTransfer) {
      throw new Error('Patient cannot be transferred externally at this time');
    }

    const transferOutDate = new Date();
    const insertTransferSql = `
      INSERT INTO hospitalTransfer (
        admissionId, hospitalId, transferOutDate, transferReason, 
        transferredBy, createdBy, updatedBy
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    await connection.query(insertTransferSql, [
      admissionId, hospitalId, transferOutDate, transferReason || null, 
      userId, userId, userId
    ]);

    // Mark patient transferred out and clear bedId so the old bed link is removed
    await connection.query(
      'UPDATE patientAdmission SET status = ?, isTransfer = ?, bedId = NULL, updatedBy = ? WHERE id = ?',
      [ADMISSION_STATUS.TRANSFERRED_OUT, true, userId, admissionId]
    );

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

const transactionReturnExternalTransfer = async (transferId, toWardId, toBedId, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [transferRows] = await connection.query(
      'SELECT * FROM hospitalTransfer WHERE id = ? FOR UPDATE', 
      [transferId]
    );

    if (transferRows.length === 0) throw new Error('Transfer record not found');
    const transferRecord = transferRows[0];

    if (transferRecord.returnDate) {
      throw new Error('Patient has already returned from this transfer');
    }

    // Lock the admission and ensure it is still in transferredOut state
    const [admissionRows] = await connection.query(
      'SELECT id, status FROM patientAdmission WHERE id = ? FOR UPDATE',
      [transferRecord.admissionId]
    );
    if (admissionRows.length === 0) {
      throw new Error('Admission record not found');
    }
    if (admissionRows[0].status !== ADMISSION_STATUS.TRANSFERRED_OUT) {
      throw new Error(`Cannot return patient because admission status is '${admissionRows[0].status}'`);
    }

    // Verify target ward exists and is currently active
    const [targetWardRows] = await connection.query(
      'SELECT id, status FROM ward WHERE id = ? LIMIT 1',
      [toWardId]
    );
    if (targetWardRows.length === 0) {
      throw new Error('Target ward not found');
    }
    if (targetWardRows[0].status !== WARD_STATUS.ACTIVE) {
      throw new Error('Target ward is currently inactive');
    }

    const [targetBedRows] = await connection.query(
      'SELECT bedStatus, wardId FROM bed WHERE id = ? FOR UPDATE', 
      [toBedId]
    );

    if (targetBedRows.length === 0 || targetBedRows[0].bedStatus !== BED_STATUS.AVAILABLE) {
      throw new Error('Target bed is not available');
    }

    if (parseInt(targetBedRows[0].wardId, 10) !== parseInt(toWardId, 10)) {
      throw new Error('Target bed does not belong to the specified ward');
    }

    const returnDate = new Date();

    await connection.query(
      'UPDATE hospitalTransfer SET returnDate = ?, updatedBy = ? WHERE id = ?',
      [returnDate, userId, transferId]
    );

    await connection.query(`
      UPDATE patientAdmission 
      SET status = ?, isTransfer = ?, wardId = ?, bedId = ?, updatedBy = ? 
      WHERE id = ?
    `, [ADMISSION_STATUS.ADMITTED, false, toWardId, toBedId, userId, transferRecord.admissionId]);

    await connection.query(
      'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?',
      [BED_STATUS.OCCUPIED, userId, toBedId]
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const findAllHospitals = async () => {
  const [rows] = await db.query('SELECT * FROM hospital ORDER BY hospitalName ASC');
  return rows;
};

// Retrieve minimal admission ward info for transfer authorization checks
const findAdmissionWardById = async (admissionId) => {
  const sql = 'SELECT id, wardId FROM patientAdmission WHERE id = ? LIMIT 1';
  const [rows] = await db.query(sql, [admissionId]);
  return rows.length > 0 ? rows[0] : null;
};

// Retrieve an external hospital transfer joined with its originating admission wardId
const findExternalTransferWithWard = async (transferId) => {
  const sql = `
    SELECT ht.id, ht.admissionId, pa.wardId
    FROM hospitalTransfer ht
    JOIN patientAdmission pa ON ht.admissionId = pa.id
    WHERE ht.id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [transferId]);
  return rows.length > 0 ? rows[0] : null;
};

// Retrieve internal transfer history, optionally filtered by admissionId and/or wardId
const findInternalTransferHistory = async (admissionId, wardId = null) => {
  let sql = `
    SELECT 
      t.*, 
      p.fullName AS patientName, 
      p.patientNIC, 
      w1.wardName AS fromWardName, 
      w2.wardName AS toWardName,
      b1.bedNumber AS fromBedNumber,
      b2.bedNumber AS toBedNumber,
      u.fullName AS transferredByName
    FROM wardTransfer t
    JOIN patientAdmission a ON t.admissionId = a.id
    JOIN patient p ON a.patientId = p.id
    JOIN ward w1 ON t.fromWardId = w1.id
    JOIN ward w2 ON t.toWardId = w2.id
    LEFT JOIN bed b1 ON t.fromBedId = b1.id
    LEFT JOIN bed b2 ON t.toBedId = b2.id
    JOIN users u ON t.transferredBy = u.id
    WHERE 1=1
  `;
  const values = [];

  if (admissionId) {
    sql += ' AND t.admissionId = ?';
    values.push(admissionId);
  }

  if (wardId) {
    sql += ' AND (t.fromWardId = ? OR t.toWardId = ?)';
    values.push(wardId, wardId);
  }

  sql += ' ORDER BY t.transferDate DESC';
  const [rows] = await db.query(sql, values);
  return rows;
};

// Retrieve external transfer history, optionally filtered by admissionId, pending status, and/or wardId
const findExternalTransferHistory = async (admissionId, pending, wardId = null) => {
  let sql = `
    SELECT ht.*, a.wardId AS admissionWardId, p.fullName AS patientName, p.patientNIC, h.hospitalName, u.fullName AS transferredByName
    FROM hospitalTransfer ht
    JOIN patientAdmission a ON ht.admissionId = a.id
    JOIN patient p ON a.patientId = p.id
    JOIN hospital h ON ht.hospitalId = h.id
    JOIN users u ON ht.transferredBy = u.id
    WHERE 1=1
  `;
  const values = [];

  if (admissionId) {
    sql += ' AND ht.admissionId = ?';
    values.push(admissionId);
  }

  if (pending === 'true') {
    sql += ' AND ht.returnDate IS NULL';
  }

  if (wardId) {
    sql += ' AND a.wardId = ?';
    values.push(wardId);
  }

  sql += ' ORDER BY ht.transferOutDate DESC';
  const [rows] = await db.query(sql, values);
  return rows;
};

// This function retrieves all internal ward transfers for a specific patient across all their admissions
const findInternalTransfersByPatientId = async (patientId) => {
  // Query to get all ward-to-ward transfers linked to this patient's admissions
  const sql = `
    SELECT 
      t.*, 
      p.fullName AS patientName, 
      p.patientNIC, 
      w1.wardName AS fromWardName, 
      w2.wardName AS toWardName,
      b1.bedNumber AS fromBedNumber,
      b2.bedNumber AS toBedNumber,
      u.fullName AS transferredByName
    FROM wardTransfer t
    JOIN patientAdmission a ON t.admissionId = a.id
    JOIN patient p ON a.patientId = p.id
    JOIN ward w1 ON t.fromWardId = w1.id
    JOIN ward w2 ON t.toWardId = w2.id
    LEFT JOIN bed b1 ON t.fromBedId = b1.id
    LEFT JOIN bed b2 ON t.toBedId = b2.id
    JOIN users u ON t.transferredBy = u.id
    WHERE a.patientId = ?
    ORDER BY t.transferDate DESC
  `;
  const [rows] = await db.query(sql, [patientId]);
  return rows;
};

// This function retrieves all external hospital transfers for a specific patient across all their admissions
const findExternalTransfersByPatientId = async (patientId) => {
  // Query to get all external transfers linked to this patient's admissions
  const sql = `
    SELECT 
      ht.*, 
      p.fullName AS patientName, 
      p.patientNIC, 
      h.hospitalName, 
      u.fullName AS transferredByName
    FROM hospitalTransfer ht
    JOIN patientAdmission a ON ht.admissionId = a.id
    JOIN patient p ON a.patientId = p.id
    JOIN hospital h ON ht.hospitalId = h.id
    JOIN users u ON ht.transferredBy = u.id
    WHERE a.patientId = ?
    ORDER BY ht.transferOutDate DESC
  `;
  const [rows] = await db.query(sql, [patientId]);
  return rows;
};

module.exports = {
  transactionInternalTransfer,
  transactionExternalTransfer,
  transactionReturnExternalTransfer,
  findAdmissionWardById,
  findExternalTransferWithWard,
  findAllHospitals,
  findInternalTransferHistory,
  findExternalTransferHistory,
  findInternalTransfersByPatientId,
  findExternalTransfersByPatientId
};

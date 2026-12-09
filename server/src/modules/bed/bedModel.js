// =============================================================================
// bedModel.js — Database Queries for Beds
// =============================================================================

const db = require('../../config/db');
const { ADMISSION_STATUS, BED_STATUS } = require('../../constants');

// This function retrieves all beds, optionally filtered by wardId.
// It joins the ward table for the ward name, the section table for the section name,
// and the patientAdmission + patient tables to retrieve active occupant details when occupied.
const findAllBeds = async (wardId) => {
  // Query to get every bed along with its ward, section, and active patient occupant details
  let sql = `
    SELECT 
      b.*, 
      w.wardName, 
      s.sectionName,
      pa.id AS activeAdmissionId,
      p.fullName AS patientName,
      p.patientNIC,
      pa.admissionDate
    FROM bed b
    JOIN ward w ON b.wardId = w.id
    LEFT JOIN section s ON b.sectionId = s.id
    LEFT JOIN patientAdmission pa ON pa.bedId = b.id AND pa.status = ?
    LEFT JOIN patient p ON pa.patientId = p.id
  `;
  const values = [ADMISSION_STATUS.ADMITTED];

  if (wardId) {
    sql += ' WHERE b.wardId = ?';
    values.push(wardId);
  }
  
  sql += ' ORDER BY b.wardId ASC, b.bedNumber ASC';

  const [rows] = await db.query(sql, values);
  return rows;
};

// This function finds a single bed by primary key ID, including ward name, section name,
// and any currently admitted occupant information.
const findBedById = async (id) => {
  // Query to get a single bed along with its ward, section, and active patient occupant details
  const sql = `
    SELECT 
      b.*, 
      w.wardName, 
      s.sectionName,
      pa.id AS activeAdmissionId,
      p.fullName AS patientName,
      p.patientNIC,
      pa.admissionDate
    FROM bed b
    JOIN ward w ON b.wardId = w.id
    LEFT JOIN section s ON b.sectionId = s.id
    LEFT JOIN patientAdmission pa ON pa.bedId = b.id AND pa.status = ?
    LEFT JOIN patient p ON pa.patientId = p.id
    WHERE b.id = ? 
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [ADMISSION_STATUS.ADMITTED, id]);
  return rows.length > 0 ? rows[0] : null;
};

const transactionCreateBed = async (wardId, bedNumber, bedStatus, sectionId, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Verify ward exists and lock it
    const [wardRows] = await connection.query('SELECT id FROM ward WHERE id = ? FOR UPDATE', [wardId]);
    if (wardRows.length === 0) {
      throw new Error('Ward not found');
    }

    // If sectionId is specified, verify it exists and belongs to this ward
    if (sectionId) {
      const [sectionRows] = await connection.query(
        'SELECT id FROM section WHERE id = ? AND wardId = ?',
        [sectionId, wardId]
      );
      if (sectionRows.length === 0) {
        throw new Error('Section not found or does not belong to this ward');
      }
    }

    // Check if bedNumber already exists in this ward
    const [existingBed] = await connection.query(
      'SELECT id FROM bed WHERE wardId = ? AND bedNumber = ?', 
      [wardId, bedNumber]
    );
    if (existingBed.length > 0) {
      throw new Error('A bed with this number already exists in this ward');
    }

    // Create the bed with optional sectionId
    const insertSql = `
      INSERT INTO bed (wardId, bedNumber, bedStatus, sectionId, createdBy, updatedBy)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const [result] = await connection.query(insertSql, [
      wardId, 
      bedNumber, 
      bedStatus, 
      sectionId || null, 
      userId, 
      userId
    ]);

    // Update totalBeds count in ward
    await connection.query('UPDATE ward SET totalBeds = totalBeds + 1, updatedBy = ? WHERE id = ?', [userId, wardId]);

    await connection.commit();
    return result.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Safely update only a bed's status (prevents overwriting occupied beds or faking occupancy)
const transactionUpdateBedStatus = async (id, status, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Lock the bed row first
    const [bedRows] = await connection.query('SELECT id, bedStatus FROM bed WHERE id = ? FOR UPDATE', [id]);
    if (bedRows.length === 0) {
      throw new Error('Bed not found');
    }

    // Check if a currently admitted patient is assigned to this bed
    const [activeOccupant] = await connection.query(
      'SELECT id FROM patientAdmission WHERE bedId = ? AND status = ? LIMIT 1',
      [id, ADMISSION_STATUS.ADMITTED]
    );
    const isCurrentlyOccupied = activeOccupant.length > 0;

    if (isCurrentlyOccupied && status !== BED_STATUS.OCCUPIED) {
      throw new Error('Cannot change bed status while a patient is currently admitted on this bed');
    }

    if (!isCurrentlyOccupied && status === BED_STATUS.OCCUPIED) {
      throw new Error('Cannot mark an empty bed as occupied manually. Please admit a patient instead.');
    }

    await connection.query(
      'UPDATE bed SET bedStatus = ?, updatedBy = ? WHERE id = ?',
      [status, userId, id]
    );

    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const transactionUpdateBed = async (id, wardId, bedNumber, bedStatus, sectionId, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [existing] = await connection.query('SELECT * FROM bed WHERE id = ? FOR UPDATE', [id]);
    if (existing.length === 0) throw new Error('Bed not found');
    const oldBed = existing[0];

    // Check if an admitted patient is currently occupying this bed
    const [activeOccupant] = await connection.query(
      'SELECT id FROM patientAdmission WHERE bedId = ? AND status = ? LIMIT 1',
      [id, ADMISSION_STATUS.ADMITTED]
    );
    const isCurrentlyOccupied = activeOccupant.length > 0;

    const isChangingWard = Number(wardId) !== Number(oldBed.wardId);
    if (isCurrentlyOccupied && isChangingWard) {
      throw new Error('Cannot move an occupied bed to another ward while a patient is admitted on it');
    }
    if (isCurrentlyOccupied && bedStatus !== BED_STATUS.OCCUPIED) {
      throw new Error('Cannot change bed status away from occupied while a patient is admitted on this bed');
    }
    if (!isCurrentlyOccupied && bedStatus === BED_STATUS.OCCUPIED) {
      throw new Error('Cannot mark an empty bed as occupied manually. Please admit a patient instead.');
    }

    // If ward changed, check if new ward exists
    if (isChangingWard) {
      const [wardRows] = await connection.query('SELECT id FROM ward WHERE id = ? FOR UPDATE', [wardId]);
      if (wardRows.length === 0) throw new Error('New Ward not found');
    }

    // If sectionId is specified, verify it exists and belongs to this ward
    if (sectionId) {
      const [sectionRows] = await connection.query(
        'SELECT id FROM section WHERE id = ? AND wardId = ?',
        [sectionId, wardId]
      );
      if (sectionRows.length === 0) {
        throw new Error('Section not found or does not belong to this ward');
      }
    }

    // Check if new bedNumber conflicts
    if (isChangingWard || bedNumber !== oldBed.bedNumber) {
      const [conflict] = await connection.query(
        'SELECT id FROM bed WHERE wardId = ? AND bedNumber = ? AND id != ?',
        [wardId, bedNumber, id]
      );
      if (conflict.length > 0) throw new Error('A bed with this number already exists in this ward');
    }

    // Update the bed with optional sectionId
    await connection.query(
      'UPDATE bed SET wardId = ?, bedNumber = ?, bedStatus = ?, sectionId = ?, updatedBy = ? WHERE id = ?',
      [wardId, bedNumber, bedStatus, sectionId || null, userId, id]
    );

    // If ward changed, update totalBeds
    if (isChangingWard) {
      await connection.query('UPDATE ward SET totalBeds = totalBeds - 1 WHERE id = ?', [oldBed.wardId]);
      await connection.query('UPDATE ward SET totalBeds = totalBeds + 1 WHERE id = ?', [wardId]);
    }

    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Atomically create multiple beds in one ward after checking section and duplicates
const transactionCreateBulkBeds = async (wardId, bedNumbers, bedStatus, sectionId, userId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Step 1: Lock the ward row so totalBeds stays consistent under concurrent writes
    const [wardRows] = await connection.query('SELECT id FROM ward WHERE id = ? FOR UPDATE', [wardId]);
    if (wardRows.length === 0) {
      throw new Error('Ward not found');
    }

    // Step 2: Verify the optional section exists and belongs to this ward
    if (sectionId) {
      const [sectionRows] = await connection.query(
        'SELECT id FROM section WHERE id = ? AND wardId = ?',
        [sectionId, wardId]
      );
      if (sectionRows.length === 0) {
        throw new Error('Section not found or does not belong to this ward');
      }
    }

    // Step 3: Check whether any requested bed number already exists in this ward
    const placeholders = bedNumbers.map(() => '?').join(', ');
    const checkDuplicatesSql = `SELECT bedNumber FROM bed WHERE wardId = ? AND bedNumber IN (${placeholders})`;
    const [existingBeds] = await connection.query(checkDuplicatesSql, [wardId, ...bedNumbers]);

    if (existingBeds.length > 0) {
      const duplicateBedNumbers = existingBeds.map((row) => row.bedNumber);
      const duplicateError = new Error(
        `The following bed numbers already exist in this ward: ${duplicateBedNumbers.join(', ')}`
      );
      duplicateError.duplicates = duplicateBedNumbers;
      throw duplicateError;
    }

    // Step 4: Insert each bed inside the transaction
    const insertBedSql = `
      INSERT INTO bed (wardId, bedNumber, bedStatus, sectionId, createdBy, updatedBy)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const createdBedIds = [];
    for (let i = 0; i < bedNumbers.length; i++) {
      const currentBedNumber = bedNumbers[i];
      const [insertResult] = await connection.query(insertBedSql, [
        wardId,
        currentBedNumber,
        bedStatus,
        sectionId || null,
        userId,
        userId
      ]);
      createdBedIds.push(insertResult.insertId);
    }

    // Step 5: Increment totalBeds on the ward by the exact count inserted
    await connection.query(
      'UPDATE ward SET totalBeds = totalBeds + ?, updatedBy = ? WHERE id = ?',
      [bedNumbers.length, userId, wardId]
    );

    await connection.commit();

    // Step 6: Fetch and return the created beds with ward and section names
    const idPlaceholders = createdBedIds.map(() => '?').join(', ');
    const fetchCreatedSql = `
      SELECT b.*, w.wardName, s.sectionName
      FROM bed b
      JOIN ward w ON b.wardId = w.id
      LEFT JOIN section s ON b.sectionId = s.id
      WHERE b.id IN (${idPlaceholders})
      ORDER BY b.id ASC
    `;
    const [createdBeds] = await db.query(fetchCreatedSql, createdBedIds);
    return createdBeds;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = {
  findAllBeds,
  findBedById,
  transactionCreateBed,
  transactionCreateBulkBeds,
  transactionUpdateBedStatus,
  transactionUpdateBed
};

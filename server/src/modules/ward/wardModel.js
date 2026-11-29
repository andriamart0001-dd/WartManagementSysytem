// =============================================================================
// wardModel.js — Database Queries for Wards and Departments
// =============================================================================

const db = require('../../config/db');
const { BED_STATUS } = require('../../constants');

// --- Wards ---

// Fetch all wards along with department name and current count of available beds
const findAllWards = async () => {
  const sql = `
    SELECT
      w.*,
      d.departmentName,
      COUNT(CASE WHEN b.bedStatus = ? THEN 1 END) AS availableBeds
    FROM ward w
    JOIN department d ON w.departmentId = d.id
    LEFT JOIN bed b ON w.id = b.wardId
    GROUP BY w.id, d.departmentName
    ORDER BY w.wardName ASC
  `;
  const [rows] = await db.query(sql, [BED_STATUS.AVAILABLE]);
  return rows;
};

// Fetch a single ward by ID along with department name and current available beds count
const findWardById = async (id) => {
  const sql = `
    SELECT
      w.*,
      d.departmentName,
      COUNT(CASE WHEN b.bedStatus = ? THEN 1 END) AS availableBeds
    FROM ward w
    JOIN department d ON w.departmentId = d.id
    LEFT JOIN bed b ON w.id = b.wardId
    WHERE w.id = ?
    GROUP BY w.id, d.departmentName
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [BED_STATUS.AVAILABLE, id]);
  return rows.length > 0 ? rows[0] : null;
};

const insertWard = async (insertValues) => {
  const sql = `
    INSERT INTO ward (wardName, wardType, departmentId, totalBeds, minBedThreshold, floorLocation, status, createdBy, updatedBy)
    VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)
  `;
  const [result] = await db.query(sql, insertValues);
  return result.insertId;
};

const updateWard = async (updateSql, updateValues) => {
  await db.query(updateSql, updateValues);
};

const findActiveAdmissionsInWard = async (wardId) => {
  const sql = 'SELECT id FROM patientAdmission WHERE wardId = ? AND status = ? LIMIT 1';
  const [rows] = await db.query(sql, [wardId, 'admitted']);
  return rows;
};

const findBedsInWard = async (wardId) => {
  const sql = 'SELECT id FROM bed WHERE wardId = ? LIMIT 1';
  const [rows] = await db.query(sql, [wardId]);
  return rows;
};

// Check if a ward has any historical admissions or transfer references that restrict deletion
const findHistoricalReferencesInWard = async (wardId) => {
  const [admissionRows] = await db.query(
    'SELECT id FROM patientAdmission WHERE wardId = ? LIMIT 1',
    [wardId]
  );
  if (admissionRows.length > 0) return true;

  const [transferRows] = await db.query(
    'SELECT id FROM wardTransfer WHERE fromWardId = ? OR toWardId = ? LIMIT 1',
    [wardId, wardId]
  );
  return transferRows.length > 0;
};

const deleteWardById = async (wardId) => {
  await db.query('DELETE FROM ward WHERE id = ?', [wardId]);
};

// --- Departments ---

const findAllDepartments = async () => {
  const sql = 'SELECT * FROM department ORDER BY departmentName ASC';
  const [rows] = await db.query(sql);
  return rows;
};

const findDepartmentById = async (id) => {
  const sql = 'SELECT id FROM department WHERE id = ? LIMIT 1';
  const [rows] = await db.query(sql, [id]);
  return rows.length > 0 ? rows[0] : null;
};

const insertDepartment = async (insertValues) => {
  const sql = `
    INSERT INTO department (departmentName, createdBy, updatedBy)
    VALUES (?, ?, ?)
  `;
  const [result] = await db.query(sql, insertValues);
  return result.insertId;
};

const updateDepartmentById = async (updateSql, updateValues) => {
  const [result] = await db.query(updateSql, updateValues);
  return result.affectedRows;
};

const findWardsByDepartmentId = async (departmentId) => {
  const sql = 'SELECT id FROM ward WHERE departmentId = ? LIMIT 1';
  const [rows] = await db.query(sql, [departmentId]);
  return rows;
};

const deleteDepartmentById = async (departmentId) => {
  const sql = 'DELETE FROM department WHERE id = ?';
  const [result] = await db.query(sql, [departmentId]);
  return result.affectedRows;
};

module.exports = {
  findAllWards,
  findWardById,
  insertWard,
  updateWard,
  findActiveAdmissionsInWard,
  findBedsInWard,
  findHistoricalReferencesInWard,
  deleteWardById,
  findAllDepartments,
  findDepartmentById,
  insertDepartment,
  updateDepartmentById,
  findWardsByDepartmentId,
  deleteDepartmentById
};

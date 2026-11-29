// =============================================================================
// shortageAlertModel.js — Database Queries for Shortage Alerts
// =============================================================================

const db = require('../../config/db');

// Find alerts by status, with optional ward filtering
const findAlertsByStatus = async (status, wardId = null) => {
  // Query to select all shortage alerts joined with ward (directly or via equipment) and equipment tables
  let sql = `
    SELECT s.*, w.wardName, e.equipmentName, COALESCE(s.wardId, e.wardId) as effectiveWardId
    FROM shortageAlertLog s
    LEFT JOIN equipment e ON s.equipmentId = e.id
    LEFT JOIN ward w ON COALESCE(s.wardId, e.wardId) = w.id
  `;
  const values = [];
  const whereClauses = [];

  if (status === 'active') {
    whereClauses.push('s.resolvedAt IS NULL');
  } else if (status === 'resolved') {
    whereClauses.push('s.resolvedAt IS NOT NULL');
  }

  if (wardId) {
    whereClauses.push('(s.wardId = ? OR e.wardId = ?)');
    values.push(wardId, wardId);
  }

  if (whereClauses.length > 0) {
    sql += ' WHERE ' + whereClauses.join(' AND ');
  }

  sql += ' ORDER BY s.triggeredAt DESC';

  const [rows] = await db.query(sql, values);
  return rows;
};

const findActiveAlert = async (alertType, wardId, equipmentId) => {
  let sql = 'SELECT id FROM shortageAlertLog WHERE alertType = ? AND resolvedAt IS NULL';
  const values = [alertType];

  if (equipmentId) {
    sql += ' AND equipmentId = ?';
    values.push(equipmentId);
  } else if (wardId) {
    sql += ' AND wardId = ?';
    values.push(wardId);
  }

  const [rows] = await db.query(sql, values);
  return rows;
};

const findWardById = async (wardId) => {
  const [rows] = await db.query('SELECT id FROM ward WHERE id = ? LIMIT 1', [wardId]);
  return rows.length > 0 ? rows[0] : null;
};

const findEquipmentById = async (equipmentId) => {
  const [rows] = await db.query('SELECT id, wardId FROM equipment WHERE id = ? LIMIT 1', [equipmentId]);
  return rows.length > 0 ? rows[0] : null;
};

const insertAlert = async (insertValues) => {
  const sql = `
    INSERT INTO shortageAlertLog (wardId, equipmentId, alertType, triggeredAt, createdBy, updatedBy)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const [result] = await db.query(sql, insertValues);
  return result.insertId;
};

// Get alert details along with resolved ward ownership (via equipment when wardId is NULL)
const findAlertById = async (id) => {
  const sql = `
    SELECT s.*, e.wardId AS equipmentWardId, COALESCE(s.wardId, e.wardId) AS effectiveWardId
    FROM shortageAlertLog s
    LEFT JOIN equipment e ON s.equipmentId = e.id
    WHERE s.id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [id]);
  return rows.length > 0 ? rows[0] : null;
};

const updateAlertResolved = async (id, resolvedAt, userId) => {
  const sql = `
    UPDATE shortageAlertLog 
    SET resolvedAt = ?, updatedBy = ? 
    WHERE id = ? AND resolvedAt IS NULL
  `;
  const [result] = await db.query(sql, [resolvedAt, userId || null, id]);
  return result.affectedRows;
};

module.exports = {
  findAlertsByStatus,
  findActiveAlert,
  findWardById,
  findEquipmentById,
  insertAlert,
  findAlertById,
  updateAlertResolved
};

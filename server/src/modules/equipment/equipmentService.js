// =============================================================================
// equipmentService.js — Business Logic for Equipment
// =============================================================================

const equipmentModel = require('./equipmentModel');
const { EQUIPMENT_STATUS } = require('../../constants');

const getAllEquipment = async (wardId) => {
  const equipmentList = await equipmentModel.findAllEquipment(wardId);
  return equipmentList.map(eq => ({
    ...eq,
    hasShortage: eq.quantity < eq.minQuantityThreshold
  }));
};

const getEquipmentById = async (id) => {
  return await equipmentModel.findEquipmentById(id);
};

// Validate and register a new piece of ward equipment
const createEquipment = async (equipmentData, userId) => {
  if (!equipmentData || typeof equipmentData !== 'object') {
    throw new Error('equipmentName, quantity, and wardId are required');
  }

  const equipmentName = equipmentData.equipmentName !== undefined ? equipmentData.equipmentName : equipmentData.name;
  const quantity = equipmentData.quantity !== undefined ? equipmentData.quantity : equipmentData.availableQuantity;
  const { minQuantityThreshold, wardId } = equipmentData;

  if (!equipmentName || typeof equipmentName !== 'string' || !equipmentName.trim() || quantity === undefined || !wardId) {
    throw new Error('equipmentName, quantity, and wardId are required');
  }

  // Validate quantity as a non-negative integer
  const parsedQuantity = Number(quantity);
  if (quantity === null || quantity === '' || !Number.isInteger(parsedQuantity) || parsedQuantity < 0) {
    throw new Error('Invalid quantity. Must be a non-negative integer');
  }

  // Validate optional shortage threshold as a non-negative integer
  let parsedThreshold = 0;
  if (minQuantityThreshold !== undefined && minQuantityThreshold !== null && minQuantityThreshold !== '') {
    parsedThreshold = Number(minQuantityThreshold);
    if (!Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
      throw new Error('Invalid minQuantityThreshold. Must be a non-negative integer');
    }
  }

  const ward = await equipmentModel.findWardById(wardId);
  if (!ward) {
    throw new Error('Ward not found');
  }

  const insertValues = [
    equipmentName.trim(),
    parsedQuantity,
    EQUIPMENT_STATUS.AVAILABLE,
    parsedThreshold,
    wardId,
    userId,
    userId
  ];

  const newId = await equipmentModel.insertEquipment(insertValues);
  return await equipmentModel.findEquipmentById(newId);
};

// Validate and update an existing equipment item
const updateEquipment = async (id, updateData, userId) => {
  if (!updateData || typeof updateData !== 'object') {
    throw new Error('No fields provided for update');
  }

  const equipmentName = updateData.equipmentName !== undefined ? updateData.equipmentName : updateData.name;
  const quantity = updateData.quantity !== undefined ? updateData.quantity : updateData.availableQuantity;
  const { status, minQuantityThreshold } = updateData;

  const existingEq = await equipmentModel.findEquipmentById(id);
  if (!existingEq) {
    throw new Error('Equipment not found');
  }

  const fieldsToUpdate = [];
  const updateValues = [];

  if (equipmentName !== undefined) {
    if (typeof equipmentName !== 'string' || !equipmentName.trim()) {
      throw new Error('Invalid equipmentName: cannot be empty');
    }
    fieldsToUpdate.push('equipmentName = ?');
    updateValues.push(equipmentName.trim());
  }
  if (quantity !== undefined) {
    const parsedQuantity = Number(quantity);
    if (quantity === null || quantity === '' || !Number.isInteger(parsedQuantity) || parsedQuantity < 0) {
      throw new Error('Invalid quantity. Must be a non-negative integer');
    }
    fieldsToUpdate.push('quantity = ?');
    updateValues.push(parsedQuantity);
  }
  if (status !== undefined) {
    if (typeof status !== 'string' || !Object.values(EQUIPMENT_STATUS).includes(status)) {
      throw new Error('Invalid status');
    }
    fieldsToUpdate.push('status = ?');
    updateValues.push(status);
  }
  if (minQuantityThreshold !== undefined) {
    const parsedThreshold = Number(minQuantityThreshold);
    if (minQuantityThreshold === null || minQuantityThreshold === '' || !Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
      throw new Error('Invalid minQuantityThreshold. Must be a non-negative integer');
    }
    fieldsToUpdate.push('minQuantityThreshold = ?');
    updateValues.push(parsedThreshold);
  }

  if (fieldsToUpdate.length === 0) {
    throw new Error('No fields provided for update');
  }

  fieldsToUpdate.push('updatedBy = ?');
  updateValues.push(userId);

  const updateSql = `UPDATE equipment SET ${fieldsToUpdate.join(', ')} WHERE id = ?`;
  updateValues.push(id);

  await equipmentModel.updateEquipmentById(updateSql, updateValues);
  return await equipmentModel.findEquipmentById(id);
};

// Record a maintenance event and parse optional nextScheduledDate safely into a Date object
const logMaintenance = async (equipmentId, maintenanceData, userId) => {
  if (!maintenanceData || typeof maintenanceData !== 'object') {
    throw new Error('Maintenance notes are required');
  }

  const { notes, nextScheduledDate } = maintenanceData;
  if (!notes || typeof notes !== 'string' || !notes.trim()) {
    throw new Error('Maintenance notes are required');
  }

  // Convert optional ISO or date string into a valid Date so MySQL DATETIME accepts it
  let parsedScheduledDate = null;
  if (nextScheduledDate !== undefined && nextScheduledDate !== null && nextScheduledDate !== '') {
    if (typeof nextScheduledDate !== 'string' && !(nextScheduledDate instanceof Date)) {
      throw new Error('Invalid nextScheduledDate format');
    }
    parsedScheduledDate = new Date(nextScheduledDate);
    if (Number.isNaN(parsedScheduledDate.getTime())) {
      throw new Error('Invalid nextScheduledDate format');
    }
  }

  await equipmentModel.transactionLogMaintenance(equipmentId, notes.trim(), parsedScheduledDate, userId);
};

// Retrieve maintenance logs after confirming the equipment item exists
const getMaintenanceLogs = async (equipmentId) => {
  const existingEq = await equipmentModel.findEquipmentById(equipmentId);
  if (!existingEq) {
    throw new Error('Equipment not found');
  }

  return await equipmentModel.findMaintenanceLogs(equipmentId);
};

module.exports = {
  getAllEquipment,
  getEquipmentById,
  createEquipment,
  updateEquipment,
  logMaintenance,
  getMaintenanceLogs
};

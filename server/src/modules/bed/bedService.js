// =============================================================================
// bedService.js — Business Logic for Beds
// =============================================================================

const bedModel = require('./bedModel');
const { BED_STATUS } = require('../../constants');

// Get all beds (optionally filtered by wardId)
const getBeds = async (wardId) => {
  return await bedModel.findAllBeds(wardId);
};

// Get a single bed by ID
const getBedById = async (id) => {
  return await bedModel.findBedById(id);
};

const createBed = async (bedData, userId) => {
  const { wardId, bedNumber, sectionId } = bedData;

  if (!wardId || typeof bedNumber !== 'string' || !bedNumber.trim()) {
    throw new Error('wardId and bedNumber are required');
  }

  const newId = await bedModel.transactionCreateBed(
    wardId, 
    bedNumber.trim(), 
    BED_STATUS.AVAILABLE, 
    sectionId || null, 
    userId
  );
  return await bedModel.findBedById(newId);
};

const updateBedStatus = async (id, status, userId) => {
  if (!status) {
    throw new Error('status is required');
  }

  if (!Object.values(BED_STATUS).includes(status)) {
    throw new Error(`Invalid status. Allowed: ${Object.values(BED_STATUS).join(', ')}`);
  }

  await bedModel.transactionUpdateBedStatus(id, status, userId);

  return await bedModel.findBedById(id);
};

const updateBed = async (id, bedData, userId) => {
  const { wardId, bedNumber, bedStatus, sectionId } = bedData;

  if (!wardId || typeof bedNumber !== 'string' || !bedNumber.trim() || !bedStatus) {
    throw new Error('wardId, bedNumber, and bedStatus are required');
  }

  if (!Object.values(BED_STATUS).includes(bedStatus)) {
    throw new Error(`Invalid status. Allowed: ${Object.values(BED_STATUS).join(', ')}`);
  }

  // Keep existing sectionId if sectionId was omitted from request payload
  const existingBed = await bedModel.findBedById(id);
  if (!existingBed) {
    throw new Error('Bed not found');
  }

  const resolvedSectionId = sectionId !== undefined
    ? (sectionId || null)
    : existingBed.sectionId;

  await bedModel.transactionUpdateBed(
    id, 
    wardId, 
    bedNumber.trim(), 
    bedStatus, 
    resolvedSectionId, 
    userId
  );
  return await bedModel.findBedById(id);
};

module.exports = {
  getBeds,
  getBedById,
  createBed,
  updateBedStatus,
  updateBed
};

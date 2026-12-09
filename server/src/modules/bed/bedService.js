// =============================================================================
// bedService.js — Business Logic for Beds
// =============================================================================

const bedModel = require('./bedModel');
const { BED_STATUS, MAX_BULK_BEDS, MAX_BED_NUMBER_LENGTH } = require('../../constants');

// Get all beds (optionally filtered by wardId)
const getBeds = async (wardId) => {
  return await bedModel.findAllBeds(wardId);
};

// Get a single bed by ID
const getBedById = async (id) => {
  return await bedModel.findBedById(id);
};

// Validate and create a single bed inside a ward
const createBed = async (bedData, userId) => {
  const { wardId, bedNumber, sectionId } = bedData;

  if (!wardId || typeof bedNumber !== 'string' || !bedNumber.trim()) {
    throw new Error('wardId and bedNumber are required');
  }

  const cleanBedNumber = bedNumber.trim();
  if (cleanBedNumber.length > MAX_BED_NUMBER_LENGTH) {
    throw new Error(`Invalid bedNumber: maximum length is ${MAX_BED_NUMBER_LENGTH} characters`);
  }

  const newId = await bedModel.transactionCreateBed(
    wardId,
    cleanBedNumber,
    BED_STATUS.AVAILABLE,
    sectionId || null,
    userId
  );
  return await bedModel.findBedById(newId);
};

// Validate and create up to MAX_BULK_BEDS beds atomically in one transaction
const createBulkBeds = async (bedData, userId) => {
  if (!bedData || typeof bedData !== 'object') {
    throw new Error('wardId and bedNumbers are required');
  }

  const { wardId, bedNumbers, sectionId } = bedData;

  if (!wardId || !Array.isArray(bedNumbers)) {
    throw new Error('wardId and a bedNumbers list are required');
  }

  // Clean and validate every submitted bed identifier
  const cleanBedNumbers = [];
  for (let i = 0; i < bedNumbers.length; i++) {
    const rawValue = bedNumbers[i];
    if (typeof rawValue !== 'string' || !rawValue.trim()) {
      throw new Error('All bed numbers must be non-empty text values');
    }
    const trimmedValue = rawValue.trim();
    if (trimmedValue.length > MAX_BED_NUMBER_LENGTH) {
      throw new Error(
        `Invalid bed number "${trimmedValue}": maximum length is ${MAX_BED_NUMBER_LENGTH} characters`
      );
    }
    cleanBedNumbers.push(trimmedValue);
  }

  if (cleanBedNumbers.length === 0) {
    throw new Error('At least one bed number is required');
  }

  if (cleanBedNumbers.length > MAX_BULK_BEDS) {
    throw new Error(`Cannot create more than ${MAX_BULK_BEDS} beds at once`);
  }

  // Detect duplicate bed numbers inside the request list itself (case-insensitive)
  const seenBedNumbers = new Set();
  const duplicateInputs = [];
  for (let i = 0; i < cleanBedNumbers.length; i++) {
    const bedLabel = cleanBedNumbers[i];
    const normalizedKey = bedLabel.toLowerCase();
    if (seenBedNumbers.has(normalizedKey)) {
      if (!duplicateInputs.includes(bedLabel)) {
        duplicateInputs.push(bedLabel);
      }
    } else {
      seenBedNumbers.add(normalizedKey);
    }
  }

  if (duplicateInputs.length > 0) {
    const duplicateError = new Error(
      `Duplicate bed numbers found in your list: ${duplicateInputs.join(', ')}`
    );
    duplicateError.duplicates = duplicateInputs;
    throw duplicateError;
  }

  return await bedModel.transactionCreateBulkBeds(
    wardId,
    cleanBedNumbers,
    BED_STATUS.AVAILABLE,
    sectionId || null,
    userId
  );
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
  createBulkBeds,
  updateBedStatus,
  updateBed
};

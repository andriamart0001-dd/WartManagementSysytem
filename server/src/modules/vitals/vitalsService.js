// =============================================================================
// vitalsService.js — Business Logic for Vitals
// =============================================================================

const vitalsModel = require('./vitalsModel');
const { ADMISSION_STATUS, ROLES } = require('../../constants');

// Helper function: Check whether a field has a meaningful non-empty value (preserves numeric 0)
const hasVitalValue = (value) => {
  return value !== undefined && value !== null && String(value).trim() !== '';
};

// Helper function: Enforce assigned ward access for Ward Admins and Nurses
const verifyVitalsWardAccess = (admission, currentUser) => {
  if (!currentUser) return;
  if (currentUser.role === ROLES.WARD_ADMIN || currentUser.role === ROLES.NURSE) {
    if (!currentUser.assignedWardId || Number(admission.wardId) !== Number(currentUser.assignedWardId)) {
      throw new Error('Access denied. You can only access vitals for patients in your assigned ward.');
    }
  }
};

// Validate and record new patient vitals for an active admission
const logVitals = async (admissionId, vitalsData, currentUserOrId) => {
  if (!vitalsData || typeof vitalsData !== 'object') {
    throw new Error('At least one vital sign is required');
  }

  const currentUser = typeof currentUserOrId === 'object' ? currentUserOrId : null;
  const userId = currentUser ? currentUser.id : currentUserOrId;

  const { temperature, bloodPressure, pulse } = vitalsData;

  const hasTemp = hasVitalValue(temperature);
  const hasBP = hasVitalValue(bloodPressure);
  const hasPulse = hasVitalValue(pulse);

  if (!hasTemp && !hasBP && !hasPulse) {
    throw new Error('At least one vital sign is required');
  }

  // Validate numeric temperature range (matches DECIMAL(4,1) schema and clinical bounds)
  let cleanTemp = null;
  if (hasTemp) {
    const parsedTemp = Number(temperature);
    if (!Number.isFinite(parsedTemp) || parsedTemp < 25 || parsedTemp > 45) {
      throw new Error('Invalid temperature. Must be a number between 25 and 45');
    }
    cleanTemp = Number(parsedTemp.toFixed(1));
  }

  // Validate blood pressure text length (matches VARCHAR(20))
  let cleanBP = null;
  if (hasBP) {
    if (typeof bloodPressure !== 'string') {
      throw new Error('Invalid blood pressure format');
    }
    cleanBP = bloodPressure.trim();
    if (!cleanBP || cleanBP.length > 20) {
      throw new Error('Invalid blood pressure. Must be 1 to 20 characters');
    }
  }

  // Validate pulse as an integer between 0 and 300 (preserving pulse === 0)
  let cleanPulse = null;
  if (hasPulse) {
    const parsedPulse = Number(pulse);
    if (!Number.isInteger(parsedPulse) || parsedPulse < 0 || parsedPulse > 300) {
      throw new Error('Invalid pulse. Must be an integer between 0 and 300');
    }
    cleanPulse = parsedPulse;
  }

  // Ensure the admission exists, user is authorized for its ward, and patient is admitted
  const admission = await vitalsModel.findAdmissionById(admissionId);
  if (!admission) {
    throw new Error('Admission record not found');
  }

  verifyVitalsWardAccess(admission, currentUser);

  if (admission.status !== ADMISSION_STATUS.ADMITTED) {
    throw new Error('Cannot log vitals for a patient who is not currently admitted');
  }

  const recordedAt = new Date();

  const insertValues = [
    admissionId,
    cleanTemp,
    cleanBP,
    cleanPulse,
    userId,
    recordedAt,
    userId,
    userId
  ];

  await vitalsModel.insertVitals(insertValues);
};

// Retrieve all vitals entries for a verified admission record
const getVitals = async (admissionId, currentUser = null) => {
  const admission = await vitalsModel.findAdmissionById(admissionId);
  if (!admission) {
    throw new Error('Admission record not found');
  }

  verifyVitalsWardAccess(admission, currentUser);

  return await vitalsModel.findVitalsByAdmissionId(admissionId);
};

module.exports = {
  logVitals,
  getVitals
};

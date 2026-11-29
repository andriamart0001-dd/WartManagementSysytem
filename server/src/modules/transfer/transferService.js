// =============================================================================
// transferService.js — Business Logic for Transfers
// =============================================================================

const transferModel = require('./transferModel');
const patientModel = require('../patient/patientModel');
const shortageAlertService = require('../alert/shortageAlertService');

const processInternalTransfer = async (transferData, userId) => {
  const { admissionId, toWardId, toBedId, transferReason } = transferData;

  if (!admissionId || !toWardId) {
    throw new Error('admissionId and toWardId are required');
  }

  await transferModel.transactionInternalTransfer(
    admissionId,
    toWardId,
    toBedId || null,
    transferReason,
    userId
  );

  // Refresh shortage alert logs safely after moving beds
  try {
    await shortageAlertService.syncShortages(userId);
  } catch (syncError) {
    console.error('Shortage sync warning after internal transfer:', syncError);
  }
};

const processExternalTransfer = async (transferData, userId) => {
  const { admissionId, hospitalId, transferReason } = transferData;

  if (!admissionId || !hospitalId) {
    throw new Error('admissionId and hospitalId are required');
  }

  await transferModel.transactionExternalTransfer(admissionId, hospitalId, transferReason, userId);

  // Refresh shortage alert logs safely after freeing bed
  try {
    await shortageAlertService.syncShortages(userId);
  } catch (syncError) {
    console.error('Shortage sync warning after external transfer:', syncError);
  }
};

const returnExternalTransfer = async (transferId, returnData, userId) => {
  const { toWardId, toBedId } = returnData;

  if (!toWardId || !toBedId) {
    throw new Error('toWardId and toBedId are required for returning patient');
  }

  await transferModel.transactionReturnExternalTransfer(transferId, toWardId, toBedId, userId);

  // Refresh shortage alert logs safely after re-occupying bed
  try {
    await shortageAlertService.syncShortages(userId);
  } catch (syncError) {
    console.error('Shortage sync warning after patient return:', syncError);
  }
};

const getAllHospitals = async () => {
  return await transferModel.findAllHospitals();
};

// Retrieve admission ward for transfer permission checks
const getAdmissionWardById = async (admissionId) => {
  const admission = await transferModel.findAdmissionWardById(admissionId);
  if (!admission) {
    throw new Error('Admission record not found');
  }
  return admission;
};

// Retrieve external transfer record with originating ward for return permission checks
const getExternalTransferWithWard = async (transferId) => {
  const transfer = await transferModel.findExternalTransferWithWard(transferId);
  if (!transfer) {
    throw new Error('Transfer record not found');
  }
  return transfer;
};

const getInternalTransferHistory = async (admissionId, wardId = null) => {
  return await transferModel.findInternalTransferHistory(admissionId, wardId);
};

const getExternalTransferHistory = async (admissionId, pending, wardId = null) => {
  return await transferModel.findExternalTransferHistory(admissionId, pending, wardId);
};

// Fetch all internal ward transfers for a verified patient
const getInternalTransfersByPatientId = async (patientId) => {
  const patient = await patientModel.findPatientById(patientId);
  if (!patient) {
    throw new Error('Patient record not found');
  }
  return await transferModel.findInternalTransfersByPatientId(patientId);
};

// Fetch all external hospital transfers for a verified patient
const getExternalTransfersByPatientId = async (patientId) => {
  const patient = await patientModel.findPatientById(patientId);
  if (!patient) {
    throw new Error('Patient record not found');
  }
  return await transferModel.findExternalTransfersByPatientId(patientId);
};

module.exports = {
  processInternalTransfer,
  processExternalTransfer,
  returnExternalTransfer,
  getAdmissionWardById,
  getExternalTransferWithWard,
  getAllHospitals,
  getInternalTransferHistory,
  getExternalTransferHistory,
  getInternalTransfersByPatientId,
  getExternalTransfersByPatientId
};

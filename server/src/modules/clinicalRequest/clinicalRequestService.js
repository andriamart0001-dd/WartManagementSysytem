// =============================================================================
// clinicalRequestService.js — Business Logic for Clinical Requests
// =============================================================================
// This service coordinates clinical workflows (like discharge requests).
// Instead of doctors directly discharging patients, doctors submit a request.
// A Nurse or Ward Admin reviews the request:
//   - If approved: the patient is automatically discharged and bed freed up.
//   - If rejected: the request is closed with notes, patient stays admitted.
// =============================================================================

const clinicalRequestModel = require('./clinicalRequestModel');
const patientModel = require('../patient/patientModel');
const shortageAlertService = require('../alert/shortageAlertService');
const { REQUEST_TYPE } = require('../../constants');

// This function gets all clinical requests according to query filters
const getRequests = async (filters = {}) => {
  const requests = await clinicalRequestModel.findAllRequests(filters);
  return requests;
};

// This function retrieves a single request by its ID
const getRequestById = async (id) => {
  const request = await clinicalRequestModel.findRequestById(id);
  if (!request) {
    throw new Error('Clinical request not found');
  }
  return request;
};

// This function returns the total count of pending requests, optionally scoped by ward
const getPendingCount = async (wardId = null) => {
  const total = await clinicalRequestModel.countPendingRequests(wardId);
  return total;
};

// This function allows a doctor to submit a discharge request atomically
const createDischargeRequest = async (data, userId) => {
  const { admissionId, requestNotes } = data || {};

  if (!admissionId) {
    throw new Error('admissionId is required');
  }

  const newRequestId = await clinicalRequestModel.transactionCreateRequest(
    admissionId,
    REQUEST_TYPE.DISCHARGE,
    userId,
    requestNotes,
    userId
  );

  const createdRequest = await clinicalRequestModel.findRequestById(newRequestId);
  return createdRequest;
};

// This function allows a Ward Admin or Nurse to approve a discharge request atomically
const approveRequest = async (id, reviewNotes, userId) => {
  await clinicalRequestModel.transactionApproveRequest(id, reviewNotes, userId);

  // Sync shortage alert logs safely after bed release
  try {
    await shortageAlertService.syncShortages(userId);
  } catch (syncError) {
    console.error('Shortage sync warning after request approval:', syncError);
  }

  const updatedRequest = await clinicalRequestModel.findRequestById(id);
  return updatedRequest;
};

// This function allows a Ward Admin or Nurse to reject a request atomically
const rejectRequest = async (id, reviewNotes, userId) => {
  await clinicalRequestModel.transactionRejectRequest(id, reviewNotes, userId);

  const updatedRequest = await clinicalRequestModel.findRequestById(id);
  return updatedRequest;
};

// This function retrieves all clinical requests for a specific patient
const getRequestsByPatientId = async (patientId) => {
  if (!patientId) {
    throw new Error('patientId is required');
  }

  const patient = await patientModel.findPatientById(patientId);
  if (!patient) {
    throw new Error('Patient record not found');
  }

  const requests = await clinicalRequestModel.findRequestsByPatientId(patientId);
  return requests;
};

module.exports = {
  getRequests,
  getRequestById,
  getPendingCount,
  createDischargeRequest,
  approveRequest,
  rejectRequest,
  getRequestsByPatientId
};

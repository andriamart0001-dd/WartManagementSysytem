// =============================================================================
// clinicalRequestController.js — HTTP Handlers for Clinical Requests
// =============================================================================
// This controller exposes REST endpoints for managing clinical requests:
//   - Viewing requests (filterable by status, doctor, or ward)
//   - Submitting discharge requests
//   - Approving and rejecting requests
// =============================================================================

const clinicalRequestService = require('./clinicalRequestService');
const admissionService = require('../admission/admissionService');
const { ROLES } = require('../../constants');

// Roles limited to reviewing and viewing requests inside their assigned ward
const isWardScopedRole = (role) => role === ROLES.WARD_ADMIN || role === ROLES.NURSE;

// This handler retrieves clinical requests with optional filtering
const getRequests = async (req, res) => {
  try {
    const filters = {};

    if (req.query.status) {
      filters.status = req.query.status;
    }

    if (req.query.wardId) {
      filters.wardId = req.query.wardId;
    }

    // Ward Admins and Nurses may only inspect requests from their assigned ward
    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      if (req.query.wardId && Number(req.query.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only view clinical requests for your assigned ward.'
        });
      }
      filters.wardId = req.user.assignedWardId;
    }

    // If doctor wants to see only their own requests
    if (req.query.myRequests === 'true') {
      filters.requestedBy = req.user.id;
    }

    const requests = await clinicalRequestService.getRequests(filters);

    return res.status(200).json({
      message: 'Requests retrieved successfully',
      count: requests.length,
      requests: requests
    });
  } catch (error) {
    console.error('Error fetching clinical requests:', error);
    return res.status(500).json({
      message: 'Error retrieving clinical requests'
    });
  }
};

// This handler retrieves a single request by its ID
const getRequestById = async (req, res) => {
  try {
    const requestId = req.params.id;
    const request = await clinicalRequestService.getRequestById(requestId);

    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId || Number(request.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only view clinical requests in your assigned ward.'
        });
      }
    }

    return res.status(200).json({
      message: 'Request retrieved successfully',
      request: request
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    console.error('Error fetching clinical request by ID:', error);
    return res.status(500).json({
      message: 'Error retrieving clinical request'
    });
  }
};

// This handler gets the count of pending clinical requests
const getPendingCount = async (req, res) => {
  try {
    let targetWardId = null;
    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      targetWardId = req.user.assignedWardId;
    }

    const count = await clinicalRequestService.getPendingCount(targetWardId);
    return res.status(200).json({
      count: count
    });
  } catch (error) {
    console.error('Error fetching pending request count:', error);
    return res.status(500).json({
      message: 'Error retrieving pending request count'
    });
  }
};

// This handler creates a new discharge request
const createDischargeRequest = async (req, res) => {
  try {
    const requestBody = req.body || {};
    const userId = req.user.id;

    // Ward Admins can only create requests for admissions in their assigned ward
    if (req.user && req.user.role === ROLES.WARD_ADMIN && requestBody.admissionId) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      const admission = await admissionService.getAdmissionById(requestBody.admissionId);
      if (Number(admission.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only submit discharge requests for your assigned ward.'
        });
      }
    }

    const request = await clinicalRequestService.createDischargeRequest(requestBody, userId);

    return res.status(201).json({
      message: 'Discharge request submitted successfully',
      request: request
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (
      error.message.includes('required') || 
      error.message.includes('already') ||
      error.message.includes('Cannot')
    ) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Error submitting discharge request:', error);
    return res.status(500).json({
      message: 'Error submitting discharge request'
    });
  }
};

// This handler approves a clinical request
const approveRequest = async (req, res) => {
  try {
    const requestBody = req.body || {};
    const requestId = req.params.id;
    const reviewNotes = requestBody.reviewNotes;
    const userId = req.user.id;

    // Ward Admins and Nurses may only approve requests in their assigned ward
    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      const existingRequest = await clinicalRequestService.getRequestById(requestId);
      if (Number(existingRequest.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only approve requests in your assigned ward.'
        });
      }
    }

    const request = await clinicalRequestService.approveRequest(requestId, reviewNotes, userId);

    return res.status(200).json({
      message: 'Discharge request approved and patient discharged successfully',
      request: request
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('already') || error.message.includes('Cannot approve')) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Error approving clinical request:', error);
    return res.status(500).json({
      message: 'Error approving clinical request'
    });
  }
};

// This handler rejects a clinical request
const rejectRequest = async (req, res) => {
  try {
    const requestBody = req.body || {};
    const requestId = req.params.id;
    const reviewNotes = requestBody.reviewNotes;
    const userId = req.user.id;

    // Ward Admins and Nurses may only reject requests in their assigned ward
    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      const existingRequest = await clinicalRequestService.getRequestById(requestId);
      if (Number(existingRequest.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only reject requests in your assigned ward.'
        });
      }
    }

    const request = await clinicalRequestService.rejectRequest(requestId, reviewNotes, userId);

    return res.status(200).json({
      message: 'Discharge request rejected',
      request: request
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('already')) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Error rejecting clinical request:', error);
    return res.status(500).json({
      message: 'Error rejecting clinical request'
    });
  }
};

// This handler retrieves all clinical requests for a specific patient
const getRequestsByPatientId = async (req, res) => {
  try {
    const patientId = req.params.patientId;
    const requests = await clinicalRequestService.getRequestsByPatientId(patientId);

    return res.status(200).json({
      message: 'Patient clinical requests retrieved successfully',
      count: requests.length,
      requests: requests
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    console.error('Error fetching patient clinical requests:', error);
    return res.status(500).json({
      message: 'Error retrieving patient clinical requests'
    });
  }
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
